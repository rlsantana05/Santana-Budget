import type {
  BudgetState,
  Category,
  MonthComputed,
  Transaction,
} from '../types/budget.ts';
import { computeAllMonths, computeAccountBalances, inferCategoryTier } from './budgetEngine.ts';
import { computeAccountCashFlow, getPrimaryCheckingAccount } from './cashFlowEngine.ts';
import {
  detectRecurringDrift,
  generateHouseholdIntelligence,
  resolveHouseholdMemory,
} from './insightsEngine.ts';
import {
  type ChatBlock,
  type FollowUpChip,
  type SduiResponse,
  validateAndSanitizeBlock,
} from './sduiContract.ts';
import {
  addMonths,
  formatCents,
  getMonthFromDate,
  parseMonthKey,
  toDisplayTitleCase,
} from '../utils/format.ts';

export type DeterministicScriptId =
  | 'morning_pulse'
  | 'monthly_summary'
  | 'check_dining'
  | 'flag_subscriptions'
  | 'rebalance_plan'
  | 'what_if_sim';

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

  return {
    categoryId: cat.id,
    name: cat.name,
    spentCents,
    limitCents,
    availableCents,
    pacePct,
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

  monthLines
    .sort((a, b) => b.absAmount - a.absAmount || b.date.localeCompare(a.date))
    .slice(0, 5)
    .forEach((item) => {
      rows.push({
        id: item.id,
        merchant: item.merchant,
        date: item.date,
        amountCents: item.amountCents,
        categoryName: item.categoryName,
      });
    });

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
  let topic: DeterministicScriptId = 'monthly_summary';
  const matchedCat = state.categories.find(
    (c) => !c.isCreditCardPayment && q.includes(c.name.toLowerCase()),
  );

  if (/(morning|pulse|today|briefing|runway|cash flow|payday)/i.test(q) && !/(what if|what-if|simulate)/i.test(q)) {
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
    const amountCents = typeof args.amountCents === 'number' && Number.isFinite(args.amountCents)
      ? Math.max(100, Math.round(args.amountCents))
      : 40000;
    const scenarioLabel = typeof args.scenarioLabel === 'string' && args.scenarioLabel.trim()
      ? args.scenarioLabel.trim()
      : 'Planned extra spend';
    const categoryQuery = typeof args.categoryQuery === 'string' ? args.categoryQuery : undefined;
    const blocks = buildWhatIfSimBlocks(state, selectedMonth, asOfDate, amountCents, scenarioLabel, categoryQuery);
    return {
      selectedMonth,
      asOfDate,
      amountCents,
      scenarioLabel,
      suggestedBlocks: blocks,
      followUps: buildContextualFollowUps('what_if_sim', categoryQuery),
    };
  }
  return { error: `Unknown tool: ${toolName}` };
}
