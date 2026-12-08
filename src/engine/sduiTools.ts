import type {
  BudgetState,
  Category,
  MonthComputed,
  Transaction,
} from '../types/budget.ts';
import { computeAllMonths, inferCategoryTier } from './budgetEngine.ts';
import {
  detectRecurringDrift,
  generateHouseholdIntelligence,
  resolveHouseholdMemory,
} from './insightsEngine.ts';
import {
  type ChatBlock,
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
  | 'monthly_summary'
  | 'check_dining'
  | 'flag_subscriptions'
  | 'rebalance_plan';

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

export function emitDeterministicScript(
  scriptId: DeterministicScriptId,
  state: BudgetState,
  selectedMonth: string,
  asOfDate: string,
): SduiResponse {
  const start = performance.now();
  let blocks: ChatBlock[];
  if (scriptId === 'monthly_summary') {
    blocks = buildMonthlySummaryBlocks(state, selectedMonth, asOfDate);
  } else if (scriptId === 'check_dining') {
    blocks = buildCheckCategoryBlocks(state, selectedMonth, asOfDate, 'dining');
  } else if (scriptId === 'flag_subscriptions') {
    blocks = buildFlagSubscriptionsBlocks(state, asOfDate);
  } else {
    blocks = buildRebalancePlanBlocks(state, selectedMonth, asOfDate);
  }
  const latencyMs = Math.max(1, Math.round(performance.now() - start));
  return {
    blocks,
    source: 'deterministic',
    latencyMs,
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
  if (/(sub|recurring|creep|netflix|spotify|hulu|bill|charge)/i.test(q)) {
    blocks = buildFlagSubscriptionsBlocks(state, asOfDate);
  } else if (/(rebalance|move|cover|transfer|shortfall|overspen|shift)/i.test(q)) {
    blocks = buildRebalancePlanBlocks(state, selectedMonth, asOfDate);
  } else if (/(summary|month|overview|total|how am i doing|spend)/i.test(q) && !/(dining|grocer|gas|coffee|electric|rent|mortgage|church)/i.test(q)) {
    blocks = buildMonthlySummaryBlocks(state, selectedMonth, asOfDate);
  } else {
    const matchedCat = state.categories.find(
      (c) => !c.isCreditCardPayment && q.includes(c.name.toLowerCase()),
    );
    if (matchedCat) {
      blocks = buildCheckCategoryBlocks(state, selectedMonth, asOfDate, matchedCat.name);
    } else if (/(dining|restaurant|eat|food|lunch|dinner)/i.test(q)) {
      blocks = buildCheckCategoryBlocks(state, selectedMonth, asOfDate, 'dining');
    } else {
      blocks = buildMonthlySummaryBlocks(state, selectedMonth, asOfDate);
    }
  }

  const latencyMs = Math.max(1, Math.round(performance.now() - start));
  return {
    blocks,
    source: 'deterministic',
    latencyMs,
  };
}

export function executeSduiTool(
  toolName: string,
  args: Record<string, unknown>,
  state: BudgetState,
  selectedMonth: string,
  asOfDate: string,
): Record<string, unknown> {
  if (toolName === 'get_monthly_summary') {
    const blocks = buildMonthlySummaryBlocks(state, selectedMonth, asOfDate);
    return { selectedMonth, asOfDate, suggestedBlocks: blocks };
  }
  if (toolName === 'check_category') {
    const categoryQuery = typeof args.categoryQuery === 'string' ? args.categoryQuery : 'dining';
    const blocks = buildCheckCategoryBlocks(state, selectedMonth, asOfDate, categoryQuery);
    return {
      selectedMonth, asOfDate, categoryQuery, suggestedBlocks: blocks,
    };
  }
  if (toolName === 'flag_subscriptions') {
    const blocks = buildFlagSubscriptionsBlocks(state, asOfDate);
    return { asOfDate, suggestedBlocks: blocks };
  }
  if (toolName === 'suggest_rebalance') {
    const blocks = buildRebalancePlanBlocks(state, selectedMonth, asOfDate);
    return { selectedMonth, asOfDate, suggestedBlocks: blocks };
  }
  return { error: `Unknown tool: ${toolName}` };
}
