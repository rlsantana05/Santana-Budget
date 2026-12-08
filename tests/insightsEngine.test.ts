import test from 'node:test';
import assert from 'node:assert/strict';
import { computeAllMonths } from '../src/engine/budgetEngine.ts';
import {
  analyzeSpendRhythms,
  detectRecurringDrift,
  generateHouseholdIntelligence,
} from '../src/engine/insightsEngine.ts';
import type { BudgetState } from '../src/types/budget.ts';

function makeInsightsState(): BudgetState {
  return {
    schemaVersion: 1,
    budgetName: 'Santana Household',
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
        id: 'grp_inc',
        name: 'Income',
        sortOrder: 0,
        isIncomeGroup: true,
      },
      {
        id: 'grp_giving',
        name: 'Giving',
        sortOrder: 1,
      },
      {
        id: 'grp_bills',
        name: 'Bills',
        sortOrder: 2,
      },
      {
        id: 'grp_flex',
        name: 'Everyday',
        sortOrder: 3,
      },
    ],
    categories: [
      {
        id: 'cat_pay',
        groupId: 'grp_inc',
        name: 'Payroll',
        sortOrder: 0,
      },
      {
        id: 'cat_church',
        groupId: 'grp_giving',
        name: 'Church',
        sortOrder: 0,
        tier: 'goal',
      },
      {
        id: 'cat_electric',
        groupId: 'grp_bills',
        name: 'Electric',
        sortOrder: 0,
        tier: 'bill',
        dueDay: 10,
      },
      {
        id: 'cat_groc',
        groupId: 'grp_flex',
        name: 'Groceries',
        sortOrder: 0,
        tier: 'flex',
      },
      {
        id: 'cat_dining',
        groupId: 'grp_flex',
        name: 'Dining',
        sortOrder: 1,
        tier: 'flex',
      },
      {
        id: 'cat_fun',
        groupId: 'grp_flex',
        name: 'Entertainment',
        sortOrder: 2,
        tier: 'flex',
      },
    ],
    assignments: {
      '2026-12': {
        cat_church: 40000,
        cat_electric: 10000,
        cat_groc: 30000,
        cat_dining: 10000,
        cat_fun: 20000,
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
        amount: 200000,
        cleared: 'reconciled',
      },
      // Streaming subscription with price creep over 3 months, unscheduled
      {
        id: 'tx_stream_1',
        accountId: 'chk',
        date: '2026-09-15',
        payee: 'Netflix',
        categoryId: 'cat_fun',
        memo: '',
        amount: -1599,
        cleared: 'cleared',
      },
      {
        id: 'tx_stream_2',
        accountId: 'chk',
        date: '2026-10-15',
        payee: 'Netflix',
        categoryId: 'cat_fun',
        memo: '',
        amount: -1599,
        cleared: 'cleared',
      },
      {
        id: 'tx_stream_3',
        accountId: 'chk',
        date: '2026-11-15',
        payee: 'Netflix',
        categoryId: 'cat_fun',
        memo: '',
        amount: -2299,
        cleared: 'cleared',
      },
      // Weekend dining rhythm (Fri/Sat/Sun = 4 of 4)
      {
        id: 'tx_din_1',
        accountId: 'chk',
        date: '2026-11-06', // Friday
        payee: 'Tacos',
        categoryId: 'cat_dining',
        memo: '',
        amount: -4000,
        cleared: 'cleared',
      },
      {
        id: 'tx_din_2',
        accountId: 'chk',
        date: '2026-11-14', // Saturday
        payee: 'Bistro',
        categoryId: 'cat_dining',
        memo: '',
        amount: -6000,
        cleared: 'cleared',
      },
      {
        id: 'tx_din_3',
        accountId: 'chk',
        date: '2026-11-22', // Sunday
        payee: 'Cafe',
        categoryId: 'cat_dining',
        memo: '',
        amount: -5000,
        cleared: 'cleared',
      },
      {
        id: 'tx_din_4',
        accountId: 'chk',
        date: '2026-12-04', // Friday
        payee: 'Dinner',
        categoryId: 'cat_dining',
        memo: '',
        amount: -5000,
        cleared: 'cleared',
      },
      // Overspent Groceries in Dec ($350 spent vs $300 assigned -> -$50 available)
      {
        id: 'tx_groc_1',
        accountId: 'chk',
        date: '2026-12-05',
        payee: 'Aldi',
        categoryId: 'cat_groc',
        memo: '',
        amount: -35000,
        cleared: 'cleared',
      },
    ],
    scheduledTransactions: [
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
      {
        id: 'sched_electric',
        accountId: 'chk',
        payee: 'Electric Co',
        categoryId: 'cat_electric',
        memo: '',
        amount: -18000, // $180 due vs $100 funded -> $80 shortfall before Dec 18 paycheck
        frequency: 'monthly',
        nextDate: '2026-12-10',
      },
    ],
  };
}

test('protected categories are never selected as rebalance donors and RTA covers shortfall first', () => {
  const state = makeInsightsState();
  // Set memory explicitly: Church is protected, RTA is 0 by assigning remaining RTA to Church
  const monthsBefore = computeAllMonths(state, '2026-12');
  const rta = monthsBefore['2026-12'].readyToAssign;
  state.assignments['2026-12'].cat_church += rta; // RTA is now 0, Church has huge balance
  state.householdMemory = {
    protectedCategoryIds: ['cat_church'],
    preferredTrimCategoryIds: [],
    dismissedProposalSignatures: {},
    payeeCategoryOverrides: {},
    lifeEvents: [],
    approvedProposalCount: 0,
  };

  const monthData = computeAllMonths(state, '2026-12')['2026-12'];
  const intel = generateHouseholdIntelligence(state, monthData, '2026-12', '2026-12-07');

  const rebalance = intel.proposals.find((p) => p.kind === 'rebalance_overspent');
  assert.ok(rebalance, 'Expected rebalance proposal for overspent Groceries');
  assert.equal(rebalance.action.type, 'move_money');
  if (rebalance.action.type === 'move_money') {
    assert.notEqual(rebalance.action.fromId, 'cat_church');
    assert.equal(rebalance.action.fromId, 'cat_fun');
    assert.equal(rebalance.action.toId, 'cat_groc');
    assert.equal(rebalance.action.amountCents, 5000);
  }
});

test('upcoming bill shortfall generates assign_rta proposal when Ready to Assign has cash', () => {
  const state = makeInsightsState();
  const monthData = computeAllMonths(state, '2026-12')['2026-12'];
  const intel = generateHouseholdIntelligence(state, monthData, '2026-12', '2026-12-07');

  const billProposal = intel.proposals.find((p) => p.kind === 'fund_upcoming_bill');
  assert.ok(billProposal, 'Expected upcoming bill proposal for Electric');
  assert.equal(billProposal.action.type, 'assign_rta');
  if (billProposal.action.type === 'assign_rta') {
    assert.equal(billProposal.action.categoryId, 'cat_electric');
    assert.equal(billProposal.action.amountCents, 8000);
  }
});

test('dismissed proposal signatures are filtered out cleanly', () => {
  const state = makeInsightsState();
  const monthData = computeAllMonths(state, '2026-12')['2026-12'];
  const first = generateHouseholdIntelligence(state, monthData, '2026-12', '2026-12-07');
  assert.ok(first.proposals.length > 0);
  const targetSig = first.proposals[0].signature;

  state.householdMemory = {
    ...first.memory,
    dismissedProposalSignatures: { [targetSig]: '2026-12-07' },
  };
  const second = generateHouseholdIntelligence(state, monthData, '2026-12', '2026-12-07');
  assert.equal(second.proposals.some((p) => p.signature === targetSig), false);
});

test('detectRecurringDrift catches subscription creep and unscheduled 3-month bills', () => {
  const state = makeInsightsState();
  const drifts = detectRecurringDrift(state, '2026-12-07');
  const netflix = drifts.find((d) => d.payee === 'netflix');
  assert.ok(netflix);
  assert.equal(netflix.previousCents, 1599);
  assert.equal(netflix.latestCents, 2299);
  assert.equal(netflix.deltaCents, 700);
  assert.equal(netflix.occurrences, 3);
  assert.equal(netflix.isScheduled, false);
});

test('analyzeSpendRhythms computes Fri-Sun concentration accurately', () => {
  const state = makeInsightsState();
  const rhythms = analyzeSpendRhythms(state, '2026-12-07');
  const dining = rhythms.find((r) => r.categoryId === 'cat_dining');
  assert.ok(dining);
  assert.equal(dining.weekendSharePct, 100);
  assert.equal(dining.sampleCount, 4);
});
