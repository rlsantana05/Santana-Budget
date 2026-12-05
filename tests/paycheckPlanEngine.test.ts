import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPaycheckTimeline,
  computeEvenSplitAmounts,
  getDaysInMonth,
  getMonthFirstWeekday,
  groupPaycheckTimeline,
  resetItemToDayOne,
  seedPaycheckPlanMonth,
  switchItemSplitMode,
  toggleItemDate,
  updateItemCustomAmount,
  updateItemMonthlyTotal,
  type PlannedBudgetItem,
} from '../src/engine/paycheckPlanEngine.ts';
import type { BudgetState } from '../src/types/budget.ts';

test('buildPaycheckTimeline processes same-day income before expenses and sorts chronologically', () => {
  const items: PlannedBudgetItem[] = [
    {
      id: 'bill_mortgage',
      name: 'Mortgage',
      kind: 'expense',
      monthlyTotal: 1655,
      dates: [4],
      splitMode: 'even',
      customAmounts: {},
    },
    {
      id: 'inc_paycheck',
      name: 'Paycheck',
      kind: 'income',
      monthlyTotal: 2000,
      dates: [4],
      splitMode: 'even',
      customAmounts: {},
    },
    {
      id: 'bill_utilities',
      name: 'Utilities',
      kind: 'expense',
      monthlyTotal: 250,
      dates: [10],
      splitMode: 'even',
      customAmounts: {},
    },
    {
      id: 'bill_insurance',
      name: 'Insurance',
      kind: 'expense',
      monthlyTotal: 150,
      dates: [1],
      splitMode: 'even',
      customAmounts: {},
    },
  ];

  // Starting buffer 200 covers Day 1 (-150 -> 50), then Day 4 Paycheck (+2000 -> 2050) covers Mortgage (-1655 -> 395)
  const result = buildPaycheckTimeline(200, items);

  assert.equal(result.rows.length, 4);
  assert.deepEqual(
    result.rows.map((r) => `${r.day}:${r.kind}:${r.name}`),
    [
      '1:expense:Insurance',
      '4:income:Paycheck',
      '4:expense:Mortgage',
      '10:expense:Utilities',
    ],
  );
  assert.equal(result.rows[0].runningBalance, 50);
  assert.equal(result.rows[1].runningBalance, 2050);
  assert.equal(result.rows[2].runningBalance, 395);
  assert.equal(result.rows[3].runningBalance, 145);
  assert.equal(result.lowest, 50);
  assert.equal(result.lowestDay, 1);
  assert.equal(result.ending, 145);
  assert.equal(result.riskLevel, 'LOW');
});

test('buildPaycheckTimeline computes even splits, occurrence counters, dip below zero, and recovery', () => {
  const items: PlannedBudgetItem[] = [
    {
      id: 'exp_groceries',
      name: 'Groceries',
      kind: 'expense',
      monthlyTotal: 800,
      dates: [2, 9, 16, 23],
      splitMode: 'even',
      customAmounts: {},
    },
    {
      id: 'inc_main',
      name: 'Biweekly Paycheck',
      kind: 'income',
      monthlyTotal: 3668.42,
      dates: [5, 19],
      splitMode: 'even',
      customAmounts: {},
    },
  ];

  // Day 2: 0 - 200 = -200 (dip!), Day 5: -200 + 1834.21 = +1634.21 (recovery!)
  const result = buildPaycheckTimeline(0, items);
  assert.equal(result.riskLevel, 'HIGH');
  assert.equal(result.lowest, -200);
  assert.equal(result.lowestDay, 2);

  const day2 = result.rows[0];
  assert.equal(day2.occurrenceIndex, 1);
  assert.equal(day2.occurrenceCount, 4);
  assert.equal(day2.signedAmount, -200);
  assert.equal(day2.runningBalance, -200);

  const day5 = result.rows[1];
  assert.equal(day5.occurrenceIndex, 1);
  assert.equal(day5.occurrenceCount, 2);
  assert.equal(day5.signedAmount, 1834.21);
  assert.equal(day5.runningBalance, 1634.21);

  assert.equal(result.ending, 2868.42);
});

test('computeEvenSplitAmounts and buildPaycheckTimeline distribute remainder cents to the final occurrence with zero penny drift', () => {
  assert.deepEqual(computeEvenSplitAmounts(700, 3), [233.33, 233.33, 233.34]);
  assert.deepEqual(computeEvenSplitAmounts(100, 3), [33.33, 33.33, 33.34]);

  const splitItem: PlannedBudgetItem = {
    id: 'split_3',
    name: 'Food',
    kind: 'expense',
    monthlyTotal: 700,
    dates: [1, 10, 20],
    splitMode: 'even',
    customAmounts: {},
  };
  const paycheck: PlannedBudgetItem = {
    id: 'pay_mid',
    name: 'Paycheck',
    kind: 'income',
    monthlyTotal: 1000,
    dates: [12],
    splitMode: 'even',
    customAmounts: {},
  };

  // Start $300 -> Day 1 ($300 - $233.33 = +$66.67 green) -> Day 10 ($66.67 - $233.33 = -$166.66 red)
  // -> Day 12 (-$166.66 + $1000 = +$833.34 green) -> Day 20 ($833.34 - $233.34 = $600.00 exact!)
  const result = buildPaycheckTimeline(300, [splitItem, paycheck]);
  assert.deepEqual(
    result.rows.map((r) => ({ day: r.day, amt: r.amount, bal: r.runningBalance })),
    [
      { day: 1, amt: 233.33, bal: 66.67 },
      { day: 10, amt: 233.33, bal: -166.66 },
      { day: 12, amt: 1000, bal: 833.34 },
      { day: 20, amt: 233.34, bal: 600 },
    ],
  );
  assert.equal(result.lowest, -166.66);
  assert.equal(result.lowestDay, 10);
  assert.equal(result.ending, 600);
  assert.equal(result.riskLevel, 'HIGH');

  // Even -> Custom pre-populates exact penny-distributed values preserving monthlyTotal = 700
  const customSplit = switchItemSplitMode(splitItem, 'custom');
  assert.deepEqual(customSplit.customAmounts, { 1: 233.33, 10: 233.33, 20: 233.34 });
  assert.equal(customSplit.monthlyTotal, 700);
});

test('buildPaycheckTimeline uses customAmounts cleanly and tie-breaks alphabetically within same kind', () => {
  const items: PlannedBudgetItem[] = [
    {
      id: 'exp_z',
      name: 'Water',
      kind: 'expense',
      monthlyTotal: 95,
      dates: [12, 26],
      splitMode: 'custom',
      customAmounts: { 12: 60.25, 26: 34.75 },
    },
    {
      id: 'exp_a',
      name: 'Alarm',
      kind: 'expense',
      monthlyTotal: 45,
      dates: [12],
      splitMode: 'even',
      customAmounts: {},
    },
  ];

  const result = buildPaycheckTimeline(50, items);
  assert.deepEqual(
    result.rows.map((r) => `${r.day}:${r.name}:${r.amount}`),
    ['12:Alarm:45', '12:Water:60.25', '26:Water:34.75'],
  );
  assert.equal(result.lowest, -90);
  assert.equal(result.lowestDay, 26);
  assert.equal(result.ending, -90);
  assert.equal(result.riskLevel, 'HIGH');
});

test('item mutators preserve values across Even/Custom switches and never deselect the last remaining date', () => {
  const base: PlannedBudgetItem = {
    id: 'groc',
    name: 'Groceries',
    kind: 'expense',
    monthlyTotal: 800,
    dates: [4, 18],
    splitMode: 'even',
    customAmounts: {},
  };

  // Switching even -> custom seeds 400 each
  const customItem = switchItemSplitMode(base, 'custom');
  assert.equal(customItem.splitMode, 'custom');
  assert.deepEqual(customItem.customAmounts, { 4: 400, 18: 400 });
  assert.equal(customItem.monthlyTotal, 800);

  // Edit day 18 custom amount -> monthlyTotal updates live
  const editedCustom = updateItemCustomAmount(customItem, 18, 525.5);
  assert.equal(editedCustom.monthlyTotal, 925.5);

  // Switch back to even keeps monthlyTotal and preserves customAmounts if user flips back
  const backToEven = switchItemSplitMode(editedCustom, 'even');
  assert.equal(backToEven.splitMode, 'even');
  assert.equal(backToEven.monthlyTotal, 925.5);
  const backToCustom = switchItemSplitMode(backToEven, 'custom');
  assert.equal(backToCustom.customAmounts[18], 525.5);

  // Editing monthlyTotal in even mode clears stale custom amounts
  const reEvened = updateItemMonthlyTotal(backToEven, 600);
  assert.deepEqual(reEvened.customAmounts, {});

  // Never deselect last remaining date
  const singleDate = toggleItemDate(reEvened, 4, 31);
  assert.deepEqual(singleDate.dates, [18]);
  const blockedDeselect = toggleItemDate(singleDate, 18, 31);
  assert.deepEqual(blockedDeselect.dates, [18]);

  // Reset to Day 1
  const reset = resetItemToDayOne(editedCustom);
  assert.deepEqual(reset.dates, [1]);
  assert.equal(reset.customAmounts[1], 925.5);
});

test('calendar helpers compute accurate month length and starting weekday without timezone shift', () => {
  // December 2026 starts on Tuesday (2) and has 31 days
  assert.equal(getMonthFirstWeekday('2026-12'), 2);
  assert.equal(getDaysInMonth('2026-12'), 31);

  // February 2024 leap year has 29 days
  assert.equal(getDaysInMonth('2024-02'), 29);
});

test('seedPaycheckPlanMonth maps scheduled items and unassigned budget categories without duplication', () => {
  const state: BudgetState = {
    schemaVersion: 1,
    budgetName: 'Household',
    accounts: [
      {
        id: 'chk',
        name: 'Primary Checking',
        type: 'checking',
        closed: false,
        includeInBudget: true,
        createdAt: '2026-11-01T00:00:00.000Z',
      },
    ],
    categoryGroups: [
      { id: 'grp_income', name: 'Income', sortOrder: 0, isIncomeGroup: true },
      { id: 'grp_housing', name: 'Housing', sortOrder: 1 },
      { id: 'grp_food', name: 'Food', sortOrder: 2 },
    ],
    categories: [
      { id: 'cat_pay', groupId: 'grp_income', name: 'Payroll', sortOrder: 0 },
      { id: 'cat_mortgage', groupId: 'grp_housing', name: 'Mortgage', sortOrder: 0, dueDay: 4 },
      { id: 'cat_groceries', groupId: 'grp_food', name: 'Groceries', sortOrder: 0 },
    ],
    assignments: {
      '2026-12': {
        cat_mortgage: 165500,
        cat_groceries: 80000,
      },
    },
    transactions: [],
    scheduledTransactions: [
      {
        id: 's_pay',
        accountId: 'chk',
        payee: "Leo's paycheck",
        categoryId: null,
        memo: '',
        amount: 140000,
        frequency: 'biweekly',
        nextDate: '2026-12-04',
      },
      {
        id: 's_mort',
        accountId: 'chk',
        payee: 'Mortgage',
        categoryId: 'cat_mortgage',
        memo: '',
        amount: -165500,
        frequency: 'monthly',
        nextDate: '2026-12-04',
      },
    ],
  };

  const seeded = seedPaycheckPlanMonth(state, '2026-12', {
    chk: { accountId: 'chk', clearedBalance: 118217, unclearedBalance: 0, workingBalance: 118217 },
  });

  assert.equal(seeded.monthKey, '2026-12');
  assert.equal(seeded.startingBuffer, 1182.17);

  const names = seeded.items.map((i) => i.name);
  assert.deepEqual(names, ["Leo's Paycheck", 'Mortgage', 'Groceries']);

  const paycheck = seeded.items[0];
  assert.equal(paycheck.kind, 'income');
  assert.deepEqual(paycheck.dates, [4, 18]);
  assert.equal(paycheck.monthlyTotal, 2800);

  // Mortgage came from schedule, should not be duplicated from category
  assert.equal(seeded.items.filter((i) => i.name === 'Mortgage').length, 1);

  const groceries = seeded.items[2];
  assert.equal(groceries.kind, 'expense');
  assert.deepEqual(groceries.dates, [1]);
  assert.equal(groceries.monthlyTotal, 800);
});

test('groupPaycheckTimeline groups occurrences into paycheck cycles with consecutive-day clustering and Sun-Sat weeks', () => {
  const items: PlannedBudgetItem[] = [
    {
      id: 'exp_early',
      name: 'Groceries',
      kind: 'expense',
      monthlyTotal: 300,
      dates: [1],
      splitMode: 'even',
      customAmounts: {},
    },
    {
      id: 'inc_main',
      name: "Bebe's Paycheck",
      kind: 'income',
      monthlyTotal: 3688,
      dates: [4, 18],
      splitMode: 'even',
      customAmounts: {},
    },
    {
      id: 'inc_small_next_day',
      name: "Genesis's Gas",
      kind: 'income',
      monthlyTotal: 80,
      dates: [5, 19],
      splitMode: 'even',
      customAmounts: {},
    },
    {
      id: 'exp_mort',
      name: 'Mortgage',
      kind: 'expense',
      monthlyTotal: 1655,
      dates: [4],
      splitMode: 'even',
      customAmounts: {},
    },
    {
      id: 'exp_pet',
      name: 'Pet Insurance',
      kind: 'expense',
      monthlyTotal: 116,
      dates: [30],
      splitMode: 'even',
      customAmounts: {},
    },
  ];

  // Starting buffer 200 dips to -100 on Dec 1 before Paycheck 1 on Dec 4
  const timeline = buildPaycheckTimeline(200, items);

  const byPaycheck = groupPaycheckTimeline(timeline.rows, '2026-12', 'paycheck');
  assert.equal(byPaycheck.length, 3);

  assert.equal(byPaycheck[0].label, 'Before First Paycheck');
  assert.equal(byPaycheck[0].rangeLabel, 'Dec 1 – Dec 3');
  assert.equal(byPaycheck[0].totalIncome, 0);
  assert.equal(byPaycheck[0].totalExpense, 300);
  assert.equal(byPaycheck[0].lowestBalance, -100);
  assert.equal(byPaycheck[0].hasNegativeDip, true);

  // Dec 4 & Dec 5 clustered together into Paycheck 1 (Dec 4 – Dec 17)
  assert.equal(byPaycheck[1].label, 'Paycheck 1');
  assert.equal(byPaycheck[1].rangeLabel, 'Dec 4 – Dec 17');
  assert.equal(byPaycheck[1].totalIncome, 1884);
  assert.equal(byPaycheck[1].totalExpense, 1655);
  assert.equal(byPaycheck[1].hasNegativeDip, false);

  assert.equal(byPaycheck[2].label, 'Paycheck 2');
  assert.equal(byPaycheck[2].rangeLabel, 'Dec 18 – Dec 31');
  assert.equal(byPaycheck[2].totalIncome, 1884);
  assert.equal(byPaycheck[2].totalExpense, 116);

  // Weekly Sun-Sat mode for Dec 2026 (Dec 1 = Tue): Week 1 (Dec 1-5), Week 3 (Dec 13-19), Week 5 (Dec 27-31)
  const byWeek = groupPaycheckTimeline(timeline.rows, '2026-12', 'week');
  assert.deepEqual(
    byWeek.map((w) => `${w.label}:${w.rangeLabel}`),
    [
      'Week 1:Dec 1 – Dec 5',
      'Week 3:Dec 13 – Dec 19',
      'Week 5:Dec 27 – Dec 31',
    ],
  );
});
