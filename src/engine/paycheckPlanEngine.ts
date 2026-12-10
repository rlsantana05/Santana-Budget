import type {
  AccountBalances,
  BudgetState,
  CategoryGroup,
} from '../types/budget.ts';
import {
  expandOccurrences,
  getPrimaryCheckingAccount,
} from './cashFlowEngine.ts';
import {
  formatCents,
  parseMonthKey,
  toDisplayTitleCase,
} from '../utils/format.ts';

export interface PlannedBudgetItem {
  id: string;
  name: string;
  kind: 'income' | 'expense';
  monthlyTotal: number;
  dates: number[]; // 1..31, always length >= 1
  splitMode: 'even' | 'custom';
  customAmounts: Record<number, number>; // dayOfMonth -> dollar amount
}

export interface PaycheckPlanMonth {
  monthKey: string; // e.g., "2026-12"
  startingBuffer: number; // editable opening checking balance
  items: PlannedBudgetItem[];
}

export interface PaycheckTimelineRow {
  key: string;
  itemId: string;
  name: string;
  kind: 'income' | 'expense';
  day: number;
  amount: number;
  signedAmount: number;
  runningBalance: number;
  occurrenceIndex: number;
  occurrenceCount: number;
  splitMode: 'even' | 'custom';
}

export interface PaycheckTimelineResult {
  rows: PaycheckTimelineRow[];
  lowest: number;
  lowestDay: number | null;
  ending: number;
  riskLevel: 'HIGH' | 'LOW';
}

const SHORT_MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const rounded = Math.round((value + Number.EPSILON) * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function getDaysInMonth(monthKey: string): number {
  const { year, monthIndex } = parseMonthKey(monthKey);
  return new Date(year, monthIndex + 1, 0).getDate();
}

export function getMonthFirstWeekday(monthKey: string): number {
  const { year, monthIndex } = parseMonthKey(monthKey);
  return new Date(year, monthIndex, 1).getDay();
}

export function formatMonthDay(monthKey: string, day: number): string {
  const { monthIndex } = parseMonthKey(monthKey);
  const label = SHORT_MONTH_NAMES[((monthIndex % 12) + 12) % 12] ?? 'Jan';
  return `${label} ${day}`;
}

export function normalizeDates(dates: number[], maxDay = 31): number[] {
  const seen = new Set<number>();
  for (const raw of dates) {
    const clamped = Math.min(Math.max(1, Math.round(raw)), maxDay);
    if (Number.isFinite(clamped)) {
      seen.add(clamped);
    }
  }
  return Array.from(seen).sort((a, b) => a - b);
}

export function formatScheduledDatesSummary(monthKey: string, dates: number[]): string {
  const sorted = normalizeDates(dates);
  if (sorted.length === 0) return 'Unscheduled';
  const { monthIndex } = parseMonthKey(monthKey);
  const monthLabel = SHORT_MONTH_NAMES[((monthIndex % 12) + 12) % 12] ?? 'Jan';
  return `${monthLabel} ${sorted.join(', ')}`;
}

export function formatDollars(
  amount: number,
  options?: { showSign?: boolean; compact?: boolean },
): string {
  return formatCents(Math.round(round2(amount) * 100), options);
}

export function computeEvenSplitAmounts(monthlyTotal: number, count: number): number[] {
  if (count <= 0) return [];
  const totalCents = Math.round(round2(Math.max(0, monthlyTotal)) * 100);
  const base = Math.floor(totalCents / count) / 100;
  const remainder = round2(totalCents / 100 - base * count);
  return Array.from({ length: count }, (_, idx) => (
    idx === count - 1 ? round2(base + remainder) : base
  ));
}

export interface MonthlyPlanTotals {
  totalIncome: number;
  totalExpenses: number;
  netPlanned: number;
}

/**
 * Pure income/expense/net summary for MonthlyBudgetSubView using round2.
 */
export function computeMonthlyPlanTotals(items: readonly PlannedBudgetItem[]): MonthlyPlanTotals {
  let incomeSum = 0;
  let expenseSum = 0;
  for (const item of items) {
    const val = Number.isFinite(item.monthlyTotal) ? item.monthlyTotal : 0;
    if (item.kind === 'income') incomeSum += val;
    else expenseSum += val;
  }
  const totalIncome = round2(incomeSum);
  const totalExpenses = round2(expenseSum);
  const netPlanned = round2(totalIncome - totalExpenses);
  return {
    totalIncome,
    totalExpenses,
    netPlanned,
  };
}

export function buildPaycheckTimeline(
  startingBuffer: number,
  items: PlannedBudgetItem[],
): PaycheckTimelineResult {
  const start = round2(startingBuffer);
  const expanded: Omit<PaycheckTimelineRow, 'runningBalance'>[] = [];

  for (const item of items) {
    const sortedDates = normalizeDates(item.dates);
    if (sortedDates.length === 0) continue;

    const count = sortedDates.length;
    const evenAmounts = computeEvenSplitAmounts(item.monthlyTotal, count);

    sortedDates.forEach((day, idx) => {
      const rawAmount = item.splitMode === 'custom'
        ? (item.customAmounts[day] ?? 0)
        : evenAmounts[idx];
      const amount = round2(Math.max(0, rawAmount));
      const signedAmount = item.kind === 'income' ? amount : -amount;

      expanded.push({
        key: `${item.id}_d${day}`,
        itemId: item.id,
        name: item.name,
        kind: item.kind,
        day,
        amount: round2(amount),
        signedAmount: round2(signedAmount),
        occurrenceIndex: idx + 1,
        occurrenceCount: count,
        splitMode: item.splitMode,
      });
    });
  }

  expanded.sort((a, b) => {
    if (a.day !== b.day) return a.day - b.day;
    if (a.kind !== b.kind) {
      return a.kind === 'income' ? -1 : 1;
    }
    const byName = a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
    if (byName !== 0) return byName;
    return a.itemId.localeCompare(b.itemId);
  });

  let runningBalance = start;
  let lowest = start;
  let lowestDay: number | null = expanded.length > 0 && start < 0 ? 1 : null;

  const rows: PaycheckTimelineRow[] = expanded.map((entry) => {
    runningBalance = round2(runningBalance + entry.signedAmount);
    if (runningBalance < lowest) {
      lowest = runningBalance;
      lowestDay = entry.day;
    }
    return {
      ...entry,
      runningBalance,
    };
  });

  return {
    rows,
    lowest: round2(lowest),
    lowestDay,
    ending: round2(runningBalance),
    riskLevel: lowest < 0 ? 'HIGH' : 'LOW',
  };
}

export function sumCustomAmountsForDates(
  dates: number[],
  customAmounts: Record<number, number>,
): number {
  let sum = 0;
  for (const day of dates) {
    sum = round2(sum + Math.max(0, customAmounts[day] ?? 0));
  }
  return round2(sum);
}

export function toggleItemDate(
  item: PlannedBudgetItem,
  day: number,
  maxDay = 31,
): PlannedBudgetItem {
  const clamped = Math.min(Math.max(1, Math.round(day)), maxDay);
  const currentDates = normalizeDates(item.dates, maxDay);
  const isSelected = currentDates.includes(clamped);

  if (isSelected) {
    if (currentDates.length <= 1) {
      return item;
    }
    const nextDates = currentDates.filter((d) => d !== clamped);
    if (item.splitMode === 'custom') {
      const nextCustom = { ...item.customAmounts };
      delete nextCustom[clamped];
      return {
        ...item,
        dates: nextDates,
        customAmounts: nextCustom,
        monthlyTotal: sumCustomAmountsForDates(nextDates, nextCustom),
      };
    }
    return {
      ...item,
      dates: nextDates,
    };
  }

  const nextDates = normalizeDates([...currentDates, clamped], maxDay);
  if (item.splitMode === 'custom') {
    const nextCustom = {
      ...item.customAmounts,
      [clamped]: round2(Math.max(0, item.customAmounts[clamped] ?? 0)),
    };
    return {
      ...item,
      dates: nextDates,
      customAmounts: nextCustom,
      monthlyTotal: sumCustomAmountsForDates(nextDates, nextCustom),
    };
  }

  return {
    ...item,
    dates: nextDates,
  };
}

export function switchItemSplitMode(
  item: PlannedBudgetItem,
  nextMode: 'even' | 'custom',
): PlannedBudgetItem {
  if (item.splitMode === nextMode) return item;

  const sortedDates = normalizeDates(item.dates);
  if (nextMode === 'even') {
    return {
      ...item,
      splitMode: 'even',
    };
  }

  const evenAmounts = computeEvenSplitAmounts(item.monthlyTotal, sortedDates.length);
  const nextCustom: Record<number, number> = {};
  sortedDates.forEach((day, idx) => {
    const existing = item.customAmounts[day];
    nextCustom[day] = Number.isFinite(existing)
      ? round2(Math.max(0, existing))
      : evenAmounts[idx];
  });

  return {
    ...item,
    splitMode: 'custom',
    customAmounts: nextCustom,
    monthlyTotal: sumCustomAmountsForDates(sortedDates, nextCustom),
  };
}

export function updateItemMonthlyTotal(
  item: PlannedBudgetItem,
  nextMonthlyTotal: number,
): PlannedBudgetItem {
  const sanitized = round2(Math.max(0, nextMonthlyTotal));
  if (item.splitMode === 'even') {
    return {
      ...item,
      monthlyTotal: sanitized,
      customAmounts: {},
    };
  }
  return {
    ...item,
    monthlyTotal: sanitized,
  };
}

export function updateItemCustomAmount(
  item: PlannedBudgetItem,
  day: number,
  amount: number,
): PlannedBudgetItem {
  const sanitized = round2(Math.max(0, amount));
  const sortedDates = normalizeDates(item.dates);
  const nextCustom = {
    ...item.customAmounts,
    [day]: sanitized,
  };
  return {
    ...item,
    customAmounts: nextCustom,
    monthlyTotal: sumCustomAmountsForDates(sortedDates, nextCustom),
  };
}

export function resetItemToDayOne(item: PlannedBudgetItem): PlannedBudgetItem {
  const total = round2(Math.max(0, item.monthlyTotal));
  return {
    ...item,
    dates: [1],
    customAmounts: item.splitMode === 'custom' ? { 1: total } : item.customAmounts,
  };
}

function getLatestNonEmptyAssignments(
  assignments: Record<string, Record<string, number>>,
  targetMonthKey: string,
): Record<string, number> {
  const direct = assignments[targetMonthKey];
  if (direct && Object.values(direct).some((v) => v > 0)) {
    return direct;
  }
  const monthKeys = Object.keys(assignments).sort().reverse();
  for (const key of monthKeys) {
    const candidate = assignments[key];
    if (candidate && Object.values(candidate).some((v) => v > 0)) {
      return candidate;
    }
  }
  return {};
}

export function seedPaycheckPlanMonth(
  state: BudgetState,
  monthKey: string,
  accountBalances: Record<string, AccountBalances>,
): PaycheckPlanMonth {
  const daysInMonth = getDaysInMonth(monthKey);
  const monthStart = `${monthKey}-01`;
  const monthEnd = `${monthKey}-${String(daysInMonth).padStart(2, '0')}`;

  const primaryChecking = getPrimaryCheckingAccount(state.accounts);
  let startingBufferCents = 0;
  if (primaryChecking) {
    startingBufferCents = accountBalances[primaryChecking.id]?.workingBalance ?? 0;
  } else {
    startingBufferCents = state.accounts
      .filter((a) => !a.closed && a.includeInBudget !== false && (a.type === 'checking' || a.type === 'cash'))
      .reduce((sum, a) => sum + (accountBalances[a.id]?.workingBalance ?? 0), 0);
  }

  const accountNameMap = new Map(state.accounts.map((a) => [a.id, a.name]));
  const scheduleMap = new Map((state.scheduledTransactions ?? []).map((s) => [s.id, s]));
  const occurrences = expandOccurrences(
    state.scheduledTransactions ?? [],
    monthStart,
    monthEnd,
    primaryChecking?.id,
    accountNameMap,
  );

  const groupedSchedules = new Map<string, {
    name: string;
    kind: 'income' | 'expense';
    dates: number[];
    perOccurrenceDollars: number;
    categoryId: string | null;
  }>();
  const coveredCategoryIds = new Set<string>();

  for (const occ of occurrences) {
    if (occ.transferAccountId) continue;
    const sched = scheduleMap.get(occ.scheduleId);
    const day = Number.parseInt(occ.date.slice(8, 10), 10);
    if (!Number.isFinite(day)) continue;
    if (sched?.categoryId) {
      coveredCategoryIds.add(sched.categoryId);
    }

    const existing = groupedSchedules.get(occ.scheduleId);
    if (existing) {
      if (!existing.dates.includes(day)) {
        existing.dates.push(day);
      }
    } else {
      groupedSchedules.set(occ.scheduleId, {
        name: toDisplayTitleCase(occ.payee) || 'Scheduled Item',
        kind: occ.amount >= 0 ? 'income' : 'expense',
        dates: [day],
        perOccurrenceDollars: round2(Math.abs(occ.amount) / 100),
        categoryId: sched?.categoryId ?? null,
      });
    }
  }

  const items: PlannedBudgetItem[] = [];
  for (const [scheduleId, entry] of groupedSchedules.entries()) {
    const sortedDates = normalizeDates(entry.dates, daysInMonth);
    if (sortedDates.length === 0) continue;
    items.push({
      id: `pp_sched_${scheduleId}`,
      name: entry.name,
      kind: entry.kind,
      monthlyTotal: round2(entry.perOccurrenceDollars * sortedDates.length),
      dates: sortedDates,
      splitMode: 'even',
      customAmounts: {},
    });
  }

  const hasIncomeFromSchedules = items.some((i) => i.kind === 'income');
  const groupMap = new Map<string, CategoryGroup>(state.categoryGroups.map((g) => [g.id, g]));
  const monthAssign = state.assignments[monthKey] ?? {};
  const fallbackAssign = getLatestNonEmptyAssignments(state.assignments, monthKey);

  const sortedCategories = [...state.categories].sort((a, b) => {
    const ga = groupMap.get(a.groupId)?.sortOrder ?? 999;
    const gb = groupMap.get(b.groupId)?.sortOrder ?? 999;
    if (ga !== gb) return ga - gb;
    return a.sortOrder - b.sortOrder;
  });

  for (const cat of sortedCategories) {
    if (cat.isCreditCardPayment) continue;
    if (coveredCategoryIds.has(cat.id)) continue;

    const grp = groupMap.get(cat.groupId);
    const isIncome = Boolean(grp?.isIncomeGroup);
    if (isIncome && hasIncomeFromSchedules) continue;

    const directCents = monthAssign[cat.id];
    const fallbackCents = fallbackAssign[cat.id];
    const targetCents = cat.target?.amount ?? 0;
    let cents = 0;
    if (typeof directCents === 'number' && directCents > 0) {
      cents = directCents;
    } else if (typeof fallbackCents === 'number' && fallbackCents > 0) {
      cents = fallbackCents;
    } else if (targetCents > 0) {
      cents = targetCents;
    }
    if (cents <= 0) continue;

    const dueDay = cat.dueDay ? Math.min(Math.max(1, cat.dueDay), daysInMonth) : 1;
    items.push({
      id: `pp_cat_${cat.id}`,
      name: toDisplayTitleCase(cat.name) || cat.name,
      kind: isIncome ? 'income' : 'expense',
      monthlyTotal: round2(cents / 100),
      dates: [dueDay],
      splitMode: 'even',
      customAmounts: {},
    });
  }

  return {
    monthKey,
    startingBuffer: round2(startingBufferCents / 100),
    items,
  };
}

export type TimelineGroupMode = 'paycheck' | 'week';

export interface TimelineGroup {
  id: string;
  label: string;
  rangeLabel: string;
  startDay: number;
  endDay: number;
  totalIncome: number;
  totalExpense: number;
  lowestBalance: number;
  endingBalance: number;
  hasNegativeDip: boolean;
  rows: PaycheckTimelineRow[];
}

function buildTimelineGroup(
  id: string,
  label: string,
  monthKey: string,
  startDay: number,
  endDay: number,
  groupRows: PaycheckTimelineRow[],
): TimelineGroup {
  const safeStart = Math.min(startDay, endDay);
  const safeEnd = Math.max(startDay, endDay);
  const rangeLabel = safeStart === safeEnd
    ? formatMonthDay(monthKey, safeStart)
    : `${formatMonthDay(monthKey, safeStart)} – ${formatMonthDay(monthKey, safeEnd)}`;

  let totalIncome = 0;
  let totalExpense = 0;
  let lowestBalance = groupRows[0]?.runningBalance ?? 0;

  for (const row of groupRows) {
    if (row.kind === 'income') {
      totalIncome = round2(totalIncome + row.amount);
    } else {
      totalExpense = round2(totalExpense + row.amount);
    }
    if (row.runningBalance < lowestBalance) {
      lowestBalance = row.runningBalance;
    }
  }

  const endingBalance = groupRows[groupRows.length - 1]?.runningBalance ?? 0;

  return {
    id,
    label,
    rangeLabel,
    startDay: safeStart,
    endDay: safeEnd,
    totalIncome: round2(totalIncome),
    totalExpense: round2(totalExpense),
    lowestBalance: round2(lowestBalance),
    endingBalance: round2(endingBalance),
    hasNegativeDip: lowestBalance < 0,
    rows: groupRows,
  };
}

export function groupPaycheckTimeline(
  rows: PaycheckTimelineRow[],
  monthKey: string,
  mode: TimelineGroupMode,
): TimelineGroup[] {
  if (rows.length === 0) return [];
  const daysInMonth = getDaysInMonth(monthKey);

  if (mode === 'week') {
    const firstWeekday = getMonthFirstWeekday(monthKey);
    const buckets = new Map<number, PaycheckTimelineRow[]>();
    for (const row of rows) {
      const weekIdx = Math.floor((firstWeekday + row.day - 1) / 7);
      const list = buckets.get(weekIdx);
      if (list) list.push(row);
      else buckets.set(weekIdx, [row]);
    }

    return Array.from(buckets.entries())
      .sort(([a], [b]) => a - b)
      .map(([weekIdx, weekRows]) => {
        const startDay = Math.max(1, weekIdx * 7 - firstWeekday + 1);
        const endDay = Math.min(daysInMonth, weekIdx * 7 - firstWeekday + 7);
        return buildTimelineGroup(
          `week_${weekIdx + 1}`,
          `Week ${weekIdx + 1}`,
          monthKey,
          startDay,
          endDay,
          weekRows,
        );
      });
  }

  // 'paycheck' mode: cluster consecutive income days within 2 calendar days into the same payday cycle
  const incomeDays = Array.from(
    new Set(
      rows
        .filter((r) => r.kind === 'income' && r.amount > 0)
        .map((r) => r.day),
    ),
  ).sort((a, b) => a - b);

  if (incomeDays.length === 0) {
    return [
      buildTimelineGroup('monthly_plan', 'Monthly Plan', monthKey, 1, daysInMonth, rows),
    ];
  }

  const anchors: number[] = [];
  for (const day of incomeDays) {
    const lastAnchor = anchors[anchors.length - 1];
    if (lastAnchor === undefined || day - lastAnchor > 2) {
      anchors.push(day);
    }
  }

  const groups: TimelineGroup[] = [];
  const beforeRows = rows.filter((r) => r.day < anchors[0]);
  if (beforeRows.length > 0 && anchors[0] > 1) {
    groups.push(
      buildTimelineGroup(
        'before_first_paycheck',
        'Before First Paycheck',
        monthKey,
        1,
        anchors[0] - 1,
        beforeRows,
      ),
    );
  }

  anchors.forEach((startDay, idx) => {
    const nextAnchor = anchors[idx + 1];
    const endDay = nextAnchor !== undefined ? nextAnchor - 1 : daysInMonth;
    const cycleRows = rows.filter((r) => r.day >= startDay && r.day <= endDay);
    if (cycleRows.length > 0) {
      groups.push(
        buildTimelineGroup(
          `paycheck_${idx + 1}`,
          `Paycheck ${idx + 1}`,
          monthKey,
          startDay,
          endDay,
          cycleRows,
        ),
      );
    }
  });

  return groups;
}
