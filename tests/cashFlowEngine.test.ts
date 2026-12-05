import test from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceScheduleDate,
  computeAccountCashFlow,
  computeFlexPacing,
  computePaydayRecommendations,
  getPendingDueSchedules,
} from '../src/engine/cashFlowEngine.ts';
import {
  computeAllMonths,
  computeCreditCardHealth,
  computeIncomeVsExpense,
  estimateDebtPayoffMonths,
  inferCategoryTier,
} from '../src/engine/budgetEngine.ts';
import type { BudgetState } from '../src/types/budget.ts';

function makeMinimalState(): BudgetState {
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
        createdAt: '2026-11-01T00:00:00.000Z',
      },
      {
        id: 'sav',
        name: 'Savings',
        type: 'savings',
        closed: false,
        includeInBudget: true,
        createdAt: '2026-11-01T00:00:00.000Z',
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
        id: 'cat_rent', groupId: 'grp_bills', name: 'Rent', sortOrder: 0, tier: 'bill', dueDay: 1,
      },
      {
        id: 'cat_util', groupId: 'grp_bills', name: 'Electric', sortOrder: 1, tier: 'bill', dueDay: 12,
      },
      {
        id: 'cat_groc', groupId: 'grp_flex', name: 'Groceries', sortOrder: 0, tier: 'flex',
      },
    ],
    assignments: {
      '2026-11': {
        cat_rent: 120000,
        cat_util: 10000,
      },
      '2026-12': {
        cat_rent: 50000,
      },
    },
    transactions: [
      {
        id: 'tx_open_chk',
        accountId: 'chk',
        date: '2026-11-01',
        payee: 'Starting Balance',
        categoryId: null,
        memo: '',
        amount: 100000,
        cleared: 'cleared',
      },
      {
        id: 'tx_pay_nov',
        accountId: 'chk',
        date: '2026-11-05',
        payee: 'Employer Direct Deposit',
        categoryId: 'cat_pay',
        memo: '',
        amount: 100000,
        cleared: 'cleared',
      },
    ],
    scheduledTransactions: [
      {
        id: 'sc_rent',
        accountId: 'chk',
        payee: 'Landlord',
        categoryId: 'cat_rent',
        memo: '',
        amount: -150000,
        frequency: 'monthly',
        nextDate: '2026-11-28',
      },
      {
        id: 'sc_pay',
        accountId: 'chk',
        payee: 'Paycheck',
        categoryId: null,
        memo: '',
        amount: 200000,
        frequency: 'biweekly',
        nextDate: '2026-12-04',
      },
    ],
  };
}

test('advanceScheduleDate handles all frequencies and month-end clamping', () => {
  assert.equal(advanceScheduleDate('2026-11-10', 'once'), null);
  assert.equal(advanceScheduleDate('2026-11-10', 'weekly'), '2026-11-17');
  assert.equal(advanceScheduleDate('2026-11-10', 'biweekly'), '2026-11-24');
  assert.equal(advanceScheduleDate('2026-11-01', 'semimonthly'), '2026-11-15');
  assert.equal(advanceScheduleDate('2026-11-15', 'semimonthly'), '2026-12-01');
  assert.equal(advanceScheduleDate('2026-01-31', 'monthly'), '2026-02-28');
  assert.equal(advanceScheduleDate('2026-11-15', 'yearly'), '2027-11-15');
});

test('computeAccountCashFlow detects overdraft, low cushion, suggested transfer & unfunded bills', () => {
  const state = makeMinimalState();
  // Checking has $2,000 ($1,000 open + $1,000 payroll), cushion $250, Rent $1,500 on Nov 28 -> leaves $500 (clear)
  const months = computeAllMonths(state, '2026-11');
  const clearProj = computeAccountCashFlow(state, 'chk', '2026-11-25', 30, months['2026-11']);
  assert.equal(clearProj.startingBalance, 200000);
  assert.equal(clearProj.lowestBalance, 50000);
  assert.equal(clearProj.firstOverdraftDate, null);
  assert.equal(clearProj.firstLowCushionDate, null);
  assert.equal(clearProj.billsBeforeNextPaycheck.length, 1);
  // Rent has $1,200 assigned vs $1,500 scheduled -> $300 unfunded
  assert.equal(clearProj.unfundedBillsBeforePaycheck, 30000);

  // Increase Rent to $2,200 so checking dips to -$200 on Nov 28
  state.scheduledTransactions![0]!.amount = -220000;
  const riskProj = computeAccountCashFlow(state, 'chk', '2026-11-25', 30, months['2026-11']);
  assert.equal(riskProj.lowestBalance, -20000);
  assert.equal(riskProj.firstOverdraftDate, '2026-11-28');
  assert.equal(riskProj.firstLowCushionDate, '2026-11-28');
  // Need $200 to get to $0 + $250 cushion = $450
  assert.equal(riskProj.suggestedTransferCents, 45000);
});

test('computeAccountCashFlow models incoming leg of scheduled transfers', () => {
  const state = makeMinimalState();
  state.scheduledTransactions = [
    {
      id: 'sc_xfer',
      accountId: 'sav',
      transferAccountId: 'chk',
      payee: 'Transfer',
      categoryId: null,
      memo: '',
      amount: -30000,
      frequency: 'monthly',
      nextDate: '2026-11-29',
    },
  ];
  const proj = computeAccountCashFlow(state, 'chk', '2026-11-25', 14);
  assert.equal(proj.events.length, 1);
  assert.equal(proj.events[0]!.amount, 30000);
  assert.equal(proj.events[0]!.runningBalance, 230000);
});

test('getPendingDueSchedules returns only unpaused due/overdue items sorted by date', () => {
  const state = makeMinimalState();
  state.scheduledTransactions!.push({
    id: 'sc_paused',
    accountId: 'chk',
    payee: 'Paused',
    categoryId: null,
    memo: '',
    amount: -1000,
    frequency: 'monthly',
    nextDate: '2026-11-20',
    paused: true,
  });
  const due = getPendingDueSchedules(state.scheduledTransactions!, '2026-11-28');
  assert.deepEqual(due.map((d) => d.id), ['sc_rent']);
});

test('computeFlexPacing calculates daily safe rate and pace status', () => {
  const onPace = computeFlexPacing(0, 60000, -15000, '2026-11', '2026-11-15');
  assert.ok(onPace);
  assert.equal(onPace.remaining, 45000);
  assert.equal(onPace.daysLeft, 16);
  assert.equal(onPace.dailySafeRate, Math.round(45000 / 16));
  assert.equal(onPace.paceStatus, 'on_pace');

  const fast = computeFlexPacing(0, 60000, -50000, '2026-11', '2026-11-05');
  assert.equal(fast?.paceStatus, 'fast');

  const over = computeFlexPacing(0, 60000, -65000, '2026-11', '2026-11-20');
  assert.equal(over?.paceStatus, 'over');
  assert.equal(over?.dailySafeRate, 0);

  assert.equal(computeFlexPacing(0, 60000, -10000, '2026-10', '2026-11-20'), null);
});

test('computeIncomeVsExpense counts categorized income group inflows as income', () => {
  const state = makeMinimalState();
  const points = computeIncomeVsExpense(state, ['2026-11']);
  assert.equal(points[0]!.income, 200000); // $1,000 Starting Balance + $1,000 Payroll category
  assert.equal(points[0]!.expense, 0);
});

test('computeAllMonths detects futureOverassigned when stealing from future month', () => {
  const state = makeMinimalState();
  // Cash = $2,000; Nov assigned = $1,300; Dec assigned = $500 -> Dec RTA = $200 (safe)
  let months = computeAllMonths(state, '2026-12');
  assert.equal(months['2026-11']!.assignedInFuture, 50000);
  assert.equal(months['2026-11']!.futureOverassigned, 0);

  // Assign another $600 in Nov -> Nov RTA = +$100, Dec RTA = -$400
  state.assignments['2026-11']!.cat_groc = 60000;
  months = computeAllMonths(state, '2026-12');
  assert.equal(months['2026-11']!.readyToAssign, 10000);
  assert.equal(months['2026-11']!.futureOverassigned, 40000);
});

test('inferCategoryTier classifies bills, goals, and flex categories cleanly', () => {
  assert.equal(
    inferCategoryTier({ id: '1', groupId: 'g1', name: 'Water', sortOrder: 0 }, { id: 'g1', name: 'Fixed Bills', sortOrder: 0 }),
    'bill',
  );
  assert.equal(
    inferCategoryTier({
      id: '2',
      groupId: 'g2',
      name: 'Vacation',
      sortOrder: 0,
      target: { type: 'balance_by_date', amount: 100000, targetMonth: '2027-06' },
    }),
    'goal',
  );
  assert.equal(
    inferCategoryTier({ id: '3', groupId: 'g3', name: 'Dining Out', sortOrder: 0 }, { id: 'g3', name: 'Everyday', sortOrder: 0 }),
    'flex',
  );
});

test('computeCreditCardHealth classifies paid_in_full, cash_backed, and carrying_debt', () => {
  assert.deepEqual(computeCreditCardHealth(0, 0), {
    totalOwed: 0,
    coveredByCash: 0,
    uncoveredDebt: 0,
    status: 'paid_in_full',
  });
  assert.deepEqual(computeCreditCardHealth(-45000, 45000), {
    totalOwed: 45000,
    coveredByCash: 45000,
    uncoveredDebt: 0,
    status: 'cash_backed',
  });
  assert.deepEqual(computeCreditCardHealth(-100000, 35000), {
    totalOwed: 100000,
    coveredByCash: 35000,
    uncoveredDebt: 65000,
    status: 'carrying_debt',
  });
});

test('estimateDebtPayoffMonths calculates payoff duration cleanly and guards low payments', () => {
  assert.equal(estimateDebtPayoffMonths(0, 20000, 20), 0);
  assert.equal(estimateDebtPayoffMonths(100000, 25000, 0), 4);
  const monthsWithApr = estimateDebtPayoffMonths(100000, 25000, 24);
  assert.equal(monthsWithApr, 5);
  assert.equal(estimateDebtPayoffMonths(100000, 1000, 24), null); // $10/mo < $20/mo interest
});

test('computePaydayRecommendations surfaces bill shortfalls, goals/debt, and flex categories', () => {
  const state = makeMinimalState();
  state.accounts.push({
    id: 'cc1',
    name: 'Sapphire',
    type: 'credit',
    closed: false,
    includeInBudget: true,
    linkedPaymentCategoryId: 'cat_cc1',
    cardPaydownTarget: { monthlyAmount: 30000, apr: 22 },
    createdAt: '2026-11-01T00:00:00.000Z',
  });
  state.categoryGroups.push({
    id: 'grp_cc',
    name: 'Credit Card Payments',
    sortOrder: 0,
    isCreditCardGroup: true,
  });
  state.categories.push({
    id: 'cat_cc1',
    groupId: 'grp_cc',
    name: 'Sapphire',
    sortOrder: 0,
    isCreditCardPayment: true,
    linkedAccountId: 'cc1',
  });
  state.transactions.push({
    id: 'tx_cc_bal',
    accountId: 'cc1',
    date: '2026-11-01',
    payee: 'Starting Balance',
    categoryId: null,
    memo: '',
    amount: -90000,
    cleared: 'cleared',
  });

  const months = computeAllMonths(state, '2026-11');
  const recs = computePaydayRecommendations(state, months['2026-11']!, '2026-11-25');
  const rentRec = recs.find((r) => r.categoryId === 'cat_rent');
  const ccRec = recs.find((r) => r.categoryId === 'cat_cc1');
  const flexRec = recs.find((r) => r.categoryId === 'cat_groc');

  assert.equal(rentRec?.bucket, 'bills');
  assert.equal(rentRec?.recommendedCents, 30000); // $1,500 bill - $1,200 assigned
  assert.equal(ccRec?.bucket, 'goals_debt');
  assert.equal(ccRec?.recommendedCents, 30000);
  assert.equal(flexRec?.bucket, 'flex');
});

test('computeAccountCashFlow aggregates multiple same-day deposits in nextPaydaySummary', () => {
  const state = makeMinimalState();
  state.scheduledTransactions!.push({
    id: 'sc_pay_2',
    accountId: 'chk',
    payee: 'Side Deposit',
    categoryId: null,
    memo: '',
    amount: 140000,
    frequency: 'weekly',
    nextDate: '2026-12-04',
  });
  const proj = computeAccountCashFlow(state, 'chk', '2026-11-28', 14);
  assert.ok(proj.nextPaydaySummary);
  assert.equal(proj.nextPaydaySummary.date, '2026-12-04');
  assert.equal(proj.nextPaydaySummary.count, 2);
  assert.equal(proj.nextPaydaySummary.totalAmount, 340000);
});
