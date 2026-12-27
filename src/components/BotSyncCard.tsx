import { useState } from 'react';
import {
  Bot,
  CloudDownload,
  CloudUpload,
  Lock,
  Power,
  RefreshCw,
} from 'lucide-react';
import { BotConfig, BotSyncStatus } from '../hooks/useBotSync';

export interface BotSyncCardProps {
  config: BotConfig;
  topic: string;
  status: BotSyncStatus;
  lastSyncedAt: string | null;
  lastError: string | null;
  syncedCount: number;
  isDemoData?: boolean;
  onConnect: (
    code: string,
    pin: string,
    replaceDemo?: boolean
  ) => Promise<{ ok: boolean; message: string }>;
  onDisconnect: () => void;
  onPull: () => Promise<{ ok: boolean; message: string }>;
  onPush: () => Promise<{ ok: boolean; message: string }>;
  onToast: (msg: string) => void;
}

export function BotSyncCard({
  config,
  topic,
  status,
  lastSyncedAt,
  lastError,
  syncedCount,
  isDemoData = false,
  onConnect,
  onDisconnect,
  onPull,
  onPush,
  onToast,
}: BotSyncCardProps) {
  const [familyCode, setFamilyCode] = useState(config.familyCode);
  const [familyPin, setFamilyPin] = useState(config.familyPin);
  const [replaceDemo, setReplaceDemo] = useState(true);
  const [busy, setBusy] = useState(false);

  const handleConnect = async () => {
    if (!familyCode.trim() || !familyPin.trim()) return;
    setBusy(true);
    const res = await onConnect(familyCode, familyPin, isDemoData && replaceDemo);
    setBusy(false);
    onToast(res.message);
  };

  return (
    <div className="p-4 rounded-2xl bg-gradient-to-br from-indigo-50 via-sky-50 to-emerald-50 border border-indigo-200/80 shadow-sm space-y-3 text-xs">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-indigo-500 to-sky-500 text-white flex items-center justify-center shrink-0 shadow-sm">
            <Bot className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold text-slate-800 truncate">
              Bot Ví Đôi (Bảo &amp; Oanh)
            </p>
            <p className="text-slate-500 flex items-center gap-1 mt-0.5">
              <Lock className="w-3 h-3 text-emerald-600 shrink-0" />
              E2EE AES-256 · ntfy.sh · v2.3
            </p>
          </div>
        </div>
        <span
          className={`px-2 py-0.5 rounded-full font-semibold shrink-0 flex items-center gap-1 ${
            status === 'connected'
              ? 'bg-emerald-100 text-emerald-700'
              : status === 'syncing'
                ? 'bg-amber-100 text-amber-700'
                : status === 'error'
                  ? 'bg-rose-100 text-rose-600'
                  : 'bg-white/80 text-slate-500 border border-slate-200'
          }`}
        >
          {status === 'syncing' && <RefreshCw className="w-3 h-3 animate-spin" />}
          {status === 'connected'
            ? 'Real-time'
            : status === 'syncing'
              ? 'Đang đồng bộ'
              : status === 'error'
                ? 'Lỗi'
                : 'Chưa bật'}
        </span>
      </div>

      {!config.enabled ? (
        <div className="space-y-2.5">
          <p className="text-slate-600 leading-relaxed">
            Kết nối trực tiếp với bot Telegram <strong>Ví Đôi</strong> (repo{' '}
            <code className="px-1 py-0.5 rounded bg-white/80 text-slate-700">video</code>) để
            tự động nhận mọi khoản thu/chi ghi qua tin nhắn hoặc quét ảnh hóa đơn AI.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-slate-500 font-medium">Mã gia đình</label>
              <input
                type="text"
                value={familyCode}
                onChange={(e) => setFamilyCode(e.target.value.toUpperCase())}
                placeholder="BO8686"
                className="mt-1 w-full px-3 py-2 rounded-xl bg-white border border-slate-200 font-semibold uppercase tracking-wider text-slate-800 focus:outline-none focus:border-indigo-400"
              />
            </div>
            <div>
              <label className="text-slate-500 font-medium">Mã PIN E2EE</label>
              <input
                type="password"
                value={familyPin}
                onChange={(e) => setFamilyPin(e.target.value)}
                placeholder="2611"
                className="mt-1 w-full px-3 py-2 rounded-xl bg-white border border-slate-200 font-semibold tracking-wider text-slate-800 focus:outline-none focus:border-indigo-400"
              />
            </div>
          </div>
          {isDemoData && (
            <label className="flex items-center gap-2 p-2.5 rounded-xl bg-white/80 border border-indigo-100 text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={replaceDemo}
                onChange={(e) => setReplaceDemo(e.target.checked)}
                className="w-4 h-4 accent-indigo-500 shrink-0"
              />
              <span>Tự xóa dữ liệu mẫu &amp; chỉ dùng dữ liệu từ Bot</span>
            </label>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleConnect()}
            className="w-full py-2.5 rounded-xl bg-gradient-to-r from-indigo-500 to-sky-500 text-white font-semibold shadow-sm disabled:opacity-50"
          >
            {busy ? 'Đang kết nối...' : 'Kết nối Bot Ví Đôi (2 chiều)'}
          </button>
        </div>
      ) : (
        <div className="space-y-2.5">
          <div className="p-2.5 rounded-xl bg-white/80 border border-indigo-100 space-y-1 text-slate-600">
            <div className="flex items-center justify-between gap-2">
              <span>
                Mã gia đình: <strong className="text-slate-800">{config.familyCode}</strong>
              </span>
              <span className="tabular-nums text-emerald-700 font-semibold">
                {lastSyncedAt ? `Cập nhật ${lastSyncedAt}` : 'Đang chờ'}
              </span>
            </div>
            <p className="text-slate-400 truncate" title={topic}>
              Kênh mã hóa: <code>{topic}</code>
            </p>
            {syncedCount > 0 && (
              <p className="text-emerald-700 font-medium">
                Đã nhận {syncedCount} giao dịch từ Bot trong phiên này.
              </p>
            )}
          </div>

          {lastError && <p className="text-rose-500">{lastError}</p>}

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              disabled={status === 'syncing'}
              onClick={() => void onPull().then((r) => onToast(r.message))}
              className="py-2 rounded-xl bg-white border border-slate-200 text-slate-700 font-semibold flex items-center justify-center gap-1 disabled:opacity-50"
            >
              <CloudDownload className="w-3.5 h-3.5 text-emerald-600" />
              Kéo về
            </button>
            <button
              type="button"
              disabled={status === 'syncing'}
              onClick={() => void onPush().then((r) => onToast(r.message))}
              className="py-2 rounded-xl bg-white border border-slate-200 text-slate-700 font-semibold flex items-center justify-center gap-1 disabled:opacity-50"
            >
              <CloudUpload className="w-3.5 h-3.5 text-indigo-600" />
              Đẩy lên
            </button>
            <button
              type="button"
              onClick={() => {
                onDisconnect();
                onToast('Đã ngắt kết nối Bot Ví Đôi.');
              }}
              className="py-2 rounded-xl bg-white border border-slate-200 text-slate-500 hover:text-rose-600 font-semibold flex items-center justify-center gap-1"
            >
              <Power className="w-3.5 h-3.5" />
              Ngắt
            </button>
          </div>
        </div>
      )}

      {/* Quy tắc phân loại 4 tài khoản khi gửi ảnh biến động số dư */}
      <div className="pt-2 border-t border-indigo-200/60 space-y-1.5 text-slate-600">
        <p className="font-semibold text-slate-700">
          Phân loại tự động khi chụp biến động số dư gửi Bot:
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          <div className="px-2.5 py-1.5 rounded-xl bg-white/80 border border-emerald-100 flex items-center justify-between gap-2">
            <span className="font-semibold text-slate-700">Tài khoản Timo</span>
            <span className="text-emerald-700 font-medium">Ví chung (2 vợ chồng)</span>
          </div>
          <div className="px-2.5 py-1.5 rounded-xl bg-white/80 border border-sky-100 flex items-center justify-between gap-2">
            <span className="font-semibold text-slate-700">Tele Quốc Bảo</span>
            <span className="text-sky-700 font-medium">MB Chồng (*9999)</span>
          </div>
          <div className="px-2.5 py-1.5 rounded-xl bg-white/80 border border-rose-100 flex items-center justify-between gap-2">
            <span className="font-semibold text-slate-700">Tele Hoàng Oanh</span>
            <span className="text-rose-700 font-medium">MB Vợ (*9999)</span>
          </div>
          <div className="px-2.5 py-1.5 rounded-xl bg-white/80 border border-rose-100 flex items-center justify-between gap-2">
            <span className="font-semibold text-slate-700">Thẻ tín dụng</span>
            <span className="text-rose-700 font-medium">Tài khoản Vợ</span>
          </div>
        </div>
        <p className="text-slate-500">
          Chống trùng 3 tầng: theo <strong>mã giao dịch</strong>, <strong>ngày + giờ + số tiền</strong> và <strong>nội dung</strong> (chặn trùng cả khi 2 vợ chồng cùng chụp Timo).
        </p>
      </div>

      {/* Quick syntax cheat-sheet */}
      <div className="pt-2 border-t border-indigo-200/60 text-slate-600">
        <p className="font-semibold text-slate-700 mb-1">Cú pháp ghi nhanh trên Telegram Bot:</p>
        <div className="flex flex-wrap gap-1.5">
          {[
            'cf 45k timo',
            'đi chợ 250k mb',
            'lương 30tr timo',
            'chuyển 5tr mb sang timo',
            '📷 Chụp biến động số dư',
          ].map((cmd) => (
            <span
              key={cmd}
              className="px-2 py-0.5 rounded-lg bg-white/80 border border-indigo-100 text-slate-700 font-medium"
            >
              {cmd}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
