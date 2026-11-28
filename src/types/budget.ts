export type AccountType = 'checking' | 'savings' | 'cash' | 'credit';

export interface Account {
  id: string;
  name: string;
  type: AccountType;
  closed: boolean;
  includeInBudget?: boolean;
  linkedPaymentCategoryId?: string;
  lastReconciledAt?: string;
  createdAt: string;
}

export type TargetType = 'monthly_spending' | 'monthly_savings' | 'balance_by_date';

export interface CategoryTarget {
  type: TargetType;
  amount: number; // integer cents
  targetMonth?: string; // YYYY-MM (for balance_by_date)
}

export interface CategoryGroup {
  id: string;
  name: string;
  sortOrder: number;
  isIncomeGroup?: boolean;
  isCreditCardGroup?: boolean;
  collapsed?: boolean;
}

export interface Category {
  id: string;
  groupId: string;
  name: string;
  sortOrder: number;
  isCreditCardPayment?: boolean;
  linkedAccountId?: string;
  target?: CategoryTarget;
  note?: string;
}

export type ClearedStatus = 'uncleared' | 'cleared' | 'reconciled';

export interface TransactionSplit {
  id: string;
  categoryId: string | null; // null = Ready to Assign
  memo: string;
  amount: number; // integer cents
}

export interface Transaction {
  id: string;
  accountId: string;
  date: string; // YYYY-MM-DD
  payee: string;
  categoryId: string | null;
  memo: string;
  amount: number; // integer cents (negative = outflow, positive = inflow)
  cleared: ClearedStatus;
  transferAccountId?: string;
  transferTransactionId?: string;
  splits?: TransactionSplit[];
}

export type MonthlyAssignments = Record<string, Record<string, number>>;

export interface BudgetState {
  schemaVersion: number;
  budgetName: string;
  accounts: Account[];
  categoryGroups: CategoryGroup[];
  categories: Category[];
  assignments: MonthlyAssignments;
  transactions: Transaction[];
}

export type ThemeMode = 'system' | 'light' | 'dark';
export type ActiveView = 'budget' | 'reports' | 'account';
export type BudgetFilter = 'all' | 'underfunded' | 'overspent' | 'available';

export interface CategoryMonthComputed {
  categoryId: string;
  month: string;
  carryover: number;
  assigned: number;
  activity: number;
  cashActivity: number;
  creditActivity: number;
  available: number;
  cashOverspending: number; // negative or 0
  creditOverspending: number; // negative or 0
  overspendingType: 'none' | 'cash' | 'credit';
  targetUnderfunded: number; // >= 0
  targetProgress: number; // 0 to 1
  targetStatus: 'none' | 'funded' | 'underfunded' | 'overspent';
  targetMonthlyNeeded: number;
  // For credit card payment categories:
  creditCardBalance?: number; // current card balance (usually negative)
  creditCardFundedSpending?: number;
  creditCardPayments?: number;
}

export interface MonthComputed {
  month: string;
  inflowsToRta: number;
  totalAssigned: number;
  prevCashOverspending: number;
  readyToAssign: number;
  totalActivity: number;
  totalAvailable: number;
  totalUnderfunded: number;
  totalOverspentCash: number;
  totalOverspentCredit: number;
  categories: Record<string, CategoryMonthComputed>;
}

export interface AccountBalances {
  accountId: string;
  clearedBalance: number;
  unclearedBalance: number;
  workingBalance: number;
}

export interface ToastItem {
  id: string;
  message: string;
  detail?: string;
  undo?: () => void;
}
