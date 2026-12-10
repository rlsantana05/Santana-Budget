import { z } from 'zod';
import { IsoDateSchema, ScheduleFrequencySchema } from './sduiContract.ts';
import { addMonths } from '../utils/format.ts';
import type {
  Account,
  BudgetState,
  Category,
  CategoryGroup,
  MonthlyAssignments,
  ScheduleFrequency,
  ScheduledTransaction,
  Transaction,
} from '../types/budget.ts';

export interface QuickStartFixedBillInput {
  name: string;
  amountCents: number; // integer > 0
  dueDay: number; // integer 1..31
}

export interface QuickStartInput {
  budgetName?: string;
  checkingCents: number; // integer >= 0
  savingsCents: number; // integer >= 0
  paycheckAmountCents: number; // integer >= 0
  paycheckFrequency: ScheduleFrequency;
  nextPaydayISO: string; // YYYY-MM-DD
  fixedBills: QuickStartFixedBillInput[];
  asOfDate: string; // YYYY-MM-DD
}

export const QuickStartFixedBillInputSchema = z.object({
  name: z.string().trim().min(1).max(80),
  amountCents: z.number().int().positive(),
  dueDay: z.number().int().min(1).max(31),
});

export const QuickStartInputSchema = z.object({
  budgetName: z.string().trim().min(1).max(80)
    .optional(),
  checkingCents: z.number().int().nonnegative(),
  savingsCents: z.number().int().nonnegative(),
  paycheckAmountCents: z.number().int().nonnegative(),
  paycheckFrequency: ScheduleFrequencySchema,
  nextPaydayISO: IsoDateSchema,
  fixedBills: z.array(QuickStartFixedBillInputSchema).max(24),
  asOfDate: IsoDateSchema,
});

export interface QuickStartDraftSummary {
  totalCashCents: number;
  totalFixedBillsCents: number;
  remainingAfterBillsCents: number;
}

/**
 * Clamp a monthly dueDay (1..31) to the valid last UTC day of `monthKey` (YYYY-MM).
 */
export function clampDueDayToIsoDate(monthKey: string, dueDay: number): string {
  const [yearStr, monthStr] = monthKey.split('-');
  const year = Number.parseInt(yearStr, 10);
  const monthIndex = Number.parseInt(monthStr, 10) - 1;
  const lastDayOfMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const clampedDay = Math.max(1, Math.min(lastDayOfMonth, Math.trunc(dueDay)));
  return `${yearStr}-${monthStr}-${String(clampedDay).padStart(2, '0')}`;
}

/**
 * Pure summary of Quick-Start drawer cash & fixed bill totals in integer cents.
 */
export function summarizeQuickStartDraft(input: {
  checkingCents: number;
  savingsCents: number;
  fixedBills: readonly { amountCents: number }[];
}): QuickStartDraftSummary {
  const checking = Number.isFinite(input.checkingCents)
    ? Math.max(0, Math.round(input.checkingCents))
    : 0;
  const savings = Number.isFinite(input.savingsCents)
    ? Math.max(0, Math.round(input.savingsCents))
    : 0;
  const totalCashCents = checking + savings;
  const totalFixedBillsCents = input.fixedBills.reduce(
    (sum, bill) => sum + (Number.isFinite(bill.amountCents) && bill.amountCents > 0
      ? Math.round(bill.amountCents)
      : 0),
    0,
  );
  return {
    totalCashCents,
    totalFixedBillsCents,
    remainingAfterBillsCents: totalCashCents - totalFixedBillsCents,
  };
}

/**
 * Deterministic Quick-Start seeding engine.
 * Maps starting cash, paycheck schedule, and fixed bills into a clean live BudgetState
 * with sum(assignments[asOfMonth]) === checkingCents + savingsCents and readyToAssign === 0.
 */
export function buildQuickStartBudgetState(rawInput: QuickStartInput): BudgetState {
  const input = QuickStartInputSchema.parse(rawInput);
  const asOfMonth = input.asOfDate.slice(0, 7);
  const createdAt = `${input.asOfDate}T00:00:00.000Z`;
  const budgetName = input.budgetName?.trim() || 'My Household Budget';
  const safetyCushion = input.checkingCents > 0
    ? Math.min(25000, Math.round(input.checkingCents / 10))
    : 25000;

  const accounts: Account[] = [
    {
      id: 'acc_checking',
      name: 'Primary Checking',
      type: 'checking',
      closed: false,
      includeInBudget: true,
      safetyCushion,
      createdAt,
    },
  ];
  if (input.savingsCents > 0) {
    accounts.push({
      id: 'acc_savings',
      name: 'Savings',
      type: 'savings',
      closed: false,
      includeInBudget: true,
      createdAt,
    });
  }

  const categoryGroups: CategoryGroup[] = [
    {
      id: 'grp_income',
      name: 'Income',
      sortOrder: 0,
      isIncomeGroup: true,
    },
    { id: 'grp_bills', name: 'Bills & Fixed', sortOrder: 1 },
    { id: 'grp_needs', name: 'Everyday Needs', sortOrder: 2 },
    { id: 'grp_wants', name: 'Lifestyle & Wants', sortOrder: 3 },
    { id: 'grp_savings', name: 'Savings & Goals', sortOrder: 4 },
  ];

  const savingsTargetCents = Math.max(
    20000,
    Math.round(((input.paycheckAmountCents || input.checkingCents) * 1000) / 10000),
  );

  const billCategories: Category[] = input.fixedBills.map((bill, idx) => ({
    id: `cat_bill_${idx + 1}`,
    groupId: 'grp_bills',
    name: bill.name,
    sortOrder: idx,
    tier: 'bill',
    dueDay: bill.dueDay,
    target: { type: 'monthly_spending', amount: bill.amountCents },
  }));

  const categories: Category[] = [
    {
      id: 'cat_paycheck',
      groupId: 'grp_income',
      name: 'Paycheck',
      sortOrder: 0,
    },
    ...billCategories,
    {
      id: 'cat_groceries',
      groupId: 'grp_needs',
      name: 'Groceries',
      sortOrder: 0,
      tier: 'flex',
      target: { type: 'monthly_spending', amount: 50000 },
    },
    {
      id: 'cat_transport',
      groupId: 'grp_needs',
      name: 'Transit & Fuel',
      sortOrder: 1,
      tier: 'flex',
      target: { type: 'monthly_spending', amount: 15000 },
    },
    {
      id: 'cat_dining',
      groupId: 'grp_wants',
      name: 'Dining & Coffee',
      sortOrder: 0,
      tier: 'flex',
      target: { type: 'monthly_spending', amount: 25000 },
    },
    {
      id: 'cat_flex',
      groupId: 'grp_wants',
      name: 'Discretionary',
      sortOrder: 1,
      tier: 'flex',
      target: { type: 'monthly_spending', amount: 15000 },
    },
    {
      id: 'cat_emergency',
      groupId: 'grp_savings',
      name: 'Emergency Reserve',
      sortOrder: 0,
      tier: 'goal',
      target: { type: 'monthly_savings', amount: savingsTargetCents },
    },
  ];

  const transactions: Transaction[] = [];
  if (input.checkingCents > 0) {
    transactions.push({
      id: 'tx_open_checking',
      accountId: 'acc_checking',
      date: input.asOfDate,
      payee: 'Starting Balance',
      categoryId: null,
      memo: 'Quick-Start opening checking balance',
      amount: input.checkingCents,
      cleared: 'reconciled',
      reviewed: true,
    });
  }
  if (input.savingsCents > 0) {
    transactions.push({
      id: 'tx_open_savings',
      accountId: 'acc_savings',
      date: input.asOfDate,
      payee: 'Starting Balance',
      categoryId: null,
      memo: 'Quick-Start opening savings balance',
      amount: input.savingsCents,
      cleared: 'reconciled',
      reviewed: true,
    });
  }

  const scheduledTransactions: ScheduledTransaction[] = [];
  if (input.paycheckAmountCents > 0) {
    scheduledTransactions.push({
      id: 'sched_paycheck',
      accountId: 'acc_checking',
      payee: 'Paycheck',
      categoryId: 'cat_paycheck',
      memo: 'Scheduled net paycheck',
      amount: input.paycheckAmountCents,
      frequency: input.paycheckFrequency,
      nextDate: input.nextPaydayISO,
      autoPost: false,
      paused: false,
    });
  }

  const nextMonth = addMonths(asOfMonth, 1);
  input.fixedBills.forEach((bill, idx) => {
    const candidateDate = clampDueDayToIsoDate(asOfMonth, bill.dueDay);
    const nextDate = candidateDate < input.asOfDate
      ? clampDueDayToIsoDate(nextMonth, bill.dueDay)
      : candidateDate;
    scheduledTransactions.push({
      id: `sched_bill_${idx + 1}`,
      accountId: 'acc_checking',
      payee: bill.name,
      categoryId: `cat_bill_${idx + 1}`,
      memo: 'Recurring fixed bill',
      amount: -bill.amountCents,
      frequency: 'monthly',
      nextDate,
      autoPost: false,
      paused: false,
    });
  });

  const monthAssignments: Record<string, number> = {};
  let remainingChecking = input.checkingCents;

  // Pass 1: Bills first
  input.fixedBills.forEach((bill, idx) => {
    const catId = `cat_bill_${idx + 1}`;
    const give = Math.min(bill.amountCents, remainingChecking);
    if (give > 0) {
      monthAssignments[catId] = give;
      remainingChecking -= give;
    }
  });

  // Pass 2: Needs (3500 + 1000) / Savings (2000) / Discretionary (2000 + 1500) split
  if (remainingChecking > 0) {
    const groceries = Math.floor((remainingChecking * 3500) / 10000);
    const transport = Math.floor((remainingChecking * 1000) / 10000);
    const emergency = Math.floor((remainingChecking * 2000) / 10000);
    const dining = Math.floor((remainingChecking * 2000) / 10000);
    const flex = Math.floor((remainingChecking * 1500) / 10000);
    const allocatedPass2 = groceries + transport + emergency + dining + flex;
    const remainder = remainingChecking - allocatedPass2;

    monthAssignments.cat_groceries = groceries + remainder;
    monthAssignments.cat_transport = transport;
    monthAssignments.cat_emergency = emergency;
    monthAssignments.cat_dining = dining;
    monthAssignments.cat_flex = flex;
  }

  // Savings account reserve is additive to Pass 2 checking allocation
  if (input.savingsCents > 0) {
    monthAssignments.cat_emergency = (monthAssignments.cat_emergency ?? 0) + input.savingsCents;
  }

  const assignments: MonthlyAssignments = Object.keys(monthAssignments).length > 0
    ? { [asOfMonth]: monthAssignments }
    : {};

  return {
    schemaVersion: 1,
    budgetName,
    isSampleData: false,
    accounts,
    categoryGroups,
    categories,
    assignments,
    transactions,
    scheduledTransactions,
  };
}

/**
 * Clean sample-to-CSV replacement state.
 * Isolates imported CSV transactions onto a single live Primary Checking account
 * with standard category groups and zero demo seed leakage.
 */
export function buildCsvLiveBudgetState(
  importedTxs: readonly Omit<Transaction, 'id'>[],
  asOfDate: string,
  budgetName = 'My Household Budget',
): BudgetState {
  const safeAsOfDate = IsoDateSchema.parse(asOfDate);
  const createdAt = `${safeAsOfDate}T00:00:00.000Z`;

  const accounts: Account[] = [
    {
      id: 'acc_checking',
      name: 'Primary Checking',
      type: 'checking',
      closed: false,
      includeInBudget: true,
      safetyCushion: 25000,
      createdAt,
    },
  ];

  const categoryGroups: CategoryGroup[] = [
    {
      id: 'grp_income',
      name: 'Income',
      sortOrder: 0,
      isIncomeGroup: true,
    },
    { id: 'grp_bills', name: 'Bills', sortOrder: 1 },
    { id: 'grp_needs', name: 'Needs', sortOrder: 2 },
    { id: 'grp_wants', name: 'Wants', sortOrder: 3 },
    { id: 'grp_savings', name: 'Savings', sortOrder: 4 },
  ];

  const categories: Category[] = [
    {
      id: 'cat_paycheck',
      groupId: 'grp_income',
      name: 'Paycheck',
      sortOrder: 0,
    },
    {
      id: 'cat_rent',
      groupId: 'grp_bills',
      name: 'Rent / Mortgage',
      sortOrder: 0,
      tier: 'bill',
    },
    {
      id: 'cat_utilities',
      groupId: 'grp_bills',
      name: 'Utilities',
      sortOrder: 1,
      tier: 'bill',
    },
    {
      id: 'cat_groceries',
      groupId: 'grp_needs',
      name: 'Groceries',
      sortOrder: 0,
      tier: 'flex',
    },
    {
      id: 'cat_transport',
      groupId: 'grp_needs',
      name: 'Transit & Fuel',
      sortOrder: 1,
      tier: 'flex',
    },
    {
      id: 'cat_dining',
      groupId: 'grp_wants',
      name: 'Dining Out',
      sortOrder: 0,
      tier: 'flex',
    },
    {
      id: 'cat_flex',
      groupId: 'grp_wants',
      name: 'Discretionary',
      sortOrder: 1,
      tier: 'flex',
    },
    {
      id: 'cat_emergency',
      groupId: 'grp_savings',
      name: 'Emergency Reserve',
      sortOrder: 0,
      tier: 'goal',
    },
  ];

  const validCategoryIds = new Set(categories.map((c) => c.id));
  const transactions: Transaction[] = importedTxs.map((tx, idx) => ({
    id: `tx_csv_${idx + 1}`,
    accountId: 'acc_checking',
    date: tx.date,
    payee: tx.payee,
    categoryId: tx.categoryId && validCategoryIds.has(tx.categoryId) ? tx.categoryId : null,
    memo: tx.memo ?? '',
    amount: Math.round(tx.amount),
    cleared: tx.cleared,
    reviewed: tx.reviewed ?? false,
    ...(tx.splits && tx.splits.length > 0
      ? {
        splits: tx.splits.map((s) => ({
          ...s,
          categoryId: s.categoryId && validCategoryIds.has(s.categoryId) ? s.categoryId : null,
        })),
      }
      : {}),
    ...(tx.idempotencyKey !== undefined ? { idempotencyKey: tx.idempotencyKey } : {}),
    ...(tx.occurredAt !== undefined ? { occurredAt: tx.occurredAt } : {}),
    ...(tx.linkedBillId !== undefined ? { linkedBillId: tx.linkedBillId } : {}),
    ...(tx.cashSweptCents !== undefined ? { cashSweptCents: tx.cashSweptCents } : {}),
  }));

  return {
    schemaVersion: 1,
    budgetName: budgetName.trim() || 'My Household Budget',
    isSampleData: false,
    accounts,
    categoryGroups,
    categories,
    assignments: {},
    transactions,
    scheduledTransactions: [],
  };
}
