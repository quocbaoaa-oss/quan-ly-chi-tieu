import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CategoryGroup,
  ColorKey,
  FinanceData,
  FundItem,
  FundOwner,
  MemberRole,
  Transaction,
  TransactionPayload,
} from '../types/finance';
import { createBlankData, createSeedData } from '../data/seed';
import { deduplicateAppTransactions, isDuplicateTx } from '../lib/vidoiBotSync';
import {
  ensureOpeningBalances,
  recalculateFundBalances,
  toSignedAmount,
} from '../utils/calculations';
import { getTodayISO } from '../utils/period';

const STORAGE_KEY = 'qlct_family_pwa_v1';
const DELETED_IDS_KEY = 'qlct_deleted_tx_ids_v1';
const SPOUSE_PINS_KEY = 'qlct_spouse_pins_v1';
const CLEARED_AT_KEY = 'qlct_cleared_at_v1';

function loadClearedAt(): number {
  try {
    const raw = localStorage.getItem(CLEARED_AT_KEY);
    if (raw) {
      const n = Number(raw);
      if (Number.isFinite(n) && n > 0) return n;
    }
  } catch {
    // Ignore
  }
  return 0;
}

export interface SpousePins {
  husbandPin: string;
  wifePin: string;
}

const DEFAULT_SPOUSE_PINS: SpousePins = {
  husbandPin: '2611',
  wifePin: '8686',
};

function loadSpousePins(): SpousePins {
  try {
    const raw = localStorage.getItem(SPOUSE_PINS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SpousePins>;
      return {
        husbandPin:
          typeof parsed.husbandPin === 'string' && parsed.husbandPin.length >= 4
            ? parsed.husbandPin
            : DEFAULT_SPOUSE_PINS.husbandPin,
        wifePin:
          typeof parsed.wifePin === 'string' && parsed.wifePin.length >= 4
            ? parsed.wifePin
            : DEFAULT_SPOUSE_PINS.wifePin,
      };
    }
  } catch {
    // Fallback
  }
  return { ...DEFAULT_SPOUSE_PINS };
}

function loadDeletedIds(): string[] {
  try {
    const raw = localStorage.getItem(DELETED_IDS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.map(String);
    }
  } catch {
    // Ignore
  }
  return [];
}

function loadInitialData(): FinanceData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<FinanceData>;
      if (
        parsed &&
        Array.isArray(parsed.funds) &&
        parsed.categories &&
        Array.isArray(parsed.transactions) &&
        Array.isArray(parsed.goals)
      ) {
        return {
          familyName:
            !parsed.familyName || parsed.familyName === 'Nhà Gấu & Mèo'
              ? 'Nhà Bảo & Oanh'
              : parsed.familyName,
          currentUser: parsed.currentUser === 'Vợ' ? 'Vợ' : 'Chồng',
          funds: ensureOpeningBalances(parsed.funds, parsed.transactions),
          categories: parsed.categories,
          transactions: parsed.transactions,
          goals: parsed.goals,
        };
      }
    }
  } catch {
    // Fallback to seed data if storage is unavailable or corrupted
  }
  const seed = createSeedData();
  return {
    ...seed,
    funds: ensureOpeningBalances(seed.funds, seed.transactions),
  };
}

export function applyTxToFunds(
  funds: FundItem[],
  tx: Pick<Transaction, 'type' | 'amount' | 'wallet' | 'toWallet' | 'investDirection'>,
  multiplier: 1 | -1
): FundItem[] {
  const amt = Math.abs(tx.amount) * multiplier;
  return funds.map((f) => {
    if (tx.type === 'transfer') {
      if (f.name === tx.wallet && f.name === tx.toWallet) return f;
      if (f.name === tx.wallet) return { ...f, balance: f.balance - amt };
      if (f.name === tx.toWallet) return { ...f, balance: f.balance + amt };
      return f;
    }
    if (f.name !== tx.wallet) return f;
    if (tx.type === 'income') {
      return { ...f, balance: f.balance + amt };
    }
    if (tx.type === 'expense') {
      return { ...f, balance: f.balance - amt };
    }
    if (tx.type === 'invest') {
      return {
        ...f,
        balance: tx.investDirection === 'out' ? f.balance + amt : f.balance - amt,
      };
    }
    return f;
  });
}

export function useFinanceStore() {
  const [data, setData] = useState<FinanceData>(loadInitialData);
  const [deletedTxIds, setDeletedTxIds] = useState<string[]>(loadDeletedIds);
  const [spousePins, setSpousePins] = useState<SpousePins>(loadSpousePins);
  const [clearedAt, setClearedAt] = useState<number>(loadClearedAt);
  const [localMutationVersion, setLocalMutationVersion] = useState(0);
  const dataRef = useRef<FinanceData>(data);
  dataRef.current = data;

  useEffect(() => {
    try {
      if (clearedAt > 0) localStorage.setItem(CLEARED_AT_KEY, String(clearedAt));
      else localStorage.removeItem(CLEARED_AT_KEY);
    } catch {
      // Ignore
    }
  }, [clearedAt]);

  useEffect(() => {
    try {
      localStorage.setItem(SPOUSE_PINS_KEY, JSON.stringify(spousePins));
    } catch {
      // Ignore quota errors
    }
  }, [spousePins]);

  const verifyBothPins = useCallback(
    (husbandInput: string, wifeInput: string): { ok: boolean; error?: string } => {
      const h = husbandInput.trim();
      const w = wifeInput.trim();
      if (!h || !w) {
        return { ok: false, error: 'Vui lòng nhập đầy đủ mã xác nhận của cả 2 vợ chồng.' };
      }
      const hOk = h === spousePins.husbandPin;
      const wOk = w === spousePins.wifePin;
      if (!hOk && !wOk) {
        return { ok: false, error: 'Cả 2 mã xác nhận đều chưa đúng.' };
      }
      if (!hOk) {
        return { ok: false, error: 'Mã xác nhận của Quốc Bảo (Chồng) chưa đúng.' };
      }
      if (!wOk) {
        return { ok: false, error: 'Mã xác nhận của Hoàng Oanh (Vợ) chưa đúng.' };
      }
      return { ok: true };
    },
    [spousePins]
  );

  const updateSpousePin = useCallback(
    (
      role: MemberRole,
      oldPin: string,
      newPin: string
    ): { ok: boolean; message: string } => {
      const current = role === 'Vợ' ? spousePins.wifePin : spousePins.husbandPin;
      if (oldPin.trim() !== current) {
        return { ok: false, message: `Mã hiện tại của ${role} chưa đúng.` };
      }
      const cleaned = newPin.trim();
      if (!/^\d{4,6}$/.test(cleaned)) {
        return { ok: false, message: 'Mã mới phải gồm từ 4 đến 6 chữ số.' };
      }
      setSpousePins((prev) =>
        role === 'Vợ' ? { ...prev, wifePin: cleaned } : { ...prev, husbandPin: cleaned }
      );
      return {
        ok: true,
        message: `Đã đổi mã xác nhận cho ${role === 'Vợ' ? 'Hoàng Oanh (Vợ)' : 'Quốc Bảo (Chồng)'}!`,
      };
    },
    [spousePins]
  );

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // Ignore quota errors
    }
  }, [data]);

  useEffect(() => {
    try {
      localStorage.setItem(DELETED_IDS_KEY, JSON.stringify(deletedTxIds.slice(-300)));
    } catch {
      // Ignore quota errors
    }
  }, [deletedTxIds]);

  const setFamilyName = useCallback((familyName: string) => {
    const trimmed = familyName.trim();
    if (!trimmed) return;
    setData((prev) => ({ ...prev, familyName: trimmed }));
  }, []);

  const setCurrentUser = useCallback((currentUser: MemberRole) => {
    setData((prev) => ({ ...prev, currentUser }));
  }, []);

  const saveTransaction = useCallback((payload: TransactionPayload, editingId?: string | null) => {
    const rawVal = Math.abs(Math.round(payload.amount));
    if (!rawVal) return;
    if (payload.type === 'transfer' && payload.wallet === payload.toWallet) return;

    const signedAmount = toSignedAmount({ ...payload, amount: rawVal });
    const defaultTitle =
      payload.type === 'transfer'
        ? `Chuyển ${payload.wallet} → ${payload.toWallet ?? ''}`
        : payload.category;

    setData((prev) => {
      const walletOwner = prev.funds.find((f) => f.name === payload.wallet)?.owner;
      const nextTx: Transaction = {
        id: editingId ?? `tx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        type: payload.type,
        investDirection: payload.type === 'invest' ? payload.investDirection ?? 'in' : undefined,
        title: payload.title.trim() || defaultTitle,
        category: payload.type === 'transfer' ? 'Chuyển quỹ' : payload.category,
        amount: signedAmount,
        who: payload.who,
        wallet: payload.wallet,
        toWallet: payload.type === 'transfer' ? payload.toWallet : undefined,
        date: payload.date || getTodayISO(),
        reimburse: payload.type === 'expense' && walletOwner !== 'shared' && payload.reimburse,
        reimbursed:
          editingId
            ? prev.transactions.find((t) => t.id === editingId)?.reimbursed
            : false,
        updatedAt: Date.now(),
      };

      if (editingId) {
        const oldTx = prev.transactions.find((t) => t.id === editingId);
        if (!oldTx) return prev;
        const nextTransactions = prev.transactions.map((t) => (t.id === editingId ? nextTx : t));
        return {
          ...prev,
          isDemoData: false,
          funds: recalculateFundBalances(
            ensureOpeningBalances(prev.funds, prev.transactions),
            nextTransactions
          ),
          transactions: nextTransactions,
        };
      }

      const nextTransactions = [nextTx, ...prev.transactions];
      return {
        ...prev,
        isDemoData: false,
        funds: recalculateFundBalances(
          ensureOpeningBalances(prev.funds, prev.transactions),
          nextTransactions
        ),
        transactions: nextTransactions,
      };
    });
    setLocalMutationVersion((v) => v + 1);
  }, []);

  const deleteTransaction = useCallback((id: string) => {
    setData((prev) => {
      const oldTx = prev.transactions.find((t) => t.id === id);
      if (!oldTx) return prev;
      const nextTransactions = prev.transactions.filter((t) => t.id !== id);
      return {
        ...prev,
        funds: recalculateFundBalances(
          ensureOpeningBalances(prev.funds, prev.transactions),
          nextTransactions
        ),
        transactions: nextTransactions,
      };
    });
    setDeletedTxIds((prev) => (prev.includes(id) ? prev : [...prev.slice(-299), id]));
    setLocalMutationVersion((v) => v + 1);
  }, []);

  /**
   * Đối soát hoàn tiền chi hộ khép kín:
   * Tìm toàn bộ khoản chi hộ chưa hoàn của `who`, tạo 1 giao dịch Chuyển quỹ
   * từ `Quỹ chung` về ví riêng của người đó, cập nhật số dư thật và đánh dấu `reimbursed`.
   */
  const settleReimbursements = useCallback((who: MemberRole) => {
    setData((prev) => {
      const pending = prev.transactions.filter(
        (t) => t.type === 'expense' && t.reimburse && !t.reimbursed && t.who === who
      );
      if (!pending.length) return prev;

      const total = pending.reduce((sum, t) => sum + Math.abs(t.amount), 0);
      const sharedFund = prev.funds.find((f) => f.owner === 'shared') ?? prev.funds[0];
      const personalOwner: FundOwner = who === 'Vợ' ? 'wife' : 'husband';
      const personalFund =
        prev.funds.find((f) => f.owner === personalOwner) ??
        prev.funds.find((f) => f.name.includes(who));

      if (!sharedFund || !personalFund || sharedFund.name === personalFund.name) {
        return {
          ...prev,
          transactions: prev.transactions.map((t) =>
            pending.some((p) => p.id === t.id) ? { ...t, reimbursed: true } : t
          ),
        };
      }

      const transferTx: Transaction = {
        id: `settle_${Date.now()}_${who}`,
        type: 'transfer',
        title: `Hoàn tiền chi hộ (${who}) — ${pending.length} khoản`,
        category: 'Chuyển quỹ',
        amount: total,
        who,
        wallet: sharedFund.name,
        toWallet: personalFund.name,
        date: getTodayISO(),
        reimburse: false,
      };

      const pendingIds = new Set(pending.map((p) => p.id));
      const updatedTxList = prev.transactions.map((t) =>
        pendingIds.has(t.id) ? { ...t, reimbursed: true } : t
      );

      const nextTransactions = [transferTx, ...updatedTxList];
      return {
        ...prev,
        funds: recalculateFundBalances(
          ensureOpeningBalances(prev.funds, prev.transactions),
          nextTransactions
        ),
        transactions: nextTransactions,
      };
    });
    setLocalMutationVersion((v) => v + 1);
  }, []);

  const addCategory = useCallback(
    (
      group: CategoryGroup,
      payload: { name: string; scope: 'Chung' | 'Riêng'; color: ColorKey; budget?: number }
    ) => {
      const name = payload.name.trim();
      if (!name) return;
      setData((prev) => ({
        ...prev,
        categories: {
          ...prev.categories,
          [group]: [
            ...prev.categories[group],
            {
              id: `c_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
              name,
              scope: payload.scope,
              color: payload.color,
              budget: group === 'expense' ? Math.max(0, Math.round(payload.budget ?? 0)) : undefined,
              active: true,
            },
          ],
        },
      }));
      setLocalMutationVersion((v) => v + 1);
    },
    []
  );

  const updateCategory = useCallback(
    (
      group: CategoryGroup,
      id: string,
      payload: { name: string; scope: 'Chung' | 'Riêng'; color: ColorKey; budget?: number }
    ) => {
      const newName = payload.name.trim();
      if (!newName) return;
      setData((prev) => {
        const old = prev.categories[group].find((c) => c.id === id);
        if (!old) return prev;
        const oldName = old.name;
        const nextCategories = prev.categories[group].map((c) =>
          c.id === id
            ? {
                ...c,
                name: newName,
                scope: payload.scope,
                color: payload.color,
                budget: group === 'expense' ? Math.max(0, Math.round(payload.budget ?? 0)) : undefined,
              }
            : c
        );
        const nextTransactions =
          oldName !== newName
            ? prev.transactions.map((tx) =>
                tx.type === group && tx.category === oldName ? { ...tx, category: newName } : tx
              )
            : prev.transactions;
        return {
          ...prev,
          categories: { ...prev.categories, [group]: nextCategories },
          transactions: nextTransactions,
        };
      });
      setLocalMutationVersion((v) => v + 1);
    },
    []
  );

  const toggleCategory = useCallback((group: CategoryGroup, id: string) => {
    setData((prev) => ({
      ...prev,
      categories: {
        ...prev.categories,
        [group]: prev.categories[group].map((c) =>
          c.id === id ? { ...c, active: !c.active } : c
        ),
      },
    }));
    setLocalMutationVersion((v) => v + 1);
  }, []);

  const deleteCategory = useCallback((group: CategoryGroup, id: string) => {
    setData((prev) => ({
      ...prev,
      categories: {
        ...prev.categories,
        [group]: prev.categories[group].filter((c) => c.id !== id),
      },
    }));
    setLocalMutationVersion((v) => v + 1);
  }, []);

  const addGoal = useCallback(
    (payload: { name: string; icon: string; target: number; color: ColorKey }) => {
      const name = payload.name.trim();
      const target = Math.max(0, Math.round(payload.target));
      if (!name || !target) return;
      setData((prev) => ({
        ...prev,
        goals: [
          ...prev.goals,
          {
            id: `g_${Date.now()}`,
            name,
            icon: payload.icon.trim() || '🎯',
            current: 0,
            target,
            color: payload.color,
          },
        ],
      }));
    },
    []
  );

  const contributeGoal = useCallback((goalId: string, amount: number, fromWallet: string) => {
    const val = Math.max(0, Math.round(amount));
    if (!val) return;
    setData((prev) => {
      const goal = prev.goals.find((g) => g.id === goalId);
      if (!goal) return prev;
      const investTx: Transaction = {
        id: `goal_${Date.now()}`,
        type: 'invest',
        investDirection: 'in',
        title: `Nạp mục tiêu: ${goal.name}`,
        category: 'Tiết kiệm có kỳ hạn',
        amount: -val,
        who: prev.currentUser,
        wallet: fromWallet,
        date: getTodayISO(),
        reimburse: false,
      };
      const nextTransactions = [investTx, ...prev.transactions];
      return {
        ...prev,
        isDemoData: false,
        funds: recalculateFundBalances(
          ensureOpeningBalances(prev.funds, prev.transactions),
          nextTransactions
        ),
        transactions: nextTransactions,
        goals: prev.goals.map((g) =>
          g.id === goalId ? { ...g, current: g.current + val } : g
        ),
      };
    });
    setLocalMutationVersion((v) => v + 1);
  }, []);

  const deleteGoal = useCallback((goalId: string) => {
    setData((prev) => ({
      ...prev,
      goals: prev.goals.filter((g) => g.id !== goalId),
    }));
  }, []);

  const addFund = useCallback(
    (payload: { name: string; owner: FundOwner; balance: number }) => {
      const name = payload.name.trim();
      if (!name) return;
      setData((prev) => {
        if (prev.funds.some((f) => f.name.toLowerCase() === name.toLowerCase())) {
          return prev;
        }
        return {
          ...prev,
          funds: [
            ...prev.funds,
            {
              id: `f_${Date.now()}`,
              name,
              owner: payload.owner,
              balance: Math.round(payload.balance || 0),
              openingBalance: Math.round(payload.balance || 0),
            },
          ],
        };
      });
    },
    []
  );

  const exportJSON = useCallback(() => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sao-luu-chi-tieu-${getTodayISO()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, [data]);

  const importJSON = useCallback(async (file: File): Promise<{ ok: boolean; message: string }> => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Partial<FinanceData>;
      if (
        !parsed ||
        !Array.isArray(parsed.funds) ||
        !parsed.categories ||
        !Array.isArray(parsed.transactions) ||
        !Array.isArray(parsed.goals)
      ) {
        return { ok: false, message: 'File JSON không đúng định dạng sao lưu.' };
      }
      setData({
        familyName:
          !parsed.familyName || parsed.familyName === 'Nhà Gấu & Mèo'
            ? 'Nhà Bảo & Oanh'
            : parsed.familyName,
        currentUser: parsed.currentUser === 'Vợ' ? 'Vợ' : 'Chồng',
        funds: ensureOpeningBalances(parsed.funds, parsed.transactions),
        categories: parsed.categories,
        transactions: parsed.transactions,
        goals: parsed.goals,
      });
      return { ok: true, message: 'Khôi phục dữ liệu thành công!' };
    } catch {
      return { ok: false, message: 'Không thể đọc file JSON.' };
    }
  }, []);

  const resetDemoData = useCallback(() => {
    const seed = createSeedData();
    setDeletedTxIds([]);
    setData({
      ...seed,
      funds: ensureOpeningBalances(seed.funds, seed.transactions),
    });
  }, []);

  const startBlankLedger = useCallback((forcedTs?: number): number => {
    const now = forcedTs && forcedTs > 0 ? forcedTs : Date.now();
    setClearedAt(now);
    setDeletedTxIds([]);
    setData((prev) => createBlankData(prev.familyName));
    return now;
  }, []);

  const replaceAllData = useCallback((next: FinanceData) => {
    setData(next);
  }, []);

  const mergeFromBot = useCallback(
    (
      payload: {
        funds: FundItem[];
        transactions: Transaction[];
        deletedTxIds: string[];
      },
      options?: { replaceDemo?: boolean }
    ): number => {
      const current = dataRef.current;
      const shouldReplaceDemo = Boolean(
        options?.replaceDemo &&
          current.isDemoData &&
          (payload.funds.length > 0 || payload.transactions.length > 0)
      );

      const incomingDel = new Set(payload.deletedTxIds);
      const localMap = new Map(current.transactions.map((t) => [t.id, t]));
      let changedCount = 0;

      payload.transactions.forEach((tx) => {
        if (incomingDel.has(tx.id)) return;
        const existing = shouldReplaceDemo ? undefined : localMap.get(tx.id);
        if (!existing) {
          changedCount++;
        } else if ((tx.updatedAt ?? 0) > (existing.updatedAt ?? 0)) {
          changedCount++;
        }
      });

      if (incomingDel.size > 0) {
        setDeletedTxIds((prev) => {
          const merged = new Set([...prev, ...incomingDel]);
          return merged.size === prev.length ? prev : Array.from(merged).slice(-300);
        });
      }

      setData((prev) => {
        const replaceNow = Boolean(
          options?.replaceDemo &&
            prev.isDemoData &&
            (payload.funds.length > 0 || payload.transactions.length > 0)
        );

        // 1. Hợp nhất (hoặc thay dữ liệu mẫu bằng) quỹ / ví từ Bot
        const baseFunds = ensureOpeningBalances(prev.funds, prev.transactions);
        const nextFundsBase = replaceNow
          ? payload.funds.map((bf) => ({ ...bf, openingBalance: 0 }))
          : [...baseFunds];
        if (!replaceNow) {
          payload.funds.forEach((bf) => {
            const idx = nextFundsBase.findIndex(
              (f) => f.id === bf.id || f.name.toLowerCase() === bf.name.toLowerCase()
            );
            if (idx === -1) {
              nextFundsBase.push({ ...bf, openingBalance: 0 });
            }
          });
        }

        // 2. Xóa các giao dịch đã xóa bên Bot, thêm mới & cập nhật giao dịch đã sửa từ Bot (updatedAt)
        const delSet = new Set(payload.deletedTxIds);
        const remaining = replaceNow
          ? []
          : prev.transactions.filter((t) => !delSet.has(t.id));
        const existingMap = new Map(remaining.map((t) => [t.id, t]));

        payload.transactions.forEach((bt) => {
          if (delSet.has(bt.id)) return;
          const existing = existingMap.get(bt.id);
          if (!existing) {
            if (!isDuplicateTx(bt, Array.from(existingMap.values()))) {
              existingMap.set(bt.id, bt);
            }
          } else {
            const botNewer = (bt.updatedAt ?? 0) > (existing.updatedAt ?? 0);
            const contentChanged =
              existing.wallet !== bt.wallet ||
              existing.category !== bt.category ||
              existing.amount !== bt.amount ||
              existing.title !== bt.title ||
              existing.who !== bt.who ||
              existing.type !== bt.type ||
              existing.investDirection !== bt.investDirection;
            if (botNewer && contentChanged) {
              existingMap.set(bt.id, { ...existing, ...bt });
            }
          }
        });

        const nextTransactions = Array.from(existingMap.values()).sort(
          (a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)
        );
        // Luôn tính lại số dư từ openingBalance + toàn bộ giao dịch để không bao giờ bị lệch!
        const nextFunds = recalculateFundBalances(nextFundsBase, nextTransactions);

        // 3. Tự động bổ sung danh mục mới nếu Bot gửi về danh mục chưa tồn tại
        const nextCategories = {
          income: [...prev.categories.income],
          expense: [...prev.categories.expense],
          invest: [...prev.categories.invest],
        };
        payload.transactions.forEach((bt) => {
          if (bt.type === 'transfer' || !bt.category) return;
          const group = bt.type as CategoryGroup;
          if (!nextCategories[group]) return;
          const exists = nextCategories[group].some(
            (c) => c.name.toLowerCase() === bt.category.toLowerCase()
          );
          if (!exists) {
            nextCategories[group].push({
              id: `bot_cat_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
              name: bt.category,
              scope: 'Chung',
              color: group === 'income' ? 'emerald' : group === 'invest' ? 'sky' : 'rose',
              budget: group === 'expense' ? 0 : undefined,
              active: true,
            });
          }
        });

        return {
          ...prev,
          isDemoData: replaceNow ? false : prev.isDemoData,
          funds: nextFunds,
          categories: nextCategories,
          transactions: nextTransactions,
          goals: replaceNow ? [] : prev.goals,
        };
      });

      return changedCount;
    },
    []
  );

  const deduplicateTransactions = useCallback((): number => {
    const current = dataRef.current;
    const { unique, removedIds } = deduplicateAppTransactions(current.transactions);
    if (removedIds.length === 0) return 0;

    setDeletedTxIds((prev) =>
      Array.from(new Set([...prev, ...removedIds])).slice(-300)
    );
    setData((prev) => {
      const removedSet = new Set(removedIds);
      const nextTransactions = prev.transactions.filter((t) => !removedSet.has(t.id));
      return {
        ...prev,
        funds: recalculateFundBalances(
          ensureOpeningBalances(prev.funds, prev.transactions),
          nextTransactions
        ),
        transactions: nextTransactions.length === unique.length ? nextTransactions : unique,
      };
    });
    setLocalMutationVersion((v) => v + 1);
    return removedIds.length;
  }, []);

  return {
    data,
    clearedAt,
    deletedTxIds,
    localMutationVersion,
    setFamilyName,
    setCurrentUser,
    saveTransaction,
    deleteTransaction,
    settleReimbursements,
    addCategory,
    updateCategory,
    toggleCategory,
    deleteCategory,
    addGoal,
    contributeGoal,
    deleteGoal,
    addFund,
    exportJSON,
    importJSON,
    resetDemoData,
    startBlankLedger,
    replaceAllData,
    mergeFromBot,
    deduplicateTransactions,
    verifyBothPins,
    updateSpousePin,
  };
}
