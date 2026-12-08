import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeAccountBalances as webComputeAccountBalances,
  computeAllMonths as webComputeAllMonths,
} from '../src/engine/budgetEngine.ts';
import { advanceScheduleDate as webAdvanceScheduleDate } from '../src/engine/cashFlowEngine.ts';
import { applySaveTransaction } from '../src/engine/transactionMutations.ts';
import type { BudgetState } from '../src/types/budget.ts';
import {
  advanceScheduleDate as mcpAdvanceScheduleDate,
  computeAccountBalances as mcpComputeAccountBalances,
  computeEnvelopeLedger as mcpComputeEnvelopeLedger,
  type BudgetSnapshot,
} from '../supabase/functions/finance-mcp/engine.ts';

function makeParityState(): BudgetState {
  return {
    schemaVersion: 1,
    budgetName: 'Parity Test Household',
    accounts: [
      {
        id: 'chk',
        name: 'Primary Checking',
        type: 'checking',
        closed: false,
        includeInBudget: true,
        safetyCushion: 25000,
        createdAt: '2026-10-01T00:00:00.000Z',
      },
      {
        id: 'sav_off',
        name: 'Off-Budget Savings',
        type: 'savings',
        closed: false,
        includeInBudget: false,
        createdAt: '2026-10-01T00:00:00.000Z',
      },
      {
        id: 'cc',
        name: 'Sapphire Card',
        type: 'credit',
        closed: false,
        includeInBudget: true,
        linkedPaymentCategoryId: 'cat_cc',
        createdAt: '2026-10-01T00:00:00.000Z',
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
        id: 'grp_bills',
        name: 'Bills',
        sortOrder: 1,
      },
      {
        id: 'grp_flex',
        name: 'Everyday',
        sortOrder: 2,
      },
      {
        id: 'grp_cc',
        name: 'Credit Card Payments',
        sortOrder: 9,
        isCreditCardGroup: true,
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
        id: 'cat_rent',
        groupId: 'grp_bills',
        name: 'Rent',
        sortOrder: 0,
        tier: 'bill',
        dueDay: 1,
      },
      {
        id: 'cat_groc',
        groupId: 'grp_flex',
        name: 'Groceries',
        sortOrder: 0,
        tier: 'flex',
      },
      {
        id: 'cat_din',
        groupId: 'grp_flex',
        name: 'Dining',
        sortOrder: 1,
        tier: 'flex',
      },
      {
        id: 'cat_cc',
        groupId: 'grp_cc',
        name: 'Sapphire Card',
        sortOrder: 0,
        isCreditCardPayment: true,
        linkedAccountId: 'cc',
      },
    ],
    assignments: {
      '2026-11': {
        cat_rent: 150000,
        cat_groc: 50000,
        cat_din: 10000,
      },
      '2026-12': {
        cat_rent: 150000,
        cat_groc: 40000,
        cat_din: 5000,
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
        amount: 300000,
        cleared: 'reconciled',
      },
      {
        id: 'tx_pay_nov',
        accountId: 'chk',
        date: '2026-11-06',
        payee: 'Employer Payroll',
        categoryId: 'cat_pay',
        memo: '',
        amount: 200000,
        cleared: 'cleared',
      },
      {
        id: 'tx_rent_nov',
        accountId: 'chk',
        date: '2026-11-02',
        payee: 'Landlord',
        categoryId: 'cat_rent',
        memo: '',
        amount: -150000,
        cleared: 'cleared',
      },
      {
        id: 'tx_split_nov',
        accountId: 'chk',
        date: '2026-11-10',
        payee: 'Target',
        categoryId: null,
        memo: 'mixed',
        amount: -18000,
        cleared: 'cleared',
        splits: [
          {
            id: 'sp1',
            categoryId: 'cat_groc',
            memo: 'food',
            amount: -12000,
          },
          {
            id: 'sp2',
            categoryId: 'cat_din',
            memo: 'cafe',
            amount: -6000,
          },
        ],
      },
      {
        id: 'tx_cc_groc_nov',
        accountId: 'cc',
        date: '2026-11-12',
        payee: 'Whole Foods',
        categoryId: 'cat_groc',
        memo: 'funded card spend',
        amount: -20000,
        cleared: 'cleared',
      },
      {
        id: 'tx_cc_din_nov_overspend',
        accountId: 'cc',
        date: '2026-11-18',
        payee: 'Bistro',
        categoryId: 'cat_din',
        memo: 'partially funded card spend',
        amount: -8000,
        cleared: 'uncleared',
      },
      {
        id: 'tx_cc_pay_out',
        accountId: 'chk',
        date: '2026-11-25',
        payee: 'Transfer : Sapphire Card',
        categoryId: null,
        memo: '',
        amount: -15000,
        cleared: 'cleared',
        transferAccountId: 'cc',
        transferTransactionId: 'tx_cc_pay_in',
      },
      {
        id: 'tx_cc_pay_in',
        accountId: 'cc',
        date: '2026-11-25',
        payee: 'Transfer : Primary Checking',
        categoryId: null,
        memo: '',
        amount: 15000,
        cleared: 'cleared',
        transferAccountId: 'chk',
        transferTransactionId: 'tx_cc_pay_out',
      },
      {
        id: 'tx_offbudget_in',
        accountId: 'chk',
        date: '2026-12-03',
        payee: 'Transfer : Off-Budget Savings',
        categoryId: null,
        memo: '',
        amount: 50000,
        cleared: 'cleared',
        transferAccountId: 'sav_off',
        transferTransactionId: 'tx_offbudget_out',
      },
      {
        id: 'tx_offbudget_out',
        accountId: 'sav_off',
        date: '2026-12-03',
        payee: 'Transfer : Primary Checking',
        categoryId: null,
        memo: '',
        amount: -50000,
        cleared: 'cleared',
        transferAccountId: 'chk',
        transferTransactionId: 'tx_offbudget_in',
      },
      {
        id: 'tx_cash_overspend_dec',
        accountId: 'chk',
        date: '2026-12-05',
        payee: 'Coffee Shop',
        categoryId: 'cat_din',
        memo: 'cash overspend',
        amount: -12000,
        cleared: 'uncleared',
      },
    ],
    scheduledTransactions: [],
  };
}

function toMcpSnapshot(state: BudgetState): BudgetSnapshot {
  return {
    ownerId: 'default_household',
    budgetName: state.budgetName,
    accounts: state.accounts,
    categoryGroups: state.categoryGroups,
    categories: state.categories,
    assignments: state.assignments,
    transactions: state.transactions.map((t) => ({ ...t })),
    scheduledTransactions: state.scheduledTransactions ?? [],
    paycheckPlans: state.paycheckPlans ?? null,
  };
}

test('applySaveTransaction preserves MCP metadata across standard and transfer edits', () => {
  const initial = [
    {
      id: 'tx_mcp_1',
      accountId: 'chk',
      date: '2026-12-05',
      payee: 'Aldi',
      categoryId: 'cat_groc',
      memo: 'mcp logged',
      amount: -4250,
      cleared: 'cleared' as const,
      idempotencyKey: 'idem_aldi_001',
      occurredAt: '2026-12-05T15:30:00.000Z',
      linkedBillId: 'sched_groceries',
      cashSweptCents: 4250,
    },
    {
      id: 'tx_xfer_a',
      accountId: 'chk',
      date: '2026-12-06',
      payee: 'Transfer : Sapphire Card',
      categoryId: null,
      memo: 'card pay',
      amount: -10000,
      cleared: 'cleared' as const,
      transferAccountId: 'cc',
      transferTransactionId: 'tx_xfer_b',
      idempotencyKey: 'idem_xfer_1',
      occurredAt: '2026-12-06T12:00:00.000Z',
    },
    {
      id: 'tx_xfer_b',
      accountId: 'cc',
      date: '2026-12-06',
      payee: 'Transfer : Primary Checking',
      categoryId: null,
      memo: 'card pay',
      amount: 10000,
      cleared: 'cleared' as const,
      transferAccountId: 'chk',
      transferTransactionId: 'tx_xfer_a',
      idempotencyKey: 'idem_xfer_1:mirror',
      occurredAt: '2026-12-06T12:00:00.000Z',
    },
  ];
  const accounts = makeParityState().accounts;

  const afterStdEdit = applySaveTransaction(
    initial,
    accounts,
    {
      accountId: 'chk',
      date: '2026-12-05',
      payee: 'Aldi Market',
      categoryId: 'cat_groc',
      memo: 'edited in web ui',
      amount: -4500,
      cleared: 'reconciled',
    },
    'tx_mcp_1',
  );
  const editedStd = afterStdEdit.find((t) => t.id === 'tx_mcp_1');
  assert.ok(editedStd);
  assert.equal(editedStd.payee, 'Aldi Market');
  assert.equal(editedStd.amount, -4500);
  assert.equal(editedStd.idempotencyKey, 'idem_aldi_001');
  assert.equal(editedStd.occurredAt, '2026-12-05T15:30:00.000Z');
  assert.equal(editedStd.linkedBillId, 'sched_groceries');
  assert.equal(editedStd.cashSweptCents, 4250);

  let counter = 0;
  const afterTransferEdit = applySaveTransaction(
    afterStdEdit,
    accounts,
    {
      accountId: 'chk',
      date: '2026-12-06',
      payee: '',
      categoryId: null,
      memo: 'updated card pay',
      amount: -12500,
      cleared: 'cleared',
      transferAccountId: 'cc',
    },
    'tx_xfer_a',
    (prefix) => `${prefix}_pair_${++counter}`,
  );
  const editedPrimary = afterTransferEdit.find((t) => t.id === 'tx_xfer_a');
  const editedMirror = afterTransferEdit.find((t) => t.id === editedPrimary?.transferTransactionId);
  assert.equal(editedPrimary?.idempotencyKey, 'idem_xfer_1');
  assert.equal(editedPrimary?.occurredAt, '2026-12-06T12:00:00.000Z');
  assert.equal(editedMirror?.idempotencyKey, 'idem_xfer_1:mirror');
  assert.equal(editedMirror?.occurredAt, '2026-12-06T12:00:00.000Z');
});

test('web and MCP budget engines produce identical Ready to Assign, envelopes, card balances, and account balances', () => {
  const state = makeParityState();
  const snapshot = toMcpSnapshot(state);

  const webBalances = webComputeAccountBalances(state);
  const mcpBalances = mcpComputeAccountBalances(snapshot);
  for (const acc of state.accounts) {
    assert.deepEqual(
      {
        clearedBalance: webBalances[acc.id].clearedBalance,
        unclearedBalance: webBalances[acc.id].unclearedBalance,
        workingBalance: webBalances[acc.id].workingBalance,
      },
      mcpBalances[acc.id],
      `Account balance mismatch for ${acc.id}`,
    );
  }

  const webMonths = webComputeAllMonths(state, '2027-01');
  const mcpMonths = mcpComputeEnvelopeLedger(snapshot, '2027-01');

  for (const month of ['2026-11', '2026-12', '2027-01']) {
    const w = webMonths[month];
    const m = mcpMonths[month];
    assert.ok(w, `Web month ${month} missing`);
    assert.ok(m, `MCP month ${month} missing`);
    assert.equal(w.readyToAssign, m.readyToAssign, `Ready to Assign mismatch in ${month}`);

    for (const cat of state.categories) {
      const wc = w.categories[cat.id];
      const mc = m.categories[cat.id];
      assert.ok(wc, `Web category ${cat.id} missing in ${month}`);
      assert.ok(mc, `MCP category ${cat.id} missing in ${month}`);
      assert.equal(wc.carryover, mc.carryover, `${month}:${cat.id} carryover`);
      assert.equal(wc.assigned, mc.assigned, `${month}:${cat.id} assigned`);
      assert.equal(wc.activity, mc.activity, `${month}:${cat.id} activity`);
      assert.equal(wc.cashActivity, mc.cashActivity, `${month}:${cat.id} cashActivity`);
      assert.equal(wc.creditActivity, mc.creditActivity, `${month}:${cat.id} creditActivity`);
      assert.equal(wc.available, mc.available, `${month}:${cat.id} available`);
      if (cat.isCreditCardPayment) {
        assert.equal(wc.creditCardBalance, mc.creditCardBalance, `${month}:${cat.id} creditCardBalance`);
      }
    }
  }
});

test('web and MCP schedule recurrence advanceScheduleDate produce identical dates across all frequencies', () => {
  const cases: Array<[string, 'once' | 'weekly' | 'biweekly' | 'semimonthly' | 'monthly' | 'yearly']> = [
    ['2026-12-01', 'once'],
    ['2026-12-04', 'weekly'],
    ['2026-12-04', 'biweekly'],
    ['2026-12-01', 'semimonthly'],
    ['2026-12-15', 'semimonthly'],
    ['2026-12-20', 'semimonthly'],
    ['2026-01-31', 'monthly'],
    ['2024-02-29', 'yearly'],
  ];

  for (const [isoDate, freq] of cases) {
    assert.equal(
      webAdvanceScheduleDate(isoDate, freq),
      mcpAdvanceScheduleDate(isoDate, freq),
      `Schedule date mismatch for ${isoDate} (${freq})`,
    );
  }
});
