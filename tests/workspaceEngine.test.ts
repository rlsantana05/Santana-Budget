import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeAllMonths,
  computeBps,
  computeBudgetInspectorMetrics,
  computeBudgetViewMetrics,
  computeReconcileDifference,
  computeReportsSummary,
  computeWorkspaceAccountSummary,
  distributeShareBps,
} from '../src/engine/budgetEngine.ts';
import { buildPaydayDraftPlan, computePaydayRecommendations } from '../src/engine/cashFlowEngine.ts';
import { computeIncomeGroupSummary } from '../src/engine/realCash.ts';
import { computeMonthlyPlanTotals } from '../src/engine/paycheckPlanEngine.ts';
import type { BudgetState } from '../src/types/budget.ts';

function makeWorkspaceTestState(): BudgetState {
  const categories = [
    {
      id: 'cat_pay', groupId: 'grp_inc', name: 'Paycheck', sortOrder: 0,
    },
    {
      id: 'cat_rent', groupId: 'grp_bills', name: 'Rent', sortOrder: 0, tier: 'bill' as const, dueDay: 1, target: { type: 'monthly_spending' as const, amount: 200_000 },
    },
    {
      id: 'cat_util', groupId: 'grp_bills', name: 'Utilities', sortOrder: 1, tier: 'bill' as const, dueDay: 15, target: { type: 'monthly_spending' as const, amount: 15_000 },
    },
    {
      id: 'cat_groc', groupId: 'grp_needs', name: 'Groceries', sortOrder: 0, tier: 'flex' as const, target: { type: 'monthly_spending' as const, amount: 60_000 },
    },
    {
      id: 'cat_fuel', groupId: 'grp_needs', name: 'Fuel', sortOrder: 1, tier: 'flex' as const,
    },
    {
      id: 'cat_din', groupId: 'grp_wants', name: 'Dining', sortOrder: 0, tier: 'flex' as const, target: { type: 'monthly_spending' as const, amount: 20_000 },
    },
    {
      id: 'cat_shop', groupId: 'grp_wants', name: 'Shopping', sortOrder: 1, tier: 'flex' as const,
    },
    {
      id: 'cat_ent', groupId: 'grp_wants', name: 'Entertainment', sortOrder: 2, tier: 'flex' as const,
    },
    {
      id: 'cat_travel', groupId: 'grp_wants', name: 'Travel', sortOrder: 3, tier: 'flex' as const,
    },
    {
      id: 'cat_gifts', groupId: 'grp_wants', name: 'Gifts', sortOrder: 4, tier: 'flex' as const,
    },
    {
      id: 'cat_cc', groupId: 'grp_cc', name: 'Sapphire', sortOrder: 0, isCreditCardPayment: true, linkedAccountId: 'cc',
    },
  ];

  return {
    schemaVersion: 1,
    budgetName: 'Workspace Engine Test',
    isSampleData: false,
    accounts: [
      {
        id: 'chk',
        name: 'Checking',
        type: 'checking',
        closed: false,
        includeInBudget: true,
        safetyCushion: 25_000,
        createdAt: '2026-10-01T00:00:00.000Z',
      },
      {
        id: 'trk',
        name: 'Brokerage',
        type: 'savings',
        closed: false,
        includeInBudget: false,
        createdAt: '2026-10-01T00:00:00.000Z',
      },
      {
        id: 'cc',
        name: 'Sapphire',
        type: 'credit',
        closed: false,
        includeInBudget: true,
        linkedPaymentCategoryId: 'cat_cc',
        createdAt: '2026-10-01T00:00:00.000Z',
      },
      {
        id: 'old_acc',
        name: 'Closed Checking',
        type: 'checking',
        closed: true,
        includeInBudget: true,
        createdAt: '2025-01-01T00:00:00.000Z',
      },
    ],
    categoryGroups: [
      {
        id: 'grp_inc', name: 'Income', sortOrder: 0, isIncomeGroup: true,
      },
      { id: 'grp_bills', name: 'Bills', sortOrder: 1 },
      { id: 'grp_needs', name: 'Needs', sortOrder: 2 },
      { id: 'grp_wants', name: 'Wants', sortOrder: 3 },
      {
        id: 'grp_cc', name: 'Credit Card', sortOrder: 4, isCreditCardGroup: true,
      },
    ],
    categories,
    assignments: {
      '2026-11': {
        cat_rent: 200_000,
        cat_groc: 50_000,
        cat_din: 20_000,
      },
      '2026-12': {
        cat_rent: 200_000,
        cat_util: 10_000,
        cat_groc: 60_000,
        cat_din: 15_000,
      },
    },
    transactions: [
      {
        id: 'tx_open',
        accountId: 'chk',
        date: '2026-11-01',
        payee: 'Starting Balance',
        categoryId: null,
        memo: '',
        amount: 500_000,
        cleared: 'reconciled',
        reviewed: true,
      },
      {
        id: 'tx_trk',
        accountId: 'trk',
        date: '2026-11-01',
        payee: 'Brokerage Seed',
        categoryId: null,
        memo: '',
        amount: 1_000_000,
        cleared: 'reconciled',
        reviewed: true,
      },
      {
        id: 'tx_pay_nov',
        accountId: 'chk',
        date: '2026-11-05',
        payee: 'Payroll',
        categoryId: 'cat_pay',
        memo: '',
        amount: 300_000,
        cleared: 'cleared',
        reviewed: true,
      },
      {
        id: 'tx_rent_nov',
        accountId: 'chk',
        date: '2026-11-02',
        payee: 'Landlord',
        categoryId: 'cat_rent',
        memo: '',
        amount: -200_000,
        cleared: 'cleared',
        reviewed: true,
      },
      // December negative cash flow & 8 categories of spending for donut Top 6 + Other test
      {
        id: 'tx_dec_rent',
        accountId: 'chk',
        date: '2026-12-01',
        payee: 'Landlord',
        categoryId: 'cat_rent',
        memo: '',
        amount: -200_000,
        cleared: 'cleared',
        reviewed: true,
      },
      {
        id: 'tx_dec_util',
        accountId: 'chk',
        date: '2026-12-03',
        payee: 'Electric',
        categoryId: 'cat_util',
        memo: '',
        amount: -12_000,
        cleared: 'uncleared',
        reviewed: false,
      },
      {
        id: 'tx_dec_split',
        accountId: 'cc',
        date: '2026-12-04',
        payee: 'Target',
        categoryId: null,
        memo: '',
        amount: -45_000,
        cleared: 'cleared',
        reviewed: false,
        splits: [
          {
            id: 'sp1', categoryId: 'cat_groc', memo: 'food', amount: -30_000,
          },
          {
            id: 'sp2', categoryId: 'cat_shop', memo: 'home', amount: -15_000,
          },
        ],
      },
      {
        id: 'tx_dec_fuel',
        accountId: 'chk',
        date: '2026-12-05',
        payee: 'Shell',
        categoryId: 'cat_fuel',
        memo: '',
        amount: -8_000,
        cleared: 'cleared',
        reviewed: true,
      },
      {
        id: 'tx_dec_din',
        accountId: 'cc',
        date: '2026-12-06',
        payee: 'Cafe',
        categoryId: 'cat_din',
        memo: '',
        amount: -18_000,
        cleared: 'uncleared',
        // omitted reviewed -> inferred false because cleared === 'uncleared'
      },
      {
        id: 'tx_dec_ent',
        accountId: 'chk',
        date: '2026-12-07',
        payee: 'Cinema',
        categoryId: 'cat_ent',
        memo: '',
        amount: -4_500,
        cleared: 'cleared',
        reviewed: true,
      },
      {
        id: 'tx_dec_travel',
        accountId: 'chk',
        date: '2026-12-08',
        payee: 'Amtrak',
        categoryId: 'cat_travel',
        memo: '',
        amount: -11_000,
        cleared: 'cleared',
        reviewed: true,
      },
      {
        id: 'tx_dec_gifts',
        accountId: 'chk',
        date: '2026-12-09',
        payee: 'Bookshop',
        categoryId: 'cat_gifts',
        memo: '',
        amount: -3_500,
        cleared: 'cleared',
        reviewed: true,
      },
      {
        id: 'tx_dec_uncat',
        accountId: 'chk',
        date: '2026-12-10',
        payee: 'Mystery Charge',
        categoryId: null,
        memo: '',
        amount: -2_500,
        cleared: 'uncleared',
        reviewed: false,
      },
    ],
    scheduledTransactions: [
      {
        id: 'sched_util',
        accountId: 'chk',
        payee: 'Electric',
        categoryId: 'cat_util',
        memo: '',
        amount: -15_000,
        frequency: 'monthly',
        nextDate: '2026-12-15',
      },
    ],
  };
}

test('computeBps and distributeShareBps enforce exact basis-point conservation', () => {
  assert.equal(computeBps(1, 0), 0);
  assert.equal(computeBps(2500, 10000), 2500);
  assert.equal(computeBps(-5000, 20000), -2500);

  assert.deepEqual(distributeShareBps([0, 0, 0]), [0, 0, 0]);
  const equalThirds = distributeShareBps([100, 100, 100]);
  assert.equal(equalThirds.reduce((a, b) => a + b, 0), 10000);
  assert.deepEqual(equalThirds, [3334, 3333, 3333]);

  const highScale = distributeShareBps([123_456_789, 234_567_890, 345_678_901]);
  assert.equal(highScale.reduce((a, b) => a + b, 0), 10000);
});

test('computeWorkspaceAccountSummary computes budget/tracking totals and unreviewed/uncategorized counts', () => {
  const state = makeWorkspaceTestState();
  const summary = computeWorkspaceAccountSummary(state);

  assert.equal(summary.trackingTotalCents, 1_000_000);
  assert.equal(summary.netAccountsCents, summary.budgetTotalCents + summary.trackingTotalCents);
  assert.equal(summary.byAccountId.old_acc.workingBalance, 0);
  // Unreviewed: tx_dec_util (false), tx_dec_split (false), tx_dec_din (uncleared -> false), tx_dec_uncat (false)
  assert.equal(summary.unreviewedCount, 4);
  // Uncategorized: tx_dec_uncat (negative outflow with categoryId: null; tx_open is positive RTA inflow so excluded)
  assert.equal(summary.uncategorizedCount, 1);
});

test('computeBudgetViewMetrics and computeBudgetInspectorMetrics eliminate BudgetView/Inspector math', () => {
  const state = makeWorkspaceTestState();
  const allMonths = computeAllMonths(state, '2026-12');
  const dec = allMonths['2026-12'];

  const metrics = computeBudgetViewMetrics(state, dec, '2026-12');
  assert.equal(metrics.spentRibbonBps + metrics.envRibbonBps + metrics.rtaRibbonBps, 10000);
  assert.equal(metrics.targetsTotalCount, 4);
  assert.equal(metrics.groupTotals.grp_bills.assignedCents, 210_000);
  // Utilities: assigned 10_000, spent 12_000 -> available -2_000, sched amount 15_000 -> schedShortfallCents 15_000
  assert.equal(metrics.categoryRows.cat_util.schedShortfallCents, 15_000);
  assert.equal(metrics.categoryRows.cat_util.barFillBps, 10000);

  const inspCat = computeBudgetInspectorMetrics(state, allMonths, '2026-12', 'cat_rent');
  assert.equal(inspCat.prevAssignedCents, 200_000);
  assert.equal(inspCat.prevSpentCents, 200_000);

  const inspMonth = computeBudgetInspectorMetrics(state, allMonths, '2026-12', null);
  assert.equal(inspMonth.prevAssignedCents, 270_000);
  assert.equal(inspMonth.prevSpentCents, 200_000);
  assert.equal(inspMonth.groupAvailableCents.grp_bills, dec.categories.cat_rent.available + dec.categories.cat_util.available);
});

test('computeReconcileDifference and computeReportsSummary handle negative cash flow and donut top-6 + Other', () => {
  assert.deepEqual(computeReconcileDifference(null, 5000), { diffCents: 0, isMatched: false });
  assert.deepEqual(computeReconcileDifference(5000, 5000), { diffCents: 0, isMatched: true });
  assert.deepEqual(computeReconcileDifference(5250, 5000), { diffCents: 250, isMatched: false });

  const state = makeWorkspaceTestState();
  // 9 spending categories in 2026-12, $0 income in 2026-12 -> negative cash flow
  const decOnly = computeReportsSummary(state, ['2026-12']);
  assert.equal(decOnly.donutItems.length, 7); // Top 6 + Other (3)
  assert.equal(decOnly.donutItems[6].categoryId, '__other__');
  assert.equal(decOnly.donutItems[6].categoryName, 'Other (3)');
  assert.equal(decOnly.donutItems.reduce((s, d) => s + d.shareBps, 0), 10000);
  assert.equal(decOnly.totalIncomeCents, 0);
  assert.ok(decOnly.netCashFlowCents < 0);
  assert.equal(decOnly.savingsRateBps, 0);

  // Across Nov + Dec: starting balances + payroll = 1_800_000 income
  const novDec = computeReportsSummary(state, ['2026-11', '2026-12']);
  assert.equal(novDec.totalIncomeCents, 1_800_000);
  assert.equal(novDec.totalExpenseCents, 504_500);
  assert.equal(novDec.netCashFlowCents, 1_295_500);
  assert.ok(novDec.savingsRateBps > 0);

  // Negative cash flow with non-zero income -> negative netCashFlowCents & negative savingsRateBps
  const negCashFlowState: BudgetState = {
    ...state,
    transactions: [
      ...state.transactions,
      {
        id: 'tx_jan_pay',
        accountId: 'chk',
        date: '2027-01-05',
        payee: 'Part-Time Pay',
        categoryId: 'cat_pay',
        memo: '',
        amount: 100_000,
        cleared: 'cleared',
        reviewed: true,
      },
      {
        id: 'tx_jan_rent',
        accountId: 'chk',
        date: '2027-01-06',
        payee: 'Landlord',
        categoryId: 'cat_rent',
        memo: '',
        amount: -250_000,
        cleared: 'cleared',
        reviewed: true,
      },
    ],
  };
  const janSummary = computeReportsSummary(negCashFlowState, ['2027-01']);
  assert.equal(janSummary.totalIncomeCents, 100_000);
  assert.equal(janSummary.totalExpenseCents, 250_000);
  assert.equal(janSummary.netCashFlowCents, -150_000);
  assert.equal(janSummary.savingsRateBps, -15000);
});

test('buildPaydayDraftPlan, computeIncomeGroupSummary, and computeMonthlyPlanTotals work deterministically', () => {
  const state = makeWorkspaceTestState();
  const dec = computeAllMonths(state, '2026-12')['2026-12'];
  const recs = computePaydayRecommendations(state, dec, '2026-12-10');

  const draft = buildPaydayDraftPlan(recs, 20_000);
  assert.equal(draft.initialDraftsCents.cat_util, 15_000);
  assert.equal(draft.totalAllocatedCents, 15_000);
  assert.equal(draft.remainingToPlanCents, 5_000);

  const overridden = buildPaydayDraftPlan(recs, 20_000, { cat_util: 25_000 });
  assert.equal(overridden.totalAllocatedCents, 25_000);
  assert.equal(overridden.remainingToPlanCents, -5_000);

  const incomeSummary = computeIncomeGroupSummary([
    {
      id: 'i1', name: 'Primary', planned: 300_000, received: 150_000,
    },
    {
      id: 'i2', name: 'Bonus', planned: 50_000, received: 75_000,
    },
    {
      id: 'i3', name: 'Empty', planned: 0, received: 0,
    },
  ]);
  assert.equal(incomeSummary.totalPlannedCents, 350_000);
  assert.equal(incomeSummary.totalReceivedCents, 225_000);
  assert.equal(incomeSummary.totalRemainingCents, 150_000);
  assert.deepEqual(incomeSummary.itemProgressBps, { i1: 5000, i2: 10000, i3: 0 });

  const planTotals = computeMonthlyPlanTotals([
    {
      id: 'p1', name: 'Pay', kind: 'income', monthlyTotal: 4000.1, dates: [1, 15], splitMode: 'even', customAmounts: {},
    },
    {
      id: 'p2', name: 'Rent', kind: 'expense', monthlyTotal: 2500.25, dates: [1], splitMode: 'even', customAmounts: {},
    },
    {
      id: 'p3', name: 'Food', kind: 'expense', monthlyTotal: 2000.1, dates: [10], splitMode: 'even', customAmounts: {},
    },
  ]);
  assert.deepEqual(planTotals, {
    totalIncome: 4000.1,
    totalExpenses: 4500.35,
    netPlanned: -500.25,
  });
});
