import type { RealCashState } from '../engine/realCash.ts';
import type { PaycheckPlanMonth, PlannedBudgetItem } from '../engine/paycheckPlanEngine.ts';
import type { HouseholdMemory } from '../engine/insightsEngine.ts';

export type { HouseholdMemory, PaycheckPlanMonth, PlannedBudgetItem };

export type AccountType = 'checking' | 'savings' | 'cash' | 'credit';

export type CategoryTier = 'bill' | 'goal' | 'flex';
export type ScheduleFrequency = 'weekly' | 'biweekly' | 'semimonthly' | 'monthly' | 'yearly' | 'once';

export interface ScheduledTransaction {
  id: string;
  accountId: string;
  payee: string;
  categoryId: string | null;
  memo: string;
  amount: number; // integer cents: negative = expense/bill, positive = paycheck/inflow
  frequency: ScheduleFrequency;
  nextDate: string; // YYYY-MM-DD
  autoPost?: boolean;
  paused?: boolean;
  transferAccountId?: string;
}

export interface CardPaydownTarget {
  monthlyAmount: number; // integer cents
  apr?: number; // annual percentage rate e.g. 22.99
}

export interface Account {
  id: string;
  name: string;
  type: AccountType;
  closed: boolean;
  includeInBudget?: boolean;
  safetyCushion?: number; // integer cents
  cardPaydownTarget?: CardPaydownTarget;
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
  tier?: CategoryTier;
  dueDay?: number;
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
  reviewed?: boolean;
  transferAccountId?: string;
  transferTransactionId?: string;
  splits?: TransactionSplit[];
  idempotencyKey?: string | null;
  occurredAt?: string | null;
  linkedBillId?: string | null;
  cashSweptCents?: number;
}

export type MonthlyAssignments = Record<string, Record<string, number>>;

export interface BudgetState {
  schemaVersion: number;
  budgetName: string;
  isSampleData?: boolean;
  accounts: Account[];
  categoryGroups: CategoryGroup[];
  categories: Category[];
  assignments: MonthlyAssignments;
  transactions: Transaction[];
  scheduledTransactions?: ScheduledTransaction[];
  /** Real-cash envelope model. Optional for backward compatibility. */
  realCash?: RealCashState;
  /** Paycheck planning per-month cash-calendar maps. */
  paycheckPlans?: Record<string, PaycheckPlanMonth>;
  /** Household CFO learned preferences and dismissed proposals. */
  householdMemory?: HouseholdMemory;
}

export type ThemeMode = 'system' | 'light' | 'dark';
export type ActiveView = 'workspace' | 'budget' | 'reports' | 'account' | 'cash' | 'bot';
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
  assignedInFuture: number;
  futureOverassigned: number;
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
