import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeIncomeMetrics,
  computeRealCash,
  canAssign,
  billsDueWithin,
  type RealCashState,
} from '../src/engine/realCash.ts';

const baseState = (): RealCashState => ({
  cashAccounts: [{ id: 'a1', name: 'Checking', startingBalance: 100000 }],
  income: [
    { id: 'i1', name: 'Paycheck', planned: 200000, received: 120000 },
    { id: 'i2', name: 'Side job', planned: 50000, received: 50000 },
  ],
  categories: [
    { id: 'c1', name: 'Groceries', assigned: 40000, spent: 12000 },
    { id: 'c2', name: 'Rent', assigned: 90000, spent: 90000 },
  ],
  upcomingBills: [
    { id: 'b1', name: 'Water', targetAmount: 9000, dueDate: '2026-11-24' },
    { id: 'b2', name: 'Internet', targetAmount: 8000, dueDate: '2026-11-30' },
    { id: 'b3', name: 'Late bill', targetAmount: 10000, dueDate: '2026-12-20' },
    { id: 'b4', name: 'Undated', targetAmount: 5000 },
  ],
});

test('income metrics never show negative remaining', () => {
  assert.deepEqual(computeIncomeMetrics(10000, 15000), {
    remaining: 0,
    overPlanAmount: 5000,
    status: 'over_plan',
  });
  assert.equal(computeIncomeMetrics(10000, 4000).remaining, 6000);
  assert.equal(computeIncomeMetrics(10000, 10000).status, 'met');
  assert.equal(computeIncomeMetrics(0, 0).status, 'empty');
});

test('available to budget uses only starting cash and received income', () => {
  const s = computeRealCash(baseState(), '2026-11-22');
  assert.equal(s.startingCash, 100000);
  assert.equal(s.receivedIncome, 170000); // 120000 + 50000
  assert.equal(s.plannedIncome, 250000);
  assert.equal(s.remainingExpectedIncome, 80000); // 80000 + 0
  assert.equal(s.totalAssigned, 130000);
  assert.equal(s.availableToBudget, 140000); // 100000 + 170000 - 130000
});

test('editing planned income does NOT change readyToAssign', () => {
  const before = computeRealCash(baseState(), '2026-11-22');
  const changed = baseState();
  changed.income[0]!.planned = 999999; // huge forecast change
  const after = computeRealCash(changed, '2026-11-22');
  assert.equal(after.availableToBudget, before.availableToBudget);
  assert.notEqual(after.remainingExpectedIncome, before.remainingExpectedIncome);
});

test('editing received income and starting balance DO change readyToAssign', () => {
  const before = computeRealCash(baseState(), '2026-11-22').availableToBudget;

  const moreReceived = baseState();
  moreReceived.income[0]!.received += 10000;
  assert.equal(
    computeRealCash(moreReceived, '2026-11-22').availableToBudget,
    before + 10000
  );

  const moreCash = baseState();
  moreCash.cashAccounts[0]!.startingBalance += 25000;
  assert.equal(
    computeRealCash(moreCash, '2026-11-22').availableToBudget,
    before + 25000
  );
});

test('assignment gate blocks spending unallocated future income', () => {
  const s = baseState();
  assert.equal(canAssign(s, 140000), true);
  assert.equal(canAssign(s, 140001), false);
  // Planned income cannot create room.
  s.income[0]!.planned = 100000000;
  assert.equal(canAssign(s, 140001), false);
});

test('upcoming bills look-ahead is sorted and windowed', () => {
  const due = billsDueWithin(baseState().upcomingBills!, '2026-11-22', 14);
  assert.deepEqual(due.map((b) => b.id), ['b1', 'b2']);
  const wider = billsDueWithin(baseState().upcomingBills!, '2026-11-22', 45);
  assert.deepEqual(wider.map((b) => b.id), ['b1', 'b2', 'b3']);
});

test('missing fields default safely to zero', () => {
  const empty = computeRealCash({ cashAccounts: [], income: [], categories: [] }, '2026-11-22');
  assert.equal(empty.availableToBudget, 0);
  assert.equal(empty.totalCashOnHand, 0);
  assert.equal(empty.totalUpcomingUnfunded, 0);
  assert.equal(empty.billsDueSoon.length, 0);
});

// ---- Step 5 acceptance scenarios, expressed against the pure engine ----

const scenario1 = (): RealCashState => ({
  cashAccounts: [{ id: 'bank', name: 'Bank', startingBalance: 100000 }],
  income: [{ id: 'pay', name: 'Paycheck', planned: 200000, received: 0 }],
  categories: [],
});

test('S1 planned income is isolated from Ready to Assign', () => {
  const s = computeRealCash(scenario1(), '2026-11-22');
  assert.equal(s.availableToBudget, 100000); // $1,000, not $3,000
  assert.equal(s.remainingExpectedIncome, 200000);
});

test('S2 real-cash assignment and funding progress', () => {
  const s = scenario1();
  s.categories = [
    { id: 'rent', name: 'Rent', assigned: 60000, spent: 0, targetAmount: 120000 },
    { id: 'food', name: 'Groceries', assigned: 40000, spent: 0 },
  ];
  const r = computeRealCash(s, '2026-11-22');
  assert.equal(r.availableToBudget, 0);
  assert.equal(r.categoryAvailable['rent'], 60000);
  assert.equal(r.unfundedByCategory['rent'], 60000); // Funded $600 of $1,200
});

test('S3 paycheck arrival frees real cash and completes funding', () => {
  const s = scenario1();
  s.income[0]!.received = 200000;
  s.categories = [
    { id: 'rent', name: 'Rent', assigned: 60000, spent: 0, targetAmount: 120000 },
    { id: 'food', name: 'Groceries', assigned: 40000, spent: 0 },
  ];
  let r = computeRealCash(s, '2026-11-22');
  assert.equal(r.availableToBudget, 200000);
  assert.equal(r.remainingExpectedIncome, 0);
  s.categories[0]!.assigned = 120000;
  r = computeRealCash(s, '2026-11-22');
  assert.equal(r.categoryAvailable['rent'], 120000);
});

test('S4 overpayment clamps remaining to zero', () => {
  const s = scenario1();
  s.income[0]!.received = 235000;
  const m = computeIncomeMetrics(200000, 235000);
  assert.equal(m.remaining, 0);
  assert.equal(m.overPlanAmount, 35000);
  assert.equal(m.status, 'over_plan');
});

test('S5 cash-on-hand invariant ignores planned income and targets', () => {
  const s = scenario1();
  s.income[0]!.received = 235000;
  s.categories = [{ id: 'food', name: 'Groceries', assigned: 0, spent: 45000 }];
  const r = computeRealCash(s, '2026-11-22');
  assert.equal(r.totalCashOnHand, 290000); // 100000 + 235000 - 45000
  s.income[0]!.planned = 9999999;
  s.categories[0]!.targetAmount = 8888888;
  assert.equal(computeRealCash(s, '2026-11-22').totalCashOnHand, 290000);
});
