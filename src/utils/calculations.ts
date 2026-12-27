import {
  CategoryItem,
  FundItem,
  MemberRole,
  ScopeMode,
  Transaction,
  TransactionPayload,
} from '../types/finance';
import { isDateInPeriod } from './period';

/**
 * Chuẩn hóa số tiền có dấu để lưu trong giao dịch:
 * - income: +abs
 * - expense: -abs
 * - invest (in = mua vào): -abs
 * - invest (out = rút vốn / chốt lời): +abs
 * - transfer: +abs (độ lớn khoản chuyển)
 */
export function toSignedAmount(
  payload: Pick<TransactionPayload, 'type' | 'investDirection' | 'amount'>
): number {
  const val = Math.abs(Math.round(Number(payload.amount) || 0));
  if (payload.type === 'income') return val;
  if (payload.type === 'expense') return -val;
  if (payload.type === 'invest') {
    return payload.investDirection === 'out' ? val : -val;
  }
  return val;
}

/**
 * Tính biến động số dư của 1 giao dịch lên 1 ví cụ thể (theo tên ví).
 */
export function getTxDeltaForWallet(
  tx: Pick<Transaction, 'type' | 'amount' | 'wallet' | 'toWallet' | 'investDirection'>,
  walletName: string
): number {
  const amt = Math.abs(Math.round(Number(tx.amount) || 0));
  if (!amt) return 0;

  if (tx.type === 'transfer') {
    if (tx.wallet === walletName && tx.toWallet === walletName) return 0;
    if (tx.wallet === walletName) return -amt;
    if (tx.toWallet === walletName) return amt;
    return 0;
  }

  if (tx.wallet !== walletName) return 0;
  if (tx.type === 'income') return amt;
  if (tx.type === 'expense') return -amt;
  if (tx.type === 'invest') {
    return tx.investDirection === 'out' ? amt : -amt;
  }
  return 0;
}

/**
 * Tổng biến động số dư của 1 ví từ toàn bộ lịch sử giao dịch.
 */
export function calcWalletDelta(walletName: string, transactions: Transaction[]): number {
  return transactions.reduce((sum, tx) => sum + getTxDeltaForWallet(tx, walletName), 0);
}

/**
 * Đảm bảo mọi ví đều có `openingBalance` (số dư đầu kỳ) nhất quán:
 * Nếu chưa có, suy ra một lần duy nhất: openingBalance = balance - sum(txDelta).
 */
export function ensureOpeningBalances(
  funds: FundItem[],
  transactions: Transaction[]
): FundItem[] {
  return funds.map((f) => {
    if (typeof f.openingBalance === 'number' && Number.isFinite(f.openingBalance)) {
      return f;
    }
    const delta = calcWalletDelta(f.name, transactions);
    return {
      ...f,
      openingBalance: Math.round((Number(f.balance) || 0) - delta),
    };
  });
}

/**
 * Tính lại số dư chuẩn xác cho toàn bộ ví từ nguồn sự thật duy nhất:
 * balance(W) = openingBalance(W) + sum(txDelta(W))
 */
export function recalculateFundBalances(
  funds: FundItem[],
  transactions: Transaction[]
): FundItem[] {
  return funds.map((f) => {
    const opening =
      typeof f.openingBalance === 'number' && Number.isFinite(f.openingBalance)
        ? Math.round(f.openingBalance)
        : 0;
    return {
      ...f,
      openingBalance: opening,
      balance: opening + calcWalletDelta(f.name, transactions),
    };
  });
}

/**
 * Lọc giao dịch theo phạm vi (Cả nhà | Ví chung | Của tôi), đảm bảo KHÔNG đếm trùng
 * khoản chi hộ (`reimburse: true`):
 * - `all`: toàn bộ giao dịch
 * - `shared`: giao dịch trên ví chung, khoản chi hộ (trả thay ví chung), hoặc chuyển quỹ chạm ví chung
 * - `mine`: giao dịch trên ví riêng của `currentUser` KHÔNG phải chi hộ, hoặc chuyển quỹ chạm ví riêng
 */
export function filterScopedTransactions(
  transactions: Transaction[],
  funds: FundItem[],
  scope: ScopeMode,
  currentUser: MemberRole
): Transaction[] {
  if (scope === 'all') return transactions;

  const mineOwner = currentUser === 'Vợ' ? 'wife' : 'husband';
  const getFundOwner = (walletName?: string) =>
    funds.find((f) => f.name === walletName)?.owner ?? null;

  return transactions.filter((t) => {
    if (scope === 'shared') {
      if (t.type === 'transfer') {
        return getFundOwner(t.wallet) === 'shared' || getFundOwner(t.toWallet) === 'shared';
      }
      return getFundOwner(t.wallet) === 'shared' || Boolean(t.reimburse);
    }

    // scope === 'mine'
    if (t.type === 'transfer') {
      return getFundOwner(t.wallet) === mineOwner || getFundOwner(t.toWallet) === mineOwner;
    }
    return getFundOwner(t.wallet) === mineOwner && !t.reimburse;
  });
}

/**
 * Lọc giao dịch theo đúng tài khoản đang chọn (hoặc 'all' để xem toàn bộ gia đình).
 */
export function filterTransactionsByAccount(
  transactions: Transaction[],
  funds: FundItem[],
  accountId: string
): Transaction[] {
  if (!accountId || accountId === 'all') return transactions;
  const fund = funds.find((f) => f.id === accountId);
  if (!fund) return transactions;

  return transactions.filter((t) => {
    if (t.type === 'transfer') {
      return t.wallet === fund.name || t.toWallet === fund.name;
    }
    return t.wallet === fund.name;
  });
}

export interface PeriodSummary {
  incomeTx: Transaction[];
  expenseTx: Transaction[];
  investTx: Transaction[];
  totalIncome: number;
  totalExpense: number;
  totalInvestIn: number;
  totalInvestOut: number;
  netInvest: number;
  /** Dòng tiền ròng = Thu - Chi - Đầu tư ròng (Mua vào - Rút/Lời) */
  netCashflow: number;
}

/**
 * Tổng hợp các chỉ số tài chính trong 1 tập giao dịch (không bao gồm transfer).
 */
export function computePeriodSummary(transactions: Transaction[]): PeriodSummary {
  const incomeTx = transactions.filter((t) => t.type === 'income');
  const expenseTx = transactions.filter((t) => t.type === 'expense');
  const investTx = transactions.filter((t) => t.type === 'invest');

  const totalIncome = incomeTx.reduce((s, t) => s + Math.abs(Math.round(t.amount)), 0);
  const totalExpense = expenseTx.reduce((s, t) => s + Math.abs(Math.round(t.amount)), 0);
  const totalInvestIn = investTx
    .filter((t) => t.investDirection !== 'out')
    .reduce((s, t) => s + Math.abs(Math.round(t.amount)), 0);
  const totalInvestOut = investTx
    .filter((t) => t.investDirection === 'out')
    .reduce((s, t) => s + Math.abs(Math.round(t.amount)), 0);
  const netInvest = totalInvestIn - totalInvestOut;
  const netCashflow = totalIncome - totalExpense - netInvest;

  return {
    incomeTx,
    expenseTx,
    investTx,
    totalIncome,
    totalExpense,
    totalInvestIn,
    totalInvestOut,
    netInvest,
    netCashflow,
  };
}

export interface BudgetRow {
  id: string;
  name: string;
  color: CategoryItem['color'];
  used: number;
  limit: number;
  remaining: number;
  pct: number;
}

export interface BudgetSummary {
  rows: BudgetRow[];
  totalBudget: number;
  totalBudgetedUsed: number;
  unbudgetedUsed: number;
  totalMonthExpense: number;
}

/**
 * Tính ngân sách tháng khớp 100% với tổng chi tháng của OverviewView.
 */
export function computeBudgetSummary(
  expenseCategories: CategoryItem[],
  transactions: Transaction[],
  selectedMonth: string
): BudgetSummary {
  const monthExpenses = transactions.filter(
    (t) => t.type === 'expense' && isDateInPeriod(t.date, selectedMonth, 'month')
  );
  const spentByCat = new Map<string, number>();
  let totalMonthExpense = 0;

  monthExpenses.forEach((t) => {
    const abs = Math.abs(Math.round(t.amount));
    totalMonthExpense += abs;
    const key = t.category || 'Khác';
    spentByCat.set(key, (spentByCat.get(key) ?? 0) + abs);
  });

  const rows: BudgetRow[] = expenseCategories
    .filter((c) => c.active && (c.budget ?? 0) > 0)
    .map((c) => {
      const used = spentByCat.get(c.name) ?? 0;
      const limit = Math.round(c.budget ?? 0);
      const remaining = limit - used;
      const pct = limit > 0 ? Math.round((used / limit) * 100) : 0;
      return { id: c.id, name: c.name, color: c.color, used, limit, remaining, pct };
    });

  const totalBudget = rows.reduce((s, r) => s + r.limit, 0);
  const totalBudgetedUsed = rows.reduce((s, r) => s + r.used, 0);
  const unbudgetedUsed = Math.max(0, totalMonthExpense - totalBudgetedUsed);

  return {
    rows,
    totalBudget,
    totalBudgetedUsed,
    unbudgetedUsed,
    totalMonthExpense,
  };
}

export interface SharedContributionSummary {
  husbandContrib: number;
  wifeContrib: number;
  totalContrib: number;
  husbandPct: number;
  wifePct: number;
}

/**
 * Tính đóng góp của 2 vợ chồng vào Ví chung (Tài khoản Timo) trong tháng.
 * Khi chưa có đóng góp (total = 0), trả về 0% / 0% thay vì giả lập 50% / 50%.
 */
export function computeSharedContributions(
  transactions: Transaction[],
  sharedFundName: string,
  selectedMonth: string
): SharedContributionSummary {
  const sumByRole = (who: MemberRole) =>
    transactions
      .filter(
        (t) =>
          isDateInPeriod(t.date, selectedMonth, 'month') &&
          t.who === who &&
          ((t.type === 'income' && t.wallet === sharedFundName) ||
            (t.type === 'transfer' && t.toWallet === sharedFundName))
      )
      .reduce((s, t) => s + Math.abs(Math.round(t.amount)), 0);

  const husbandContrib = sumByRole('Chồng');
  const wifeContrib = sumByRole('Vợ');
  const totalContrib = husbandContrib + wifeContrib;

  if (totalContrib <= 0) {
    return {
      husbandContrib: 0,
      wifeContrib: 0,
      totalContrib: 0,
      husbandPct: 0,
      wifePct: 0,
    };
  }

  const husbandPct = Math.round((husbandContrib / totalContrib) * 100);
  const wifePct = 100 - husbandPct;
  return {
    husbandContrib,
    wifeContrib,
    totalContrib,
    husbandPct,
    wifePct,
  };
}

export interface PendingReimbursements {
  husband: Transaction[];
  wife: Transaction[];
  sumHusband: number;
  sumWife: number;
}

/**
 * Danh sách & tổng tiền các khoản chi hộ chưa hoàn cho từng người.
 */
export function computePendingReimbursements(
  transactions: Transaction[]
): PendingReimbursements {
  const husband = transactions.filter(
    (t) => t.type === 'expense' && t.reimburse && !t.reimbursed && t.who === 'Chồng'
  );
  const wife = transactions.filter(
    (t) => t.type === 'expense' && t.reimburse && !t.reimbursed && t.who === 'Vợ'
  );
  return {
    husband,
    wife,
    sumHusband: husband.reduce((s, t) => s + Math.abs(Math.round(t.amount)), 0),
    sumWife: wife.reduce((s, t) => s + Math.abs(Math.round(t.amount)), 0),
  };
}

export interface HistorySummary {
  totalIn: number;
  totalOut: number;
  net: number;
}

/**
 * Tổng hợp Thu / Chi / Ròng cho danh sách giao dịch đang lọc trong Sổ ghi.
 * - Loại trừ `transfer` (không làm thay đổi tổng tài sản gia đình).
 * - Tính cả đầu tư rút/lời (+) vào Thu vào và đầu tư mua vào (-) vào Chi ra.
 */
export function computeHistorySummary(transactions: Transaction[]): HistorySummary {
  let totalIn = 0;
  let totalOut = 0;
  transactions.forEach((tx) => {
    if (tx.type === 'transfer') return;
    if (tx.type === 'income' || (tx.type === 'invest' && tx.investDirection === 'out')) {
      totalIn += Math.abs(Math.round(tx.amount));
    } else {
      totalOut += Math.abs(Math.round(tx.amount));
    }
  });
  return { totalIn, totalOut, net: totalIn - totalOut };
}
