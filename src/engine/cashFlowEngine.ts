import type {
  Account,
  BudgetState,
  MonthComputed,
  ScheduleFrequency,
  ScheduledTransaction,
} from '../types/budget.ts';
import {
  computeAccountBalances,
  computeCreditCardHealth,
  inferCategoryTier,
} from './budgetEngine.ts';

export interface ScheduledOccurrence {
  scheduleId: string;
  date: string; // YYYY-MM-DD
  payee: string;
  accountId: string;
  categoryId: string | null;
  memo: string;
  amount: number; // integer cents: negative = bill/outflow, positive = payday/inflow
  frequency: ScheduleFrequency;
  autoPost: boolean;
  transferAccountId?: string;
}

export interface CashFlowEvent extends ScheduledOccurrence {
  runningBalance: number;
  isOverdraft: boolean;
  isBelowCushion: boolean;
}

export interface NextPaydaySummary {
  date: string;
  totalAmount: number;
  count: number;
  items: ScheduledOccurrence[];
}

export interface AccountCashFlowProjection {
  accountId: string;
  startingBalance: number;
  safetyCushion: number;
  lowestBalance: number;
  lowestBalanceDate: string | null;
  firstOverdraftDate: string | null;
  firstLowCushionDate: string | null;
  suggestedTransferCents: number;
  events: CashFlowEvent[];
  nextPaycheck: ScheduledOccurrence | null;
  nextPaydaySummary: NextPaydaySummary | null;
  billsBeforeNextPaycheck: ScheduledOccurrence[];
  totalBillsBeforePaycheck: number;
  unfundedBillsBeforePaycheck: number;
}

export interface FlexPacingMetrics {
  totalBudget: number;
  spent: number;
  remaining: number;
  timeProgress: number;
  spendProgress: number;
  daysLeft: number;
  dailySafeRate: number;
  paceStatus: 'on_pace' | 'fast' | 'over';
}

export function addDaysISO(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

function addMonthsClampedUTC(isoDate: string, deltaMonths: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const targetMonthStart = new Date(Date.UTC(y, m - 1 + deltaMonths, 1));
  const ty = targetMonthStart.getUTCFullYear();
  const tm = targetMonthStart.getUTCMonth();
  const lastDay = new Date(Date.UTC(ty, tm + 1, 0)).getUTCDate();
  const clampedDay = Math.min(d, lastDay);
  return new Date(Date.UTC(ty, tm, clampedDay)).toISOString().slice(0, 10);
}

export function advanceScheduleDate(isoDate: string, frequency: ScheduleFrequency): string | null {
  if (frequency === 'once') return null;
  if (frequency === 'weekly') return addDaysISO(isoDate, 7);
  if (frequency === 'biweekly') return addDaysISO(isoDate, 14);
  if (frequency === 'semimonthly') {
    const [y, m, d] = isoDate.split('-').map(Number);
    if (d < 15) {
      return new Date(Date.UTC(y, m - 1, 15)).toISOString().slice(0, 10);
    }
    return new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
  }
  if (frequency === 'monthly') return addMonthsClampedUTC(isoDate, 1);
  return addMonthsClampedUTC(isoDate, 12);
}

export function getPrimaryCheckingAccount(accounts: Account[]): Account | null {
  const active = accounts.filter((a) => !a.closed);
  return (
    active.find((a) => a.type === 'checking' && a.includeInBudget !== false)
    ?? active.find((a) => a.includeInBudget !== false && a.type !== 'credit')
    ?? active.find((a) => a.type !== 'credit')
    ?? active[0]
    ?? null
  );
}

export function getDefaultSafetyCushion(account: Account | undefined | null): number {
  if (!account) return 0;
  if (account.safetyCushion !== undefined) return Math.max(0, account.safetyCushion);
  return account.type === 'checking' ? 25000 : 0;
}

export function expandOccurrences(
  schedules: ScheduledTransaction[],
  fromISO: string,
  toISO: string,
  accountFilterId?: string,
  accountNameMap?: Map<string, string>,
): ScheduledOccurrence[] {
  const occurrences: ScheduledOccurrence[] = [];

  for (const s of schedules) {
    if (s.paused || !s.nextDate) continue;

    let cursor: string | null = s.nextDate;
    let guard = 0;

    while (cursor && cursor <= toISO && guard < 120) {
      if (cursor >= fromISO) {
        if (!accountFilterId || s.accountId === accountFilterId) {
          const destName = s.transferAccountId && accountNameMap
            ? accountNameMap.get(s.transferAccountId)
            : undefined;
          occurrences.push({
            scheduleId: s.id,
            date: cursor,
            payee: s.transferAccountId ? `Transfer : ${destName ?? 'Account'}` : s.payee,
            accountId: s.accountId,
            categoryId: s.transferAccountId ? null : s.categoryId,
            memo: s.memo,
            amount: s.amount,
            frequency: s.frequency,
            autoPost: Boolean(s.autoPost),
            transferAccountId: s.transferAccountId,
          });
        }

        if (s.transferAccountId && (!accountFilterId || s.transferAccountId === accountFilterId)) {
          const srcName = accountNameMap ? accountNameMap.get(s.accountId) : undefined;
          occurrences.push({
            scheduleId: s.id,
            date: cursor,
            payee: `Transfer : ${srcName ?? 'Account'}`,
            accountId: s.transferAccountId,
            categoryId: null,
            memo: s.memo,
            amount: -s.amount,
            frequency: s.frequency,
            autoPost: Boolean(s.autoPost),
            transferAccountId: s.accountId,
          });
        }
      }

      cursor = advanceScheduleDate(cursor, s.frequency);
      guard += 1;
    }
  }

  return occurrences.sort((a, b) => {
    const byDate = a.date.localeCompare(b.date);
    if (byDate !== 0) return byDate;
    if (a.amount > 0 && b.amount <= 0) return -1;
    if (b.amount > 0 && a.amount <= 0) return 1;
    return a.scheduleId.localeCompare(b.scheduleId);
  });
}

export function getPendingDueSchedules(
  schedules: ScheduledTransaction[],
  asOfISO: string,
): ScheduledTransaction[] {
  return schedules
    .filter((s) => !s.paused && Boolean(s.nextDate) && s.nextDate <= asOfISO)
    .slice()
    .sort((a, b) => a.nextDate.localeCompare(b.nextDate));
}

export function computeAccountCashFlow(
  state: BudgetState,
  accountId: string,
  asOfISO: string,
  horizonDays = 30,
  currentMonthData?: MonthComputed,
): AccountCashFlowProjection {
  const accountMap = new Map(state.accounts.map((a) => [a.id, a]));
  const accountNameMap = new Map(state.accounts.map((a) => [a.id, a.name]));
  const account = accountMap.get(accountId);
  const balances = computeAccountBalances(state);
  const startingBalance = balances[accountId]?.workingBalance ?? 0;
  const safetyCushion = getDefaultSafetyCushion(account);

  const schedules = state.scheduledTransactions ?? [];
  const toISO = addDaysISO(asOfISO, Math.max(1, horizonDays));
  const accountOccurrences = expandOccurrences(schedules, asOfISO, toISO, accountId, accountNameMap);

  let runningBalance = startingBalance;
  let lowestBalance = startingBalance;
  let lowestBalanceDate: string | null = startingBalance < safetyCushion ? asOfISO : null;
  let firstOverdraftDate: string | null = startingBalance < 0 ? asOfISO : null;
  let firstLowCushionDate: string | null = startingBalance < safetyCushion ? asOfISO : null;

  const events: CashFlowEvent[] = accountOccurrences.map((occ) => {
    runningBalance += occ.amount;
    const isOverdraft = runningBalance < 0;
    const isBelowCushion = runningBalance < safetyCushion;

    if (runningBalance < lowestBalance) {
      lowestBalance = runningBalance;
      lowestBalanceDate = occ.date;
    }
    if (isOverdraft && !firstOverdraftDate) {
      firstOverdraftDate = occ.date;
    }
    if (isBelowCushion && !firstLowCushionDate) {
      firstLowCushionDate = occ.date;
    }

    return {
      ...occ,
      runningBalance,
      isOverdraft,
      isBelowCushion,
    };
  });

  const budgetCashAccountIds = new Set(
    state.accounts
      .filter((a) => !a.closed && a.includeInBudget !== false && a.type !== 'credit')
      .map((a) => a.id),
  );

  const allBudgetOccurrences = expandOccurrences(schedules, asOfISO, toISO, undefined, accountNameMap);
  const accountDeposits = accountOccurrences.filter((o) => o.amount > 0 && !o.transferAccountId);
  const fallbackBudgetDeposits = allBudgetOccurrences.filter(
    (o) => o.amount > 0 && !o.transferAccountId && budgetCashAccountIds.has(o.accountId),
  );
  const depositPool = accountDeposits.length > 0 ? accountDeposits : fallbackBudgetDeposits;
  const nextPaycheck = depositPool[0] ?? null;
  const nextPaydayItems = nextPaycheck
    ? depositPool.filter((o) => o.date === nextPaycheck.date)
    : [];
  const nextPaydaySummary: NextPaydaySummary | null = nextPaycheck
    ? {
      date: nextPaycheck.date,
      totalAmount: nextPaydayItems.reduce((sum, o) => sum + o.amount, 0),
      count: nextPaydayItems.length,
      items: nextPaydayItems,
    }
    : null;

  const cutoffDate = nextPaycheck ? nextPaycheck.date : addDaysISO(asOfISO, 14);
  const billsBeforeNextPaycheck = accountOccurrences.filter(
    (o) => o.amount < 0 && o.date <= cutoffDate && (!nextPaycheck || o.date < nextPaycheck.date),
  );

  const totalBillsBeforePaycheck = billsBeforeNextPaycheck.reduce(
    (sum, o) => sum + Math.abs(o.amount),
    0,
  );

  let unfundedBillsBeforePaycheck = 0;
  const remainingCatAvail = new Map<string, number>();

  for (const bill of billsBeforeNextPaycheck) {
    const absAmt = Math.abs(bill.amount);
    if (!bill.categoryId) {
      unfundedBillsBeforePaycheck += absAmt;
      continue;
    }
    if (!remainingCatAvail.has(bill.categoryId)) {
      const avail = Math.max(0, currentMonthData?.categories[bill.categoryId]?.available ?? 0);
      remainingCatAvail.set(bill.categoryId, avail);
    }
    const avail = remainingCatAvail.get(bill.categoryId) ?? 0;
    const covered = Math.min(avail, absAmt);
    remainingCatAvail.set(bill.categoryId, avail - covered);
    unfundedBillsBeforePaycheck += absAmt - covered;
  }

  return {
    accountId,
    startingBalance,
    safetyCushion,
    lowestBalance,
    lowestBalanceDate,
    firstOverdraftDate,
    firstLowCushionDate,
    suggestedTransferCents: Math.max(0, safetyCushion - lowestBalance),
    events,
    nextPaycheck,
    nextPaydaySummary,
    billsBeforeNextPaycheck,
    totalBillsBeforePaycheck,
    unfundedBillsBeforePaycheck,
  };
}

export function computeFlexPacing(
  carryover: number,
  assigned: number,
  activity: number,
  monthKey: string,
  todayISO: string,
): FlexPacingMetrics | null {
  if (monthKey !== todayISO.slice(0, 7)) return null;

  const [y, m] = monthKey.split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const currentDay = Number(todayISO.slice(8, 10));
  const clampedDay = Math.min(daysInMonth, Math.max(1, currentDay));
  const daysLeft = Math.max(1, daysInMonth - clampedDay + 1);
  const timeProgress = clampedDay / daysInMonth;

  const totalBudget = Math.max(0, carryover + assigned);
  const spent = Math.max(0, -activity);
  const remaining = carryover + assigned + activity;

  if (totalBudget === 0 && spent === 0) {
    return null;
  }

  const spendProgress = totalBudget > 0 ? Math.min(1, spent / totalBudget) : 1;
  const dailySafeRate = remaining > 0 ? Math.round(remaining / daysLeft) : 0;

  let paceStatus: 'on_pace' | 'fast' | 'over' = 'on_pace';
  if (remaining < 0 || spent > totalBudget) {
    paceStatus = 'over';
  } else if (spendProgress > timeProgress + 0.12) {
    paceStatus = 'fast';
  }

  return {
    totalBudget,
    spent,
    remaining,
    timeProgress,
    spendProgress,
    daysLeft,
    dailySafeRate,
    paceStatus,
  };
}

export interface PaydayRecommendationItem {
  categoryId: string;
  name: string;
  groupName: string;
  bucket: 'bills' | 'goals_debt' | 'flex';
  recommendedCents: number;
  reason: string;
  currentAvailable: number;
}

export function computePaydayRecommendations(
  state: BudgetState,
  monthData: MonthComputed,
  asOfISO: string,
): PaydayRecommendationItem[] {
  const groupMap = new Map(state.categoryGroups.map((g) => [g.id, g]));
  const accountMap = new Map(state.accounts.map((a) => [a.id, a]));
  const sortedGroups = [...state.categoryGroups]
    .filter((g) => !g.isIncomeGroup)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const primaryChecking = getPrimaryCheckingAccount(state.accounts);
  const cashFlow = primaryChecking
    ? computeAccountCashFlow(state, primaryChecking.id, asOfISO, 14, monthData)
    : null;

  // Map categoryId -> earliest due bill shortfall before next paycheck
  const scheduledShortfall = new Map<string, { amount: number; date: string }>();
  if (cashFlow) {
    const billsNeeded = new Map<string, { total: number; earliestDate: string }>();
    for (const bill of cashFlow.billsBeforeNextPaycheck) {
      if (!bill.categoryId) continue;
      const prev = billsNeeded.get(bill.categoryId);
      billsNeeded.set(bill.categoryId, {
        total: (prev?.total ?? 0) + Math.abs(bill.amount),
        earliestDate: prev ? prev.earliestDate : bill.date,
      });
    }
    for (const [catId, info] of billsNeeded.entries()) {
      const avail = Math.max(0, monthData.categories[catId]?.available ?? 0);
      if (info.total > avail) {
        scheduledShortfall.set(catId, { amount: info.total - avail, date: info.earliestDate });
      }
    }
  }

  const items: PaydayRecommendationItem[] = [];

  for (const grp of sortedGroups) {
    const cats = state.categories
      .filter((c) => c.groupId === grp.id)
      .sort((a, b) => a.sortOrder - b.sortOrder);

    for (const cat of cats) {
      const comp = monthData.categories[cat.id];
      const currentAvailable = comp?.available ?? 0;

      if (cat.isCreditCardPayment && cat.linkedAccountId) {
        const cardAcc = accountMap.get(cat.linkedAccountId);
        const cardBal = comp?.creditCardBalance ?? 0;
        const health = computeCreditCardHealth(cardBal, currentAvailable);
        if (health.uncoveredDebt > 0) {
          const plannedPaydown = cardAcc?.cardPaydownTarget?.monthlyAmount ?? 0;
          const rec = plannedPaydown > 0
            ? Math.min(health.uncoveredDebt, plannedPaydown)
            : Math.min(health.uncoveredDebt, 25000);
          items.push({
            categoryId: cat.id,
            name: cat.name,
            groupName: grp.name,
            bucket: 'goals_debt',
            recommendedCents: rec,
            reason: 'Card paydown',
            currentAvailable,
          });
        }
        continue;
      }

      const tier = inferCategoryTier(cat, groupMap.get(cat.groupId));
      const underfunded = comp?.targetUnderfunded ?? 0;
      const sched = scheduledShortfall.get(cat.id);

      if (tier === 'bill') {
        const billRec = Math.max(sched?.amount ?? 0, underfunded);
        if (billRec > 0 || sched) {
          items.push({
            categoryId: cat.id,
            name: cat.name,
            groupName: grp.name,
            bucket: 'bills',
            recommendedCents: billRec,
            reason: sched ? `Due ${sched.date.slice(5)}` : 'Monthly bill',
            currentAvailable,
          });
        }
      } else if (tier === 'goal') {
        if (underfunded > 0) {
          items.push({
            categoryId: cat.id,
            name: cat.name,
            groupName: grp.name,
            bucket: 'goals_debt',
            recommendedCents: underfunded,
            reason: 'Goal target',
            currentAvailable,
          });
        }
      } else if (underfunded > 0 || currentAvailable <= 0) {
        items.push({
          categoryId: cat.id,
          name: cat.name,
          groupName: grp.name,
          bucket: 'flex',
          recommendedCents: underfunded > 0 ? underfunded : 0,
          reason: underfunded > 0 ? 'Top up' : 'Everyday spending',
          currentAvailable,
        });
      }
    }
  }

  return items;
}

export interface PaydayDraftSummary {
  initialDraftsCents: Record<string, number>;
  totalAllocatedCents: number;
  remainingToPlanCents: number;
}

/**
 * Pure payday allocation draft initializer and totalizer in integer cents.
 */
export function buildPaydayDraftPlan(
  recommendations: PaydayRecommendationItem[],
  initialRtaCents: number,
  draftOverridesCents?: Record<string, number>,
): PaydayDraftSummary {
  const safeRta = Math.max(0, Math.round(initialRtaCents));
  let remaining = safeRta;
  const initialDraftsCents: Record<string, number> = {};

  for (const item of recommendations) {
    if (item.bucket === 'bills' && item.recommendedCents > 0 && remaining > 0) {
      const give = Math.min(Math.round(item.recommendedCents), remaining);
      initialDraftsCents[item.categoryId] = give;
      remaining -= give;
    } else {
      initialDraftsCents[item.categoryId] = 0;
    }
  }

  const activeDrafts = draftOverridesCents ?? initialDraftsCents;
  let totalAllocatedCents = 0;
  for (const val of Object.values(activeDrafts)) {
    if (Number.isFinite(val) && val > 0) {
      totalAllocatedCents += Math.round(val);
    }
  }

  return {
    initialDraftsCents,
    totalAllocatedCents,
    remainingToPlanCents: safeRta - totalAllocatedCents,
  };
}
