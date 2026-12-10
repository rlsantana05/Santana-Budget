import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ActionCardPropsSchema,
  CashFlowMapPropsSchema,
  DrillDownDrawerPropsSchema,
  MetricBlockPropsSchema,
  SduiResponseSchema,
  TransactionTriageTablePropsSchema,
  WhatIfSimulatorPropsSchema,
  validateAndSanitizeBlock,
} from '../src/engine/sduiContract.ts';
import {
  buildActionFeedCards,
  buildDrillDownDrawerPayload,
  buildMonthDrilldownBlocks,
  buildTransactionTriageTable,
  computeBps,
  computeCashFlowMap,
  computeWorkspaceSnapshot,
  distributeShareBps,
  emitDeterministicScript,
  executeSduiTool,
  previewRebalanceTransfer,
  routePromptDeterministically,
  simulateWhatIfScenario,
} from '../src/engine/sduiTools.ts';
import type { BudgetState } from '../src/types/budget.ts';

function makeBotTestState(): BudgetState {
  return {
    schemaVersion: 1,
    budgetName: 'Test Household',
    accounts: [
      {
        id: 'chk',
        name: 'Primary Checking',
        type: 'checking',
        closed: false,
        includeInBudget: true,
        safetyCushion: 25000,
        createdAt: '2026-08-01T00:00:00.000Z',
      },
    ],
    categoryGroups: [
      {
        id: 'grp_inc', name: 'Income', sortOrder: 0, isIncomeGroup: true,
      },
      { id: 'grp_bills', name: 'Bills', sortOrder: 1 },
      { id: 'grp_flex', name: 'Everyday', sortOrder: 2 },
    ],
    categories: [
      {
        id: 'cat_pay', groupId: 'grp_inc', name: 'Payroll', sortOrder: 0,
      },
      {
        id: 'cat_electric', groupId: 'grp_bills', name: 'Electric', sortOrder: 0, tier: 'bill', dueDay: 15,
      },
      {
        id: 'cat_dining', groupId: 'grp_flex', name: 'Dining', sortOrder: 0, tier: 'flex',
      },
      {
        id: 'cat_fun', groupId: 'grp_flex', name: 'Entertainment', sortOrder: 1, tier: 'flex',
      },
    ],
    assignments: {
      '2026-12': {
        cat_electric: 12000,
        cat_dining: 20000,
        cat_fun: 18000,
      },
    },
    transactions: [
      {
        id: 'tx_open',
        accountId: 'chk',
        date: '2026-09-01',
        payee: 'Starting Balance',
        categoryId: null,
        memo: '',
        amount: 300000,
        cleared: 'reconciled',
      },
      {
        id: 'tx_din_sep',
        accountId: 'chk',
        date: '2026-09-10',
        payee: 'Tacos',
        categoryId: 'cat_dining',
        memo: '',
        amount: -12000,
        cleared: 'cleared',
      },
      {
        id: 'tx_din_oct',
        accountId: 'chk',
        date: '2026-10-11',
        payee: 'Sushi',
        categoryId: 'cat_dining',
        memo: '',
        amount: -15000,
        cleared: 'cleared',
      },
      {
        id: 'tx_din_nov',
        accountId: 'chk',
        date: '2026-11-12',
        payee: 'Bistro',
        categoryId: 'cat_dining',
        memo: '',
        amount: -18000,
        cleared: 'cleared',
      },
      {
        id: 'tx_din_dec',
        accountId: 'chk',
        date: '2026-12-04',
        payee: 'Cafe',
        categoryId: 'cat_dining',
        memo: '',
        amount: -24000,
        cleared: 'cleared',
      },
      {
        id: 'tx_sub_1',
        accountId: 'chk',
        date: '2026-09-15',
        payee: 'Netflix',
        categoryId: 'cat_fun',
        memo: '',
        amount: -1599,
        cleared: 'cleared',
      },
      {
        id: 'tx_sub_2',
        accountId: 'chk',
        date: '2026-10-15',
        payee: 'Netflix',
        categoryId: 'cat_fun',
        memo: '',
        amount: -1599,
        cleared: 'cleared',
      },
      {
        id: 'tx_sub_3',
        accountId: 'chk',
        date: '2026-11-15',
        payee: 'Netflix',
        categoryId: 'cat_fun',
        memo: '',
        amount: -2299,
        cleared: 'cleared',
      },
    ],
    scheduledTransactions: [
      {
        id: 'sched_electric',
        accountId: 'chk',
        payee: 'Electric Co',
        categoryId: 'cat_electric',
        memo: '',
        amount: -18000,
        frequency: 'monthly',
        nextDate: '2026-12-15',
      },
      {
        id: 'sched_pay',
        accountId: 'chk',
        payee: 'Paycheck',
        categoryId: null,
        memo: '',
        amount: 250000,
        frequency: 'biweekly',
        nextDate: '2026-12-18',
      },
    ],
  };
}

test('validateAndSanitizeBlock degrades invalid or unknown UI blocks to text safely', () => {
  const badProps = validateAndSanitizeBlock({
    type: 'ui',
    component: 'kpi_delta',
    version: 1,
    props: { label: 'Broken', valueCents: 'not-a-number' },
  });
  assert.equal(badProps.type, 'text');

  const unknownComp = validateAndSanitizeBlock({
    type: 'ui',
    component: 'nonexistent_widget',
    version: 1,
    props: { title: 'Mystery' },
  });
  assert.equal(unknownComp.type, 'text');
  assert.ok(unknownComp.content.includes('Mystery'));

  const completelyBad = validateAndSanitizeBlock(null);
  assert.equal(completelyBad.type, 'text');
});

test('all 6 deterministic scripts pass schema validation in <150ms and cover all 6 SDUI components', () => {
  const state = makeBotTestState();
  const seenComponents = new Set<string>();

  for (const scriptId of [
    'morning_pulse',
    'monthly_summary',
    'check_dining',
    'flag_subscriptions',
    'rebalance_plan',
    'what_if_sim',
  ] as const) {
    const res = emitDeterministicScript(scriptId, state, '2026-12', '2026-12-07');
    assert.equal(SduiResponseSchema.safeParse(res).success, true, `Schema failed for ${scriptId}`);
    assert.equal(res.source, 'deterministic');
    assert.ok(res.latencyMs < 150, `Expected <150ms for ${scriptId}, got ${res.latencyMs}ms`);
    assert.ok(Array.isArray(res.followUps) && res.followUps.length > 0, `Missing followUps for ${scriptId}`);
    for (const block of res.blocks) {
      if (block.type === 'ui') seenComponents.add(block.component);
    }
  }

  for (const expected of [
    'kpi_delta',
    'envelope_bar',
    'mini_trend',
    'tx_slice',
    'rebalance_action',
    'what_if_sim',
  ]) {
    assert.ok(seenComponents.has(expected), `Missing SDUI component coverage for ${expected}`);
  }
});

test('what_if_sim fallback validation, prompt amount parsing, and executeSduiTool work cleanly', () => {
  const invalidWhatIf = validateAndSanitizeBlock({
    type: 'ui',
    component: 'what_if_sim',
    version: 1,
    props: { scenarioLabel: 'Bad payload' },
  });
  assert.equal(invalidWhatIf.type, 'text');

  const state = makeBotTestState();
  const promptRes = routePromptDeterministically('What if I spend $400 on a weekend trip?', state, '2026-12', '2026-12-07');
  assert.equal(SduiResponseSchema.safeParse(promptRes).success, true);
  const simBlock = promptRes.blocks.find((b) => b.type === 'ui' && b.component === 'what_if_sim');
  assert.ok(simBlock && simBlock.type === 'ui' && simBlock.component === 'what_if_sim');
  assert.equal(simBlock.props.defaultAmountCents, 40000);

  const toolResult = executeSduiTool('simulate_what_if', { amountCents: 25000, scenarioLabel: 'Concert' }, state, '2026-12', '2026-12-07');
  assert.ok(Array.isArray(toolResult.suggestedBlocks));
  assert.ok(Array.isArray(toolResult.followUps));
});

test('buildMonthDrilldownBlocks returns validated kpi_delta and tx_slice for a past month', () => {
  const state = makeBotTestState();
  const drill = buildMonthDrilldownBlocks(state, '2026-11', '2026-12-07');
  assert.equal(SduiResponseSchema.safeParse(drill).success, true);
  assert.ok(drill.blocks.some((b) => b.type === 'ui' && b.component === 'kpi_delta'));
  assert.ok(drill.blocks.some((b) => b.type === 'ui' && b.component === 'tx_slice'));
  assert.ok(Array.isArray(drill.followUps) && drill.followUps.length > 0);
});

test('routePromptDeterministically handles open-ended prompts cleanly', () => {
  const state = makeBotTestState();
  const res = routePromptDeterministically('Why is dining high this month?', state, '2026-12', '2026-12-07');
  assert.ok(res.blocks.some((b) => b.type === 'ui' && b.component === 'envelope_bar'));
  assert.ok(res.blocks.some((b) => b.type === 'ui' && b.component === 'tx_slice'));
});

function makeUnifiedWorkspaceTestState(): BudgetState {
  const base = makeBotTestState();
  return {
    ...base,
    accounts: [
      ...base.accounts,
      {
        id: 'sav',
        name: 'Emergency Savings',
        type: 'savings',
        closed: false,
        includeInBudget: true,
        createdAt: '2026-08-01T00:00:00.000Z',
      },
      {
        id: 'trk',
        name: '401k Tracking',
        type: 'savings',
        closed: false,
        includeInBudget: false,
        createdAt: '2026-08-01T00:00:00.000Z',
      },
      {
        id: 'cc_visa',
        name: 'Sapphire Card',
        type: 'credit',
        closed: false,
        includeInBudget: true,
        linkedPaymentCategoryId: 'cat_cc_visa',
        createdAt: '2026-08-01T00:00:00.000Z',
      },
    ],
    categoryGroups: [
      ...base.categoryGroups,
      { id: 'grp_goals', name: 'Savings & Goals', sortOrder: 3 },
      {
        id: 'grp_cc', name: 'Credit Card Payments', sortOrder: 4, isCreditCardGroup: true,
      },
    ],
    categories: [
      ...base.categories,
      {
        id: 'cat_groceries', groupId: 'grp_flex', name: 'Groceries', sortOrder: 2, tier: 'flex',
      },
      {
        id: 'cat_emergency',
        groupId: 'grp_goals',
        name: 'Emergency Fund',
        sortOrder: 0,
        tier: 'goal',
        target: { type: 'monthly_savings', amount: 30000 },
      },
      {
        id: 'cat_cc_visa',
        groupId: 'grp_cc',
        name: 'Sapphire Card Payment',
        sortOrder: 0,
        isCreditCardPayment: true,
        linkedAccountId: 'cc_visa',
      },
    ],
    assignments: {
      '2026-12': {
        cat_electric: 12000,
        cat_groceries: 45000,
        cat_dining: 20000,
        cat_fun: 18000,
        cat_emergency: 25000,
      },
    },
    transactions: [
      ...base.transactions,
      {
        id: 'tx_pay_dec',
        accountId: 'chk',
        date: '2026-12-01',
        payee: 'Employer Payroll',
        categoryId: 'cat_pay',
        memo: '',
        amount: 250000,
        cleared: 'cleared',
        reviewed: true,
      },
      {
        id: 'tx_sav_open',
        accountId: 'sav',
        date: '2026-09-01',
        payee: 'Starting Balance',
        categoryId: null,
        memo: '',
        amount: 150000,
        cleared: 'reconciled',
        reviewed: true,
      },
      {
        id: 'tx_trk_open',
        accountId: 'trk',
        date: '2026-09-01',
        payee: 'Starting Balance',
        categoryId: null,
        memo: '',
        amount: 500000,
        cleared: 'reconciled',
        reviewed: true,
      },
      {
        id: 'tx_groc_1',
        accountId: 'chk',
        date: '2026-12-05',
        payee: 'Trader Joes',
        categoryId: 'cat_groceries',
        memo: 'Weekly groceries',
        amount: -14000,
        cleared: 'uncleared',
      },
      {
        id: 'tx_groc_refund',
        accountId: 'chk',
        date: '2026-12-06',
        payee: 'Trader Joes',
        categoryId: 'cat_groceries',
        memo: 'Damaged item refund',
        amount: 2000,
        cleared: 'cleared',
        reviewed: true,
      },
      {
        id: 'tx_split_unrev',
        accountId: 'chk',
        date: '2026-12-06',
        payee: 'Target',
        categoryId: null,
        memo: 'Household run',
        amount: -10000,
        cleared: 'cleared',
        reviewed: false,
        splits: [
          {
            id: 'sp_1', categoryId: 'cat_groceries', memo: 'Pantry', amount: -6000,
          },
          {
            id: 'sp_2', categoryId: 'cat_fun', memo: 'Board game', amount: -4000,
          },
        ],
      },
      {
        id: 'tx_uncat_unrev',
        accountId: 'cc_visa',
        date: '2026-12-07',
        payee: 'Coffee Shop',
        categoryId: null,
        memo: '',
        amount: -850,
        cleared: 'uncleared',
        reviewed: false,
      },
    ],
    householdMemory: {
      protectedCategoryIds: ['cat_electric', 'cat_emergency'],
      preferredTrimCategoryIds: ['cat_fun'],
      dismissedProposalSignatures: {},
      payeeCategoryOverrides: { 'coffee shop': 'cat_dining' },
      lifeEvents: [],
      approvedProposalCount: 0,
    },
  };
}

test('computeBps, distributeShareBps, and previewRebalanceTransfer maintain strict integer invariants', () => {
  assert.equal(computeBps(0, 0), 0);
  assert.equal(computeBps(15, 100), 1500);
  assert.deepEqual(distributeShareBps([0, 0, 0, 0]), [0, 0, 0, 0]);

  const shares = distributeShareBps([3333, 3333, 3333, 1]);
  assert.equal(shares.reduce((a, b) => a + b, 0), 10000);

  const preview = previewRebalanceTransfer(18000, -4000, 4000, 4000);
  assert.deepEqual(preview, {
    fromBeforeCents: 18000,
    fromAfterCents: 14000,
    toBeforeCents: -4000,
    toAfterCents: 0,
    maxTransferCents: 18000,
  });
});

test('computeCashFlowMap sums shareBps to 10000 and computes shortfall deterministically', () => {
  const state = makeUnifiedWorkspaceTestState();
  const map = computeCashFlowMap(state, '2026-12');
  assert.equal(CashFlowMapPropsSchema.safeParse(map).success, true);
  assert.deepEqual(map.nodes.map((n) => n.key), ['needs', 'bills', 'savings', 'discretionary']);
  assert.equal(map.nodes.reduce((sum, n) => sum + n.shareBps, 0), 10000);
  assert.equal(map.totalIncomeCents, 250000);
  assert.equal(map.totalAllocatedCents, 120000);
  assert.equal(map.unallocatedCents, 130000);
  assert.equal(map.shortfallCents, 0);
  assert.equal(map.isShortfall, false);

  // Shortfall case when assigned > income
  const overAssignedState: BudgetState = {
    ...state,
    assignments: {
      '2026-12': {
        cat_electric: 100000,
        cat_groceries: 100000,
        cat_dining: 100000,
        cat_emergency: 50000,
      },
    },
  };
  const shortfallMap = computeCashFlowMap(overAssignedState, '2026-12');
  assert.equal(CashFlowMapPropsSchema.safeParse(shortfallMap).success, true);
  assert.equal(shortfallMap.nodes.reduce((sum, n) => sum + n.shareBps, 0), 10000);
  assert.equal(shortfallMap.isShortfall, true);
  assert.equal(shortfallMap.shortfallCents, 100000);
  assert.equal(shortfallMap.unallocatedCents, 0);

  // Zero-income / zero-allocation edge case
  const zeroMap = computeCashFlowMap({
    ...state,
    assignments: {},
    transactions: [],
  }, '2026-12');
  assert.equal(CashFlowMapPropsSchema.safeParse(zeroMap).success, true);
  assert.deepEqual(zeroMap.nodes.map((n) => n.shareBps), [0, 0, 0, 0]);
});

test('buildActionFeedCards emits prioritized cards and respects dismissedProposalSignatures', () => {
  const state = makeUnifiedWorkspaceTestState();
  const cards = buildActionFeedCards(state, '2026-12', '2026-12-07', { maxCards: 10 });
  assert.ok(cards.length >= 4);
  for (const card of cards) {
    assert.equal(ActionCardPropsSchema.safeParse(card).success, true);
  }
  const rebalanceCard = cards.find((c) => c.kind === 'rebalance_overspent');
  assert.ok(rebalanceCard && rebalanceCard.rebalancePreview);
  assert.ok(cards.some((c) => c.kind === 'upcoming_bill'));
  assert.ok(cards.some((c) => c.kind === 'subscription_creep'));
  assert.ok(cards.some((c) => c.kind === 'unreviewed_batch'));

  const firstSig = cards[0].signature;
  const withDismissed: BudgetState = {
    ...state,
    householdMemory: {
      ...state.householdMemory!,
      dismissedProposalSignatures: { [firstSig]: '2026-12-07' },
    },
  };
  const filteredCards = buildActionFeedCards(withDismissed, '2026-12', '2026-12-07', { maxCards: 10 });
  assert.equal(filteredCards.some((c) => c.signature === firstSig), false);

  const includedCards = buildActionFeedCards(withDismissed, '2026-12', '2026-12-07', {
    maxCards: 10,
    includeDismissed: true,
  });
  assert.equal(includedCards.some((c) => c.signature === firstSig), true);
});

test('buildTransactionTriageTable handles split rows, payee suggestions, and full-set summary counts', () => {
  const state = makeUnifiedWorkspaceTestState();
  const table = buildTransactionTriageTable(state, { status: 'all', limit: 3 });
  assert.equal(TransactionTriageTablePropsSchema.safeParse(table).success, true);
  assert.equal(table.rows.length, 3);
  assert.equal(table.summary.totalCount, state.transactions.length);
  assert.equal(table.summary.unreviewedCount, 3); // tx_groc_1 (uncleared, undefined), tx_split_unrev, tx_uncat_unrev
  assert.equal(table.summary.uncategorizedCount, 4); // 3 Starting Balances + tx_uncat_unrev

  const fullTable = buildTransactionTriageTable(state, { status: 'unreviewed' });
  assert.equal(fullTable.rows.length, 3);
  const splitRow = fullTable.rows.find((r) => r.id === 'tx_split_unrev');
  assert.ok(splitRow && splitRow.isSplit && splitRow.splits?.length === 2);

  const coffeeRow = fullTable.rows.find((r) => r.id === 'tx_uncat_unrev');
  assert.ok(coffeeRow);
  assert.equal(coffeeRow.suggestedCategoryId, 'cat_dining');
  assert.equal(coffeeRow.suggestedCategoryName, 'Dining');
});

test('buildDrillDownDrawerPayload reconciles refunds, split legs, all 8 scopes, and overflow into Other / Remaining', () => {
  const state = makeUnifiedWorkspaceTestState();

  // Refund inclusion in category scope: Trader Joes -14000, Target split -6000, Refund +2000 -> net outflow 18000
  const grocDrill = buildDrillDownDrawerPayload(state, {
    scope: 'category',
    title: 'Groceries · Dec',
    month: '2026-12',
    categoryId: 'cat_groceries',
  }, { asOfDate: '2026-12-07' });
  assert.equal(DrillDownDrawerPropsSchema.safeParse(grocDrill).success, true);
  assert.equal(grocDrill.mathVerified, true);
  assert.equal(grocDrill.parentTotalCents, 18000);
  assert.equal(grocDrill.itemsSumCents, 18000);
  assert.equal(grocDrill.items.length, 3);
  assert.ok(grocDrill.items.some((i) => i.amountCents === -2000));

  // Overflow reconciliation with maxItems = 2 across month_spending
  const overflowDrill = buildDrillDownDrawerPayload(state, {
    scope: 'month_spending',
    title: 'Dec Spending',
    month: '2026-12',
  }, { maxItems: 2, asOfDate: '2026-12-07' });
  assert.equal(DrillDownDrawerPropsSchema.safeParse(overflowDrill).success, true);
  assert.equal(overflowDrill.mathVerified, true);
  assert.equal(overflowDrill.items.length, 2);
  assert.ok(overflowDrill.overflowRow);
  assert.equal(overflowDrill.overflowRow.id, 'overflow_remaining');
  assert.equal(overflowDrill.overflowRow.label, 'Other / Remaining');
  assert.equal(overflowDrill.items[1].isOverflow, true);
  assert.equal(overflowDrill.itemsSumCents, overflowDrill.parentTotalCents);

  // Verify remaining 6 scopes also validate and reconcile strictly
  for (const ref of [
    {
      scope: 'tier_bucket', title: 'Needs', month: '2026-12', bucket: 'needs',
    },
    { scope: 'upcoming_bills', title: 'Upcoming Bills', month: '2026-12' },
    { scope: 'unreviewed_transactions', title: 'Unreviewed', month: '2026-12' },
    {
      scope: 'recurring_merchant', title: 'Netflix', month: '2026-12', merchant: 'Netflix',
    },
    {
      scope: 'cash_runway', title: 'Checking Runway', month: '2026-12', accountId: 'chk',
    },
    { scope: 'credit_cards', title: 'Credit Cards', month: '2026-12' },
  ] as const) {
    const payload = buildDrillDownDrawerPayload(state, ref, { asOfDate: '2026-12-07' });
    assert.equal(DrillDownDrawerPropsSchema.safeParse(payload).success, true, `Failed scope ${ref.scope}`);
    assert.equal(payload.mathVerified, true);
    assert.equal(payload.itemsSumCents, payload.parentTotalCents);
  }

  // Also check buildMonthDrilldownBlocks overflow reconciliation
  const manyTxsState: BudgetState = {
    ...state,
    transactions: [
      ...state.transactions,
      ...Array.from({ length: 7 }, (_, i) => ({
        id: `tx_extra_${i}`,
        accountId: 'chk',
        date: '2026-12-07',
        payee: `Merchant ${i}`,
        categoryId: 'cat_fun',
        memo: '',
        amount: -(1000 + i * 100),
        cleared: 'cleared' as const,
        reviewed: true,
      })),
    ],
  };
  const legacyDrill = buildMonthDrilldownBlocks(manyTxsState, '2026-12', '2026-12-07');
  const kpiBlock = legacyDrill.blocks.find((b) => b.type === 'ui' && b.component === 'kpi_delta');
  const sliceBlock = legacyDrill.blocks.find((b) => b.type === 'ui' && b.component === 'tx_slice');
  assert.ok(kpiBlock && kpiBlock.type === 'ui' && kpiBlock.component === 'kpi_delta');
  assert.ok(sliceBlock && sliceBlock.type === 'ui' && sliceBlock.component === 'tx_slice');
  assert.ok(sliceBlock.props.rows.some((r) => r.merchant === 'Other / Remaining'));
  const sliceSum = sliceBlock.props.rows.reduce((s, r) => s + r.amountCents, 0);
  assert.equal(sliceSum, -kpiBlock.props.valueCents);
});

test('simulateWhatIfScenario supports all 3 modes and computes maxSafeSpendCents', () => {
  const state = makeUnifiedWorkspaceTestState();

  const cutRes = simulateWhatIfScenario(state, {
    mode: 'category_pct_cut',
    selectedMonth: '2026-12',
    asOfDate: '2026-12-07',
    categoryId: 'cat_dining',
    cutBps: 1500,
  });
  assert.equal(WhatIfSimulatorPropsSchema.safeParse(cutRes).success, true);
  assert.equal(cutRes.mode, 'category_pct_cut');
  assert.equal(cutRes.selectedCategoryId, 'cat_dining');
  assert.equal(
    cutRes.baseline.maxSafeSpendCents,
    Math.max(0, cutRes.baseline.prePaydayCashCents - cutRes.baseline.safetyCushionCents),
  );
  assert.ok((cutRes.projected.categorySavingsCents ?? 0) > 0);
  assert.equal(cutRes.projected.annualImpactCents, (cutRes.projected.categorySavingsCents ?? 0) * 12);

  const incRes = simulateWhatIfScenario(state, {
    mode: 'income_delta',
    selectedMonth: '2026-12',
    asOfDate: '2026-12-07',
    monthlyIncomeDeltaCents: 50000,
  });
  assert.equal(WhatIfSimulatorPropsSchema.safeParse(incRes).success, true);
  assert.equal(incRes.projected.annualImpactCents, 600000);
  assert.equal(incRes.projected.monthlyNetCents, incRes.baseline.monthlyNetCents + 50000);

  const spendRes = simulateWhatIfScenario(state, {
    mode: 'one_time_spend',
    selectedMonth: '2026-12',
    asOfDate: '2026-12-07',
    oneTimeSpendCents: 40000,
  });
  assert.equal(WhatIfSimulatorPropsSchema.safeParse(spendRes).success, true);
  assert.equal(spendRes.projected.prePaydayCashCents, spendRes.baseline.prePaydayCashCents - 40000);
  assert.ok(spendRes.projected.runwayBarFillBps >= 0 && spendRes.projected.runwayBarFillBps <= 10000);
  assert.ok(spendRes.projected.cushionMarkerBps >= 0 && spendRes.projected.cushionMarkerBps <= 10000);
});

test('computeWorkspaceSnapshot, extended executeSduiTool, and natural-language routing work end-to-end', () => {
  const state = makeUnifiedWorkspaceTestState();
  const snapshot = computeWorkspaceSnapshot(state, '2026-12', '2026-12-07');
  assert.equal(snapshot.vitalsMetrics.length, 4);
  for (const metric of snapshot.vitalsMetrics) {
    assert.equal(MetricBlockPropsSchema.safeParse(metric).success, true);
  }
  assert.equal(snapshot.trackingCashCents, 500000);
  assert.equal(snapshot.netAccountsCents, snapshot.budgetCashCents + snapshot.trackingCashCents);
  assert.equal(snapshot.unreviewedCount, 3);

  // Extended executeSduiTool
  for (const [toolName, args, expectedComponent] of [
    ['get_workspace_snapshot', {}, 'metric_block'],
    ['get_cash_flow_map', {}, 'cash_flow_map'],
    ['triage_transactions', { status: 'unreviewed', limit: 5 }, 'transaction_triage_table'],
    ['drill_down_metric', { scope: 'category', categoryId: 'cat_dining' }, 'drill_down_drawer'],
    ['simulate_what_if', { mode: 'category_pct_cut', cutBps: 1500, categoryQuery: 'dining' }, 'what_if_simulator'],
    ['simulate_what_if', { amountCents: 25000, scenarioLabel: 'Legacy test' }, 'what_if_sim'],
  ] as const) {
    const out = executeSduiTool(toolName, { ...args }, state, '2026-12', '2026-12-07');
    assert.ok(Array.isArray(out.suggestedBlocks));
    const blocks = out.suggestedBlocks as Array<{ type: string; component?: string }>;
    assert.ok(blocks.some((b) => b.type === 'ui' && b.component === expectedComponent), `Expected ${expectedComponent} for ${toolName}`);
  }

  // Natural language routing for unified prompts
  const cutDining = routePromptDeterministically('What if I cut dining by 15%?', state, '2026-12', '2026-12-07');
  assert.equal(SduiResponseSchema.safeParse(cutDining).success, true);
  const cutBlock = cutDining.blocks.find((b) => b.type === 'ui' && b.component === 'what_if_simulator');
  assert.ok(cutBlock && cutBlock.type === 'ui' && cutBlock.component === 'what_if_simulator');
  assert.equal(cutBlock.props.mode, 'category_pct_cut');
  assert.equal(cutBlock.props.slider.value, 1500);
  assert.equal(cutBlock.props.selectedCategoryId, 'cat_dining');

  const cfRes = routePromptDeterministically('Show my cash-flow map', state, '2026-12', '2026-12-07');
  assert.equal(SduiResponseSchema.safeParse(cfRes).success, true);
  assert.ok(cfRes.blocks.some((b) => b.type === 'ui' && b.component === 'cash_flow_map'));

  const triageRes = routePromptDeterministically('What needs review?', state, '2026-12', '2026-12-07');
  assert.equal(SduiResponseSchema.safeParse(triageRes).success, true);
  assert.ok(triageRes.blocks.some((b) => b.type === 'ui' && b.component === 'transaction_triage_table'));

  const incRes = routePromptDeterministically('What if my income goes up $500?', state, '2026-12', '2026-12-07');
  assert.equal(SduiResponseSchema.safeParse(incRes).success, true);
  const incBlock = incRes.blocks.find((b) => b.type === 'ui' && b.component === 'what_if_simulator');
  assert.ok(incBlock && incBlock.type === 'ui' && incBlock.component === 'what_if_simulator');
  assert.equal(incBlock.props.mode, 'income_delta');
  assert.equal(incBlock.props.slider.value, 50000);
});
