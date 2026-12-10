import type {
  BudgetState,
  Category,
  CategoryGroup,
  MonthComputed,
  Transaction,
} from '../types/budget.ts';
import {
  computeAccountBalances,
  computeAllMonths,
  computeCreditCardHealth,
  computeFinancialVitals,
  inferCategoryTier,
} from './budgetEngine.ts';
import {
  addDaysISO,
  computeAccountCashFlow,
  expandOccurrences,
  getDefaultSafetyCushion,
  getPrimaryCheckingAccount,
} from './cashFlowEngine.ts';
import {
  detectRecurringDrift,
  generateHouseholdIntelligence,
  resolveHouseholdMemory,
} from './insightsEngine.ts';
import {
  type ActionCardProps,
  ActionCardPropsSchema,
  type CashFlowBucketKey,
  type CashFlowMapNode,
  type CashFlowMapProps,
  CashFlowMapPropsSchema,
  type ChatBlock,
  type DrillDownDrawerProps,
  DrillDownDrawerPropsSchema,
  type DrillDownLineItem,
  type DrillDownOverflowSummary,
  type DrillDownRef,
  type DrillDownScope,
  DrillDownScopeSchema,
  type FollowUpChip,
  type MetricBlockProps,
  MetricBlockPropsSchema,
  type SduiResponse,
  type SortDirection,
  type TransactionTriageRow,
  type TransactionTriageTableProps,
  TransactionTriageTablePropsSchema,
  type TriageFilterStatus,
  TriageFilterStatusSchema,
  type TriageSortField,
  type UnifiedProposalAction,
  type WhatIfCategoryOption,
  type WhatIfMode,
  type WhatIfSimulatorInput,
  WhatIfSimulatorInputSchema,
  type WhatIfSimulatorProps,
  WhatIfSimulatorPropsSchema,
  validateAndSanitizeBlock,
} from './sduiContract.ts';
import { isTransactionReviewed } from './transactionMutations.ts';
import {
  addMonths,
  formatCents,
  getMonthFromDate,
  getTodayISO,
  parseMonthKey,
  toDisplayTitleCase,
} from '../utils/format.ts';

export type DeterministicScriptId =
  | 'morning_pulse'
  | 'monthly_summary'
  | 'check_dining'
  | 'flag_subscriptions'
  | 'rebalance_plan'
  | 'what_if_sim'
  | 'cash_flow_map'
  | 'triage_transactions'
  | 'workspace_snapshot';

export interface TransactionTriageOptions {
  id?: string;
  title?: string;
  status?: TriageFilterStatus;
  accountId?: string;
  categoryId?: string;
  searchQuery?: string;
  sortField?: TriageSortField;
  sortDirection?: SortDirection;
  activeCursorId?: string | null;
  limit?: number;
}

export interface WorkspaceSnapshot {
  month: string;
  asOfDate: string;
  readyToAssignCents: number;
  budgetCashCents: number;
  trackingCashCents: number;
  netAccountsCents: number;
  totalSpentCents: number;
  totalAssignedCents: number;
  totalUnderfundedCents: number;
  totalOverspentCashCents: number;
  totalOverspentCreditCents: number;
  unreviewedCount: number;
  uncategorizedCount: number;
  cashFlowMap: CashFlowMapProps;
  actionCards: ActionCardProps[];
  vitalsMetrics: MetricBlockProps[];
}

const NEEDS_FLEX_RE = /grocer|food|fuel|gas|transit|health|medical|child|daycare|pharma/i;

/**
 * Integer basis points: 10000 = 100.00%. Returns 0 when denominator is 0.
 */
export function computeBps(numerator: number, denominator: number): number {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator === 0) {
    return 0;
  }
  return Math.round((numerator * 10000) / denominator);
}

/**
 * Largest-remainder (Hamilton) basis-point distribution.
 * Guarantees sum(result) === totalTargetBps whenever sum(amounts) > 0,
 * and all 0s when sum(amounts) <= 0.
 * Ties in remainder are broken deterministically by lowest array index.
 */
export function distributeShareBps(
  amounts: readonly number[],
  totalTargetBps = 10000,
): number[] {
  const safe = amounts.map((n) => (Number.isFinite(n) && n > 0 ? Math.round(n) : 0));
  const total = safe.reduce((acc, n) => acc + n, 0);
  if (total <= 0) return safe.map(() => 0);

  const shares = safe.map((n) => Math.floor((n * totalTargetBps) / total));
  const remainders = safe.map((n, index) => ({
    index,
    rem: (n * totalTargetBps) % total,
  }));

  const deficit = totalTargetBps - shares.reduce((acc, s) => acc + s, 0);
  remainders.sort((a, b) => b.rem - a.rem || a.index - b.index);
  for (let i = 0; i < deficit; i += 1) {
    shares[remainders[i].index] += 1;
  }
  return shares;
}

export interface RebalanceTransferPreview {
  fromBeforeCents: number;
  fromAfterCents: number;
  toBeforeCents: number;
  toAfterCents: number;
  maxTransferCents: number;
}

/**
 * Deterministic preview for rebalance transfers without floating-point or UI arithmetic.
 */
export function previewRebalanceTransfer(
  fromBeforeCents: number,
  toBeforeCents: number,
  amountCents: number,
  defaultAmountCents: number,
): RebalanceTransferPreview {
  const safeFrom = Math.round(fromBeforeCents);
  const safeTo = Math.round(toBeforeCents);
  const safeAmount = Math.max(0, Math.round(amountCents));
  const safeDefault = Math.round(defaultAmountCents);
  const maxTransferCents = Math.max(safeDefault, safeFrom);
  return {
    fromBeforeCents: safeFrom,
    fromAfterCents: safeFrom - safeAmount,
    toBeforeCents: safeTo,
    toAfterCents: safeTo + safeAmount,
    maxTransferCents,
  };
}

export function classifyCategoryCashFlowBucket(
  cat: Category,
  group?: CategoryGroup,
): CashFlowBucketKey {
  const tier = inferCategoryTier(cat, group);
  if (tier === 'bill') return 'bills';
  if (tier === 'goal') return 'savings';
  const combined = `${group?.name ?? ''} ${cat.name}`;
  return NEEDS_FLEX_RE.test(combined) ? 'needs' : 'discretionary';
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

export function getMonthPacePct(selectedMonth: string, asOfDate: string): number {
  const currentMonth = getMonthFromDate(asOfDate);
  if (selectedMonth < currentMonth) return 100;
  if (selectedMonth > currentMonth) return 0;
  const { year, monthIndex } = parseMonthKey(selectedMonth);
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const day = Number.parseInt(asOfDate.slice(8, 10), 10) || 1;
  return Math.max(0, Math.min(100, Math.round((day / Math.max(1, daysInMonth)) * 100)));
}

function shortMonthLabel(monthKey: string): string {
  const { monthIndex } = parseMonthKey(monthKey);
  return SHORT_MONTHS[((monthIndex % 12) + 12) % 12] ?? monthKey;
}

function getBudgetContextMaps(state: BudgetState) {
  const accountMap = new Map(state.accounts.map((a) => [a.id, a]));
  const groupMap = new Map(state.categoryGroups.map((g) => [g.id, g]));
  const catMap = new Map(state.categories.map((c) => [c.id, c]));
  const incomeGroupIds = new Set(
    state.categoryGroups.filter((g) => g.isIncomeGroup).map((g) => g.id),
  );
  const incomeCatIds = new Set(
    state.categories.filter((c) => incomeGroupIds.has(c.groupId)).map((c) => c.id),
  );
  return {
    accountMap, groupMap, catMap, incomeCatIds,
  };
}

function getExpenseLines(tx: Transaction): Array<{ categoryId: string | null; amount: number }> {
  if (tx.transferAccountId) return [];
  if (tx.splits && tx.splits.length > 0) {
    return tx.splits.map((s) => ({ categoryId: s.categoryId, amount: s.amount }));
  }
  return [{ categoryId: tx.categoryId, amount: tx.amount }];
}

function sumMonthlySpending(
  state: BudgetState,
  months: string[],
  categoryId?: string,
): Record<string, number> {
  const { accountMap, catMap, incomeCatIds } = getBudgetContextMaps(state);
  const targetMonths = new Set(months);
  const totals: Record<string, number> = {};
  for (const m of months) totals[m] = 0;

  for (const tx of state.transactions) {
    const acc = accountMap.get(tx.accountId);
    if (!acc || acc.includeInBudget === false) continue;
    const m = getMonthFromDate(tx.date);
    if (!targetMonths.has(m)) continue;

    for (const line of getExpenseLines(tx)) {
      if (!line.categoryId || line.amount >= 0) continue;
      if (categoryId && line.categoryId !== categoryId) continue;
      const cat = catMap.get(line.categoryId);
      if (!cat || cat.isCreditCardPayment || incomeCatIds.has(cat.id)) continue;
      totals[m] += Math.abs(line.amount);
    }
  }
  return totals;
}

function buildEnvelopeProps(
  cat: Category,
  monthData: MonthComputed,
  pacePct: number,
) {
  const comp = monthData.categories[cat.id];
  const spentCents = Math.max(0, -(comp?.activity ?? 0));
  const availableCents = comp?.available ?? 0;
  const limitCents = Math.max(0, (comp?.carryover ?? 0) + (comp?.assigned ?? 0));

  let status: 'on_pace' | 'tight' | 'overspent' = 'on_pace';
  if (availableCents < 0) {
    status = 'overspent';
  } else if (limitCents > 0) {
    const spendPct = (spentCents / limitCents) * 100;
    if (spendPct > Math.max(pacePct + 12, 85)) {
      status = 'tight';
    }
  }

  const fillPctBps = Math.max(0, Math.min(10000, computeBps(spentCents, limitCents)));

  return {
    categoryId: cat.id,
    name: cat.name,
    spentCents,
    limitCents,
    availableCents,
    pacePct,
    fillPctBps,
    status,
  };
}

function buildCategoryTrendPoints(
  state: BudgetState,
  selectedMonth: string,
  categoryId?: string,
) {
  const months = [
    addMonths(selectedMonth, -3),
    addMonths(selectedMonth, -2),
    addMonths(selectedMonth, -1),
    selectedMonth,
  ];
  const totals = sumMonthlySpending(state, months, categoryId);
  return months.map((m) => ({
    month: m,
    label: shortMonthLabel(m),
    amountCents: totals[m] ?? 0,
    isCurrent: m === selectedMonth,
  }));
}

export function buildMonthlySummaryBlocks(
  state: BudgetState,
  selectedMonth: string,
  asOfDate: string,
): ChatBlock[] {
  const allMonths = computeAllMonths(state, selectedMonth);
  const monthData = allMonths[selectedMonth];
  const points = buildCategoryTrendPoints(state, selectedMonth);
  const currentSpend = points[points.length - 1]?.amountCents ?? 0;
  const prior = points.slice(0, 3).map((p) => p.amountCents).filter((v) => v > 0);
  const avgPrior = prior.length > 0
    ? Math.round(prior.reduce((s, n) => s + n, 0) / prior.length)
    : currentSpend;
  const deltaPct = avgPrior > 0
    ? Math.round(((currentSpend - avgPrior) / avgPrior) * 1000) / 10
    : 0;

  const { groupMap, incomeCatIds } = getBudgetContextMaps(state);
  const pacePct = getMonthPacePct(selectedMonth, asOfDate);

  const topFlex = state.categories
    .filter((c) => !c.isCreditCardPayment && !incomeCatIds.has(c.id))
    .filter((c) => inferCategoryTier(c, groupMap.get(c.groupId)) === 'flex')
    .map((c) => ({
      cat: c,
      spent: Math.max(0, -(monthData?.categories[c.id]?.activity ?? 0)),
      assigned: monthData?.categories[c.id]?.assigned ?? 0,
    }))
    .sort((a, b) => b.spent - a.spent || b.assigned - a.assigned)[0];

  const rta = monthData?.readyToAssign ?? 0;
  const blocks: unknown[] = [
    {
      type: 'text',
      content: `You've spent ${formatCents(currentSpend)} so far in ${shortMonthLabel(selectedMonth)} (${deltaPct >= 0 ? `+${deltaPct}` : deltaPct}% vs. your 3-month average of ${formatCents(avgPrior)}), with ${formatCents(rta)} in Cash to Plan.`,
    },
    {
      type: 'ui',
      component: 'kpi_delta',
      version: 1,
      props: {
        label: `${shortMonthLabel(selectedMonth)} Total Spending`,
        valueCents: currentSpend,
        deltaPct,
        comparisonLabel: 'vs 3-mo avg',
        tone: deltaPct <= 0 ? 'positive' : 'negative',
        subtitle: `3-month average: ${formatCents(avgPrior)}`,
      },
    },
    {
      type: 'ui',
      component: 'mini_trend',
      version: 1,
      props: {
        title: '4-Month Spending Pace',
        subtitle: 'All on-budget expense categories',
        points,
      },
    },
  ];

  if (topFlex && monthData) {
    blocks.push({
      type: 'ui',
      component: 'envelope_bar',
      version: 1,
      props: buildEnvelopeProps(topFlex.cat, monthData, pacePct),
    });
  }

  return blocks.map(validateAndSanitizeBlock);
}

export function buildCheckCategoryBlocks(
  state: BudgetState,
  selectedMonth: string,
  asOfDate: string,
  query = 'dining',
): ChatBlock[] {
  const {
    accountMap, groupMap, catMap, incomeCatIds,
  } = getBudgetContextMaps(state);
  const allMonths = computeAllMonths(state, selectedMonth);
  const monthData = allMonths[selectedMonth];
  const normQuery = query.trim().toLowerCase();

  const eligible = state.categories.filter((c) => !c.isCreditCardPayment && !incomeCatIds.has(c.id));
  let targetCat = eligible.find((c) => c.name.toLowerCase().includes(normQuery));
  if (!targetCat && normQuery === 'dining') {
    targetCat = eligible.find((c) => /restaurant|dining|eat|food|takeout/i.test(c.name));
  }
  if (!targetCat) {
    targetCat = eligible
      .filter((c) => inferCategoryTier(c, groupMap.get(c.groupId)) === 'flex')
      .sort(
        (a, b) => (monthData?.categories[a.id]?.activity ?? 0) - (monthData?.categories[b.id]?.activity ?? 0),
      )[0] ?? eligible[0];
  }

  if (!targetCat || !monthData) {
    return [
      {
        type: 'text',
        content: 'No expense categories were found in your budget yet. Add a category or import transactions to inspect spending.',
      },
    ];
  }

  const pacePct = getMonthPacePct(selectedMonth, asOfDate);
  const envelopeProps = buildEnvelopeProps(targetCat, monthData, pacePct);
  const points = buildCategoryTrendPoints(state, selectedMonth, targetCat.id);

  const recentRows = state.transactions
    .filter((tx) => {
      const acc = accountMap.get(tx.accountId);
      if (!acc || acc.includeInBudget === false || tx.transferAccountId) return false;
      if (tx.splits && tx.splits.length > 0) {
        return tx.splits.some((s) => s.categoryId === targetCat.id);
      }
      return tx.categoryId === targetCat.id;
    })
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))
    .slice(0, 5)
    .map((tx) => {
      const matchedSplit = tx.splits?.find((s) => s.categoryId === targetCat.id);
      const amt = matchedSplit ? matchedSplit.amount : tx.amount;
      return {
        id: tx.id,
        merchant: tx.payee,
        date: tx.date,
        amountCents: amt,
        categoryName: catMap.get(targetCat.id)?.name ?? targetCat.name,
      };
    });

  const blocks: unknown[] = [
    {
      type: 'text',
      content: `${targetCat.name} is at ${formatCents(envelopeProps.spentCents)} spent of ${formatCents(envelopeProps.limitCents)} planned (${formatCents(envelopeProps.availableCents)} left, ${pacePct}% through ${shortMonthLabel(selectedMonth)}).`,
    },
    {
      type: 'ui',
      component: 'envelope_bar',
      version: 1,
      props: envelopeProps,
    },
    {
      type: 'ui',
      component: 'mini_trend',
      version: 1,
      props: {
        title: `${targetCat.name} · 4-Month Trend`,
        categoryId: targetCat.id,
        categoryName: targetCat.name,
        points,
      },
    },
  ];

  if (recentRows.length > 0) {
    blocks.push({
      type: 'ui',
      component: 'tx_slice',
      version: 1,
      props: {
        title: `Recent ${targetCat.name} Transactions`,
        rows: recentRows,
      },
    });
  }

  return blocks.map(validateAndSanitizeBlock);
}

export function buildFlagSubscriptionsBlocks(
  state: BudgetState,
  asOfDate: string,
): ChatBlock[] {
  const { accountMap, catMap } = getBudgetContextMaps(state);
  const drifts = detectRecurringDrift(state, asOfDate);

  // Also collect steady monthly-looking payees from recent charges so tx_slice is always concrete
  const byPayee = new Map<string, Transaction[]>();
  for (const tx of state.transactions) {
    const acc = accountMap.get(tx.accountId);
    if (!acc || acc.includeInBudget === false || tx.transferAccountId || tx.amount >= 0) continue;
    const norm = tx.payee.trim().toLowerCase();
    if (!norm || norm === 'reconciliation balance adjustment') continue;
    const list = byPayee.get(norm) ?? [];
    list.push(tx);
    byPayee.set(norm, list);
  }

  const recurringRows: Array<{
    id: string;
    merchant: string;
    date: string;
    amountCents: number;
    categoryName: string;
  }> = [];

  for (const d of drifts) {
    const txs = (byPayee.get(d.payee) ?? []).slice().sort((a, b) => b.date.localeCompare(a.date));
    const latest = txs[0];
    if (!latest) continue;
    recurringRows.push({
      id: latest.id,
      merchant: d.deltaCents > 0
        ? `${d.displayPayee} (+${formatCents(d.deltaCents)})`
        : d.displayPayee,
      date: latest.date,
      amountCents: latest.amount,
      categoryName: latest.categoryId ? (catMap.get(latest.categoryId)?.name ?? 'Subscription') : 'Recurring',
    });
  }

  if (recurringRows.length < 3) {
    for (const sched of state.scheduledTransactions ?? []) {
      if (sched.paused || sched.amount >= 0 || sched.transferAccountId) continue;
      if (recurringRows.some((r) => r.merchant.toLowerCase().includes(sched.payee.trim().toLowerCase()))) {
        continue;
      }
      recurringRows.push({
        id: `sched_${sched.id}`,
        merchant: toDisplayTitleCase(sched.payee),
        date: sched.nextDate,
        amountCents: sched.amount,
        categoryName: sched.categoryId ? (catMap.get(sched.categoryId)?.name ?? 'Bill') : 'Recurring',
      });
      if (recurringRows.length >= 5) break;
    }
  }

  const sliced = recurringRows.slice(0, 5);
  const totalRecurringCents = sliced.reduce((sum, r) => sum + Math.abs(r.amountCents), 0);
  const creepAlerts = drifts.filter((d) => d.deltaCents >= 300 && d.deltaPct >= 5);
  const maxDriftPct = creepAlerts.length > 0 ? Math.max(...creepAlerts.map((d) => d.deltaPct)) : 0;

  const summaryText = creepAlerts.length > 0
    ? `Flagged ${creepAlerts.length} recurring ${creepAlerts.length === 1 ? 'charge' : 'charges'} with price creep (up to +${maxDriftPct}%), including ${creepAlerts[0].displayPayee} (${formatCents(creepAlerts[0].previousCents)} -> ${formatCents(creepAlerts[0].latestCents)}).`
    : `Scanned your recurring charges across ${sliced.length} items totaling ${formatCents(totalRecurringCents)}/cycle — no sudden price creep detected.`;

  const blocks: unknown[] = [
    { type: 'text', content: summaryText },
    {
      type: 'ui',
      component: 'kpi_delta',
      version: 1,
      props: {
        label: 'Tracked Recurring Snapshot',
        valueCents: totalRecurringCents,
        deltaPct: maxDriftPct,
        comparisonLabel: creepAlerts.length > 0 ? 'max price hike' : 'vs prior cycle',
        tone: creepAlerts.length > 0 ? 'negative' : 'positive',
        subtitle: `${creepAlerts.length} price-creep ${creepAlerts.length === 1 ? 'alert' : 'alerts'}`,
      },
    },
  ];

  if (sliced.length > 0) {
    blocks.push({
      type: 'ui',
      component: 'tx_slice',
      version: 1,
      props: {
        title: 'Recurring & Flagged Charges',
        rows: sliced,
      },
    });
  }

  return blocks.map(validateAndSanitizeBlock);
}

export function buildRebalancePlanBlocks(
  state: BudgetState,
  selectedMonth: string,
  asOfDate: string,
): ChatBlock[] {
  const allMonths = computeAllMonths(state, selectedMonth);
  const monthData = allMonths[selectedMonth];
  if (!monthData) {
    return [{ type: 'text', content: 'No monthly budget data is loaded yet.' }];
  }

  const { groupMap, catMap, incomeCatIds } = getBudgetContextMaps(state);
  const memory = resolveHouseholdMemory(state);
  const protectedSet = new Set(memory.protectedCategoryIds);
  const intel = generateHouseholdIntelligence(state, monthData, selectedMonth, asOfDate);

  let fromId: string | null = null;
  let fromName = '';
  let toId: string | null = null;
  let toName = '';
  let amountCents = 0;
  let rationale = '';

  const moveProp = intel.proposals.find((p) => p.action.type === 'move_money');
  const assignProp = intel.proposals.find((p) => p.action.type === 'assign_rta');

  if (moveProp && moveProp.action.type === 'move_money') {
    fromId = moveProp.action.fromId;
    fromName = catMap.get(fromId)?.name ?? 'Flexible Envelope';
    toId = moveProp.action.toId;
    toName = catMap.get(toId)?.name ?? 'Category';
    amountCents = moveProp.action.amountCents;
    rationale = moveProp.rationale;
  } else if (assignProp && assignProp.action.type === 'assign_rta') {
    fromId = 'rta';
    fromName = 'Cash to Plan';
    toId = assignProp.action.categoryId;
    toName = catMap.get(toId)?.name ?? 'Category';
    amountCents = assignProp.action.amountCents;
    rationale = assignProp.rationale;
  } else {
    // Everything is healthy: propose shifting 10% of the largest non-protected flex surplus to the top underfunded bill/goal
    const flexDonor = state.categories
      .filter((c) => !c.isCreditCardPayment && !incomeCatIds.has(c.id) && !protectedSet.has(c.id))
      .filter((c) => inferCategoryTier(c, groupMap.get(c.groupId)) === 'flex')
      .map((c) => ({ cat: c, avail: monthData.categories[c.id]?.available ?? 0 }))
      .filter((x) => x.avail >= 1000)
      .sort((a, b) => b.avail - a.avail)[0];

    const recipient = state.categories
      .filter((c) => !c.isCreditCardPayment && !incomeCatIds.has(c.id))
      .filter((c) => c.id !== flexDonor?.cat.id)
      .map((c) => ({
        cat: c,
        underfunded: monthData.categories[c.id]?.targetUnderfunded ?? 0,
        tier: inferCategoryTier(c, groupMap.get(c.groupId)),
      }))
      .sort((a, b) => b.underfunded - a.underfunded || (a.tier === 'bill' ? -1 : 1))[0];

    if (recipient && monthData.readyToAssign >= 1000) {
      fromId = 'rta';
      fromName = 'Cash to Plan';
      toId = recipient.cat.id;
      toName = recipient.cat.name;
      amountCents = Math.min(monthData.readyToAssign, Math.max(1000, recipient.underfunded || 2500));
      rationale = `${toName} can absorb ${formatCents(amountCents)} from your unallocated Cash to Plan.`;
    } else if (flexDonor && recipient) {
      fromId = flexDonor.cat.id;
      fromName = flexDonor.cat.name;
      toId = recipient.cat.id;
      toName = recipient.cat.name;
      amountCents = Math.min(flexDonor.avail, Math.max(1000, Math.min(5000, Math.round(flexDonor.avail * 0.15))));
      rationale = `Your envelopes look healthy. Shifting ${formatCents(amountCents)} from ${fromName} reinforces ${toName} without touching protected categories.`;
    }
  }

  if (!fromId || !toId || amountCents <= 0) {
    return [
      {
        type: 'text',
        content: 'All envelopes are balanced and no surplus is currently available to move.',
      },
    ];
  }

  const fromBeforeCents = fromId === 'rta'
    ? monthData.readyToAssign
    : (monthData.categories[fromId]?.available ?? 0);
  const toBeforeCents = monthData.categories[toId]?.available ?? 0;
  const toCat = catMap.get(toId);
  const pacePct = getMonthPacePct(selectedMonth, asOfDate);

  const blocks: unknown[] = [
    {
      type: 'text',
      content: `Ready to move ${formatCents(amountCents)} from ${fromName} into ${toName}. Approve below to apply it directly to your live budget.`,
    },
    {
      type: 'ui',
      component: 'rebalance_action',
      version: 1,
      props: {
        id: `rebal_${selectedMonth}_${fromId}_${toId}_${amountCents}`,
        month: selectedMonth,
        fromId,
        fromName,
        toId,
        toName,
        amountCents,
        fromBeforeCents,
        fromAfterCents: fromBeforeCents - amountCents,
        toBeforeCents,
        toAfterCents: toBeforeCents + amountCents,
        rationale,
      },
    },
  ];

  if (toCat) {
    blocks.push({
      type: 'ui',
      component: 'envelope_bar',
      version: 1,
      props: buildEnvelopeProps(toCat, monthData, pacePct),
    });
  }

  return blocks.map(validateAndSanitizeBlock);
}

function buildContextualFollowUps(
  topic: DeterministicScriptId | 'drilldown',
  focusLabel?: string,
): FollowUpChip[] {
  if (topic === 'cash_flow_map') {
    return [
      {
        id: 'fu_triage',
        label: 'Review unreviewed',
        prompt: 'What needs review?',
        scriptId: 'triage_transactions',
      },
      {
        id: 'fu_workspace',
        label: 'Workspace snapshot',
        prompt: 'Show my workspace snapshot.',
        scriptId: 'workspace_snapshot',
      },
      {
        id: 'fu_whatif_cut',
        label: 'Cut Dining 15%',
        prompt: 'What if I cut dining by 15%?',
      },
    ];
  }

  if (topic === 'triage_transactions') {
    return [
      {
        id: 'fu_cashflow',
        label: 'Cash-Flow Map',
        prompt: 'Show my cash-flow map',
        scriptId: 'cash_flow_map',
      },
      {
        id: 'fu_workspace',
        label: 'Action Items',
        prompt: 'Show my workspace snapshot.',
        scriptId: 'workspace_snapshot',
      },
      {
        id: 'fu_rebalance',
        label: 'Rebalance Plan',
        prompt: 'Suggest a safe envelope rebalance plan.',
        scriptId: 'rebalance_plan',
      },
    ];
  }

  if (topic === 'workspace_snapshot') {
    return [
      {
        id: 'fu_cashflow',
        label: 'Cash-Flow Map',
        prompt: 'Show my cash-flow map',
        scriptId: 'cash_flow_map',
      },
      {
        id: 'fu_triage',
        label: 'What needs review?',
        prompt: 'What needs review?',
        scriptId: 'triage_transactions',
      },
      {
        id: 'fu_whatif_income',
        label: 'Model +$500 income',
        prompt: 'What if my income goes up $500?',
      },
    ];
  }

  if (topic === 'morning_pulse') {
    return [
      {
        id: 'fu_dining',
        label: 'Check Dining pace',
        prompt: 'How is Dining trending this month?',
        scriptId: 'check_dining',
      },
      {
        id: 'fu_whatif_400',
        label: 'What if I spend $400?',
        prompt: 'What if I spend $400 on a weekend trip?',
        scriptId: 'what_if_sim',
      },
      {
        id: 'fu_rebalance',
        label: 'Open Rebalance Plan',
        prompt: 'Suggest a safe envelope rebalance plan.',
        scriptId: 'rebalance_plan',
      },
    ];
  }

  if (topic === 'what_if_sim') {
    return [
      {
        id: 'fu_rebalance',
        label: 'Cover from surplus',
        prompt: 'Suggest a safe envelope rebalance plan.',
        scriptId: 'rebalance_plan',
      },
      {
        id: 'fu_summary',
        label: 'Monthly Summary',
        prompt: 'Show my monthly spending summary.',
        scriptId: 'monthly_summary',
      },
      {
        id: 'fu_pulse',
        label: 'Back to Morning Pulse',
        prompt: 'Show my Morning Pulse.',
        scriptId: 'morning_pulse',
      },
    ];
  }

  if (topic === 'check_dining') {
    return [
      {
        id: 'fu_whatif_dining',
        label: 'Simulate $250 dinner out',
        prompt: 'What if I spend $250 extra on Dining?',
      },
      {
        id: 'fu_rebalance',
        label: 'Rebalance envelopes',
        prompt: 'Suggest a safe envelope rebalance plan.',
        scriptId: 'rebalance_plan',
      },
      {
        id: 'fu_summary',
        label: 'Full Monthly Summary',
        prompt: 'Show my monthly spending summary.',
        scriptId: 'monthly_summary',
      },
    ];
  }

  if (topic === 'flag_subscriptions') {
    return [
      {
        id: 'fu_summary',
        label: 'Compare 4-month total',
        prompt: 'Show my monthly spending summary.',
        scriptId: 'monthly_summary',
      },
      {
        id: 'fu_rebalance',
        label: 'Shift cash to bills',
        prompt: 'Suggest a safe envelope rebalance plan.',
        scriptId: 'rebalance_plan',
      },
      {
        id: 'fu_pulse',
        label: 'Checking runway pulse',
        prompt: 'Show my Morning Pulse.',
        scriptId: 'morning_pulse',
      },
    ];
  }

  if (topic === 'rebalance_plan') {
    return [
      {
        id: 'fu_whatif',
        label: 'Test $400 purchase',
        prompt: 'What if I spend $400 on a weekend trip?',
        scriptId: 'what_if_sim',
      },
      {
        id: 'fu_summary',
        label: 'Monthly Summary',
        prompt: 'Show my monthly spending summary.',
        scriptId: 'monthly_summary',
      },
      {
        id: 'fu_pulse',
        label: 'Morning Pulse',
        prompt: 'Show my Morning Pulse.',
        scriptId: 'morning_pulse',
      },
    ];
  }

  if (topic === 'drilldown') {
    const scope = focusLabel ? ` for ${focusLabel}` : '';
    return [
      {
        id: 'fu_summary',
        label: 'Back to 4-Month Trend',
        prompt: 'Show my monthly spending summary.',
        scriptId: 'monthly_summary',
      },
      {
        id: 'fu_subs',
        label: 'Audit recurring bills',
        prompt: 'Flag any recurring subscription creep.',
        scriptId: 'flag_subscriptions',
      },
      {
        id: 'fu_whatif',
        label: `Simulate $400 impact${scope}`,
        prompt: focusLabel
          ? `What if I spend $400 in ${focusLabel}?`
          : 'What if I spend $400 on a weekend trip?',
      },
    ];
  }

  return [
    {
      id: 'fu_dining',
      label: 'Check Dining pace',
      prompt: 'How is Dining trending this month?',
      scriptId: 'check_dining',
    },
    {
      id: 'fu_subs',
      label: 'Flag Subscriptions',
      prompt: 'Flag any recurring subscription creep.',
      scriptId: 'flag_subscriptions',
    },
    {
      id: 'fu_whatif',
      label: 'Run What-If ($400)',
      prompt: 'What if I spend $400 on a weekend trip?',
      scriptId: 'what_if_sim',
    },
  ];
}

export function buildMorningPulseBlocks(
  state: BudgetState,
  selectedMonth: string,
  asOfDate: string,
): ChatBlock[] {
  const allMonths = computeAllMonths(state, selectedMonth);
  const monthData = allMonths[selectedMonth];
  const primaryAccount = getPrimaryCheckingAccount(state.accounts);
  const cashFlow = primaryAccount
    ? computeAccountCashFlow(state, primaryAccount.id, asOfDate, 30, monthData)
    : null;

  const { groupMap, catMap, incomeCatIds } = getBudgetContextMaps(state);
  const pacePct = getMonthPacePct(selectedMonth, asOfDate);
  const points = buildCategoryTrendPoints(state, selectedMonth);
  const currentSpend = points[points.length - 1]?.amountCents ?? 0;

  let urgentCat: Category | undefined;
  if (monthData) {
    const ranked = state.categories
      .filter((c) => !c.isCreditCardPayment && !incomeCatIds.has(c.id))
      .map((cat) => {
        const comp = monthData.categories[cat.id];
        const available = comp?.available ?? 0;
        const limit = Math.max(0, (comp?.carryover ?? 0) + (comp?.assigned ?? 0));
        const spent = Math.max(0, -(comp?.activity ?? 0));
        const overspentScore = available < 0 ? 1000000 + Math.abs(available) : 0;
        const paceRatio = limit > 0 ? (spent / limit) * 100 - pacePct : 0;
        return {
          cat,
          score: overspentScore + Math.round(paceRatio * 100) + Math.round(spent / 100),
        };
      })
      .sort((a, b) => b.score - a.score);
    urgentCat = ranked[0]?.cat;
  }

  let kpiBlock: Record<string, unknown>;
  let leadSentence: string;

  if (cashFlow && primaryAccount) {
    const billsCents = cashFlow.billsBeforeNextPaycheck.reduce(
      (sum, ev) => sum + Math.abs(ev.amount),
      0,
    );
    const cushion = Math.max(0, cashFlow.safetyCushion);
    const deltaPct = cushion > 0
      ? Math.round(((cashFlow.lowestBalance - cushion) / cushion) * 1000) / 10
      : 0;
    const paydayNote = cashFlow.nextPaydaySummary
      ? `Next payday ${cashFlow.nextPaydaySummary.date} (+${formatCents(cashFlow.nextPaydaySummary.totalAmount)})`
      : '30-day checking projection';

    kpiBlock = {
      type: 'ui',
      component: 'kpi_delta',
      version: 1,
      props: {
        label: `${primaryAccount.name} Low Point`,
        valueCents: cashFlow.lowestBalance,
        deltaPct,
        comparisonLabel: 'vs safety cushion',
        tone: cashFlow.lowestBalance >= cushion ? 'positive' : 'negative',
        subtitle: `${paydayNote} · ${formatCents(billsCents)} bills before payday`,
      },
    };
    leadSentence = `Morning Pulse for ${shortMonthLabel(selectedMonth)}: ${primaryAccount.name} holds ${formatCents(cashFlow.startingBalance)} with ${formatCents(billsCents)} in bills before payday and ${formatCents(currentSpend)} spent so far.`;
  } else {
    kpiBlock = {
      type: 'ui',
      component: 'kpi_delta',
      version: 1,
      props: {
        label: `${shortMonthLabel(selectedMonth)} Spending`,
        valueCents: currentSpend,
        deltaPct: 0,
        comparisonLabel: `${pacePct}% of month elapsed`,
        tone: 'neutral',
        subtitle: `Ready to assign: ${formatCents(monthData?.readyToAssign ?? 0)}`,
      },
    };
    leadSentence = `Morning Pulse for ${shortMonthLabel(selectedMonth)}: you've spent ${formatCents(currentSpend)} so far (${pacePct}% through the month).`;
  }

  const blocks: unknown[] = [
    { type: 'text', content: leadSentence },
    kpiBlock,
  ];

  if (urgentCat && monthData) {
    blocks.push({
      type: 'ui',
      component: 'envelope_bar',
      version: 1,
      props: buildEnvelopeProps(urgentCat, monthData, pacePct),
    });
  }

  const intel = monthData
    ? generateHouseholdIntelligence(state, monthData, selectedMonth, asOfDate)
    : null;
  const moveProp = intel?.proposals.find((p) => p.action.type === 'move_money');

  if (moveProp && moveProp.action.type === 'move_money' && monthData) {
    const fromName = catMap.get(moveProp.action.fromId)?.name ?? 'Flexible Envelope';
    const toName = catMap.get(moveProp.action.toId)?.name ?? 'Category';
    const fromBefore = monthData.categories[moveProp.action.fromId]?.available ?? 0;
    const toBefore = monthData.categories[moveProp.action.toId]?.available ?? 0;
    blocks.push({
      type: 'ui',
      component: 'rebalance_action',
      version: 1,
      props: {
        id: `pulse_rebal_${selectedMonth}_${moveProp.action.fromId}_${moveProp.action.toId}`,
        month: selectedMonth,
        fromId: moveProp.action.fromId,
        fromName,
        toId: moveProp.action.toId,
        toName,
        amountCents: moveProp.action.amountCents,
        fromBeforeCents: fromBefore,
        fromAfterCents: fromBefore - moveProp.action.amountCents,
        toBeforeCents: toBefore,
        toAfterCents: toBefore + moveProp.action.amountCents,
        rationale: moveProp.rationale,
      },
    });
  } else {
    const firstFlex = state.categories.find(
      (c) => !c.isCreditCardPayment && !incomeCatIds.has(c.id) && inferCategoryTier(c, groupMap.get(c.groupId)) === 'flex',
    );
    blocks.push({
      type: 'ui',
      component: 'mini_trend',
      version: 1,
      props: {
        title: firstFlex ? `${firstFlex.name} · 4-Month Trend` : '4-Month Spending Pace',
        subtitle: 'Click any bar to inspect that month',
        categoryId: firstFlex?.id,
        categoryName: firstFlex?.name,
        points: firstFlex
          ? buildCategoryTrendPoints(state, selectedMonth, firstFlex.id)
          : points,
      },
    });
  }

  return blocks.map(validateAndSanitizeBlock);
}

export function buildWhatIfSimBlocks(
  state: BudgetState,
  selectedMonth: string,
  asOfDate: string,
  amountCents = 40000,
  scenarioLabel = 'Planned extra spend',
  categoryQuery?: string,
): ChatBlock[] {
  const allMonths = computeAllMonths(state, selectedMonth);
  const monthData = allMonths[selectedMonth];
  const primaryAccount = getPrimaryCheckingAccount(state.accounts);
  const cashFlow = primaryAccount
    ? computeAccountCashFlow(state, primaryAccount.id, asOfDate, 30, monthData)
    : null;
  const accountBalances = computeAccountBalances(state);

  const fallbackCashCents = state.accounts
    .filter((a) => !a.closed && a.includeInBudget !== false && a.type !== 'credit')
    .reduce((sum, a) => sum + (accountBalances[a.id]?.workingBalance ?? 0), 0);

  const currentCashCents = cashFlow ? cashFlow.startingBalance : fallbackCashCents;
  const billsBeforePaydayCents = cashFlow
    ? cashFlow.billsBeforeNextPaycheck.reduce((sum, ev) => sum + Math.abs(ev.amount), 0)
    : 0;
  const safetyCushionCents = Math.max(0, cashFlow?.safetyCushion ?? 50000);
  const nextPaydayDate = cashFlow?.nextPaydaySummary?.date ?? cashFlow?.nextPaycheck?.date ?? null;
  const nextPaydayAmountCents = Math.max(
    0,
    cashFlow?.nextPaydaySummary?.totalAmount ?? cashFlow?.nextPaycheck?.amount ?? 0,
  );
  const safeDefaultAmount = Math.max(100, Math.round(amountCents));
  const rawCeiling = Math.max(100000, Math.round(Math.max(currentCashCents, safeDefaultAmount) * 1.25));
  const maxAmountCents = Math.max(
    safeDefaultAmount,
    Math.min(Math.max(500000, safeDefaultAmount), Math.ceil(rawCeiling / 5000) * 5000),
  );

  const { incomeCatIds } = getBudgetContextMaps(state);
  const eligibleCats = state.categories.filter((c) => !c.isCreditCardPayment && !incomeCatIds.has(c.id));
  const matchedCat = categoryQuery
    ? eligibleCats.find((c) => c.name.toLowerCase().includes(categoryQuery.trim().toLowerCase()))
    : undefined;
  const matchedAvailable = matchedCat && monthData
    ? (monthData.categories[matchedCat.id]?.available ?? 0)
    : undefined;

  const accountName = primaryAccount?.name ?? 'Budget Cash';
  const prePaydayLeft = currentCashCents - billsBeforePaydayCents - safeDefaultAmount;
  let statusSummary = `keeps ${formatCents(prePaydayLeft)} before payday—safely above your ${formatCents(safetyCushionCents)} cushion`;
  if (prePaydayLeft < 0) {
    statusSummary = `would dip ${formatCents(Math.abs(prePaydayLeft))} below zero before payday`;
  } else if (prePaydayLeft < safetyCushionCents) {
    statusSummary = `leaves ${formatCents(prePaydayLeft)} before payday (below your ${formatCents(safetyCushionCents)} cushion)`;
  }

  const blocks: unknown[] = [
    {
      type: 'text',
      content: `Simulating ${formatCents(safeDefaultAmount)} (${scenarioLabel}) against ${accountName}: that ${statusSummary}. Drag the slider below to stress-test other amounts.`,
    },
    {
      type: 'ui',
      component: 'what_if_sim',
      version: 1,
      props: {
        scenarioLabel,
        defaultAmountCents: safeDefaultAmount,
        maxAmountCents,
        accountName,
        currentCashCents,
        billsBeforePaydayCents,
        safetyCushionCents,
        nextPaydayDate,
        nextPaydayAmountCents,
        categoryId: matchedCat?.id,
        categoryName: matchedCat?.name,
        categoryAvailableCents: matchedAvailable,
      },
    },
  ];

  if (matchedCat && monthData) {
    const pacePct = getMonthPacePct(selectedMonth, asOfDate);
    blocks.push({
      type: 'ui',
      component: 'envelope_bar',
      version: 1,
      props: buildEnvelopeProps(matchedCat, monthData, pacePct),
    });
  }

  return blocks.map(validateAndSanitizeBlock);
}

export function buildMonthDrilldownBlocks(
  state: BudgetState,
  targetMonth: string,
  asOfDate: string,
  categoryId?: string,
): SduiResponse {
  const start = performance.now();
  const { accountMap, catMap, incomeCatIds } = getBudgetContextMaps(state);
  const prevMonth = addMonths(targetMonth, -1);
  const totals = sumMonthlySpending(state, [prevMonth, targetMonth], categoryId);
  const monthSpent = totals[targetMonth] ?? 0;
  const prevSpent = totals[prevMonth] ?? 0;
  const deltaPct = prevSpent > 0
    ? Math.round(((monthSpent - prevSpent) / prevSpent) * 1000) / 10
    : 0;
  const catName = categoryId ? catMap.get(categoryId)?.name : undefined;

  const rows: Array<{
    id: string;
    merchant: string;
    date: string;
    amountCents: number;
    categoryName: string;
  }> = [];

  const monthLines: Array<{
    id: string;
    merchant: string;
    date: string;
    amountCents: number;
    categoryName: string;
    absAmount: number;
  }> = [];

  for (const tx of state.transactions) {
    const acc = accountMap.get(tx.accountId);
    if (!acc || acc.includeInBudget === false || tx.transferAccountId) continue;
    if (getMonthFromDate(tx.date) !== targetMonth) continue;

    getExpenseLines(tx).forEach((line, idx) => {
      if (!line.categoryId || line.amount >= 0) return;
      if (categoryId && line.categoryId !== categoryId) return;
      const cat = catMap.get(line.categoryId);
      if (!cat || cat.isCreditCardPayment || incomeCatIds.has(cat.id)) return;
      monthLines.push({
        id: `${tx.id}_${idx}`,
        merchant: tx.payee,
        date: tx.date,
        amountCents: line.amount,
        categoryName: cat.name,
        absAmount: Math.abs(line.amount),
      });
    });
  }

  const sortedLines = [...monthLines].sort(
    (a, b) => b.absAmount - a.absAmount || b.date.localeCompare(a.date),
  );
  const keepLines = sortedLines.slice(0, 5);
  keepLines.forEach((item) => {
    rows.push({
      id: item.id,
      merchant: item.merchant,
      date: item.date,
      amountCents: item.amountCents,
      categoryName: item.categoryName,
    });
  });

  if (sortedLines.length > 5) {
    const keptSumCents = keepLines.reduce((sum, item) => sum + item.amountCents, 0);
    const remainingAmountCents = -monthSpent - keptSumCents;
    rows.push({
      id: 'overflow_remaining',
      merchant: 'Other / Remaining',
      date: targetMonth,
      amountCents: remainingAmountCents,
      categoryName: catName ?? 'Multiple',
    });
  }

  const scopeLabel = catName ? `${catName} in ${shortMonthLabel(targetMonth)}` : `${shortMonthLabel(targetMonth)} Spending`;
  const rawBlocks: unknown[] = [
    {
      type: 'text',
      content: `${scopeLabel} totaled ${formatCents(monthSpent)}${prevSpent > 0 ? ` (${deltaPct >= 0 ? `+${deltaPct}` : deltaPct}% vs ${shortMonthLabel(prevMonth)})` : ''}. Here are the top transactions from ${shortMonthLabel(targetMonth)}:`,
    },
    {
      type: 'ui',
      component: 'kpi_delta',
      version: 1,
      props: {
        label: scopeLabel,
        valueCents: monthSpent,
        deltaPct,
        comparisonLabel: `vs ${shortMonthLabel(prevMonth)}`,
        tone: deltaPct <= 0 ? 'positive' : 'negative',
        subtitle: prevSpent > 0 ? `${shortMonthLabel(prevMonth)}: ${formatCents(prevSpent)}` : `As of ${asOfDate}`,
      },
    },
  ];

  if (rows.length > 0) {
    rawBlocks.push({
      type: 'ui',
      component: 'tx_slice',
      version: 1,
      props: {
        title: catName
          ? `Top ${catName} Outflows · ${shortMonthLabel(targetMonth)}`
          : `Top Outflows · ${shortMonthLabel(targetMonth)}`,
        rows,
      },
    });
  } else {
    rawBlocks.push({
      type: 'text',
      content: `No expense transactions were recorded${catName ? ` in ${catName}` : ''} during ${shortMonthLabel(targetMonth)}.`,
    });
  }

  const latencyMs = Math.max(1, Math.round(performance.now() - start));
  return {
    blocks: rawBlocks.map(validateAndSanitizeBlock),
    source: 'deterministic',
    latencyMs,
    followUps: buildContextualFollowUps('drilldown', catName),
  };
}

function parseAmountCentsFromPrompt(prompt: string): number {
  const match = /\$\s*([\d,]+(?:\.\d{1,2})?)/.exec(prompt);
  if (!match) return 40000;
  const numeric = Number.parseFloat(match[1].replace(/,/g, ''));
  if (!Number.isFinite(numeric) || numeric <= 0) return 40000;
  return Math.max(100, Math.round(numeric * 100));
}

// ---------------------------------------------------------------------------
// Unified Workspace & SDUI Deterministic Engines (version: 1)
// ---------------------------------------------------------------------------

const BUCKET_META: Array<{ key: CashFlowBucketKey; label: string }> = [
  { key: 'needs', label: 'Needs' },
  { key: 'bills', label: 'Bills' },
  { key: 'savings', label: 'Savings' },
  { key: 'discretionary', label: 'Discretionary' },
];

export function computeCashFlowMap(
  state: BudgetState,
  selectedMonth: string,
  monthData?: MonthComputed,
): CashFlowMapProps {
  const resolvedMonthData = monthData ?? computeAllMonths(state, selectedMonth)[selectedMonth];
  const { groupMap, incomeCatIds } = getBudgetContextMaps(state);

  const buckets: Record<CashFlowBucketKey, {
    allocatedCents: number;
    spentCents: number;
    remainingCents: number;
    categoryCount: number;
  }> = {
    needs: {
      allocatedCents: 0, spentCents: 0, remainingCents: 0, categoryCount: 0,
    },
    bills: {
      allocatedCents: 0, spentCents: 0, remainingCents: 0, categoryCount: 0,
    },
    savings: {
      allocatedCents: 0, spentCents: 0, remainingCents: 0, categoryCount: 0,
    },
    discretionary: {
      allocatedCents: 0, spentCents: 0, remainingCents: 0, categoryCount: 0,
    },
  };

  for (const cat of state.categories) {
    if (cat.isCreditCardPayment || incomeCatIds.has(cat.id)) continue;
    const grp = groupMap.get(cat.groupId);
    const bucketKey = classifyCategoryCashFlowBucket(cat, grp);
    const comp = resolvedMonthData?.categories[cat.id];
    const target = buckets[bucketKey];
    target.allocatedCents += Math.max(0, comp?.assigned ?? 0);
    target.spentCents += Math.max(0, -(comp?.activity ?? 0));
    target.remainingCents += comp?.available ?? 0;
    target.categoryCount += 1;
  }

  const shares = distributeShareBps(
    BUCKET_META.map((b) => buckets[b.key].allocatedCents),
    10000,
  );

  const nodes = BUCKET_META.map((b, idx): CashFlowMapNode => {
    const data = buckets[b.key];
    const utilizationBps = Math.max(0, computeBps(data.spentCents, data.allocatedCents));
    return {
      key: b.key,
      label: b.label,
      allocatedCents: data.allocatedCents,
      spentCents: data.spentCents,
      remainingCents: data.remainingCents,
      utilizationBps,
      utilizationBarFillBps: Math.min(10000, utilizationBps),
      shareBps: shares[idx] ?? 0,
      categoryCount: data.categoryCount,
      drillDownRef: {
        scope: 'tier_bucket',
        title: `${b.label} · ${shortMonthLabel(selectedMonth)}`,
        month: selectedMonth,
        bucket: b.key,
      },
    };
  }) as [CashFlowMapNode, CashFlowMapNode, CashFlowMapNode, CashFlowMapNode];

  const totalIncomeCents = Math.max(0, resolvedMonthData?.inflowsToRta ?? 0);
  const totalAllocatedCents = nodes.reduce((s, n) => s + n.allocatedCents, 0);
  const totalSpentCents = nodes.reduce((s, n) => s + n.spentCents, 0);
  const totalRemainingCents = nodes.reduce((s, n) => s + n.remainingCents, 0);
  const unallocatedCents = Math.max(0, totalIncomeCents - totalAllocatedCents);
  const shortfallCents = Math.max(0, totalAllocatedCents - totalIncomeCents);
  const isShortfall = totalAllocatedCents > totalIncomeCents;
  const unallocatedShareBps = Math.max(
    0,
    Math.min(10000, computeBps(unallocatedCents, totalIncomeCents)),
  );

  return CashFlowMapPropsSchema.parse({
    id: `cash_flow_map_${selectedMonth}`,
    month: selectedMonth,
    totalIncomeCents,
    totalAllocatedCents,
    totalSpentCents,
    totalRemainingCents,
    unallocatedCents,
    shortfallCents,
    isShortfall,
    unallocatedShareBps,
    nodes,
  });
}

function selectRebalanceDonor(
  state: BudgetState,
  monthData: MonthComputed,
  protectedSet: Set<string>,
  preferredTrimIds: string[],
  targetCategoryId: string,
  neededCents: number,
  reservedByDonor: Record<string, number>,
): { fromId: string; fromName: string; coverCents: number; fromBeforeCents: number } | null {
  const { groupMap, catMap, incomeCatIds } = getBudgetContextMaps(state);

  const rtaRemaining = monthData.readyToAssign - (reservedByDonor.rta ?? 0);
  if (rtaRemaining > 0) {
    return {
      fromId: 'rta',
      fromName: 'Cash to Plan',
      coverCents: Math.min(neededCents, rtaRemaining),
      fromBeforeCents: rtaRemaining,
    };
  }

  const candidateIds: string[] = [];
  for (const id of preferredTrimIds) {
    if (id !== targetCategoryId && !protectedSet.has(id)) {
      candidateIds.push(id);
    }
  }

  const flexSurplus: Array<{ id: string; available: number }> = [];
  for (const cat of state.categories) {
    if (cat.id === targetCategoryId || cat.isCreditCardPayment) continue;
    if (protectedSet.has(cat.id) || candidateIds.includes(cat.id)) continue;
    if (incomeCatIds.has(cat.id)) continue;
    const grp = groupMap.get(cat.groupId);
    const avail = (monthData.categories[cat.id]?.available ?? 0) - (reservedByDonor[cat.id] ?? 0);
    if (avail > 0 && inferCategoryTier(cat, grp) === 'flex') {
      flexSurplus.push({ id: cat.id, available: avail });
    }
  }
  flexSurplus.sort((a, b) => b.available - a.available || a.id.localeCompare(b.id));
  for (const item of flexSurplus) {
    candidateIds.push(item.id);
  }

  for (const donorId of candidateIds) {
    const cat = catMap.get(donorId);
    if (!cat) continue;
    const avail = (monthData.categories[donorId]?.available ?? 0) - (reservedByDonor[donorId] ?? 0);
    if (avail <= 0) continue;
    return {
      fromId: donorId,
      fromName: cat.name,
      coverCents: Math.min(neededCents, avail),
      fromBeforeCents: avail,
    };
  }

  return null;
}

export function buildActionFeedCards(
  state: BudgetState,
  selectedMonth: string,
  asOfDate: string,
  options?: { maxCards?: number; includeDismissed?: boolean },
): ActionCardProps[] {
  const maxCards = options?.maxCards ?? 6;
  const includeDismissed = options?.includeDismissed === true;
  const allMonths = computeAllMonths(state, selectedMonth);
  const monthData = allMonths[selectedMonth];
  const memory = resolveHouseholdMemory(state);
  const dismissed = memory.dismissedProposalSignatures;
  const protectedSet = new Set(memory.protectedCategoryIds);
  const { catMap, incomeCatIds } = getBudgetContextMaps(state);

  const primaryChecking = getPrimaryCheckingAccount(state.accounts);
  const cashFlow = primaryChecking
    ? computeAccountCashFlow(state, primaryChecking.id, asOfDate, 30, monthData)
    : null;

  const cards: ActionCardProps[] = [];
  const reservedByDonor: Record<string, number> = {};

  const pushCard = (candidate: ActionCardProps) => {
    if (!includeDismissed && dismissed[candidate.signature]) return;
    cards.push(ActionCardPropsSchema.parse(candidate));
  };

  // 1. Cash Crunch (urgent)
  if (
    cashFlow
    && primaryChecking
    && (cashFlow.lowestBalance < cashFlow.safetyCushion || cashFlow.firstOverdraftDate !== null)
  ) {
    const deltaCents = cashFlow.lowestBalance - cashFlow.safetyCushion;
    const deltaBps = cashFlow.safetyCushion > 0
      ? computeBps(deltaCents, cashFlow.safetyCushion)
      : undefined;
    const isOverdraft = cashFlow.lowestBalance < 0;
    const sig = `cash_crunch:${selectedMonth}:${primaryChecking.id}:${cashFlow.lowestBalance}`;
    pushCard({
      id: sig,
      signature: sig,
      kind: 'cash_crunch',
      severity: 'urgent',
      title: isOverdraft
        ? `${primaryChecking.name} projected to overdraft (${formatCents(cashFlow.lowestBalance)})`
        : `${primaryChecking.name} dips below ${formatCents(cashFlow.safetyCushion)} cushion`,
      rationale: cashFlow.lowestBalanceDate
        ? `Projected low point hits on ${cashFlow.lowestBalanceDate} before your next paycheck.`
        : `Current balance is ${formatCents(Math.abs(deltaCents))} below your safety cushion.`,
      impactSummary: `Suggested transfer or holdback: ${formatCents(cashFlow.suggestedTransferCents)}`,
      headlineMetricCents: cashFlow.lowestBalance,
      headlineMetricLabel: isOverdraft ? 'Projected Overdraft Low' : 'Projected Low Point',
      deltaCents,
      ...(deltaBps !== undefined ? { deltaBps } : {}),
      ctaLabel: 'Model Cushion',
      secondaryCtaLabel: 'Inspect Runway',
      action: {
        type: 'open_simulator',
        presetMode: 'one_time_spend',
        amountCents: Math.max(0, cashFlow.startingBalance - cashFlow.totalBillsBeforePaycheck - cashFlow.safetyCushion),
      },
      drillDownRef: {
        scope: 'cash_runway',
        title: `${primaryChecking.name} Cash Runway`,
        month: selectedMonth,
        accountId: primaryChecking.id,
      },
      metadata: {
        accountId: primaryChecking.id,
        ...(cashFlow.lowestBalanceDate ? { dueDate: cashFlow.lowestBalanceDate } : {}),
      },
    });
  }

  // 2. Rebalance Overspent (urgent, with rebalancePreview)
  if (monthData) {
    const overspent = state.categories
      .filter((c) => !c.isCreditCardPayment && !incomeCatIds.has(c.id))
      .map((c) => ({ cat: c, comp: monthData.categories[c.id] }))
      .filter((x) => (x.comp?.available ?? 0) < 0)
      .sort((a, b) => (a.comp?.available ?? 0) - (b.comp?.available ?? 0));

    for (const item of overspent) {
      const avail = item.comp?.available ?? 0;
      const needed = Math.abs(avail);
      const donor = selectRebalanceDonor(
        state,
        monthData,
        protectedSet,
        memory.preferredTrimCategoryIds,
        item.cat.id,
        needed,
        reservedByDonor,
      );
      if (!donor || donor.coverCents <= 0) continue;

      const sig = `rebalance:${selectedMonth}:${item.cat.id}:${donor.fromId}:${donor.coverCents}`;
      if (!includeDismissed && dismissed[sig]) continue;

      reservedByDonor[donor.fromId] = (reservedByDonor[donor.fromId] ?? 0) + donor.coverCents;
      const preview = previewRebalanceTransfer(
        donor.fromBeforeCents,
        avail,
        donor.coverCents,
        donor.coverCents,
      );
      const limitCents = Math.max(0, (item.comp?.carryover ?? 0) + (item.comp?.assigned ?? 0));
      const deltaBps = limitCents > 0 ? computeBps(avail, limitCents) : undefined;
      const action: UnifiedProposalAction = donor.fromId === 'rta'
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
        };

      pushCard({
        id: sig,
        signature: sig,
        kind: 'rebalance_overspent',
        severity: 'urgent',
        title: `Cover ${formatCents(donor.coverCents)} overspending in ${item.cat.name}`,
        rationale: `${item.cat.name} is ${formatCents(needed)} over budget. ${donor.fromName} has ${formatCents(donor.fromBeforeCents)} available.`,
        impactSummary: `${donor.fromName}: ${formatCents(preview.fromAfterCents)} · ${item.cat.name}: ${formatCents(preview.toAfterCents)}`,
        headlineMetricCents: avail,
        headlineMetricLabel: 'Overspent Balance',
        deltaCents: donor.coverCents,
        ...(deltaBps !== undefined ? { deltaBps } : {}),
        ctaLabel: donor.fromId === 'rta'
          ? `Assign ${formatCents(donor.coverCents)}`
          : `Move ${formatCents(donor.coverCents)}`,
        secondaryCtaLabel: 'Inspect',
        action,
        drillDownRef: {
          scope: 'category',
          title: `${item.cat.name} · ${shortMonthLabel(selectedMonth)}`,
          month: selectedMonth,
          categoryId: item.cat.id,
        },
        rebalancePreview: {
          fromName: donor.fromName,
          toName: item.cat.name,
          fromBeforeCents: preview.fromBeforeCents,
          fromAfterCents: preview.fromAfterCents,
          toBeforeCents: preview.toBeforeCents,
          toAfterCents: preview.toAfterCents,
        },
        metadata: {
          categoryId: item.cat.id,
        },
      });
    }
  }

  // 3. Upcoming Bill (before payday or within 7 days)
  if (monthData) {
    const sevenDayEnd = addDaysISO(asOfDate, 7);
    const soonBills = expandOccurrences(
      state.scheduledTransactions ?? [],
      asOfDate,
      sevenDayEnd,
    ).filter((o) => o.amount < 0 && !o.transferAccountId);

    const combinedBills = [...(cashFlow?.billsBeforeNextPaycheck ?? [])];
    for (const sb of soonBills) {
      if (!combinedBills.some((b) => b.scheduleId === sb.scheduleId && b.date === sb.date)) {
        combinedBills.push(sb);
      }
    }

    for (const bill of combinedBills) {
      const absAmt = Math.abs(bill.amount);
      const cat = bill.categoryId ? catMap.get(bill.categoryId) : undefined;
      const catAvail = cat ? (monthData.categories[cat.id]?.available ?? 0) : 0;
      const shortfall = cat ? Math.max(0, absAmt - Math.max(0, catAvail)) : 0;

      if (shortfall > 0 && cat) {
        const donor = selectRebalanceDonor(
          state,
          monthData,
          protectedSet,
          memory.preferredTrimCategoryIds,
          cat.id,
          shortfall,
          reservedByDonor,
        );
        const sig = `upcoming_bill:${selectedMonth}:${bill.scheduleId}:${bill.date}`;
        if (!includeDismissed && dismissed[sig]) continue;

        if (donor && donor.coverCents > 0) {
          reservedByDonor[donor.fromId] = (reservedByDonor[donor.fromId] ?? 0) + donor.coverCents;
          const action: UnifiedProposalAction = donor.fromId === 'rta'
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
            };

          pushCard({
            id: sig,
            signature: sig,
            kind: 'upcoming_bill',
            severity: 'urgent',
            title: `Fund ${cat.name} (${formatCents(donor.coverCents)}) before ${bill.date}`,
            rationale: `${bill.payee} (${formatCents(absAmt)}) is due ${bill.date} and needs ${formatCents(shortfall)} more.`,
            impactSummary: `${donor.fromName} -> ${formatCents(donor.fromBeforeCents - donor.coverCents)} · ${cat.name} -> ${formatCents(catAvail + donor.coverCents)}`,
            headlineMetricCents: absAmt,
            headlineMetricLabel: 'Upcoming Bill Due',
            deltaCents: -shortfall,
            deltaBps: computeBps(-shortfall, absAmt),
            ctaLabel: donor.fromId === 'rta'
              ? `Assign ${formatCents(donor.coverCents)}`
              : `Move ${formatCents(donor.coverCents)}`,
            secondaryCtaLabel: 'Inspect Bills',
            action,
            drillDownRef: {
              scope: 'upcoming_bills',
              title: 'Upcoming Bills',
              month: selectedMonth,
              accountId: bill.accountId,
            },
            metadata: {
              dueDate: bill.date,
              categoryId: cat.id,
              accountId: bill.accountId,
              merchant: bill.payee,
            },
          });
          break;
        }
      }

      const sig = `upcoming_bill:${selectedMonth}:${bill.scheduleId}:${bill.date}`;
      pushCard({
        id: sig,
        signature: sig,
        kind: 'upcoming_bill',
        severity: 'suggestion',
        title: `Upcoming bill: ${bill.payee} (${formatCents(absAmt)})`,
        rationale: `Scheduled for ${bill.date}${cat ? ` in ${cat.name}` : ''}.`,
        impactSummary: shortfall > 0
          ? `${formatCents(shortfall)} unfunded before due date`
          : 'Funded and ready for auto-draft',
        headlineMetricCents: absAmt,
        headlineMetricLabel: 'Scheduled Bill',
        ctaLabel: 'Inspect Bills',
        action: { type: 'acknowledge' },
        drillDownRef: {
          scope: 'upcoming_bills',
          title: 'Upcoming Bills',
          month: selectedMonth,
          accountId: bill.accountId,
        },
        metadata: {
          dueDate: bill.date,
          ...(cat ? { categoryId: cat.id } : {}),
          accountId: bill.accountId,
          merchant: bill.payee,
        },
      });
      break;
    }
  }

  // 4. Subscription Creep (suggestion)
  const drifts = detectRecurringDrift(state, asOfDate);
  for (const drift of drifts) {
    if (drift.deltaCents < 300 || drift.deltaPct < 5) continue;
    const sig = `creep:${drift.payee}:${drift.latestDate}:${drift.latestCents}`;
    pushCard({
      id: sig,
      signature: sig,
      kind: 'subscription_creep',
      severity: 'suggestion',
      title: `${drift.displayPayee} rose by ${formatCents(drift.deltaCents)} (+${drift.deltaPct}%)`,
      rationale: `Latest charge on ${drift.latestDate} was ${formatCents(drift.latestCents)} vs ${formatCents(drift.previousCents)} previously.`,
      impactSummary: `Annualized increase: ${formatCents(drift.deltaCents * 12)}/yr`,
      headlineMetricCents: drift.latestCents,
      headlineMetricLabel: 'Latest Cycle Charge',
      deltaCents: drift.deltaCents,
      deltaBps: computeBps(drift.deltaCents, drift.previousCents),
      ctaLabel: 'Got it',
      secondaryCtaLabel: 'Inspect History',
      action: { type: 'acknowledge' },
      drillDownRef: {
        scope: 'recurring_merchant',
        title: drift.displayPayee,
        month: selectedMonth,
        merchant: drift.displayPayee,
      },
      metadata: {
        merchant: drift.displayPayee,
        ...(drift.categoryId ? { categoryId: drift.categoryId } : {}),
        accountId: drift.accountId,
      },
    });
  }

  // 5. Unreviewed Batch (suggestion)
  const unreviewedTxs = state.transactions.filter((tx) => !isTransactionReviewed(tx));
  if (unreviewedTxs.length > 0) {
    const volumeCents = unreviewedTxs.reduce((sum, tx) => sum + Math.abs(tx.amount), 0);
    const sig = `unreviewed_batch:${selectedMonth}:${unreviewedTxs.length}:${volumeCents}`;
    pushCard({
      id: sig,
      signature: sig,
      kind: 'unreviewed_batch',
      severity: 'suggestion',
      title: `Review ${unreviewedTxs.length} unreviewed ${unreviewedTxs.length === 1 ? 'transaction' : 'transactions'}`,
      rationale: `${unreviewedTxs.length} ledger entries totaling ${formatCents(volumeCents)} need category or review confirmation.`,
      impactSummary: 'Clearing triage keeps envelope balances accurate',
      headlineMetricCents: volumeCents,
      headlineMetricLabel: 'Unreviewed Volume',
      ctaLabel: 'Review Queue',
      secondaryCtaLabel: 'Inspect Items',
      action: {
        type: 'navigate_triage',
        filterStatus: 'unreviewed',
      },
      drillDownRef: {
        scope: 'unreviewed_transactions',
        title: 'Unreviewed Transactions',
        month: selectedMonth,
        txIds: unreviewedTxs.map((t) => t.id),
      },
      metadata: {
        count: unreviewedTxs.length,
      },
    });
  }

  // 6. Safe-to-Spend Delta (insight)
  if (cashFlow && primaryChecking) {
    const billsBefore = cashFlow.billsBeforeNextPaycheck.reduce(
      (sum, ev) => sum + Math.abs(ev.amount),
      0,
    );
    const prePayday = cashFlow.startingBalance - billsBefore;
    const cushion = cashFlow.safetyCushion;
    const safeToSpend = Math.max(0, prePayday - cushion);
    if (safeToSpend > 0) {
      const deltaCents = prePayday - cushion;
      const deltaBps = cushion > 0 ? computeBps(deltaCents, cushion) : undefined;
      const sig = `safe_to_spend:${selectedMonth}:${safeToSpend}`;
      pushCard({
        id: sig,
        signature: sig,
        kind: 'safe_to_spend_delta',
        severity: 'insight',
        title: `${formatCents(safeToSpend)} Safe-to-Spend before payday`,
        rationale: `${primaryChecking.name} has ${formatCents(prePayday)} left after ${formatCents(billsBefore)} in bills and above your ${formatCents(cushion)} cushion.`,
        impactSummary: cashFlow.nextPaydaySummary
          ? `Next paycheck lands ${cashFlow.nextPaydaySummary.date} (+${formatCents(cashFlow.nextPaydaySummary.totalAmount)})`
          : 'Available above safety cushion',
        headlineMetricCents: safeToSpend,
        headlineMetricLabel: 'Safe-to-Spend',
        deltaCents,
        ...(deltaBps !== undefined ? { deltaBps } : {}),
        ctaLabel: 'Simulate Spend',
        secondaryCtaLabel: 'Inspect Runway',
        action: {
          type: 'open_simulator',
          presetMode: 'one_time_spend',
          amountCents: Math.min(safeToSpend, 15000),
        },
        drillDownRef: {
          scope: 'cash_runway',
          title: 'Safe-to-Spend Breakdown',
          month: selectedMonth,
          accountId: primaryChecking.id,
        },
        metadata: {
          accountId: primaryChecking.id,
        },
      });
    }
  }

  return cards.slice(0, Math.max(0, maxCards));
}

export function buildTransactionTriageTable(
  state: BudgetState,
  options?: TransactionTriageOptions,
): TransactionTriageTableProps {
  const { accountMap, catMap } = getBudgetContextMaps(state);
  const memory = resolveHouseholdMemory(state);

  const normalizedOverrides = new Map<string, string>();
  for (const [payeeKey, catId] of Object.entries(memory.payeeCategoryOverrides)) {
    const trimmed = payeeKey.trim().toLowerCase();
    if (trimmed && catMap.has(catId)) {
      normalizedOverrides.set(trimmed, catId);
    }
  }

  const status: TriageFilterStatus = options?.status ?? 'all';
  const sortField: TriageSortField = options?.sortField ?? 'date';
  const sortDirection: SortDirection = options?.sortDirection ?? 'desc';
  const searchQuery = options?.searchQuery?.trim() ?? '';
  const searchLower = searchQuery.toLowerCase();

  const mapped = state.transactions.map((tx) => {
    const reviewed = isTransactionReviewed(tx);
    const isSplit = Boolean(tx.splits && tx.splits.length > 0);
    const isTransfer = Boolean(tx.transferAccountId);
    const isUncategorized = !isTransfer && (
      isSplit
        ? (tx.splits ?? []).some((s) => s.categoryId === null)
        : tx.categoryId === null
    );

    let categoryId: string | null = null;
    let categoryName = 'Uncategorized';
    if (isTransfer) {
      const destName = tx.transferAccountId ? accountMap.get(tx.transferAccountId)?.name : undefined;
      categoryName = destName ? `Transfer · ${destName}` : 'Transfer';
    } else if (isSplit) {
      categoryName = `Split (${tx.splits?.length ?? 0})`;
    } else if (tx.categoryId) {
      categoryId = tx.categoryId;
      categoryName = catMap.get(tx.categoryId)?.name ?? 'Uncategorized';
    }

    const payeeDisplay = tx.payee.trim() || 'Untitled Transaction';
    const normPayee = payeeDisplay.toLowerCase();
    const overrideCatId = !isTransfer && !isSplit ? normalizedOverrides.get(normPayee) : undefined;
    const overrideCatName = overrideCatId ? catMap.get(overrideCatId)?.name : undefined;
    const hasSuggestion = Boolean(
      overrideCatId
      && overrideCatName
      && overrideCatId !== categoryId,
    );

    const row: TransactionTriageRow = {
      id: tx.id,
      accountId: tx.accountId,
      accountName: accountMap.get(tx.accountId)?.name?.trim() || 'Account',
      date: tx.date,
      payee: payeeDisplay,
      memo: tx.memo ?? '',
      amountCents: tx.amount,
      reviewed,
      cleared: tx.cleared,
      categoryId,
      categoryName,
      ...(hasSuggestion && overrideCatId && overrideCatName
        ? {
          suggestedCategoryId: overrideCatId,
          suggestedCategoryName: overrideCatName,
        }
        : {}),
      ...(isSplit && tx.splits ? { splits: tx.splits.map((s) => ({ ...s })) } : {}),
      isSplit,
      isTransfer,
      ...(tx.transferAccountId ? { transferAccountId: tx.transferAccountId } : {}),
      ...(tx.linkedBillId !== undefined ? { linkedBillId: tx.linkedBillId } : {}),
      ...(tx.idempotencyKey !== undefined ? { idempotencyKey: tx.idempotencyKey } : {}),
    };

    return { row, isUncategorized };
  });

  const filtered = mapped.filter(({ row, isUncategorized }) => {
    if (options?.accountId && row.accountId !== options.accountId) return false;
    if (options?.categoryId) {
      const matchesCat = row.categoryId === options.categoryId
        || Boolean(row.splits?.some((s) => s.categoryId === options.categoryId));
      if (!matchesCat) return false;
    }
    if (searchLower) {
      const hay = `${row.payee} ${row.memo} ${row.categoryName} ${row.accountName}`.toLowerCase();
      if (!hay.includes(searchLower)) return false;
    }
    if (status === 'unreviewed') return !row.reviewed;
    if (status === 'uncategorized') return isUncategorized;
    if (status === 'uncleared') return row.cleared === 'uncleared';
    if (status === 'cleared') return row.cleared === 'cleared';
    if (status === 'reconciled') return row.cleared === 'reconciled';
    return true;
  });

  const totalCount = filtered.length;
  let unreviewedCount = 0;
  let uncategorizedCount = 0;
  let inflowCents = 0;
  let outflowCents = 0;

  for (const item of filtered) {
    if (!item.row.reviewed) unreviewedCount += 1;
    if (item.isUncategorized) uncategorizedCount += 1;
    if (item.row.amountCents > 0) inflowCents += item.row.amountCents;
    else if (item.row.amountCents < 0) outflowCents += Math.abs(item.row.amountCents);
  }

  const dirMultiplier = sortDirection === 'asc' ? 1 : -1;
  const sortedRows = filtered
    .map((item) => item.row)
    .sort((a, b) => {
      let cmp = 0;
      if (sortField === 'date') cmp = a.date.localeCompare(b.date);
      else if (sortField === 'amount') cmp = a.amountCents - b.amountCents;
      else if (sortField === 'payee') cmp = a.payee.localeCompare(b.payee);
      else cmp = Number(a.reviewed) - Number(b.reviewed);

      if (cmp !== 0) return cmp * dirMultiplier;
      return a.id.localeCompare(b.id);
    });

  const rows = options?.limit !== undefined && options.limit >= 0
    ? sortedRows.slice(0, options.limit)
    : sortedRows;

  let defaultTitle = 'Transaction Triage';
  if (status === 'unreviewed') defaultTitle = 'Unreviewed Transactions';
  else if (status === 'uncategorized') defaultTitle = 'Uncategorized Transactions';

  return TransactionTriageTablePropsSchema.parse({
    id: options?.id ?? `triage_${status}`,
    title: options?.title ?? defaultTitle,
    summary: {
      totalCount,
      unreviewedCount,
      uncategorizedCount,
      inflowCents,
      outflowCents,
      netCents: inflowCents - outflowCents,
    },
    filter: {
      status,
      ...(options?.accountId ? { accountId: options.accountId } : {}),
      ...(options?.categoryId ? { categoryId: options.categoryId } : {}),
      ...(searchQuery ? { searchQuery } : {}),
    },
    sort: {
      field: sortField,
      direction: sortDirection,
    },
    ...(options?.activeCursorId !== undefined ? { activeCursorId: options.activeCursorId } : {}),
    rows,
  });
}

function finalizeDrillDownDrawer(
  id: string,
  title: string,
  subtitle: string,
  scope: DrillDownScope,
  rawLines: DrillDownLineItem[],
  maxItems = 25,
): DrillDownDrawerProps {
  const safeMax = Math.max(2, Math.round(maxItems));
  const parentTotalCents = rawLines.reduce((sum, item) => sum + item.amountCents, 0);

  const sorted = [...rawLines].sort(
    (a, b) => Math.abs(b.amountCents) - Math.abs(a.amountCents)
      || (b.date ?? '').localeCompare(a.date ?? '')
      || a.id.localeCompare(b.id),
  );

  let items: DrillDownLineItem[];
  let overflowRow: DrillDownOverflowSummary | undefined;

  if (sorted.length > safeMax) {
    const keepCount = safeMax - 1;
    const kept = sorted.slice(0, keepCount);
    const omittedCount = sorted.length - keepCount;
    const keptSum = kept.reduce((sum, item) => sum + item.amountCents, 0);
    const overflowAmountCents = parentTotalCents - keptSum;

    overflowRow = {
      id: 'overflow_remaining',
      label: 'Other / Remaining',
      omittedCount,
      amountCents: overflowAmountCents,
    };

    items = [
      ...kept,
      {
        id: 'overflow_remaining',
        label: 'Other / Remaining',
        sublabel: `${omittedCount} more ${omittedCount === 1 ? 'item' : 'items'}`,
        amountCents: overflowAmountCents,
        isOverflow: true,
      },
    ];
  } else {
    items = sorted;
  }

  const itemsWithShares = items.map((item) => {
    if (parentTotalCents > 0 && item.amountCents >= 0) {
      return {
        ...item,
        shareBps: Math.max(0, Math.min(10000, computeBps(item.amountCents, parentTotalCents))),
      };
    }
    return item;
  });

  const itemsSumCents = itemsWithShares.reduce((sum, item) => sum + item.amountCents, 0);
  const payload: DrillDownDrawerProps = {
    id,
    title,
    subtitle,
    scope,
    parentTotalCents,
    itemsSumCents,
    mathVerified: itemsSumCents === parentTotalCents,
    totalLineCount: sorted.length,
    items: itemsWithShares,
    ...(overflowRow ? { overflowRow } : {}),
  };

  return DrillDownDrawerPropsSchema.parse(payload);
}

export function buildDrillDownDrawerPayload(
  state: BudgetState,
  ref: DrillDownRef,
  options?: { maxItems?: number; asOfDate?: string },
): DrillDownDrawerProps {
  const maxItems = options?.maxItems ?? 25;
  const asOfDate = options?.asOfDate ?? getTodayISO();
  const {
    accountMap, groupMap, catMap, incomeCatIds,
  } = getBudgetContextMaps(state);

  const lines: DrillDownLineItem[] = [];
  let subtitle = `${shortMonthLabel(ref.month)} · Reconciled ledger breakdown`;

  if (ref.scope === 'category') {
    const cat = ref.categoryId ? catMap.get(ref.categoryId) : undefined;
    subtitle = cat
      ? `${cat.name} · ${shortMonthLabel(ref.month)} net outflow`
      : `${shortMonthLabel(ref.month)} category breakdown`;

    if (ref.categoryId && !cat?.isCreditCardPayment) {
      for (const tx of state.transactions) {
        const acc = accountMap.get(tx.accountId);
        if (!acc || acc.includeInBudget === false || tx.transferAccountId) continue;
        if (getMonthFromDate(tx.date) !== ref.month) continue;
        if (ref.accountId && tx.accountId !== ref.accountId) continue;

        const txLines = getExpenseLines(tx);
        txLines.forEach((line, idx) => {
          if (line.categoryId !== ref.categoryId) return;
          lines.push({
            id: tx.splits && tx.splits.length > 0 ? `${tx.id}_${idx}` : tx.id,
            label: tx.payee.trim() || 'Untitled',
            sublabel: tx.memo || acc.name,
            date: tx.date,
            categoryId: line.categoryId,
            categoryName: cat?.name,
            transactionId: tx.id,
            amountCents: -line.amount,
          });
        });
      }
    }
  } else if (ref.scope === 'tier_bucket') {
    const targetBucket = ref.bucket;
    const bucketCatIds = new Set<string>();
    for (const cat of state.categories) {
      if (cat.isCreditCardPayment || incomeCatIds.has(cat.id)) continue;
      const bucket = classifyCategoryCashFlowBucket(cat, groupMap.get(cat.groupId));
      if (!targetBucket || bucket === targetBucket) {
        bucketCatIds.add(cat.id);
      }
    }
    subtitle = targetBucket
      ? `${toDisplayTitleCase(targetBucket)} bucket · ${shortMonthLabel(ref.month)} net outflow`
      : `${shortMonthLabel(ref.month)} cash-flow buckets`;

    for (const tx of state.transactions) {
      const acc = accountMap.get(tx.accountId);
      if (!acc || acc.includeInBudget === false || tx.transferAccountId) continue;
      if (getMonthFromDate(tx.date) !== ref.month) continue;

      getExpenseLines(tx).forEach((line, idx) => {
        if (!line.categoryId || !bucketCatIds.has(line.categoryId)) return;
        const cat = catMap.get(line.categoryId);
        lines.push({
          id: tx.splits && tx.splits.length > 0 ? `${tx.id}_${idx}` : tx.id,
          label: tx.payee.trim() || 'Untitled',
          sublabel: cat ? `${cat.name} · ${acc.name}` : acc.name,
          date: tx.date,
          categoryId: line.categoryId,
          ...(cat ? { categoryName: cat.name } : {}),
          transactionId: tx.id,
          amountCents: -line.amount,
        });
      });
    }
  } else if (ref.scope === 'month_spending') {
    subtitle = `${shortMonthLabel(ref.month)} net spending across budget categories`;
    for (const tx of state.transactions) {
      const acc = accountMap.get(tx.accountId);
      if (!acc || acc.includeInBudget === false || tx.transferAccountId) continue;
      if (getMonthFromDate(tx.date) !== ref.month) continue;
      if (ref.accountId && tx.accountId !== ref.accountId) continue;

      getExpenseLines(tx).forEach((line, idx) => {
        if (!line.categoryId) return;
        if (ref.categoryId && line.categoryId !== ref.categoryId) return;
        const cat = catMap.get(line.categoryId);
        if (!cat || cat.isCreditCardPayment || incomeCatIds.has(cat.id)) return;
        lines.push({
          id: tx.splits && tx.splits.length > 0 ? `${tx.id}_${idx}` : tx.id,
          label: tx.payee.trim() || 'Untitled',
          sublabel: `${cat.name} · ${acc.name}`,
          date: tx.date,
          categoryId: line.categoryId,
          categoryName: cat.name,
          transactionId: tx.id,
          amountCents: -line.amount,
        });
      });
    }
  } else if (ref.scope === 'upcoming_bills') {
    const horizonEnd = addDaysISO(asOfDate, 30);
    const occurrences = expandOccurrences(
      state.scheduledTransactions ?? [],
      asOfDate,
      horizonEnd,
      ref.accountId,
    ).filter((occ) => occ.amount < 0 && !occ.transferAccountId);
    subtitle = `Upcoming scheduled outflows (${asOfDate} to ${horizonEnd})`;
    occurrences.forEach((occ, idx) => {
      const cat = occ.categoryId ? catMap.get(occ.categoryId) : undefined;
      lines.push({
        id: `bill_${occ.scheduleId}_${occ.date}_${idx}`,
        label: occ.payee.trim() || 'Scheduled Bill',
        sublabel: cat ? `${cat.name} · ${occ.frequency}` : occ.frequency,
        date: occ.date,
        categoryId: occ.categoryId,
        ...(cat ? { categoryName: cat.name } : {}),
        amountCents: Math.abs(occ.amount),
      });
    });
  } else if (ref.scope === 'unreviewed_transactions') {
    const txIdFilter = ref.txIds && ref.txIds.length > 0 ? new Set(ref.txIds) : null;
    subtitle = 'Signed ledger entries awaiting review';
    for (const tx of state.transactions) {
      if (isTransactionReviewed(tx)) continue;
      if (ref.accountId && tx.accountId !== ref.accountId) continue;
      if (txIdFilter && !txIdFilter.has(tx.id)) continue;
      const acc = accountMap.get(tx.accountId);
      if (tx.splits && tx.splits.length > 0) {
        tx.splits.forEach((split, idx) => {
          const cat = split.categoryId ? catMap.get(split.categoryId) : undefined;
          lines.push({
            id: `${tx.id}_${idx}`,
            label: tx.payee.trim() || 'Untitled',
            sublabel: cat ? `${cat.name} · Split` : `Split · ${acc?.name ?? 'Account'}`,
            date: tx.date,
            categoryId: split.categoryId,
            ...(cat ? { categoryName: cat.name } : {}),
            transactionId: tx.id,
            amountCents: split.amount,
          });
        });
      } else {
        const cat = tx.categoryId ? catMap.get(tx.categoryId) : undefined;
        lines.push({
          id: tx.id,
          label: tx.payee.trim() || 'Untitled',
          sublabel: cat ? `${cat.name} · ${acc?.name ?? 'Account'}` : (acc?.name ?? 'Account'),
          date: tx.date,
          categoryId: tx.categoryId,
          ...(cat ? { categoryName: cat.name } : {}),
          transactionId: tx.id,
          amountCents: tx.amount,
        });
      }
    }
  } else if (ref.scope === 'recurring_merchant') {
    const normMerchant = ref.merchant?.trim().toLowerCase() ?? '';
    subtitle = normMerchant
      ? `Historical charges for ${ref.merchant}`
      : 'Recurring merchant charge history';
    for (const tx of state.transactions) {
      const acc = accountMap.get(tx.accountId);
      if (!acc || acc.includeInBudget === false || tx.transferAccountId) continue;
      const txNorm = tx.payee.trim().toLowerCase();
      if (normMerchant && txNorm !== normMerchant && !txNorm.includes(normMerchant)) continue;
      getExpenseLines(tx).forEach((line, idx) => {
        const cat = line.categoryId ? catMap.get(line.categoryId) : undefined;
        lines.push({
          id: tx.splits && tx.splits.length > 0 ? `${tx.id}_${idx}` : tx.id,
          label: tx.payee.trim() || 'Merchant',
          sublabel: cat ? `${cat.name} · ${acc.name}` : acc.name,
          date: tx.date,
          categoryId: line.categoryId,
          ...(cat ? { categoryName: cat.name } : {}),
          transactionId: tx.id,
          amountCents: -line.amount,
        });
      });
    }
  } else if (ref.scope === 'cash_runway') {
    const targetAccount = ref.accountId
      ? accountMap.get(ref.accountId)
      : getPrimaryCheckingAccount(state.accounts);
    if (targetAccount) {
      const monthData = computeAllMonths(state, ref.month)[ref.month];
      const cashFlow = computeAccountCashFlow(state, targetAccount.id, asOfDate, 30, monthData);
      subtitle = `${targetAccount.name} · 30-day signed cash runway from ${asOfDate}`;
      lines.push({
        id: `runway_start_${targetAccount.id}`,
        label: `${targetAccount.name} Starting Cash`,
        sublabel: `Safety cushion: ${formatCents(cashFlow.safetyCushion)}`,
        date: asOfDate,
        amountCents: cashFlow.startingBalance,
      });
      cashFlow.events.forEach((ev, idx) => {
        let evLabel = 'Scheduled';
        if (ev.isOverdraft) evLabel = 'Overdraft alert';
        else if (ev.isBelowCushion) evLabel = 'Below cushion';
        const cat = ev.categoryId ? catMap.get(ev.categoryId) : undefined;
        lines.push({
          id: `runway_${ev.scheduleId}_${ev.date}_${idx}`,
          label: ev.payee.trim() || 'Scheduled Event',
          sublabel: evLabel,
          date: ev.date,
          categoryId: ev.categoryId,
          ...(cat ? { categoryName: cat.name } : {}),
          amountCents: ev.amount,
        });
      });
    } else {
      subtitle = 'No active cash account available';
    }
  } else {
    // credit_cards
    const monthData = computeAllMonths(state, ref.month)[ref.month];
    const balances = computeAccountBalances(state);
    const activeCards = state.accounts.filter(
      (a) => !a.closed && a.type === 'credit' && (!ref.accountId || a.id === ref.accountId),
    );
    subtitle = `Credit card debt & payment coverage (${shortMonthLabel(ref.month)})`;
    for (const card of activeCards) {
      const cardBal = balances[card.id]?.workingBalance ?? 0;
      const envelopeAvail = card.linkedPaymentCategoryId
        ? (monthData?.categories[card.linkedPaymentCategoryId]?.available ?? 0)
        : 0;
      const health = computeCreditCardHealth(cardBal, envelopeAvail);
      lines.push({
        id: `cc_${card.id}`,
        label: card.name,
        sublabel: `Covered: ${formatCents(health.coveredByCash)} · Uncovered: ${formatCents(health.uncoveredDebt)}`,
        categoryId: card.linkedPaymentCategoryId ?? null,
        amountCents: health.totalOwed,
      });
    }
  }

  return finalizeDrillDownDrawer(
    `drill_${ref.scope}_${ref.month}`,
    ref.title,
    subtitle,
    ref.scope,
    lines,
    maxItems,
  );
}

export function simulateWhatIfScenario(
  state: BudgetState,
  input: WhatIfSimulatorInput,
): WhatIfSimulatorProps {
  const parsed = WhatIfSimulatorInputSchema.parse(input);
  const allMonths = computeAllMonths(state, parsed.selectedMonth);
  const monthData = allMonths[parsed.selectedMonth];
  const { groupMap, incomeCatIds } = getBudgetContextMaps(state);

  const vitals = monthData
    ? computeFinancialVitals(state, monthData, parsed.selectedMonth)
    : {
      totalLiquidCash: 0,
      avgMonthlyIncome: 0,
      avgMonthlyTotalSpend: 0,
      avgMonthlyEssentialSpend: 0,
      monthlyNet: 0,
      runwayDays: 0,
      totalSpendRunwayDays: 0,
      totalCardOwed: 0,
      totalCardCovered: 0,
      totalCardFloat: 0,
      cardCount: 0,
    };

  const primaryAccount = getPrimaryCheckingAccount(state.accounts);
  const cashFlow = primaryAccount
    ? computeAccountCashFlow(state, primaryAccount.id, parsed.asOfDate, 30, monthData)
    : null;
  const accountName = primaryAccount?.name ?? 'Budget Cash';

  // Fallback essential spend from category targets/bills when no historical transactions exist yet
  let baselineEssentialSpendCents = vitals.avgMonthlyEssentialSpend;
  if (baselineEssentialSpendCents <= 0) {
    let targetEssential = 0;
    for (const cat of state.categories) {
      if (cat.isCreditCardPayment || incomeCatIds.has(cat.id)) continue;
      const bucket = classifyCategoryCashFlowBucket(cat, groupMap.get(cat.groupId));
      if ((bucket === 'bills' || bucket === 'needs') && cat.target && cat.target.amount > 0) {
        targetEssential += cat.target.amount;
      }
    }
    baselineEssentialSpendCents = targetEssential;
  }

  const baselineRunwayDays = baselineEssentialSpendCents > 0
    ? Math.round((vitals.totalLiquidCash / baselineEssentialSpendCents) * 30)
    : 0;

  const billsBeforePaydayCents = cashFlow
    ? cashFlow.billsBeforeNextPaycheck.reduce((sum, ev) => sum + Math.abs(ev.amount), 0)
    : 0;
  const safetyCushionCents = cashFlow
    ? Math.max(0, cashFlow.safetyCushion)
    : getDefaultSafetyCushion(primaryAccount);
  const checkingCashCents = cashFlow ? cashFlow.startingBalance : vitals.totalLiquidCash;
  const prePaydayCashCents = checkingCashCents - billsBeforePaydayCents;
  const maxSafeSpendCents = Math.max(0, prePaydayCashCents - safetyCushionCents);
  const nextPaydayDate = cashFlow?.nextPaydaySummary?.date ?? cashFlow?.nextPaycheck?.date ?? null;
  const nextPaydayAmountCents = Math.max(
    0,
    cashFlow?.nextPaydaySummary?.totalAmount ?? cashFlow?.nextPaycheck?.amount ?? 0,
  );

  const baseline = {
    liquidCashCents: vitals.totalLiquidCash,
    monthlyIncomeCents: vitals.avgMonthlyIncome,
    monthlyExpenseCents: vitals.avgMonthlyTotalSpend,
    monthlyEssentialSpendCents: baselineEssentialSpendCents,
    monthlyNetCents: vitals.monthlyNet,
    runwayDays: baselineRunwayDays,
    billsBeforePaydayCents,
    safetyCushionCents,
    prePaydayCashCents,
    maxSafeSpendCents,
    nextPaydayDate,
    nextPaydayAmountCents,
  };

  // Build availableCategories with 3-month average spend (falling back to assigned/target)
  const recentMonths = [
    addMonths(parsed.selectedMonth, -2),
    addMonths(parsed.selectedMonth, -1),
    parsed.selectedMonth,
  ];
  const eligibleCats = state.categories.filter(
    (c) => !c.isCreditCardPayment && !incomeCatIds.has(c.id),
  );
  const availableCategories: WhatIfCategoryOption[] = eligibleCats
    .map((cat) => {
      const monthlyTotals = sumMonthlySpending(state, recentMonths, cat.id);
      const activeTotals = recentMonths.map((m) => monthlyTotals[m] ?? 0).filter((v) => v > 0);
      const histAvg = activeTotals.length > 0
        ? Math.round(activeTotals.reduce((s, n) => s + n, 0) / activeTotals.length)
        : 0;
      const assignedFallback = Math.max(0, monthData?.categories[cat.id]?.assigned ?? 0);
      let baselineMonthlySpendCents = histAvg;
      if (baselineMonthlySpendCents <= 0) {
        baselineMonthlySpendCents = assignedFallback > 0
          ? assignedFallback
          : Math.max(0, cat.target?.amount ?? 0);
      }
      return {
        categoryId: cat.id,
        name: cat.name,
        baselineMonthlySpendCents,
        availableCents: monthData?.categories[cat.id]?.available ?? 0,
      };
    })
    .sort((a, b) => b.baselineMonthlySpendCents - a.baselineMonthlySpendCents || a.name.localeCompare(b.name));

  let selectedCategoryId: string | undefined;
  if (parsed.categoryId && availableCategories.some((c) => c.categoryId === parsed.categoryId)) {
    selectedCategoryId = parsed.categoryId;
  } else if (parsed.mode === 'category_pct_cut' && availableCategories.length > 0) {
    const flexDefault = availableCategories.find((opt) => {
      const cat = state.categories.find((c) => c.id === opt.categoryId);
      return cat && inferCategoryTier(cat, groupMap.get(cat.groupId)) === 'flex';
    });
    selectedCategoryId = flexDefault?.categoryId ?? availableCategories[0]?.categoryId;
  }

  const selectedCatOption = selectedCategoryId
    ? availableCategories.find((c) => c.categoryId === selectedCategoryId)
    : undefined;

  let projectedLiquidCashCents = baseline.liquidCashCents;
  let projectedIncomeCents = baseline.monthlyIncomeCents;
  let projectedExpenseCents = baseline.monthlyExpenseCents;
  let projectedEssentialSpendCents = baseline.monthlyEssentialSpendCents;
  let projectedPrePaydayCashCents = baseline.prePaydayCashCents;
  let projectedPostPaydayCashCents = baseline.prePaydayCashCents + baseline.nextPaydayAmountCents;
  let annualImpactCents = 0;
  let categorySavingsCents: number | undefined;
  let categoryAfterAvailableCents: number | undefined;
  let slider: WhatIfSimulatorProps['slider'];
  let defaultLabel = 'What-If Simulation';

  if (parsed.mode === 'category_pct_cut') {
    const cutBps = Math.max(0, Math.min(10000, Math.round(parsed.cutBps ?? 1500)));
    categorySavingsCents = selectedCatOption
      ? Math.round((selectedCatOption.baselineMonthlySpendCents * cutBps) / 10000)
      : 0;
    if (selectedCatOption) {
      categoryAfterAvailableCents = selectedCatOption.availableCents + categorySavingsCents;
      const catObj = state.categories.find((c) => c.id === selectedCatOption.categoryId);
      if (catObj) {
        const bucket = classifyCategoryCashFlowBucket(catObj, groupMap.get(catObj.groupId));
        if (bucket === 'bills' || bucket === 'needs') {
          projectedEssentialSpendCents = Math.max(0, baseline.monthlyEssentialSpendCents - categorySavingsCents);
        }
      }
    }
    projectedExpenseCents = Math.max(0, baseline.monthlyExpenseCents - categorySavingsCents);
    annualImpactCents = categorySavingsCents * 12;
    projectedPostPaydayCashCents = projectedPrePaydayCashCents + baseline.nextPaydayAmountCents + categorySavingsCents;
    slider = {
      min: 0,
      max: 10000,
      step: 500,
      value: cutBps,
      unit: 'percent_bps',
    };
    defaultLabel = selectedCatOption
      ? `Cut ${selectedCatOption.name} by ${(cutBps / 100).toFixed(cutBps % 100 === 0 ? 0 : 1)}%`
      : 'Category % Cut';
  } else if (parsed.mode === 'income_delta') {
    const incomeDelta = Math.round(parsed.monthlyIncomeDeltaCents ?? 50000);
    projectedIncomeCents = Math.max(0, baseline.monthlyIncomeCents + incomeDelta);
    annualImpactCents = incomeDelta * 12;
    projectedPostPaydayCashCents = projectedPrePaydayCashCents + Math.max(0, baseline.nextPaydayAmountCents + incomeDelta);
    slider = {
      min: Math.min(-200000, incomeDelta),
      max: Math.max(200000, incomeDelta),
      step: 5000,
      value: incomeDelta,
      unit: 'currency_cents',
    };
    defaultLabel = incomeDelta >= 0
      ? `Monthly income +${formatCents(incomeDelta)}`
      : `Monthly income ${formatCents(incomeDelta)}`;
  } else {
    const spendCents = Math.max(0, Math.round(parsed.oneTimeSpendCents ?? 40000));
    projectedLiquidCashCents = Math.max(0, baseline.liquidCashCents - spendCents);
    projectedPrePaydayCashCents = baseline.prePaydayCashCents - spendCents;
    projectedPostPaydayCashCents = projectedPrePaydayCashCents + baseline.nextPaydayAmountCents;
    annualImpactCents = -spendCents;
    if (selectedCatOption) {
      categoryAfterAvailableCents = selectedCatOption.availableCents - spendCents;
    }
    const rawCeiling = Math.max(
      100000,
      Math.round(Math.max(checkingCashCents, spendCents) * 1.25),
    );
    const maxSlider = Math.max(
      spendCents,
      Math.min(Math.max(500000, spendCents), Math.ceil(rawCeiling / 5000) * 5000),
    );
    slider = {
      min: 0,
      max: maxSlider,
      step: 5000,
      value: spendCents,
      unit: 'currency_cents',
    };
    defaultLabel = `One-time spend (${formatCents(spendCents)})`;
  }

  const projectedMonthlyNetCents = projectedIncomeCents - projectedExpenseCents;
  const projectedRunwayDays = projectedEssentialSpendCents > 0
    ? Math.round((projectedLiquidCashCents / projectedEssentialSpendCents) * 30)
    : 0;
  const runwayDeltaDays = projectedRunwayDays - baseline.runwayDays;
  const cushionDeltaCents = projectedPrePaydayCashCents - baseline.safetyCushionCents;

  let runwayStatus: 'safe' | 'below_cushion' | 'overdraft' = 'safe';
  if (projectedPrePaydayCashCents < 0) runwayStatus = 'overdraft';
  else if (projectedPrePaydayCashCents < baseline.safetyCushionCents) runwayStatus = 'below_cushion';

  const runwayScaleCents = Math.max(
    1,
    checkingCashCents,
    baseline.safetyCushionCents * 2,
    projectedPrePaydayCashCents,
  );
  const runwayBarFillBps = Math.max(
    0,
    Math.min(10000, computeBps(Math.max(0, projectedPrePaydayCashCents), runwayScaleCents)),
  );
  const cushionMarkerBps = Math.max(
    0,
    Math.min(10000, computeBps(baseline.safetyCushionCents, runwayScaleCents)),
  );

  const scenarioLabel = parsed.scenarioLabel?.trim() || defaultLabel;
  let statusSummary = '';
  if (parsed.mode === 'category_pct_cut') {
    statusSummary = `Saves ${formatCents(categorySavingsCents ?? 0)}/mo (${formatCents(annualImpactCents)}/yr) and keeps ${formatCents(projectedPrePaydayCashCents)} before payday.`;
  } else if (parsed.mode === 'income_delta') {
    const signStr = annualImpactCents >= 0 ? `+${formatCents(annualImpactCents)}` : formatCents(annualImpactCents);
    statusSummary = `Adjusts monthly net cash flow to ${formatCents(projectedMonthlyNetCents)} (${signStr}/yr).`;
  } else if (runwayStatus === 'overdraft') {
    statusSummary = `Would dip ${formatCents(Math.abs(projectedPrePaydayCashCents))} below zero before payday.`;
  } else if (runwayStatus === 'below_cushion') {
    statusSummary = `Leaves ${formatCents(projectedPrePaydayCashCents)} before payday (below your ${formatCents(baseline.safetyCushionCents)} cushion).`;
  } else {
    statusSummary = `Keeps ${formatCents(projectedPrePaydayCashCents)} before payday — safely above your ${formatCents(baseline.safetyCushionCents)} cushion.`;
  }

  return WhatIfSimulatorPropsSchema.parse({
    id: `what_if_${parsed.mode}_${parsed.selectedMonth}`,
    mode: parsed.mode,
    scenarioLabel,
    selectedMonth: parsed.selectedMonth,
    asOfDate: parsed.asOfDate,
    accountName,
    slider,
    ...(selectedCategoryId ? { selectedCategoryId } : {}),
    availableCategories,
    baseline,
    projected: {
      liquidCashCents: projectedLiquidCashCents,
      monthlyIncomeCents: projectedIncomeCents,
      monthlyExpenseCents: projectedExpenseCents,
      monthlyEssentialSpendCents: projectedEssentialSpendCents,
      monthlyNetCents: projectedMonthlyNetCents,
      runwayDays: projectedRunwayDays,
      runwayDeltaDays,
      annualImpactCents,
      prePaydayCashCents: projectedPrePaydayCashCents,
      postPaydayCashCents: projectedPostPaydayCashCents,
      cushionDeltaCents,
      runwayStatus,
      ...(categorySavingsCents !== undefined ? { categorySavingsCents } : {}),
      ...(categoryAfterAvailableCents !== undefined ? { categoryAfterAvailableCents } : {}),
      runwayBarFillBps,
      cushionMarkerBps,
    },
    statusSummary,
  });
}

export function computeWorkspaceSnapshot(
  state: BudgetState,
  selectedMonth: string,
  asOfDate: string,
): WorkspaceSnapshot {
  const allMonths = computeAllMonths(state, selectedMonth);
  const monthData = allMonths[selectedMonth];
  const balances = computeAccountBalances(state);

  let budgetCashCents = 0;
  let trackingCashCents = 0;
  for (const acc of state.accounts) {
    if (acc.closed) continue;
    const bal = balances[acc.id]?.workingBalance ?? 0;
    if (acc.includeInBudget === false) trackingCashCents += bal;
    else budgetCashCents += bal;
  }
  const netAccountsCents = budgetCashCents + trackingCashCents;

  const cashFlowMap = computeCashFlowMap(state, selectedMonth, monthData);
  const actionCards = buildActionFeedCards(state, selectedMonth, asOfDate);

  let unreviewedCount = 0;
  let uncategorizedCount = 0;
  for (const tx of state.transactions) {
    if (!isTransactionReviewed(tx)) unreviewedCount += 1;
    const isSplit = Boolean(tx.splits && tx.splits.length > 0);
    const isUncat = !tx.transferAccountId && (
      isSplit
        ? (tx.splits ?? []).some((s) => s.categoryId === null)
        : tx.categoryId === null
    );
    if (isUncat) uncategorizedCount += 1;
  }

  const primaryChecking = getPrimaryCheckingAccount(state.accounts);
  const sim = simulateWhatIfScenario(state, {
    mode: 'one_time_spend',
    selectedMonth,
    asOfDate,
    oneTimeSpendCents: 0,
  });

  const cushionDeltaCents = sim.baseline.prePaydayCashCents - sim.baseline.safetyCushionCents;
  const cushionDeltaBps = sim.baseline.safetyCushionCents > 0
    ? computeBps(cushionDeltaCents, sim.baseline.safetyCushionCents)
    : undefined;

  let safeToSpendTone: 'positive' | 'negative' | 'neutral' = 'neutral';
  if (sim.baseline.maxSafeSpendCents > 0) safeToSpendTone = 'positive';
  else if (sim.baseline.prePaydayCashCents < 0) safeToSpendTone = 'negative';

  let runwayTone: 'positive' | 'negative' | 'neutral' = 'neutral';
  if (sim.baseline.runwayDays >= 30) runwayTone = 'positive';
  else if (sim.baseline.runwayDays > 0 && sim.baseline.runwayDays < 14) runwayTone = 'negative';

  const vitalsMetrics: MetricBlockProps[] = [
    MetricBlockPropsSchema.parse({
      id: 'vital_safe_to_spend',
      label: 'Safe-to-Spend',
      unit: 'currency_cents',
      value: sim.baseline.maxSafeSpendCents,
      deltaValue: cushionDeltaCents,
      ...(cushionDeltaBps !== undefined ? { deltaBps: cushionDeltaBps } : {}),
      comparisonLabel: sim.baseline.nextPaydayDate
        ? `before ${sim.baseline.nextPaydayDate}`
        : 'above cushion',
      tone: safeToSpendTone,
      subtitle: `Cushion: ${formatCents(sim.baseline.safetyCushionCents)}`,
      drillDownRef: {
        scope: 'cash_runway',
        title: 'Safe-to-Spend Breakdown',
        month: selectedMonth,
        ...(primaryChecking ? { accountId: primaryChecking.id } : {}),
      },
    }),
    MetricBlockPropsSchema.parse({
      id: 'vital_unreviewed_triage',
      label: 'Unreviewed Triage',
      unit: 'count',
      value: unreviewedCount,
      comparisonLabel: uncategorizedCount > 0
        ? `${uncategorizedCount} uncategorized`
        : 'All caught up',
      tone: unreviewedCount === 0 ? 'positive' : 'neutral',
      subtitle: unreviewedCount === 0 ? 'All caught up' : `${unreviewedCount} awaiting review`,
      drillDownRef: {
        scope: 'unreviewed_transactions',
        title: 'Unreviewed Transactions',
        month: selectedMonth,
      },
    }),
    MetricBlockPropsSchema.parse({
      id: 'vital_cash_runway',
      label: 'Cash Runway',
      unit: 'days',
      value: sim.baseline.runwayDays,
      comparisonLabel: sim.baseline.monthlyEssentialSpendCents > 0
        ? `${formatCents(sim.baseline.monthlyEssentialSpendCents)}/mo essentials`
        : 'No spend baseline',
      tone: runwayTone,
      subtitle: `Liquid cash: ${formatCents(sim.baseline.liquidCashCents)}`,
      drillDownRef: {
        scope: 'cash_runway',
        title: 'Cash Runway Projection',
        month: selectedMonth,
        ...(primaryChecking ? { accountId: primaryChecking.id } : {}),
      },
    }),
    MetricBlockPropsSchema.parse({
      id: 'vital_payday_cushion',
      label: 'Payday Cushion',
      unit: 'currency_cents',
      value: sim.baseline.prePaydayCashCents,
      deltaValue: cushionDeltaCents,
      ...(cushionDeltaBps !== undefined ? { deltaBps: cushionDeltaBps } : {}),
      comparisonLabel: sim.baseline.nextPaydayDate
        ? `Next payday ${sim.baseline.nextPaydayDate}`
        : 'Set payday',
      tone: sim.baseline.prePaydayCashCents >= sim.baseline.safetyCushionCents ? 'positive' : 'negative',
      subtitle: `${formatCents(sim.baseline.billsBeforePaydayCents)} bills before payday`,
      drillDownRef: {
        scope: 'upcoming_bills',
        title: 'Bills Before Payday',
        month: selectedMonth,
        ...(primaryChecking ? { accountId: primaryChecking.id } : {}),
      },
    }),
  ];

  return {
    month: selectedMonth,
    asOfDate,
    readyToAssignCents: monthData?.readyToAssign ?? 0,
    budgetCashCents,
    trackingCashCents,
    netAccountsCents,
    totalSpentCents: cashFlowMap.totalSpentCents,
    totalAssignedCents: monthData?.totalAssigned ?? 0,
    totalUnderfundedCents: monthData?.totalUnderfunded ?? 0,
    totalOverspentCashCents: monthData?.totalOverspentCash ?? 0,
    totalOverspentCreditCents: monthData?.totalOverspentCredit ?? 0,
    unreviewedCount,
    uncategorizedCount,
    cashFlowMap,
    actionCards,
    vitalsMetrics,
  };
}

function buildWorkspaceSnapshotBlocks(
  state: BudgetState,
  selectedMonth: string,
  asOfDate: string,
): { snapshot: WorkspaceSnapshot; blocks: ChatBlock[] } {
  const snapshot = computeWorkspaceSnapshot(state, selectedMonth, asOfDate);
  const rawBlocks: unknown[] = [
    {
      type: 'text',
      content: `Workspace snapshot for ${shortMonthLabel(selectedMonth)}: ${formatCents(snapshot.readyToAssignCents)} Cash to Plan, ${snapshot.unreviewedCount} unreviewed ${snapshot.unreviewedCount === 1 ? 'transaction' : 'transactions'}, and ${snapshot.actionCards.length} active ${snapshot.actionCards.length === 1 ? 'action' : 'actions'}.`,
    },
    ...snapshot.vitalsMetrics.slice(0, 4).map((metric) => ({
      type: 'ui',
      component: 'metric_block',
      version: 1,
      props: metric,
    })),
    ...snapshot.actionCards.slice(0, 3).map((card) => ({
      type: 'ui',
      component: 'action_card',
      version: 1,
      props: card,
    })),
  ];

  return {
    snapshot,
    blocks: rawBlocks.map(validateAndSanitizeBlock),
  };
}

function buildCashFlowMapBlocks(
  state: BudgetState,
  selectedMonth: string,
): { cashFlowMap: CashFlowMapProps; blocks: ChatBlock[] } {
  const cashFlowMap = computeCashFlowMap(state, selectedMonth);
  const rawBlocks: unknown[] = [
    {
      type: 'text',
      content: `Cash-flow routing for ${shortMonthLabel(selectedMonth)}: ${formatCents(cashFlowMap.totalAllocatedCents)} allocated across Needs, Bills, Savings, and Discretionary from ${formatCents(cashFlowMap.totalIncomeCents)} income.`,
    },
    {
      type: 'ui',
      component: 'cash_flow_map',
      version: 1,
      props: cashFlowMap,
    },
  ];
  return {
    cashFlowMap,
    blocks: rawBlocks.map(validateAndSanitizeBlock),
  };
}

function buildTriageBlocks(
  state: BudgetState,
  options?: TransactionTriageOptions,
): { triageTable: TransactionTriageTableProps; blocks: ChatBlock[] } {
  const triageTable = buildTransactionTriageTable(state, options);
  const rawBlocks: unknown[] = [
    {
      type: 'text',
      content: triageTable.summary.totalCount > 0
        ? `Found ${triageTable.summary.totalCount} ${options?.status === 'uncategorized' ? 'uncategorized' : 'unreviewed'} transactions (${formatCents(triageTable.summary.netCents)} net).`
        : 'Inbox zero — all transactions are reviewed and categorized.',
    },
    {
      type: 'ui',
      component: 'transaction_triage_table',
      version: 1,
      props: triageTable,
    },
  ];
  return {
    triageTable,
    blocks: rawBlocks.map(validateAndSanitizeBlock),
  };
}

function resolveCategoryByQuery(state: BudgetState, query?: string): Category | undefined {
  if (!query || !query.trim()) return undefined;
  const { incomeCatIds } = getBudgetContextMaps(state);
  const eligible = state.categories.filter(
    (c) => !c.isCreditCardPayment && !incomeCatIds.has(c.id),
  );
  const norm = query.trim().toLowerCase();
  const exact = eligible.find((c) => c.name.toLowerCase() === norm);
  if (exact) return exact;
  const partial = eligible.find((c) => c.name.toLowerCase().includes(norm) || norm.includes(c.name.toLowerCase()));
  if (partial) return partial;
  if (/dining|restaurant|eat|food|takeout/i.test(norm)) {
    return eligible.find((c) => /restaurant|dining|eat|food|takeout/i.test(c.name));
  }
  return undefined;
}

export function emitDeterministicScript(
  scriptId: DeterministicScriptId,
  state: BudgetState,
  selectedMonth: string,
  asOfDate: string,
): SduiResponse {
  const start = performance.now();
  let blocks: ChatBlock[];
  if (scriptId === 'morning_pulse') {
    blocks = buildMorningPulseBlocks(state, selectedMonth, asOfDate);
  } else if (scriptId === 'monthly_summary') {
    blocks = buildMonthlySummaryBlocks(state, selectedMonth, asOfDate);
  } else if (scriptId === 'check_dining') {
    blocks = buildCheckCategoryBlocks(state, selectedMonth, asOfDate, 'dining');
  } else if (scriptId === 'flag_subscriptions') {
    blocks = buildFlagSubscriptionsBlocks(state, asOfDate);
  } else if (scriptId === 'what_if_sim') {
    blocks = buildWhatIfSimBlocks(state, selectedMonth, asOfDate);
  } else if (scriptId === 'cash_flow_map') {
    blocks = buildCashFlowMapBlocks(state, selectedMonth).blocks;
  } else if (scriptId === 'triage_transactions') {
    blocks = buildTriageBlocks(state, { status: 'unreviewed', limit: 12 }).blocks;
  } else if (scriptId === 'workspace_snapshot') {
    blocks = buildWorkspaceSnapshotBlocks(state, selectedMonth, asOfDate).blocks;
  } else {
    blocks = buildRebalancePlanBlocks(state, selectedMonth, asOfDate);
  }
  const latencyMs = Math.max(1, Math.round(performance.now() - start));
  return {
    blocks,
    source: 'deterministic',
    latencyMs,
    followUps: buildContextualFollowUps(scriptId),
  };
}

export function routePromptDeterministically(
  prompt: string,
  state: BudgetState,
  selectedMonth: string,
  asOfDate: string,
): SduiResponse {
  const start = performance.now();
  const q = prompt.trim().toLowerCase();

  let blocks: ChatBlock[];
  let topic: DeterministicScriptId | 'drilldown' = 'monthly_summary';
  const matchedCat = state.categories.find(
    (c) => !c.isCreditCardPayment && q.includes(c.name.toLowerCase()),
  );

  const pctCutMatch = /(?:cut|reduce|trim|save|lower)\s+(.+?)\s+(?:by\s+)?(\d{1,3}(?:\.\d+)?)\s*%/i.exec(prompt)
    ?? /(?:what if|what-if|simulate).*?(\d{1,3}(?:\.\d+)?)\s*%/i.exec(prompt);
  const incomeDeltaMatch = /(income|paycheck|salary|raise|earn).*(up|increase|add|\+|more|down|drop|lose|cut|-).*?\$\s*([\d,]+(?:\.\d{1,2})?)/i.exec(prompt)
    ?? /(up|increase|raise|bonus|lose).*(income|paycheck|salary).*?\$\s*([\d,]+(?:\.\d{1,2})?)/i.exec(prompt);

  if (/(cash[\s-]?flow\s*map|where\s+(does|did)\s+my\s+(money|income)\s+go|allocation\s+map|routing\s+map|needs\s+vs\s+bills)/i.test(q)) {
    topic = 'cash_flow_map';
    blocks = buildCashFlowMapBlocks(state, selectedMonth).blocks;
  } else if (/(what\s+needs\s+review|unreviewed|triage|inbox|uncategorized\s+transactions)/i.test(q)) {
    topic = 'triage_transactions';
    const triageStatus: TriageFilterStatus = /uncategorized/i.test(q) ? 'uncategorized' : 'unreviewed';
    blocks = buildTriageBlocks(state, { status: triageStatus, limit: 12 }).blocks;
  } else if (/(drill[\s-]?down|line\s*items|breakdown\s+for|transactions\s+making\s+up)/i.test(q)) {
    topic = 'drilldown';
    const ref: DrillDownRef = matchedCat
      ? {
        scope: 'category',
        title: `${matchedCat.name} · ${shortMonthLabel(selectedMonth)}`,
        month: selectedMonth,
        categoryId: matchedCat.id,
      }
      : {
        scope: 'month_spending',
        title: `${shortMonthLabel(selectedMonth)} Spending`,
        month: selectedMonth,
      };
    const drawerProps = buildDrillDownDrawerPayload(state, ref, { asOfDate });
    blocks = [
      {
        type: 'text',
        content: `${drawerProps.title} reconciles to ${formatCents(drawerProps.parentTotalCents)} across ${drawerProps.totalLineCount} line ${drawerProps.totalLineCount === 1 ? 'item' : 'items'}.`,
      },
      {
        type: 'ui',
        component: 'drill_down_drawer',
        version: 1,
        props: drawerProps,
      },
    ].map(validateAndSanitizeBlock);
  } else if (pctCutMatch) {
    topic = 'what_if_sim';
    const hasNamedSegment = pctCutMatch.length === 3 && !/^(what if|what-if|simulate)$/i.test(pctCutMatch[1]);
    const rawPct = hasNamedSegment ? pctCutMatch[2] : pctCutMatch[1];
    const pctNum = Number.parseFloat(rawPct);
    const cutBps = Number.isFinite(pctNum)
      ? Math.max(0, Math.min(10000, Math.round(pctNum * 100)))
      : 1500;
    const catSegment = hasNamedSegment ? pctCutMatch[1] : undefined;
    const targetCat = matchedCat ?? resolveCategoryByQuery(state, catSegment);
    const simProps = simulateWhatIfScenario(state, {
      mode: 'category_pct_cut',
      selectedMonth,
      asOfDate,
      ...(targetCat ? { categoryId: targetCat.id } : {}),
      cutBps,
    });
    blocks = [
      {
        type: 'text',
        content: `${simProps.scenarioLabel}: ${simProps.statusSummary}`,
      },
      {
        type: 'ui',
        component: 'what_if_simulator',
        version: 1,
        props: simProps,
      },
    ].map(validateAndSanitizeBlock);
  } else if (incomeDeltaMatch) {
    topic = 'what_if_sim';
    const sign = /(down|drop|lose|cut|less|-)/i.test(q) ? -1 : 1;
    const monthlyIncomeDeltaCents = sign * parseAmountCentsFromPrompt(prompt);
    const simProps = simulateWhatIfScenario(state, {
      mode: 'income_delta',
      selectedMonth,
      asOfDate,
      monthlyIncomeDeltaCents,
    });
    blocks = [
      {
        type: 'text',
        content: `${simProps.scenarioLabel}: ${simProps.statusSummary}`,
      },
      {
        type: 'ui',
        component: 'what_if_simulator',
        version: 1,
        props: simProps,
      },
    ].map(validateAndSanitizeBlock);
  } else if (/(workspace\s+snapshot|action\s+items|proactive\s+insights)/i.test(q)) {
    topic = 'workspace_snapshot';
    blocks = buildWorkspaceSnapshotBlocks(state, selectedMonth, asOfDate).blocks;
  } else if (/(morning|pulse|today|briefing|runway|cash flow|payday)/i.test(q) && !/(what if|what-if|simulate)/i.test(q)) {
    topic = 'morning_pulse';
    blocks = buildMorningPulseBlocks(state, selectedMonth, asOfDate);
  } else if (/(what if|what-if|afford|simulate|trip|weekend|buy|\$\s*\d+)/i.test(q)) {
    topic = 'what_if_sim';
    const amountCents = parseAmountCentsFromPrompt(prompt);
    const label = matchedCat ? `${matchedCat.name} scenario` : 'Planned extra spend';
    blocks = buildWhatIfSimBlocks(state, selectedMonth, asOfDate, amountCents, label, matchedCat?.name);
  } else if (/(sub|recurring|creep|netflix|spotify|hulu|bill|charge)/i.test(q)) {
    topic = 'flag_subscriptions';
    blocks = buildFlagSubscriptionsBlocks(state, asOfDate);
  } else if (/(rebalance|move|cover|transfer|shortfall|overspen|shift)/i.test(q)) {
    topic = 'rebalance_plan';
    blocks = buildRebalancePlanBlocks(state, selectedMonth, asOfDate);
  } else if (/(summary|month|overview|total|how am i doing|spend)/i.test(q) && !/(dining|grocer|gas|coffee|electric|rent|mortgage|church)/i.test(q) && !matchedCat) {
    topic = 'monthly_summary';
    blocks = buildMonthlySummaryBlocks(state, selectedMonth, asOfDate);
  } else if (matchedCat) {
    topic = 'check_dining';
    blocks = buildCheckCategoryBlocks(state, selectedMonth, asOfDate, matchedCat.name);
  } else if (/(dining|restaurant|eat|food|lunch|dinner)/i.test(q)) {
    topic = 'check_dining';
    blocks = buildCheckCategoryBlocks(state, selectedMonth, asOfDate, 'dining');
  } else {
    topic = 'monthly_summary';
    blocks = buildMonthlySummaryBlocks(state, selectedMonth, asOfDate);
  }

  const latencyMs = Math.max(1, Math.round(performance.now() - start));
  return {
    blocks,
    source: 'deterministic',
    latencyMs,
    followUps: buildContextualFollowUps(topic, matchedCat?.name),
  };
}

export function executeSduiTool(
  toolName: string,
  args: Record<string, unknown>,
  state: BudgetState,
  selectedMonth: string,
  asOfDate: string,
): Record<string, unknown> {
  if (toolName === 'get_workspace_snapshot') {
    const { snapshot, blocks } = buildWorkspaceSnapshotBlocks(state, selectedMonth, asOfDate);
    return {
      selectedMonth,
      asOfDate,
      snapshot,
      suggestedBlocks: blocks,
      followUps: buildContextualFollowUps('workspace_snapshot'),
    };
  }
  if (toolName === 'get_cash_flow_map') {
    const { cashFlowMap, blocks } = buildCashFlowMapBlocks(state, selectedMonth);
    return {
      selectedMonth,
      cashFlowMap,
      suggestedBlocks: blocks,
      followUps: buildContextualFollowUps('cash_flow_map'),
    };
  }
  if (toolName === 'triage_transactions') {
    const parsedStatus = TriageFilterStatusSchema.safeParse(args.status);
    const status: TriageFilterStatus = parsedStatus.success ? parsedStatus.data : 'unreviewed';
    const limit = typeof args.limit === 'number' && Number.isFinite(args.limit)
      ? Math.max(1, Math.min(100, Math.round(args.limit)))
      : 12;
    const accountId = typeof args.accountId === 'string' && args.accountId.trim()
      ? args.accountId.trim()
      : undefined;
    const categoryId = typeof args.categoryId === 'string' && args.categoryId.trim()
      ? args.categoryId.trim()
      : undefined;
    const searchQuery = typeof args.searchQuery === 'string' && args.searchQuery.trim()
      ? args.searchQuery.trim()
      : undefined;
    const { triageTable, blocks } = buildTriageBlocks(state, {
      status,
      limit,
      accountId,
      categoryId,
      searchQuery,
    });
    return {
      status,
      limit,
      summary: triageTable.summary,
      suggestedBlocks: blocks,
      followUps: buildContextualFollowUps('triage_transactions'),
    };
  }
  if (toolName === 'drill_down_metric') {
    const parsedScope = DrillDownScopeSchema.safeParse(args.scope);
    const scope: DrillDownScope = parsedScope.success ? parsedScope.data : 'month_spending';
    const month = typeof args.month === 'string' && /^\d{4}-\d{2}$/.test(args.month)
      ? args.month
      : selectedMonth;
    const title = typeof args.title === 'string' && args.title.trim()
      ? args.title.trim()
      : `${toDisplayTitleCase(scope.replace(/_/g, ' '))} · ${shortMonthLabel(month)}`;
    const ref: DrillDownRef = {
      scope,
      title,
      month,
      ...(typeof args.categoryId === 'string' && args.categoryId.trim()
        ? { categoryId: args.categoryId.trim() }
        : {}),
      ...(typeof args.bucket === 'string'
        && (args.bucket === 'needs' || args.bucket === 'bills' || args.bucket === 'savings' || args.bucket === 'discretionary')
        ? { bucket: args.bucket }
        : {}),
      ...(typeof args.accountId === 'string' && args.accountId.trim()
        ? { accountId: args.accountId.trim() }
        : {}),
      ...(typeof args.merchant === 'string' && args.merchant.trim()
        ? { merchant: args.merchant.trim() }
        : {}),
    };
    const drawerProps = buildDrillDownDrawerPayload(state, ref, { asOfDate });
    const suggestedBlocks = [
      {
        type: 'ui',
        component: 'drill_down_drawer',
        version: 1,
        props: drawerProps,
      },
    ].map(validateAndSanitizeBlock);
    return {
      selectedMonth: month,
      asOfDate,
      scope,
      drawerProps,
      suggestedBlocks,
      followUps: buildContextualFollowUps('drilldown', drawerProps.title),
    };
  }
  if (toolName === 'get_morning_pulse') {
    const blocks = buildMorningPulseBlocks(state, selectedMonth, asOfDate);
    return {
      selectedMonth,
      asOfDate,
      suggestedBlocks: blocks,
      followUps: buildContextualFollowUps('morning_pulse'),
    };
  }
  if (toolName === 'get_monthly_summary') {
    const blocks = buildMonthlySummaryBlocks(state, selectedMonth, asOfDate);
    return {
      selectedMonth,
      asOfDate,
      suggestedBlocks: blocks,
      followUps: buildContextualFollowUps('monthly_summary'),
    };
  }
  if (toolName === 'check_category') {
    const categoryQuery = typeof args.categoryQuery === 'string' ? args.categoryQuery : 'dining';
    const blocks = buildCheckCategoryBlocks(state, selectedMonth, asOfDate, categoryQuery);
    return {
      selectedMonth,
      asOfDate,
      categoryQuery,
      suggestedBlocks: blocks,
      followUps: buildContextualFollowUps('check_dining', categoryQuery),
    };
  }
  if (toolName === 'flag_subscriptions') {
    const blocks = buildFlagSubscriptionsBlocks(state, asOfDate);
    return {
      asOfDate,
      suggestedBlocks: blocks,
      followUps: buildContextualFollowUps('flag_subscriptions'),
    };
  }
  if (toolName === 'suggest_rebalance') {
    const blocks = buildRebalancePlanBlocks(state, selectedMonth, asOfDate);
    return {
      selectedMonth,
      asOfDate,
      suggestedBlocks: blocks,
      followUps: buildContextualFollowUps('rebalance_plan'),
    };
  }
  if (toolName === 'simulate_what_if') {
    const hasUnifiedParam = args.mode !== undefined
      || args.cutBps !== undefined
      || args.monthlyIncomeDeltaCents !== undefined
      || args.oneTimeSpendCents !== undefined;

    const scenarioLabel = typeof args.scenarioLabel === 'string' && args.scenarioLabel.trim()
      ? args.scenarioLabel.trim()
      : undefined;
    const categoryQuery = typeof args.categoryQuery === 'string' ? args.categoryQuery : undefined;

    if (hasUnifiedParam) {
      let mode: WhatIfMode = 'one_time_spend';
      if (args.mode === 'category_pct_cut' || args.mode === 'income_delta' || args.mode === 'one_time_spend') {
        mode = args.mode;
      } else if (args.cutBps !== undefined) {
        mode = 'category_pct_cut';
      } else if (args.monthlyIncomeDeltaCents !== undefined) {
        mode = 'income_delta';
      }

      const resolvedCat = (typeof args.categoryId === 'string' && args.categoryId.trim())
        ? state.categories.find((c) => c.id === args.categoryId)
        : resolveCategoryByQuery(state, categoryQuery);

      const cutBps = typeof args.cutBps === 'number' && Number.isFinite(args.cutBps)
        ? Math.max(0, Math.min(10000, Math.round(args.cutBps)))
        : undefined;
      const monthlyIncomeDeltaCents = typeof args.monthlyIncomeDeltaCents === 'number' && Number.isFinite(args.monthlyIncomeDeltaCents)
        ? Math.round(args.monthlyIncomeDeltaCents)
        : undefined;
      const rawOneTime = args.oneTimeSpendCents ?? args.amountCents;
      const oneTimeSpendCents = typeof rawOneTime === 'number' && Number.isFinite(rawOneTime)
        ? Math.max(0, Math.round(rawOneTime))
        : undefined;

      const simProps = simulateWhatIfScenario(state, {
        mode,
        selectedMonth,
        asOfDate,
        ...(resolvedCat ? { categoryId: resolvedCat.id } : {}),
        ...(cutBps !== undefined ? { cutBps } : {}),
        ...(monthlyIncomeDeltaCents !== undefined ? { monthlyIncomeDeltaCents } : {}),
        ...(oneTimeSpendCents !== undefined ? { oneTimeSpendCents } : {}),
        ...(scenarioLabel ? { scenarioLabel } : {}),
      });

      const suggestedBlocks = [
        {
          type: 'ui',
          component: 'what_if_simulator',
          version: 1,
          props: simProps,
        },
      ].map(validateAndSanitizeBlock);

      return {
        selectedMonth,
        asOfDate,
        mode,
        scenarioLabel: simProps.scenarioLabel,
        simProps,
        suggestedBlocks,
        followUps: buildContextualFollowUps('what_if_sim', resolvedCat?.name ?? categoryQuery),
      };
    }

    const amountCents = typeof args.amountCents === 'number' && Number.isFinite(args.amountCents)
      ? Math.max(100, Math.round(args.amountCents))
      : 40000;
    const legacyLabel = scenarioLabel ?? 'Planned extra spend';
    const blocks = buildWhatIfSimBlocks(state, selectedMonth, asOfDate, amountCents, legacyLabel, categoryQuery);
    return {
      selectedMonth,
      asOfDate,
      amountCents,
      scenarioLabel: legacyLabel,
      suggestedBlocks: blocks,
      followUps: buildContextualFollowUps('what_if_sim', categoryQuery),
    };
  }
  return { error: `Unknown tool: ${toolName}` };
}
