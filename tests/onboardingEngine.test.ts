import test from 'node:test';
import assert from 'node:assert/strict';
import { computeAllMonths } from '../src/engine/budgetEngine.ts';
import {
  buildCsvLiveBudgetState,
  buildQuickStartBudgetState,
  clampDueDayToIsoDate,
  summarizeQuickStartDraft,
} from '../src/engine/onboardingEngine.ts';

function sumAssignmentsForMonth(assignments: Record<string, Record<string, number>>, month: string): number {
  return Object.values(assignments[month] ?? {}).reduce((sum, val) => sum + val, 0);
}

test('clampDueDayToIsoDate handles month ends and leap years deterministically in UTC', () => {
  assert.equal(clampDueDayToIsoDate('2024-02', 31), '2024-02-29');
  assert.equal(clampDueDayToIsoDate('2026-02', 31), '2026-02-28');
  assert.equal(clampDueDayToIsoDate('2028-02', 30), '2028-02-29');
  assert.equal(clampDueDayToIsoDate('2026-04', 31), '2026-04-30');
  assert.equal(clampDueDayToIsoDate('2026-01', 15), '2026-01-15');
  assert.equal(clampDueDayToIsoDate('2026-03', 0), '2026-03-01');
});

test('summarizeQuickStartDraft handles $0, standard, and $1M+ balances', () => {
  assert.deepEqual(
    summarizeQuickStartDraft({ checkingCents: 0, savingsCents: 0, fixedBills: [] }),
    { totalCashCents: 0, totalFixedBillsCents: 0, remainingAfterBillsCents: 0 },
  );

  assert.deepEqual(
    summarizeQuickStartDraft({
      checkingCents: 125_000_000,
      savingsCents: 75_000_000,
      fixedBills: [{ amountCents: 450_000 }, { amountCents: 25_000 }],
    }),
    {
      totalCashCents: 200_000_000,
      totalFixedBillsCents: 475_000,
      remainingAfterBillsCents: 199_525_000,
    },
  );
});

test('buildQuickStartBudgetState handles $0 starting balances with zero over-assignment', () => {
  const state = buildQuickStartBudgetState({
    checkingCents: 0,
    savingsCents: 0,
    paycheckAmountCents: 250_000,
    paycheckFrequency: 'biweekly',
    nextPaydayISO: '2026-12-18',
    fixedBills: [{ name: 'Rent', amountCents: 180_000, dueDay: 1 }],
    asOfDate: '2026-12-10',
  });

  assert.equal(state.schemaVersion, 1);
  assert.equal(state.isSampleData, false);
  assert.equal(state.accounts.length, 1);
  assert.equal(state.transactions.length, 0);
  assert.equal(sumAssignmentsForMonth(state.assignments, '2026-12'), 0);

  const months = computeAllMonths(state, '2026-12');
  assert.equal(months['2026-12'].readyToAssign, 0);
});

test('buildQuickStartBudgetState conserves exact integer cents for $1M+ balances and partial pay periods', () => {
  const checkingCents = 150_000_007; // $1,500,000.07 (prime-like cents remainder)
  const savingsCents = 50_000_000;
  const state = buildQuickStartBudgetState({
    budgetName: 'High Net Worth Test',
    checkingCents,
    savingsCents,
    paycheckAmountCents: 1_200_000,
    paycheckFrequency: 'semimonthly',
    nextPaydayISO: '2024-02-29',
    fixedBills: [
      { name: 'Mortgage', amountCents: 650_000, dueDay: 1 },
      { name: 'Internet', amountCents: 12_500, dueDay: 31 },
    ],
    asOfDate: '2024-02-15',
  });

  assert.equal(state.isSampleData, false);
  assert.equal(state.accounts.length, 2);
  assert.equal(state.transactions.every((tx) => tx.reviewed === true), true);

  // Bill on dueDay 1 is before asOfDate (2024-02-15), so nextDate rolls to 2024-03-01;
  // Bill on dueDay 31 clamps to leap-year 2024-02-29 >= 2024-02-15!
  const mortgageSched = state.scheduledTransactions?.find((s) => s.payee === 'Mortgage');
  const netSched = state.scheduledTransactions?.find((s) => s.payee === 'Internet');
  assert.equal(mortgageSched?.nextDate, '2024-03-01');
  assert.equal(netSched?.nextDate, '2024-02-29');

  const totalAssigned = sumAssignmentsForMonth(state.assignments, '2024-02');
  assert.equal(totalAssigned, checkingCents + savingsCents);

  const months = computeAllMonths(state, '2024-02');
  assert.equal(months['2024-02'].readyToAssign, 0);
});

test('buildQuickStartBudgetState caps Pass 1 bills when bills exceed checkingCents and preserves savings reserve', () => {
  const state = buildQuickStartBudgetState({
    checkingCents: 100_000,
    savingsCents: 50_000,
    paycheckAmountCents: 200_000,
    paycheckFrequency: 'biweekly',
    nextPaydayISO: '2026-12-18',
    fixedBills: [
      { name: 'Rent', amountCents: 80_000, dueDay: 20 },
      { name: 'Auto Loan', amountCents: 45_000, dueDay: 25 },
    ],
    asOfDate: '2026-12-10',
  });

  const dec = state.assignments['2026-12'];
  assert.equal(dec.cat_bill_1, 80_000);
  assert.equal(dec.cat_bill_2, 20_000);
  assert.equal(dec.cat_emergency, 50_000);
  assert.equal(sumAssignmentsForMonth(state.assignments, '2026-12'), 150_000);
  assert.equal(computeAllMonths(state, '2026-12')['2026-12'].readyToAssign, 0);
});

test('buildCsvLiveBudgetState isolates CSV imports from sample mode and stamps reviewed: false by default', () => {
  const state = buildCsvLiveBudgetState(
    [
      {
        accountId: 'acc_apple_card', // stale demo account ID should be normalized to acc_checking
        date: '2026-12-08',
        payee: 'Whole Foods',
        categoryId: null,
        memo: 'CSV import',
        amount: -8450,
        cleared: 'cleared',
      },
      {
        accountId: 'acc_checking',
        date: '2026-12-09',
        payee: 'Target',
        categoryId: null,
        memo: 'Split import',
        amount: -5000,
        cleared: 'uncleared',
        reviewed: true,
        splits: [
          {
            id: 's1', categoryId: 'cat_groceries', memo: 'snacks', amount: -3000,
          },
          {
            id: 's2', categoryId: 'cat_nonexistent', memo: 'misc', amount: -2000,
          },
        ],
      },
    ],
    '2026-12-10',
    'CSV Live Household',
  );

  assert.equal(state.isSampleData, false);
  assert.equal(state.budgetName, 'CSV Live Household');
  assert.equal(state.accounts.length, 1);
  assert.equal(state.accounts[0].id, 'acc_checking');
  assert.equal(state.transactions.length, 2);
  assert.equal(state.transactions[0].accountId, 'acc_checking');
  assert.equal(state.transactions[0].reviewed, false);
  assert.equal(state.transactions[1].reviewed, true);
  assert.equal(state.transactions[1].splits?.[0].categoryId, 'cat_groceries');
  assert.equal(state.transactions[1].splits?.[1].categoryId, null);
});
