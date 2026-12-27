export type MemberRole = 'Chồng' | 'Vợ';

export type TxType = 'expense' | 'income' | 'invest' | 'transfer';

export type CategoryGroup = 'income' | 'expense' | 'invest';

export type InvestDirection = 'in' | 'out';

export type PeriodMode = 'month' | 'quarter' | 'year';

export type ScopeMode = 'all' | 'shared' | 'mine';

export type ColorKey = 'emerald' | 'rose' | 'sky' | 'amber' | 'indigo' | 'teal';

export type FundOwner = 'shared' | 'husband' | 'wife';

export type AppTab = 'overview' | 'history' | 'plan' | 'family' | 'categories';

export interface CategoryItem {
  id: string;
  name: string;
  scope: 'Chung' | 'Riêng';
  color: ColorKey;
  budget?: number;
  active: boolean;
}

export interface FundItem {
  id: string;
  name: string;
  owner: FundOwner;
  balance: number;
  openingBalance?: number;
}

export interface Transaction {
  id: string;
  type: TxType;
  investDirection?: InvestDirection;
  title: string;
  category: string;
  /** Signed display amount: + for income / invest out, - for expense / invest in, + for transfer */
  amount: number;
  who: MemberRole;
  wallet: string;
  toWallet?: string;
  /** YYYY-MM-DD */
  date: string;
  reimburse: boolean;
  reimbursed?: boolean;
  refCode?: string;
  txTime?: string;
  updatedAt?: number;
}

export interface SavingGoal {
  id: string;
  name: string;
  icon: string;
  current: number;
  target: number;
  color: ColorKey;
}

export interface FinanceData {
  familyName: string;
  currentUser: MemberRole;
  isDemoData?: boolean;
  funds: FundItem[];
  categories: Record<CategoryGroup, CategoryItem[]>;
  transactions: Transaction[];
  goals: SavingGoal[];
}

export interface TransactionPayload {
  type: TxType;
  investDirection?: InvestDirection;
  title: string;
  category: string;
  amount: number; // positive raw amount
  who: MemberRole;
  wallet: string;
  toWallet?: string;
  date: string;
  reimburse: boolean;
}
