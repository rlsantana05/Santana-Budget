import type {
  BudgetState,
  Category,
  CategoryGroup,
  MonthComputed,
  ScheduleFrequency,
  Transaction,
} from '../types/budget.ts';
import { inferCategoryTier } from './budgetEngine.ts';
import {
  addDaysISO,
  advanceScheduleDate,
  computeAccountCashFlow,
  getPrimaryCheckingAccount,
} from './cashFlowEngine.ts';
import {
  addMonths,
  formatCents,
  getMonthFromDate,
  toDisplayTitleCase,
} from '../utils/format.ts';

export interface HouseholdLifeEvent {
  id: string;
  label: string;
  month: number; // 1..12
  estimatedCents: number;
  categoryId?: string;
}

export interface HouseholdMemory {
  protectedCategoryIds: string[];
  preferredTrimCategoryIds: string[];
  dismissedProposalSignatures: Record<string, string>; // signature -> YYYY-MM-DD
  payeeCategoryOverrides: Record<string, string>; // normalized payee -> categoryId
  lifeEvents: HouseholdLifeEvent[];
  approvedProposalCount: number;
}

export interface SpendRhythmInsight {
  categoryId: string;
  categoryName: string;
  weekendSharePct: number;
  peakDayLabel: string;
  avgMonthlyCents: number;
  sampleCount: number;
}

export interface SeasonalAlert {
  categoryId: string;
  categoryName: string;
  baselineCents: number;
  currentPlannedCents: number;
  deltaCents: number;
  basis: 'prior_year' | 'trailing_median';
}

export interface RecurringDriftAlert {
  payee: string;
  displayPayee: string;
  categoryId: string | null;
  accountId: string;
  previousCents: number;
  latestCents: number;
  deltaCents: number;
  deltaPct: number;
  occurrences: number;
  latestDate: string;
  isScheduled: boolean;
}

export type ProposalAction =
  | {
    type: 'move_money';
    month: string;
    fromId: string;
    toId: string;
    amountCents: number;
  }
  | {
    type: 'assign_rta';
    month: string;
    categoryId: string;
    amountCents: number;
  }
  | {
    type: 'create_schedule';
    accountId: string;
    payee: string;
    categoryId: string | null;
    amountCents: number;
    frequency: ScheduleFrequency;
    nextDate: string;
  }
  | {
    type: 'acknowledge';
  };

export type ProposalKind =
  | 'rebalance_overspent'
  | 'fund_upcoming_bill'
  | 'subscription_creep'
  | 'add_recurring_schedule'
  | 'seasonal_buffer';

export interface HouseholdProposal {
  id: string;
  signature: string;
  kind: ProposalKind;
  severity: 'urgent' | 'suggestion' | 'insight';
  title: string;
  rationale: string;
  impactSummary: string;
  ctaLabel: string;
  sourceCategoryId?: string;
  sourceCategoryName?: string;
  targetCategoryId?: string;
  action: ProposalAction;
}

export interface HouseholdIntelligence {
  memory: HouseholdMemory;
  spendRhythms: SpendRhythmInsight[];
  seasonalAlerts: SeasonalAlert[];
  recurringDrifts: RecurringDriftAlert[];
  proposals: HouseholdProposal[];
  quietSummary: string;
}

const PROTECTED_NAME_RE = /\b(church|tithe|giving|charity|donation|mortgage|rent|housing|savings|emergency|reserve|debt)\b/i;
const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

function utcDayOfWeek(isoDate: string): number {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function daysBetweenISO(a: string, b: string): number {
  const [ay, am, ad] = a.split('-').map(Number);
  const [by, bm, bd] = b.split('-').map(Number);
  const t1 = Date.UTC(ay, am - 1, ad);
  const t2 = Date.UTC(by, bm - 1, bd);
  return Math.round((t2 - t1) / 86400000);
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

function isProtectedDefault(cat: Category, group: CategoryGroup | undefined): boolean {
  if (cat.isCreditCardPayment) return true;
  if (group?.isIncomeGroup) return true;
  return PROTECTED_NAME_RE.test(cat.name) || (group ? PROTECTED_NAME_RE.test(group.name) : false);
}

export function createDefaultHouseholdMemory(state: BudgetState): HouseholdMemory {
  const groupMap = new Map(state.categoryGroups.map((g) => [g.id, g]));
  const protectedCategoryIds = state.categories
    .filter((c) => isProtectedDefault(c, groupMap.get(c.groupId)))
    .map((c) => c.id);

  return {
    protectedCategoryIds,
    preferredTrimCategoryIds: [],
    dismissedProposalSignatures: {},
    payeeCategoryOverrides: {},
    lifeEvents: [],
    approvedProposalCount: 0,
  };
}

export function resolveHouseholdMemory(state: BudgetState): HouseholdMemory {
  const existing = state.householdMemory;
  if (!existing) {
    return createDefaultHouseholdMemory(state);
  }
  const validCatIds = new Set(state.categories.map((c) => c.id));
  return {
    protectedCategoryIds: (existing.protectedCategoryIds ?? []).filter((id) => validCatIds.has(id)),
    preferredTrimCategoryIds: (existing.preferredTrimCategoryIds ?? []).filter((id) => validCatIds.has(id)),
    dismissedProposalSignatures: { ...(existing.dismissedProposalSignatures ?? {}) },
    payeeCategoryOverrides: { ...(existing.payeeCategoryOverrides ?? {}) },
    lifeEvents: Array.isArray(existing.lifeEvents) ? existing.lifeEvents : [],
    approvedProposalCount: existing.approvedProposalCount ?? 0,
  };
}

function getExpenseLines(tx: Transaction): Array<{ categoryId: string | null; amount: number }> {
  if (tx.transferAccountId) return [];
  if (tx.splits && tx.splits.length > 0) {
    return tx.splits.map((s) => ({ categoryId: s.categoryId, amount: s.amount }));
  }
  return [{ categoryId: tx.categoryId, amount: tx.amount }];
}

export function analyzeSpendRhythms(state: BudgetState, asOfDate: string): SpendRhythmInsight[] {
  const cutoff = addDaysISO(asOfDate, -180);
  const groupMap = new Map(state.categoryGroups.map((g) => [g.id, g]));
  const catMap = new Map(state.categories.map((c) => [c.id, c]));
  const accountMap = new Map(state.accounts.map((a) => [a.id, a]));

  const buckets = new Map<string, {
    totalCents: number;
    weekendCents: number;
    dayCents: number[];
    months: Set<string>;
    count: number;
  }>();

  for (const tx of state.transactions) {
    const acc = accountMap.get(tx.accountId);
    if (!acc || acc.includeInBudget === false) continue;
    if (tx.date < cutoff || tx.date > asOfDate) continue;

    const dow = utcDayOfWeek(tx.date);
    const isWeekend = dow === 0 || dow === 5 || dow === 6;
    const monthKey = getMonthFromDate(tx.date);

    for (const line of getExpenseLines(tx)) {
      if (!line.categoryId || line.amount >= 0) continue;
      const cat = catMap.get(line.categoryId);
      if (!cat || cat.isCreditCardPayment) continue;
      const grp = groupMap.get(cat.groupId);
      if (grp?.isIncomeGroup || inferCategoryTier(cat, grp) !== 'flex') continue;

      const spend = Math.abs(line.amount);
      let entry = buckets.get(cat.id);
      if (!entry) {
        entry = {
          totalCents: 0,
          weekendCents: 0,
          dayCents: [0, 0, 0, 0, 0, 0, 0],
          months: new Set<string>(),
          count: 0,
        };
        buckets.set(cat.id, entry);
      }
      entry.totalCents += spend;
      if (isWeekend) entry.weekendCents += spend;
      entry.dayCents[dow] += spend;
      entry.months.add(monthKey);
      entry.count += 1;
    }
  }

  const insights: SpendRhythmInsight[] = [];
  for (const [categoryId, entry] of buckets.entries()) {
    if (entry.count < 4 || entry.totalCents <= 0) continue;
    const cat = catMap.get(categoryId);
    if (!cat) continue;
    let peakDow = 0;
    for (let i = 1; i < 7; i += 1) {
      if (entry.dayCents[i] > entry.dayCents[peakDow]) peakDow = i;
    }
    const weekendSharePct = Math.round((entry.weekendCents / entry.totalCents) * 100);
    const avgMonthlyCents = Math.round(entry.totalCents / Math.max(1, entry.months.size));
    insights.push({
      categoryId,
      categoryName: cat.name,
      weekendSharePct,
      peakDayLabel: WEEKDAY_SHORT[peakDow],
      avgMonthlyCents,
      sampleCount: entry.count,
    });
  }

  return insights.sort((a, b) => b.weekendSharePct - a.weekendSharePct || b.avgMonthlyCents - a.avgMonthlyCents);
}

export function analyzeSeasonality(
  state: BudgetState,
  monthData: MonthComputed,
  selectedMonth: string,
): SeasonalAlert[] {
  const groupMap = new Map(state.categoryGroups.map((g) => [g.id, g]));
  const accountMap = new Map(state.accounts.map((a) => [a.id, a]));
  const priorYearMonth = addMonths(selectedMonth, -12);
  const trailingStart = addMonths(selectedMonth, -6);

  // categoryId -> month -> spendCents
  const spendByCatMonth = new Map<string, Map<string, number>>();
  for (const tx of state.transactions) {
    const acc = accountMap.get(tx.accountId);
    if (!acc || acc.includeInBudget === false) continue;
    const m = getMonthFromDate(tx.date);
    if (m >= selectedMonth) continue;

    for (const line of getExpenseLines(tx)) {
      if (!line.categoryId || line.amount >= 0) continue;
      let byMonth = spendByCatMonth.get(line.categoryId);
      if (!byMonth) {
        byMonth = new Map<string, number>();
        spendByCatMonth.set(line.categoryId, byMonth);
      }
      byMonth.set(m, (byMonth.get(m) ?? 0) + Math.abs(line.amount));
    }
  }

  const alerts: SeasonalAlert[] = [];
  for (const cat of state.categories) {
    if (cat.isCreditCardPayment) continue;
    const grp = groupMap.get(cat.groupId);
    if (grp?.isIncomeGroup) continue;

    const byMonth = spendByCatMonth.get(cat.id);
    if (!byMonth) continue;

    const currentPlannedCents = monthData.categories[cat.id]?.assigned ?? 0;
    const priorYearSpend = byMonth.get(priorYearMonth);

    let baselineCents = 0;
    let basis: 'prior_year' | 'trailing_median' = 'trailing_median';
    if (priorYearSpend && priorYearSpend > 0) {
      baselineCents = priorYearSpend;
      basis = 'prior_year';
    } else {
      const trailingValues: number[] = [];
      for (const [m, amt] of byMonth.entries()) {
        if (m >= trailingStart && m < selectedMonth && amt > 0) {
          trailingValues.push(amt);
        }
      }
      if (trailingValues.length < 3) continue;
      baselineCents = median(trailingValues);
    }

    const deltaCents = baselineCents - currentPlannedCents;
    if (
      baselineCents > 0
      && deltaCents >= 2500
      && (currentPlannedCents === 0 || deltaCents / Math.max(1, currentPlannedCents) >= 0.2)
    ) {
      alerts.push({
        categoryId: cat.id,
        categoryName: cat.name,
        baselineCents,
        currentPlannedCents,
        deltaCents,
        basis,
      });
    }
  }

  return alerts.sort((a, b) => b.deltaCents - a.deltaCents);
}

export function detectRecurringDrift(state: BudgetState, asOfDate: string): RecurringDriftAlert[] {
  const cutoff = addDaysISO(asOfDate, -210);
  const accountMap = new Map(state.accounts.map((a) => [a.id, a]));
  const byPayee = new Map<string, Array<{
    date: string;
    month: string;
    amountCents: number;
    payee: string;
    categoryId: string | null;
    accountId: string;
  }>>();

  for (const tx of state.transactions) {
    const acc = accountMap.get(tx.accountId);
    if (!acc || acc.includeInBudget === false) continue;
    if (tx.transferAccountId || (tx.splits && tx.splits.length > 0)) continue;
    if (tx.amount >= 0 || tx.date < cutoff || tx.date > asOfDate) continue;

    const norm = tx.payee.trim().toLowerCase();
    if (!norm || norm === 'reconciliation balance adjustment') continue;

    const list = byPayee.get(norm) ?? [];
    list.push({
      date: tx.date,
      month: getMonthFromDate(tx.date),
      amountCents: Math.abs(tx.amount),
      payee: tx.payee,
      categoryId: tx.categoryId,
      accountId: tx.accountId,
    });
    byPayee.set(norm, list);
  }

  const alerts: RecurringDriftAlert[] = [];
  const schedules = state.scheduledTransactions ?? [];

  for (const [normPayee, entries] of byPayee.entries()) {
    const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date));
    const distinctMonths = new Set(sorted.map((e) => e.month));
    if (distinctMonths.size < 2 || sorted.length < 2) continue;

    // Deduplicate to latest charge per month so weekly coffee runs aren't treated as monthly drift
    const monthlyCharges: typeof sorted = [];
    const seenMonth = new Set<string>();
    for (let i = sorted.length - 1; i >= 0; i -= 1) {
      if (!seenMonth.has(sorted[i].month)) {
        seenMonth.add(sorted[i].month);
        monthlyCharges.push(sorted[i]);
      }
    }
    monthlyCharges.reverse();
    if (monthlyCharges.length < 2) continue;
    // Skip high-frequency merchants (>1.6x transactions per distinct month) like grocery stores
    if (sorted.length / distinctMonths.size > 1.6) continue;

    const gaps: number[] = [];
    for (let i = 1; i < monthlyCharges.length; i += 1) {
      gaps.push(daysBetweenISO(monthlyCharges[i - 1].date, monthlyCharges[i].date));
    }
    const medianGap = median(gaps);
    if (medianGap < 20 || medianGap > 40) continue;

    const prev = monthlyCharges[monthlyCharges.length - 2];
    const latest = monthlyCharges[monthlyCharges.length - 1];
    const deltaCents = latest.amountCents - prev.amountCents;
    const deltaPct = prev.amountCents > 0 ? Math.round((deltaCents / prev.amountCents) * 100) : 0;

    const isScheduled = schedules.some((s) => {
      const sPayee = s.payee.trim().toLowerCase();
      if (sPayee === normPayee || sPayee.includes(normPayee) || normPayee.includes(sPayee)) {
        return true;
      }
      if (latest.categoryId && s.categoryId === latest.categoryId && s.amount < 0) {
        const diffRatio = Math.abs(Math.abs(s.amount) - latest.amountCents) / Math.max(1, latest.amountCents);
        return diffRatio <= 0.15;
      }
      return false;
    });

    const hasCreep = deltaCents >= 300 && deltaPct >= 5;
    const isUnscheduledBill = !isScheduled && monthlyCharges.length >= 3;
    if (!hasCreep && !isUnscheduledBill) continue;

    alerts.push({
      payee: normPayee,
      displayPayee: toDisplayTitleCase(latest.payee),
      categoryId: latest.categoryId,
      accountId: latest.accountId,
      previousCents: prev.amountCents,
      latestCents: latest.amountCents,
      deltaCents,
      deltaPct,
      occurrences: monthlyCharges.length,
      latestDate: latest.date,
      isScheduled,
    });
  }

  return alerts.sort((a, b) => b.deltaCents - a.deltaCents || b.latestCents - a.latestCents);
}

function selectDonorForNeed(
  state: BudgetState,
  monthData: MonthComputed,
  memory: HouseholdMemory,
  targetCategoryId: string,
  neededCents: number,
  reservedByDonor: Record<string, number>,
): { fromId: string; fromName: string; coverCents: number; donorAfterCents: number } | null {
  const protectedSet = new Set(memory.protectedCategoryIds);
  const groupMap = new Map(state.categoryGroups.map((g) => [g.id, g]));
  const catMap = new Map(state.categories.map((c) => [c.id, c]));

  const rtaRemaining = monthData.readyToAssign - (reservedByDonor.rta ?? 0);
  if (rtaRemaining > 0) {
    const coverCents = Math.min(neededCents, rtaRemaining);
    return {
      fromId: 'rta',
      fromName: 'Cash to Plan',
      coverCents,
      donorAfterCents: rtaRemaining - coverCents,
    };
  }

  const candidateIds: string[] = [];
  for (const id of memory.preferredTrimCategoryIds) {
    if (id !== targetCategoryId && !protectedSet.has(id)) {
      candidateIds.push(id);
    }
  }

  const flexSurplus: Array<{ id: string; available: number }> = [];
  for (const cat of state.categories) {
    if (cat.id === targetCategoryId || cat.isCreditCardPayment) continue;
    if (protectedSet.has(cat.id) || candidateIds.includes(cat.id)) continue;
    const grp = groupMap.get(cat.groupId);
    if (grp?.isIncomeGroup) continue;
    const avail = (monthData.categories[cat.id]?.available ?? 0) - (reservedByDonor[cat.id] ?? 0);
    if (avail > 0 && inferCategoryTier(cat, grp) === 'flex') {
      flexSurplus.push({ id: cat.id, available: avail });
    }
  }
  flexSurplus.sort((a, b) => b.available - a.available);
  for (const item of flexSurplus) {
    candidateIds.push(item.id);
  }

  for (const donorId of candidateIds) {
    const cat = catMap.get(donorId);
    if (!cat) continue;
    const avail = (monthData.categories[donorId]?.available ?? 0) - (reservedByDonor[donorId] ?? 0);
    if (avail <= 0) continue;
    const coverCents = Math.min(neededCents, avail);
    return {
      fromId: donorId,
      fromName: cat.name,
      coverCents,
      donorAfterCents: avail - coverCents,
    };
  }

  return null;
}

export function generateHouseholdIntelligence(
  state: BudgetState,
  monthData: MonthComputed,
  selectedMonth: string,
  asOfDate: string,
): HouseholdIntelligence {
  const memory = resolveHouseholdMemory(state);
  const spendRhythms = analyzeSpendRhythms(state, asOfDate);
  const seasonalAlerts = analyzeSeasonality(state, monthData, selectedMonth);
  const recurringDrifts = detectRecurringDrift(state, asOfDate);

  const catMap = new Map(state.categories.map((c) => [c.id, c]));
  const groupMap = new Map(state.categoryGroups.map((g) => [g.id, g]));
  const proposals: HouseholdProposal[] = [];
  const reservedByDonor: Record<string, number> = {};

  // 1. Rebalance overspent categories without touching protected categories
  const overspent = state.categories
    .filter((c) => !c.isCreditCardPayment && !groupMap.get(c.groupId)?.isIncomeGroup)
    .map((c) => ({ cat: c, available: monthData.categories[c.id]?.available ?? 0 }))
    .filter((x) => x.available < 0)
    .sort((a, b) => a.available - b.available);

  for (const item of overspent) {
    const needed = Math.abs(item.available);
    const donor = selectDonorForNeed(state, monthData, memory, item.cat.id, needed, reservedByDonor);
    if (!donor || donor.coverCents <= 0) continue;

    const signature = `rebalance:${selectedMonth}:${item.cat.id}:${donor.fromId}:${donor.coverCents}`;
    if (memory.dismissedProposalSignatures[signature]) continue;

    reservedByDonor[donor.fromId] = (reservedByDonor[donor.fromId] ?? 0) + donor.coverCents;
    const targetAfter = item.available + donor.coverCents;
    proposals.push({
      id: signature,
      signature,
      kind: 'rebalance_overspent',
      severity: 'urgent',
      title: `Cover ${formatCents(donor.coverCents)} overspending in ${item.cat.name}`,
      rationale: `${item.cat.name} is ${formatCents(needed)} over budget. ${donor.fromName} has surplus and isn't protected.`,
      impactSummary: `${donor.fromName} -> ${formatCents(donor.donorAfterCents)} · ${item.cat.name} -> ${formatCents(targetAfter)}`,
      ctaLabel: `Move ${formatCents(donor.coverCents)}`,
      sourceCategoryId: donor.fromId === 'rta' ? undefined : donor.fromId,
      sourceCategoryName: donor.fromName,
      targetCategoryId: item.cat.id,
      action: donor.fromId === 'rta'
        ? {
          type: 'assign_rta',
          month: selectedMonth,
          categoryId: item.cat.id,
          amountCents: donor.coverCents,
        }
        : {
          type: 'move_money',
          month: selectedMonth,
          fromId: donor.fromId,
          toId: item.cat.id,
          amountCents: donor.coverCents,
        },
    });
  }

  // 2. Fund upcoming bills due before next paycheck
  const primaryChecking = getPrimaryCheckingAccount(state.accounts);
  const cashFlow = primaryChecking
    ? computeAccountCashFlow(state, primaryChecking.id, asOfDate, 21, monthData)
    : null;
  if (cashFlow) {
    for (const bill of cashFlow.billsBeforeNextPaycheck) {
      if (!bill.categoryId) continue;
      const cat = catMap.get(bill.categoryId);
      if (!cat) continue;
      const available = monthData.categories[cat.id]?.available ?? 0;
      const shortfall = Math.abs(bill.amount) - Math.max(0, available);
      if (shortfall <= 0) continue;

      const donor = selectDonorForNeed(state, monthData, memory, cat.id, shortfall, reservedByDonor);
      if (!donor || donor.coverCents <= 0) continue;

      const signature = `bill:${selectedMonth}:${bill.scheduleId}:${bill.date}:${donor.fromId}`;
      if (memory.dismissedProposalSignatures[signature]) continue;

      reservedByDonor[donor.fromId] = (reservedByDonor[donor.fromId] ?? 0) + donor.coverCents;
      proposals.push({
        id: signature,
        signature,
        kind: 'fund_upcoming_bill',
        severity: 'urgent',
        title: `Fund ${cat.name} (${formatCents(donor.coverCents)}) before ${bill.date}`,
        rationale: `${bill.payee} (${formatCents(Math.abs(bill.amount))}) lands before your next paycheck and needs ${formatCents(shortfall)} more.`,
        impactSummary: `${donor.fromName} -> ${formatCents(donor.donorAfterCents)} · ${cat.name} -> ${formatCents(available + donor.coverCents)}`,
        ctaLabel: donor.fromId === 'rta'
          ? `Assign ${formatCents(donor.coverCents)}`
          : `Move ${formatCents(donor.coverCents)}`,
        sourceCategoryId: donor.fromId === 'rta' ? undefined : donor.fromId,
        sourceCategoryName: donor.fromName,
        targetCategoryId: cat.id,
        action: donor.fromId === 'rta'
          ? {
            type: 'assign_rta',
            month: selectedMonth,
            categoryId: cat.id,
            amountCents: donor.coverCents,
          }
          : {
            type: 'move_money',
            month: selectedMonth,
            fromId: donor.fromId,
            toId: cat.id,
            amountCents: donor.coverCents,
          },
      });
    }
  }

  // 3. Subscription / recurring price creep
  for (const drift of recurringDrifts) {
    if (drift.deltaCents >= 300 && drift.deltaPct >= 5) {
      const signature = `creep:${drift.payee}:${drift.latestDate}:${drift.latestCents}`;
      if (!memory.dismissedProposalSignatures[signature]) {
        proposals.push({
          id: signature,
          signature,
          kind: 'subscription_creep',
          severity: 'suggestion',
          title: `${drift.displayPayee} rose by ${formatCents(drift.deltaCents)} (+${drift.deltaPct}%)`,
          rationale: `Latest charge on ${drift.latestDate} was ${formatCents(drift.latestCents)} vs ${formatCents(drift.previousCents)} previously.`,
          impactSummary: 'Review or update bill target if intentional',
          ctaLabel: 'Got it',
          targetCategoryId: drift.categoryId ?? undefined,
          action: { type: 'acknowledge' },
        });
      }
    }

    if (!drift.isScheduled && drift.occurrences >= 3) {
      const signature = `unscheduled:${drift.payee}:${drift.latestCents}`;
      if (!memory.dismissedProposalSignatures[signature]) {
        const nextDate = advanceScheduleDate(drift.latestDate, 'monthly') ?? addDaysISO(asOfDate, 30);
        proposals.push({
          id: signature,
          signature,
          kind: 'add_recurring_schedule',
          severity: 'suggestion',
          title: `Track ${drift.displayPayee} (${formatCents(drift.latestCents)}/mo) on calendar`,
          rationale: `Detected ${drift.occurrences} monthly charges (~${formatCents(drift.latestCents)}) not yet in Recurring Bills.`,
          impactSummary: `Adds monthly bill starting ${nextDate}`,
          ctaLabel: 'Add to Calendar',
          targetCategoryId: drift.categoryId ?? undefined,
          action: {
            type: 'create_schedule',
            accountId: drift.accountId,
            payee: drift.displayPayee,
            categoryId: drift.categoryId,
            amountCents: drift.latestCents,
            frequency: 'monthly',
            nextDate,
          },
        });
      }
    }
  }

  // 4. Seasonal spikes
  for (const alert of seasonalAlerts.slice(0, 2)) {
    const signature = `seasonal:${selectedMonth}:${alert.categoryId}:${alert.baselineCents}`;
    if (memory.dismissedProposalSignatures[signature]) continue;

    const rtaRemaining = monthData.readyToAssign - (reservedByDonor.rta ?? 0);
    const canAssign = rtaRemaining > 0;
    const assignCents = canAssign ? Math.min(alert.deltaCents, rtaRemaining) : 0;
    if (assignCents > 0) {
      reservedByDonor.rta = (reservedByDonor.rta ?? 0) + assignCents;
    }

    const basisLabel = alert.basis === 'prior_year' ? 'last year this month' : 'your recent monthly median';
    proposals.push({
      id: signature,
      signature,
      kind: 'seasonal_buffer',
      severity: 'insight',
      title: `${alert.categoryName} usually runs ${formatCents(alert.baselineCents)}`,
      rationale: `Based on ${basisLabel}, ${alert.categoryName} is ${formatCents(alert.deltaCents)} above your current ${formatCents(alert.currentPlannedCents)} plan.`,
      impactSummary: assignCents > 0
        ? `Cash to Plan -> ${formatCents(rtaRemaining - assignCents)} · ${alert.categoryName} +${formatCents(assignCents)}`
        : `Heads up for ${selectedMonth}`,
      ctaLabel: assignCents > 0 ? `Buffer ${formatCents(assignCents)}` : 'Got it',
      targetCategoryId: alert.categoryId,
      action: assignCents > 0
        ? {
          type: 'assign_rta',
          month: selectedMonth,
          categoryId: alert.categoryId,
          amountCents: assignCents,
        }
        : { type: 'acknowledge' },
    });
  }

  const trimmedProposals = proposals.slice(0, 5);
  let quietSummary = 'All clear — bills before payday are covered and spending is within plan.';
  if (cashFlow?.nextPaydaySummary) {
    quietSummary = `All clear — bills before ${cashFlow.nextPaydaySummary.date} are funded and no drift detected.`;
  }

  return {
    memory,
    spendRhythms,
    seasonalAlerts,
    recurringDrifts,
    proposals: trimmedProposals,
    quietSummary,
  };
}
