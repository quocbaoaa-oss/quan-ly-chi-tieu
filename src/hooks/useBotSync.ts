import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FinanceData, FundItem, Transaction } from '../types/finance';
import { DEFAULT_FAMILY_FUNDS } from '../data/seed';
import {
  appTxToBotTx,
  BotPayloadV2,
  botTxToAppTx,
  botWalletToFund,
  decryptBotE2EE,
  encryptBotE2EE,
  fetchBotEvents,
  fundToBotWallet,
  getBotCloudTopic,
  publishToBot,
} from '../lib/vidoiBotSync';

const BOT_CFG_KEY = 'qlct_vidoi_bot_cfg_v2';

export type BotSyncStatus = 'disconnected' | 'syncing' | 'connected' | 'error';

export interface BotConfig {
  enabled: boolean;
  familyCode: string;
  familyPin: string;
  deviceId: string;
}

interface BotSyncResult {
  ok: boolean;
  message: string;
  mergedCount?: number;
}

function loadBotConfig(): BotConfig {
  const defaultDeviceId = `webapp_qlct_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  try {
    const raw = localStorage.getItem(BOT_CFG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<BotConfig>;
      return {
        enabled: parsed.enabled !== false,
        familyCode: (parsed.familyCode || 'BO8686').toUpperCase(),
        familyPin: parsed.familyPin || '2611',
        deviceId: parsed.deviceId || defaultDeviceId,
      };
    }
  } catch {
    // Fallback
  }
  return {
    enabled: true,
    familyCode: 'BO8686',
    familyPin: '2611',
    deviceId: defaultDeviceId,
  };
}

interface UseBotSyncOptions {
  isDemoData?: boolean;
  clearedAt?: number;
  onRemoteReset?: (clearedAtTs: number) => void;
  onMerge: (
    payload: {
      funds: FundItem[];
      transactions: Transaction[];
      deletedTxIds: string[];
    },
    options?: { replaceDemo?: boolean }
  ) => number;
  onNewData?: (count: number) => void;
}

export function useBotSync({
  isDemoData = false,
  clearedAt = 0,
  onRemoteReset,
  onMerge,
  onNewData,
}: UseBotSyncOptions) {
  const [config, setConfig] = useState<BotConfig>(loadBotConfig);
  const [status, setStatus] = useState<BotSyncStatus>(
    config.enabled ? 'syncing' : 'disconnected'
  );
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);
  const [syncedCount, setSyncedCount] = useState(0);

  const onMergeRef = useRef(onMerge);
  onMergeRef.current = onMerge;
  const onNewDataRef = useRef(onNewData);
  onNewDataRef.current = onNewData;
  const onRemoteResetRef = useRef(onRemoteReset);
  onRemoteResetRef.current = onRemoteReset;
  const isDemoRef = useRef(isDemoData);
  isDemoRef.current = isDemoData;
  const clearedAtRef = useRef(clearedAt);
  clearedAtRef.current = clearedAt;
  const pullingRef = useRef(false);

  useEffect(() => {
    try {
      localStorage.setItem(BOT_CFG_KEY, JSON.stringify(config));
    } catch {
      // Ignore quota errors
    }
  }, [config]);

  const topic = useMemo(
    () => getBotCloudTopic(config.familyCode, config.familyPin),
    [config.familyCode, config.familyPin]
  );

  const applyDecodedPayload = useCallback(
    (payload: BotPayloadV2, currentDeviceId: string, replaceDemo = false): number => {
      if (!payload || payload._v !== 2) return 0;
      if (payload.deviceId === currentDeviceId) return 0;

      const resetTs = Number(payload.clearedAt || payload.ts || 0);
      const packetTs = Number(payload.ts || 0);

      // Nhận lệnh xóa trắng đồng bộ từ Bot hoặc điện thoại còn lại
      if (payload._reset) {
        if (resetTs > clearedAtRef.current) {
          clearedAtRef.current = resetTs;
          isDemoRef.current = false;
          onRemoteResetRef.current?.(resetTs);
        }
        return 0;
      }

      // Chặn tuyệt đối các gói tin cũ trên ntfy.sh trước thời điểm đã xóa trắng sổ!
      if (clearedAtRef.current > 0 && packetTs <= clearedAtRef.current) {
        return 0;
      }

      const funds = Array.isArray(payload.wallets)
        ? payload.wallets.map(botWalletToFund)
        : [];
      const walletNameById = new Map<string, string>();
      funds.forEach((f) => {
        walletNameById.set(f.id, f.name);
      });

      const transactions = Array.isArray(payload.transactions)
        ? payload.transactions.map((bt) => botTxToAppTx(bt, walletNameById))
        : [];
      const deletedTxIds = Array.isArray(payload.deletedTxIds)
        ? payload.deletedTxIds.map(String)
        : [];

      const shouldReplace = Boolean(
        replaceDemo && (funds.length > 0 || transactions.length > 0)
      );
      const added = onMergeRef.current(
        { funds, transactions, deletedTxIds },
        { replaceDemo: shouldReplace }
      );
      if (shouldReplace) {
        isDemoRef.current = false;
      }
      if (added > 0) {
        setSyncedCount((prev) => prev + added);
      }
      return added;
    },
    []
  );

  const pullFromBot = useCallback(
    async (
      since = '24h',
      overrideCfg?: BotConfig,
      options?: { replaceDemo?: boolean; silent?: boolean }
    ): Promise<BotSyncResult> => {
      if (pullingRef.current && !overrideCfg) {
        return { ok: true, message: 'Đang đồng bộ...', mergedCount: 0 };
      }
      pullingRef.current = true;
      const cfg = overrideCfg ?? config;
      const targetTopic = getBotCloudTopic(cfg.familyCode, cfg.familyPin);
      if (!options?.silent) setStatus('syncing');
      setLastError(null);
      try {
        const packets = await fetchBotEvents(targetTopic, since);
        let mergedTotal = 0;
        let decodedCount = 0;

        for (const pkt of packets) {
          const decoded = await decryptBotE2EE(pkt, cfg.familyCode, cfg.familyPin);
          if (!decoded) continue;
          decodedCount++;
          const resetTs = Number(decoded.clearedAt || decoded.ts || 0);
          const packetTs = Number(decoded.ts || 0);
          if (decoded._reset) {
            if (resetTs > clearedAtRef.current) {
              applyDecodedPayload(decoded, cfg.deviceId, false);
            }
            continue;
          }
          if (clearedAtRef.current > 0 && packetTs <= clearedAtRef.current) {
            continue;
          }
          const replaceNow =
            decodedCount === 1 &&
            Boolean(options?.replaceDemo ?? isDemoRef.current);
          mergedTotal += applyDecodedPayload(decoded, cfg.deviceId, replaceNow);
        }

        setStatus('connected');
        setLastSyncedAt(
          new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
        );
        if (mergedTotal > 0) {
          onNewDataRef.current?.(mergedTotal);
        }
        if (decodedCount === 0) {
          return {
            ok: true,
            message: 'Đã kết nối kênh Bot — chưa có gói tin mới trong 24h.',
            mergedCount: 0,
          };
        }
        return {
          ok: true,
          mergedCount: mergedTotal,
          message:
            mergedTotal > 0
              ? `Đã đồng bộ ${mergedTotal} giao dịch từ Bot Ví Đôi!`
              : 'Dữ liệu đã khớp với Bot (không có giao dịch mới).',
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Không thể kết nối ntfy.sh';
        setStatus('error');
        setLastError(msg);
        return { ok: false, message: msg, mergedCount: 0 };
      } finally {
        pullingRef.current = false;
      }
    },
    [config, applyDecodedPayload]
  );

  const pushToBot = useCallback(
    async (data: FinanceData, deletedTxIds: string[]): Promise<BotSyncResult> => {
      if (!config.enabled) {
        return { ok: false, message: 'Chưa bật đồng bộ Bot.' };
      }
      setStatus('syncing');
      setLastError(null);
      try {
        const nowTs = Date.now();
        const walletIdByName = new Map<string, string>();
        data.funds.forEach((f) => {
          walletIdByName.set(f.name, f.id);
        });

        const payload: BotPayloadV2 = {
          _v: 2,
          deviceId: config.deviceId,
          ts: nowTs,
          familyCode: config.familyCode.trim().toUpperCase(),
          familyPin: config.familyPin.trim(),
          users: {
            him: { name: 'Quốc Bảo', color: '#0EA5E9', role: 'Chồng' },
            her: { name: 'Hoàng Oanh', color: '#EC4899', role: 'Vợ' },
          },
          wallets: data.funds.map((f) => fundToBotWallet(f, nowTs)),
          categories: {
            income: data.categories.income.filter((c) => c.active).map((c) => c.name.trim()).filter(Boolean),
            expense: data.categories.expense.filter((c) => c.active).map((c) => c.name.trim()).filter(Boolean),
            invest: data.categories.invest.filter((c) => c.active).map((c) => c.name.trim()).filter(Boolean),
          },
          categoriesUpdatedAt: nowTs,
          deletedTxIds: deletedTxIds.slice(-200),
          transactions: data.transactions
            .slice(0, 100)
            .map((tx, idx) => appTxToBotTx(tx, walletIdByName, nowTs - idx)),
        };

        const encrypted = await encryptBotE2EE(payload, config.familyCode, config.familyPin);
        const ok = await publishToBot(topic, encrypted);
        if (!ok) {
          throw new Error('Gửi gói tin đồng bộ lên ntfy.sh thất bại.');
        }
        setStatus('connected');
        setLastSyncedAt(
          new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
        );
        return { ok: true, message: 'Đã đẩy dữ liệu mã hóa E2EE sang Bot Telegram!' };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Lỗi mã hóa hoặc gửi dữ liệu sang Bot.';
        setStatus('error');
        setLastError(msg);
        return { ok: false, message: msg };
      }
    },
    [config, topic]
  );

  const pushResetToBot = useCallback(
    async (clearedAtTs: number): Promise<BotSyncResult> => {
      clearedAtRef.current = clearedAtTs;
      isDemoRef.current = false;
      setSyncedCount(0);
      if (!config.enabled) {
        return { ok: true, message: 'Đã xóa trắng sổ cục bộ.' };
      }
      setStatus('syncing');
      try {
        const payload: BotPayloadV2 = {
          _v: 2,
          _reset: true,
          clearedAt: clearedAtTs,
          deviceId: config.deviceId,
          ts: clearedAtTs,
          familyCode: config.familyCode.trim().toUpperCase(),
          familyPin: config.familyPin.trim(),
          users: {
            him: { name: 'Quốc Bảo', color: '#0EA5E9', role: 'Chồng' },
            her: { name: 'Hoàng Oanh', color: '#EC4899', role: 'Vợ' },
          },
          wallets: DEFAULT_FAMILY_FUNDS.map((f) =>
            fundToBotWallet({ ...f, balance: 0 }, clearedAtTs)
          ),
          deletedTxIds: [],
          transactions: [],
        };
        const encrypted = await encryptBotE2EE(payload, config.familyCode, config.familyPin);
        await publishToBot(topic, encrypted);
        setStatus('connected');
        setLastSyncedAt(
          new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
        );
        return { ok: true, message: 'Đã phát lệnh xóa trắng đồng bộ sang Bot & máy còn lại!' };
      } catch {
        setStatus('error');
        return { ok: false, message: 'Đã xóa trên máy, nhưng gửi lệnh xóa sang Bot thất bại.' };
      }
    },
    [config, topic]
  );

  useEffect(() => {
    if (!config.enabled) {
      setStatus('disconnected');
      return;
    }

    let closed = false;
    void pullFromBot('24h');

    const handleResume = () => {
      if (document.visibilityState === 'visible') {
        void pullFromBot('24h', undefined, { silent: true });
      }
    };
    window.addEventListener('focus', handleResume);
    document.addEventListener('visibilitychange', handleResume);

    const pollTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void pullFromBot('24h', undefined, { silent: true });
      }
    }, 15000);

    const es = new EventSource(`https://ntfy.sh/${encodeURIComponent(topic)}/sse`);

    es.onopen = () => {
      if (!closed) {
        setStatus('connected');
        setLastError(null);
      }
    };

    es.onmessage = async (event) => {
      if (closed) return;
      try {
        const ev = JSON.parse(event.data) as {
          event?: string;
          message?: string;
          attachment?: { url?: string };
        };
        if (ev.event !== 'message') return;
        let rawMsg = ev.message ?? '';
        if (ev.attachment?.url) {
          const attRes = await fetch(ev.attachment.url);
          if (attRes.ok) rawMsg = await attRes.text();
        }
        if (!rawMsg) return;
        const packet = JSON.parse(rawMsg);
        const decoded = await decryptBotE2EE(packet, config.familyCode, config.familyPin);
        if (!decoded) return;
        const added = applyDecodedPayload(decoded, config.deviceId, isDemoRef.current);
        setLastSyncedAt(
          new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
        );
        if (added > 0) {
          onNewDataRef.current?.(added);
        }
      } catch {
        // Ignore malformed SSE packet
      }
    };

    es.onerror = () => {
      if (!closed) {
        setStatus('error');
        setLastError('Mất kết nối SSE tạm thời — đang dùng chế độ tự động kiểm tra 15s.');
      }
    };

    return () => {
      closed = true;
      window.removeEventListener('focus', handleResume);
      document.removeEventListener('visibilitychange', handleResume);
      window.clearInterval(pollTimer);
      es.close();
    };
  }, [
    config.enabled,
    config.familyCode,
    config.familyPin,
    config.deviceId,
    topic,
    pullFromBot,
    applyDecodedPayload,
  ]);

  const connect = useCallback(
    async (
      familyCode: string,
      familyPin: string,
      replaceDemo = false
    ): Promise<BotSyncResult> => {
      const nextCfg: BotConfig = {
        ...config,
        enabled: true,
        familyCode: familyCode.trim().toUpperCase() || 'BO8686',
        familyPin: familyPin.trim() || '2611',
      };
      setConfig(nextCfg);
      return pullFromBot('24h', nextCfg, { replaceDemo });
    },
    [config, pullFromBot]
  );

  const disconnect = useCallback(() => {
    setConfig((prev) => ({ ...prev, enabled: false }));
    setStatus('disconnected');
    setLastError(null);
  }, []);

  return {
    config,
    topic,
    status,
    lastSyncedAt,
    lastError,
    syncedCount,
    connect,
    disconnect,
    pullFromBot,
    pushToBot,
    pushResetToBot,
  };
}
