import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeAllMonths,
  computeFinancialVitals,
  simulateWhatIf,
} from '../src/engine/budgetEngine.ts';
import {
  cleanBankDescription,
  detectCsvPreset,
  parseCsvText,
  prepareImportPreview,
} from '../src/engine/csvImporter.ts';
import { parseQuickTransaction } from '../src/engine/quickAddParser.ts';
import type { BudgetState } from '../src/types/budget.ts';

function makeTestState(): BudgetState {
  return {
    schemaVersion: 1,
    budgetName: 'Household',
    accounts: [
      {
        id: 'chk',
        name: 'Primary Checking',
        type: 'checking',
        closed: false,
        includeInBudget: true,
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
        id: 'grp_cc', name: 'Credit Card Payments', sortOrder: 0, isCreditCardGroup: true,
      },
      {
        id: 'grp_bills', name: 'Bills & Fixed', sortOrder: 1,
      },
      {
        id: 'grp_flex', name: 'Everyday Needs', sortOrder: 2,
      },
    ],
    categories: [
      {
        id: 'cat_cc', groupId: 'grp_cc', name: 'Sapphire Card', sortOrder: 0, isCreditCardPayment: true, linkedAccountId: 'cc',
      },
      {
        id: 'cat_rent', groupId: 'grp_bills', name: 'Rent', sortOrder: 0, tier: 'bill',
      },
      {
        id: 'cat_groc', groupId: 'grp_flex', name: 'Groceries', sortOrder: 0, tier: 'flex',
      },
      {
        id: 'cat_din', groupId: 'grp_flex', name: 'Dining', sortOrder: 1, tier: 'flex',
      },
    ],
    assignments: {
      '2026-11': {
        cat_rent: 200000,
        cat_groc: 60000,
      },
    },
    transactions: [
      {
        id: 't1',
        accountId: 'chk',
        date: '2026-11-01',
        payee: 'Starting Balance',
        categoryId: null,
        memo: '',
        amount: 600000,
        cleared: 'cleared',
      },
      {
        id: 't2',
        accountId: 'chk',
        date: '2026-11-05',
        payee: 'Avalon Rent',
        categoryId: 'cat_rent',
        memo: '',
        amount: -200000,
        cleared: 'cleared',
      },
      {
        id: 't3',
        accountId: 'chk',
        date: '2026-11-12',
        payee: 'Publix',
        categoryId: 'cat_groc',
        memo: '',
        amount: -20000,
        cleared: 'cleared',
      },
      {
        id: 't4',
        accountId: 'cc',
        date: '2026-11-14',
        payee: 'Target',
        categoryId: 'cat_din',
        memo: '',
        amount: -10000,
        cleared: 'cleared',
      },
    ],
  };
}

test('parseQuickTransaction extracts amount, payee, category, account & date and learns history', () => {
  const state = makeTestState();

  const explicit = parseQuickTransaction('42.50 Trader Joes groceries sapphire yesterday', state, null, '2026-11-28');
  assert.equal(explicit.amountCents, -4250);
  assert.equal(explicit.payee, 'Trader Joes');
  assert.equal(explicit.categoryId, 'cat_groc');
  assert.equal(explicit.accountId, 'cc');
  assert.equal(explicit.date, '2026-11-27');
  assert.equal(explicit.categorySource, 'explicit');

  const learned = parseQuickTransaction('55.00 Publix', state, null, '2026-11-28');
  assert.equal(learned.amountCents, -5500);
  assert.equal(learned.categoryId, 'cat_groc');
  assert.equal(learned.categorySource, 'history');

  const income = parseQuickTransaction('+1500 Bonus', state, null, '2026-11-28');
  assert.equal(income.amountCents, 150000);
  assert.equal(income.isIncome, true);
  assert.equal(income.categoryId, null);
});

test('csvImporter parses Chase CSV, detects duplicates, and maps payee history', () => {
  const state = makeTestState();
  const sampleCsv = [
    'Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #',
    'DEBIT,11/12/2026,"PUBLIX #1042 MIAMI FL",-200.00,ACH_DEBIT,3800.00,,',
    'DEBIT,11/25/2026,"PUBLIX #1042 MIAMI FL",-48.25,DEBIT_CARD,3751.75,,',
    'CREDIT,11/26/2026,"ACME CORP PAYROLL PPD ID: 99182",2400.00,ACH_CREDIT,6151.75,,',
  ].join('\n');

  const parsed = parseCsvText(sampleCsv);
  const [hdrs, ...rows] = parsed;
  const preset = detectCsvPreset(hdrs);
  assert.equal(preset.preset, 'chase_checking');
  assert.equal(cleanBankDescription('PUBLIX #1042 MIAMI FL', -4825), 'Publix');

  const preview = prepareImportPreview(rows, preset.mapping, 'chk', state);
  assert.equal(preview.length, 3);
  const dup = preview.find((r) => r.amountCents === -20000);
  const newPublix = preview.find((r) => r.amountCents === -4825);
  assert.equal(dup?.isDuplicate, true);
  assert.equal(dup?.selected, false);
  assert.equal(newPublix?.isDuplicate, false);
  assert.equal(newPublix?.selected, true);
  assert.equal(newPublix?.categoryId, 'cat_groc');
});

test('detectCsvPreset handles Apple Card inverted signs cleanly', () => {
  const preset = detectCsvPreset([
    'Transaction Date', 'Clearing Date', 'Description', 'Merchant', 'Category', 'Type', 'Amount (USD)',
  ]);
  assert.equal(preset.preset, 'apple_card');
  assert.equal(preset.mapping.invertSign, true);
});

test('computeFinancialVitals & simulateWhatIf compute runway, card float, and scenario impact', () => {
  const state = makeTestState();
  const months = computeAllMonths(state, '2026-11');
  const vitals = computeFinancialVitals(state, months['2026-11']!, '2026-11');

  // Checking balance = 600000 - 200000 - 20000 = 380000
  assert.equal(vitals.totalLiquidCash, 380000);
  // Target spending on card was -$100 with $0 assigned -> $100 uncovered float
  assert.equal(vitals.totalCardOwed, 10000);
  assert.equal(vitals.totalCardFloat, 10000);
  assert.ok(vitals.runwayDays > 0);

  const sim = simulateWhatIf(vitals, {
    monthlyIncomeDeltaCents: 50000,
    monthlyExpenseDeltaCents: -20000,
    oneTimeCashDeltaCents: 100000,
  });
  assert.equal(sim.projectedLiquidCash, 480000);
  assert.equal(sim.projectedMonthlyNet, vitals.monthlyNet + 70000);
  assert.ok(sim.runwayDeltaDays > 0);
});
