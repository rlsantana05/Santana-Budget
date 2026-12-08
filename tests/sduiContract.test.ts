import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SduiResponseSchema,
  validateAndSanitizeBlock,
} from '../src/engine/sduiContract.ts';
import {
  buildMonthDrilldownBlocks,
  emitDeterministicScript,
  executeSduiTool,
  routePromptDeterministically,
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
