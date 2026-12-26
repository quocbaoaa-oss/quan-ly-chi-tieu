import { useCallback, useEffect, useState } from 'react';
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
import { createSeedData } from '../data/seed';
import { getTodayISO } from '../utils/period';

const STORAGE_KEY = 'qlct_family_pwa_v1';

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
          familyName: parsed.familyName || 'Nhà Gấu & Mèo',
          currentUser: parsed.currentUser === 'Vợ' ? 'Vợ' : 'Chồng',
          funds: parsed.funds,
          categories: parsed.categories,
          transactions: parsed.transactions,
          goals: parsed.goals,
        };
      }
    }
  } catch {
    // Fallback to seed data if storage is unavailable or corrupted
  }
  return createSeedData();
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

function toSignedAmount(payload: TransactionPayload): number {
  const val = Math.abs(payload.amount);
  if (payload.type === 'income') return val;
  if (payload.type === 'expense') return -val;
  if (payload.type === 'invest') {
    return payload.investDirection === 'out' ? val : -val;
  }
  return val;
}

export function useFinanceStore() {
  const [data, setData] = useState<FinanceData>(loadInitialData);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // Ignore quota errors
    }
  }, [data]);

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
        reimburse: payload.type === 'expense' && payload.wallet !== 'Quỹ chung' && payload.reimburse,
        reimbursed:
          editingId
            ? prev.transactions.find((t) => t.id === editingId)?.reimbursed
            : false,
      };

      if (editingId) {
        const oldTx = prev.transactions.find((t) => t.id === editingId);
        if (!oldTx) return prev;
        let nextFunds = applyTxToFunds(prev.funds, oldTx, -1);
        nextFunds = applyTxToFunds(nextFunds, nextTx, 1);
        return {
          ...prev,
          funds: nextFunds,
          transactions: prev.transactions.map((t) => (t.id === editingId ? nextTx : t)),
        };
      }

      return {
        ...prev,
        funds: applyTxToFunds(prev.funds, nextTx, 1),
        transactions: [nextTx, ...prev.transactions],
      };
    });
  }, []);

  const deleteTransaction = useCallback((id: string) => {
    setData((prev) => {
      const oldTx = prev.transactions.find((t) => t.id === id);
      if (!oldTx) return prev;
      return {
        ...prev,
        funds: applyTxToFunds(prev.funds, oldTx, -1),
        transactions: prev.transactions.filter((t) => t.id !== id),
      };
    });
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

      return {
        ...prev,
        funds: applyTxToFunds(prev.funds, transferTx, 1),
        transactions: [transferTx, ...updatedTxList],
      };
    });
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
  }, []);

  const deleteCategory = useCallback((group: CategoryGroup, id: string) => {
    setData((prev) => ({
      ...prev,
      categories: {
        ...prev.categories,
        [group]: prev.categories[group].filter((c) => c.id !== id),
      },
    }));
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
      return {
        ...prev,
        funds: applyTxToFunds(prev.funds, investTx, 1),
        transactions: [investTx, ...prev.transactions],
        goals: prev.goals.map((g) =>
          g.id === goalId ? { ...g, current: g.current + val } : g
        ),
      };
    });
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
        familyName: parsed.familyName || 'Nhà Gấu & Mèo',
        currentUser: parsed.currentUser === 'Vợ' ? 'Vợ' : 'Chồng',
        funds: parsed.funds,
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
    setData(seed);
  }, []);

  const replaceAllData = useCallback((next: FinanceData) => {
    setData(next);
  }, []);

  return {
    data,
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
    replaceAllData,
  };
}
