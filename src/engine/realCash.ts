/**
 * Real-cash envelope math — single source of truth for the refactor.
 *
 * Money is integer cents everywhere. Formatting happens at the UI edge only.
 *
 * Spec rules implemented here:
 *  - Income remaining = max(0, planned - received). Never negative.
 *  - Over-plan = max(0, received - planned).
 *  - Available to Budget = starting cash + received income - assigned.
 *    Planned income NEVER enters this calculation.
 *  - Only actual cash on hand may be assigned.
 *
 * Assumption (spec truncated after rule 3.1): UpcomingBill carries
 * targetAmount in cents and an optional ISO YYYY-MM-DD dueDate.
 */

export interface CashAccount {
  id: string;
  name: string;
  startingBalance: number; // cents, default 0
}

export interface IncomeItem {
  id: string;
  name: string;
  planned: number; // cents, >= 0
  received: number; // cents, >= 0
  expectedDate?: string; // YYYY-MM-DD
}

export interface CategoryItem {
  id: string;
  name: string;
  assigned: number; // cents, >= 0
  spent: number; // cents, >= 0
  targetAmount?: number; // cents
  dueDate?: string; // YYYY-MM-DD
}

export interface UpcomingBill {
  id: string;
  name: string;
  targetAmount: number; // cents, >= 0
  dueDate?: string; // YYYY-MM-DD
  categoryId?: string;
}

export interface RealCashState {
  cashAccounts: CashAccount[];
  income: IncomeItem[];
  categories: CategoryItem[];
  upcomingBills?: UpcomingBill[];
}

export type IncomeStatus = 'empty' | 'partial' | 'met' | 'over_plan';

export interface IncomeMetrics {
  remaining: number;
  overPlanAmount: number;
  status: IncomeStatus;
}

export interface RealCashSummary {
  startingCash: number;
  receivedIncome: number;
  plannedIncome: number;
  remainingExpectedIncome: number;
  totalAssigned: number;
  totalSpent: number;
  availableToBudget: number;
  totalCashOnHand: number;
  totalUpcomingUnfunded: number;
  projectedEndOfCycleBalance: number;
  billsDueSoon: UpcomingBill[];
  categoryAvailable: Record<string, number>;
  unfundedByCategory: Record<string, number>;
}

const nonNegative = (n: number): number => (Number.isFinite(n) && n > 0 ? Math.round(n) : 0);

/** Per-source income math. Planned edits affect only the forecast line. */
export function computeIncomeMetrics(planned: number, received: number): IncomeMetrics {
  const p = nonNegative(planned);
  const r = nonNegative(received);
  const remaining = Math.max(0, p - r);
  const overPlanAmount = Math.max(0, r - p);

  let status: IncomeStatus = 'empty';
  if (p === 0 && r === 0) status = 'empty';
  else if (r > p) status = 'over_plan';
  else if (r === p) status = 'met';
  else status = 'partial';

  return { remaining, overPlanAmount, status };
}

/** Bills due from `asOf` (inclusive) through `days` ahead, sorted by due date. */
export function billsDueWithin(
  bills: UpcomingBill[],
  asOf: string,
  days: number,
): UpcomingBill[] {
  const end = new Date(`${asOf}T00:00:00Z`);
  end.setUTCDate(end.getUTCDate() + Math.max(0, Math.round(days)));
  const cutoff = end.toISOString().slice(0, 10);
  return bills
    .filter((b) => !!b.dueDate && b.dueDate >= asOf && b.dueDate <= cutoff)
    .slice()
    .sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? ''));
}

/**
 * The core real-cash selector. This is the ONLY place Available to Budget is
 * derived. Planned income is deliberately excluded.
 */
export function computeRealCash(
  state: RealCashState,
  asOf: string = new Date().toISOString().slice(0, 10),
  lookaheadDays = 14,
): RealCashSummary {
  const startingCash = (state.cashAccounts ?? []).reduce(
    (sum, a) => sum + nonNegative(a.startingBalance),
    0,
  );
  const receivedIncome = (state.income ?? []).reduce(
    (sum, i) => sum + nonNegative(i.received),
    0,
  );
  const plannedIncome = (state.income ?? []).reduce(
    (sum, i) => sum + nonNegative(i.planned),
    0,
  );
  const remainingExpectedIncome = (state.income ?? []).reduce(
    (sum, i) => sum + computeIncomeMetrics(i.planned, i.received).remaining,
    0,
  );
  const totalAssigned = (state.categories ?? []).reduce(
    (sum, c) => sum + nonNegative(c.assigned),
    0,
  );
  const totalSpent = (state.categories ?? []).reduce(
    (sum, c) => sum + nonNegative(c.spent),
    0,
  );
  const bills = state.upcomingBills ?? [];
  const categoryAvailable: Record<string, number> = {};
  const unfundedByCategory: Record<string, number> = {};
  for (const c of state.categories ?? []) {
    categoryAvailable[c.id] = nonNegative(c.assigned) - nonNegative(c.spent);
    unfundedByCategory[c.id] = Math.max(
      0,
      nonNegative(c.targetAmount ?? 0) - nonNegative(c.assigned),
    );
  }
  const totalUpcomingUnfunded = Object.values(unfundedByCategory).reduce(
    (sum, n) => sum + n,
    0,
  );
  const availableToBudget = startingCash + receivedIncome - totalAssigned;
  const totalCashOnHand = startingCash + receivedIncome - totalSpent;

  return {
    startingCash,
    receivedIncome,
    plannedIncome,
    remainingExpectedIncome,
    totalAssigned,
    totalSpent,
    // Planned income and targetAmount are intentionally absent from both lines.
    availableToBudget,
    totalCashOnHand,
    totalUpcomingUnfunded,
    projectedEndOfCycleBalance:
      totalCashOnHand + remainingExpectedIncome - totalUpcomingUnfunded,
    billsDueSoon: billsDueWithin(bills, asOf, lookaheadDays),
    categoryAvailable,
    unfundedByCategory,
  };
}

/** Assignment gate: real cash only. */
export function canAssign(state: RealCashState, amountCents: number): boolean {
  const available = computeRealCash(state).availableToBudget;
  return Number.isFinite(amountCents) && amountCents > 0 && amountCents <= available;
}

export interface IncomeGroupSummary {
  totalPlannedCents: number;
  totalReceivedCents: number;
  totalRemainingCents: number;
  itemProgressBps: Record<string, number>;
}

/**
 * Pure summary for IncomeCard rows with basis-point progress clamped to 0..10000.
 */
export function computeIncomeGroupSummary(items: readonly IncomeItem[]): IncomeGroupSummary {
  let totalPlannedCents = 0;
  let totalReceivedCents = 0;
  let totalRemainingCents = 0;
  const itemProgressBps: Record<string, number> = {};

  for (const item of items) {
    const planned = nonNegative(item.planned);
    const received = nonNegative(item.received);
    const metrics = computeIncomeMetrics(planned, received);
    totalPlannedCents += planned;
    totalReceivedCents += received;
    totalRemainingCents += metrics.remaining;

    let rawBps = 0;
    if (planned > 0) {
      rawBps = Math.round((received * 10000) / planned);
    } else if (received > 0) {
      rawBps = 10000;
    }
    itemProgressBps[item.id] = Math.max(0, Math.min(10000, rawBps));
  }

  return {
    totalPlannedCents,
    totalReceivedCents,
    totalRemainingCents,
    itemProgressBps,
  };
}
