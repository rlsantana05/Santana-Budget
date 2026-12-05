import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDailyFinanceBrief,
  buildEnvelopesAndBills,
  prepareLogTransaction,
  type BudgetSnapshot,
  type StoreTransaction,
} from '../supabase/functions/finance-mcp/engine.ts';
import {
  authorizeRequest,
  isAllowedRedirectUri,
  parseBasicAuth,
  sha256Base64Url,
  signToken,
  verifyAuthorizePassphrase,
  verifyPkceS256,
  verifyToken,
} from '../supabase/functions/finance-mcp/auth.ts';

function makeFixtureSnapshot(): BudgetSnapshot {
  return {
    ownerId: 'default_household',
    budgetName: 'Santana Budget',
    accounts: [
      {
        id: 'acc_checking_primary',
        name: 'Primary Checking',
        type: 'checking',
        closed: false,
        includeInBudget: true,
        safetyCushion: 25000,
      },
      {
        id: 'acc_savings_off',
        name: 'Off-Budget Savings',
        type: 'savings',
        closed: false,
        includeInBudget: false,
      },
      {
        id: 'acc_card_sapphire',
        name: 'Sapphire Preferred',
        type: 'credit',
        closed: false,
        includeInBudget: true,
        linkedPaymentCategoryId: 'cat_cc_sapphire',
      },
    ],
    categoryGroups: [
      { id: 'grp_income', name: 'Income', sortOrder: 0, isIncomeGroup: true },
      { id: 'grp_housing', name: 'Housing', sortOrder: 1 },
      { id: 'grp_food', name: 'Food', sortOrder: 2 },
      { id: 'grp_cc', name: 'Credit Card Payments', sortOrder: 9, isCreditCardGroup: true },
    ],
    categories: [
      { id: 'cat_payroll', groupId: 'grp_income', name: 'Payroll', sortOrder: 0 },
      { id: 'cat_mortgage', groupId: 'grp_housing', name: 'Mortgage', sortOrder: 0, tier: 'bill' },
      { id: 'cat_pet', groupId: 'grp_housing', name: 'Pet Insurance', sortOrder: 1, tier: 'bill' },
      { id: 'cat_groceries', groupId: 'grp_food', name: 'Groceries', sortOrder: 0, tier: 'flex' },
      { id: 'cat_dining', groupId: 'grp_food', name: 'Dining Out', sortOrder: 1, tier: 'flex' },
      {
        id: 'cat_cc_sapphire',
        groupId: 'grp_cc',
        name: 'Sapphire Payment',
        sortOrder: 0,
        isCreditCardPayment: true,
        linkedAccountId: 'acc_card_sapphire',
      },
    ],
    assignments: {
      '2026-12': {
        cat_mortgage: 165500,
        cat_pet: 5000,
        cat_groceries: 40000,
        cat_dining: 3000,
      },
    },
    transactions: [
      {
        id: 'tx_income_1',
        accountId: 'acc_checking_primary',
        date: '2026-12-01',
        payee: 'Opening Cash',
        categoryId: null,
        memo: '',
        amount: 300000,
        cleared: 'cleared',
      },
      {
        id: 'tx_savings_1',
        accountId: 'acc_savings_off',
        date: '2026-12-01',
        payee: 'Savings Balance',
        categoryId: null,
        memo: '',
        amount: 90000,
        cleared: 'cleared',
      },
      {
        id: 'tx_grocery_cash',
        accountId: 'acc_checking_primary',
        date: '2026-12-02',
        payee: 'Aldi',
        categoryId: 'cat_groceries',
        memo: '',
        amount: -12000,
        cleared: 'cleared',
      },
      {
        id: 'tx_card_prior',
        accountId: 'acc_card_sapphire',
        date: '2026-12-02',
        payee: 'Trader Joe',
        categoryId: 'cat_groceries',
        memo: 'funded on card',
        amount: -8000,
        cleared: 'cleared',
      },
    ],
    scheduledTransactions: [
      {
        id: 'sched_pet',
        accountId: 'acc_checking_primary',
        payee: 'Pet Insurance',
        categoryId: 'cat_pet',
        memo: '',
        amount: -11600,
        frequency: 'monthly',
        nextDate: '2026-11-30',
        autoPost: true,
      },
      {
        id: 'sched_mortgage',
        accountId: 'acc_checking_primary',
        payee: 'Mortgage',
        categoryId: 'cat_mortgage',
        memo: '',
        amount: -165500,
        frequency: 'monthly',
        nextDate: '2026-12-05',
        autoPost: true,
      },
      {
        id: 'sched_pay_bebe',
        accountId: 'acc_checking_primary',
        payee: 'Bebe Paycheck',
        categoryId: null,
        memo: '',
        amount: 184400,
        frequency: 'biweekly',
        nextDate: '2026-12-04',
      },
      {
        id: 'sched_pay_leo',
        accountId: 'acc_checking_primary',
        payee: 'Leo Paycheck',
        categoryId: null,
        memo: '',
        amount: 140000,
        frequency: 'weekly',
        nextDate: '2026-12-04',
      },
    ],
    paycheckPlans: null,
  };
}

test('buildEnvelopesAndBills orders deterministically, tracks overdue/funded bills, sweeps card cash, and aggregates same-day paydays', () => {
  const snapshot = makeFixtureSnapshot();
  const res = buildEnvelopesAndBills(snapshot, { asOfDate: '2026-12-03', horizonDays: 14 });

  // Only on-budget cash checking ($3,000 - $120 = $2,880.00 = 288000 cents)
  assert.equal(res.totalCashOnHandCents, 288000);

  // Bills sort BEFORE flex envelopes; within bills sortOrder ASC
  assert.deepEqual(
    res.envelopes.map((e) => e.envelopeId),
    ['cat_mortgage', 'cat_pet', 'cat_groceries', 'cat_dining'],
  );

  const groceries = res.envelopes.find((e) => e.envelopeId === 'cat_groceries');
  assert.equal(groceries?.availableCents, 20000); // 40000 - 12000 - 8000
  assert.equal(groceries?.spentCents, 20000);

  // Overdue Pet Insurance (11600 due, only 5000 in cat_pet => partial & overdue)
  assert.equal(res.upcomingBills.length, 2);
  assert.equal(res.upcomingBills[0].billId, 'sched_pet');
  assert.equal(res.upcomingBills[0].status, 'overdue');
  assert.equal(res.upcomingBills[0].fundedCents, 5000);
  assert.equal(res.upcomingBills[0].shortfallCents, 6600);

  assert.equal(res.upcomingBills[1].billId, 'sched_mortgage');
  assert.equal(res.upcomingBills[1].status, 'funded');
  assert.equal(res.upcomingBills[1].shortfallCents, 0);

  // Credit card Sapphire has $80 statement balance, fully reserved by Groceries sweep -> 0 gap
  assert.equal(res.creditCards.length, 1);
  assert.equal(res.creditCards[0].statementBalanceCents, 8000);
  assert.equal(res.creditCards[0].reservedCashCents, 8000);
  assert.equal(res.creditCards[0].unsweptGapCents, 0);

  // Both Dec 4 paychecks aggregate cleanly
  assert.equal(res.payCycle.nextPaydayDate, '2026-12-04');
  assert.equal(res.payCycle.projectedPaycheckCents, 324400);
});

test('prepareLogTransaction handles dryRun, credit card sweep shortfall, and idempotency deduplication', () => {
  const snapshot = makeFixtureSnapshot();

  // Dry-run dining charge exceeding $30.00 dining envelope by $20.00 -> sweeps $30, flags $20 unswept gap
  const dryRun = prepareLogTransaction(snapshot, {
    idempotencyKey: 'idem_key_0001',
    occurredAt: '2026-12-03T18:30:00.000Z',
    merchant: 'Bistro',
    amountCents: 5000,
    direction: 'outflow',
    accountId: 'acc_card_sapphire',
    envelopeId: 'cat_dining',
    dryRun: true,
  });

  assert.equal(dryRun.output.status, 'dry_run');
  assert.equal(dryRun.dbRows.length, 0);
  assert.equal(dryRun.output.transaction.cashSweptCents, 3000);
  assert.equal(dryRun.output.updatedEnvelope?.availableCents, -2000);
  assert.equal(dryRun.output.updatedCreditCard?.pendingChargesCents, 5000);
  assert.equal(dryRun.output.updatedCreditCard?.reservedCashCents, 11000); // 8000 + 3000
  assert.equal(dryRun.output.updatedCreditCard?.unsweptGapCents, 2000);

  // Live write returns dbRows
  const live = prepareLogTransaction(snapshot, {
    idempotencyKey: 'idem_key_0002',
    occurredAt: '2026-12-03T19:00:00.000Z',
    merchant: 'Vet',
    amountCents: 6600,
    direction: 'outflow',
    accountId: 'acc_checking_primary',
    envelopeId: null,
    linkedBillId: 'sched_pet',
    dryRun: false,
  });

  assert.equal(live.output.status, 'created');
  assert.equal(live.dbRows.length, 1);
  assert.equal(live.output.updatedBill?.fundedCents, 11600);
  assert.equal(live.output.updatedBill?.status, 'funded');

  // Idempotent retry returns deduplicated with zero dbRows
  const firstRow = live.dbRows[0];
  const existingTx: StoreTransaction = {
    id: firstRow.id,
    accountId: firstRow.account_id,
    date: firstRow.date,
    payee: firstRow.payee,
    categoryId: firstRow.category_id,
    memo: firstRow.memo,
    amount: firstRow.amount,
    cleared: firstRow.cleared,
    idempotencyKey: firstRow.idempotency_key,
    occurredAt: firstRow.occurred_at,
    linkedBillId: firstRow.linked_bill_id,
    cashSweptCents: firstRow.cash_swept_cents,
  };
  const dedup = prepareLogTransaction(
    { ...snapshot, transactions: [...snapshot.transactions, existingTx] },
    {
      idempotencyKey: 'idem_key_0002',
      occurredAt: '2026-12-03T19:00:00.000Z',
      merchant: 'Vet',
      amountCents: 6600,
      direction: 'outflow',
      accountId: 'acc_checking_primary',
      linkedBillId: 'sched_pet',
    },
    existingTx,
  );
  assert.equal(dedup.output.status, 'deduplicated');
  assert.equal(dedup.dbRows.length, 0);

  // Unknown account throws clear error
  assert.throws(
    () =>
      prepareLogTransaction(snapshot, {
        idempotencyKey: 'idem_key_bad_acc',
        occurredAt: '2026-12-03T19:00:00.000Z',
        merchant: 'Test',
        amountCents: 100,
        accountId: 'nonexistent',
      }),
    /Active account not found/,
  );
});

test('prepareLogTransaction supports paired internal transfers without distorting Ready to Assign', () => {
  const base = makeFixtureSnapshot();
  const snapshot: BudgetSnapshot = {
    ...base,
    accounts: [
      ...base.accounts,
      {
        id: 'acc_checking_secondary',
        name: 'Secondary Checking',
        type: 'checking',
        closed: false,
        includeInBudget: true,
      },
    ],
  };

  const beforeRta = buildEnvelopesAndBills(snapshot, { asOfDate: '2026-12-03' }).payCycle.safeToSpendCents;

  // On-budget -> on-budget paired transfer leaves Ready to Assign unchanged and links two rows
  const onBudgetXfer = prepareLogTransaction(snapshot, {
    idempotencyKey: 'idem_xfer_onbudget_1',
    occurredAt: '2026-12-03T15:00:00.000Z',
    merchant: 'Move to Secondary Checking',
    amountCents: 50000,
    direction: 'outflow',
    accountId: 'acc_checking_primary',
    transferAccountId: 'acc_checking_secondary',
    envelopeId: 'cat_groceries', // forced null on transfers
  });

  assert.equal(onBudgetXfer.output.status, 'created');
  assert.equal(onBudgetXfer.dbRows.length, 2);
  const [legOut, legIn] = onBudgetXfer.dbRows;
  assert.equal(legOut.amount, -50000);
  assert.equal(legOut.category_id, null);
  assert.equal(legOut.transfer_account_id, 'acc_checking_secondary');
  assert.equal(legOut.transfer_transaction_id, legIn.id);
  assert.equal(legIn.amount, 50000);
  assert.equal(legIn.category_id, null);
  assert.equal(legIn.account_id, 'acc_checking_secondary');
  assert.equal(legIn.transfer_account_id, 'acc_checking_primary');
  assert.equal(legIn.transfer_transaction_id, legOut.id);
  assert.equal(legIn.idempotency_key, 'idem_xfer_onbudget_1:mirror');
  assert.equal(onBudgetXfer.output.payCycle.safeToSpendCents, beforeRta);

  // Checking -> credit card payment transfer reduces card balance and payment envelope reserve
  const cardPayment = prepareLogTransaction(snapshot, {
    idempotencyKey: 'idem_xfer_card_pay_1',
    occurredAt: '2026-12-03T16:00:00.000Z',
    merchant: 'Pay Sapphire Card',
    amountCents: 8000,
    direction: 'outflow',
    accountId: 'acc_checking_primary',
    transferAccountId: 'acc_card_sapphire',
  });
  assert.equal(cardPayment.dbRows.length, 2);
  assert.equal(cardPayment.output.updatedCreditCard?.statementBalanceCents, 8000);
  assert.equal(cardPayment.output.updatedCreditCard?.reservedCashCents, 0);

  // Self-transfer rejected
  assert.throws(
    () =>
      prepareLogTransaction(snapshot, {
        idempotencyKey: 'idem_xfer_self_bad',
        occurredAt: '2026-12-03T16:00:00.000Z',
        merchant: 'Self Transfer',
        amountCents: 1000,
        accountId: 'acc_checking_primary',
        transferAccountId: 'acc_checking_primary',
      }),
    /must differ/,
  );
});

test('buildDailyFinanceBrief compiles priority bills, tight envelopes, and markdown summary', () => {
  const snapshot = makeFixtureSnapshot();
  const brief = buildDailyFinanceBrief(snapshot, {
    briefDate: '2026-12-03',
    horizonDays: 7,
    recentTransactionLimit: 2,
  });

  assert.equal(brief.briefDate, '2026-12-03');
  assert.equal(brief.priorityBills.length, 1);
  assert.equal(brief.priorityBills[0].billId, 'sched_pet');
  assert.equal(brief.recentTransactions.length, 2);
  assert.equal(brief.snapshot.billsDueInHorizonCents, 177100); // 11600 + 165500
  assert.match(brief.markdownBrief, /# Daily Finance Brief \(2026-12-03\)/);
  assert.match(brief.markdownBrief, /Pet Insurance/);
});

test('OAuth PKCE, HMAC token lifecycle, redirect check, and fail-closed Bearer auth', async () => {
  const secret = 'test-super-secret-passphrase-12345';

  // Fail closed when secret unset
  const unconfigured = await authorizeRequest('Bearer anything', undefined);
  assert.equal(unconfigured.ok, false);
  if (!unconfigured.ok) assert.equal(unconfigured.status, 503);

  // Static API key accepted, invalid key rejected
  const staticOk = await authorizeRequest(`Bearer ${secret}`, secret);
  assert.equal(staticOk.ok, true);
  const badKey = await authorizeRequest('Bearer wrong-key', secret);
  assert.equal(badKey.ok, false);
  if (!badKey.ok) assert.equal(badKey.status, 401);

  // PKCE S256 verification
  const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
  const challenge = await sha256Base64Url(verifier);
  assert.equal(await verifyPkceS256(verifier, challenge), true);
  assert.equal(await verifyPkceS256('wrong-verifier', challenge), false);

  // Access & refresh tokens
  const now = Math.floor(Date.now() / 1000);
  const accessToken = await signToken(
    {
      sub: 'default_household',
      typ: 'access',
      client_id: 'gemini_1',
      scope: 'finance:read finance:write',
      iat: now,
      exp: now + 300,
    },
    secret,
  );
  const refreshToken = await signToken(
    {
      sub: 'default_household',
      typ: 'refresh',
      client_id: 'gemini_1',
      scope: 'finance:read finance:write',
      iat: now,
      exp: now + 3600,
    },
    secret,
  );

  const verifiedAccess = await verifyToken(accessToken, secret, 'access');
  assert.equal(verifiedAccess?.sub, 'default_household');
  assert.equal(await verifyToken(refreshToken, secret, 'access'), null);

  const oauthAuth = await authorizeRequest(`Bearer ${accessToken}`, secret);
  assert.equal(oauthAuth.ok, true);

  // Redirect URI allowlist
  assert.equal(isAllowedRedirectUri('https://gemini.google.com/oauth/callback'), true);
  assert.equal(isAllowedRedirectUri('http://localhost:8080/callback'), true);
  assert.equal(isAllowedRedirectUri('http://evil.example.com/callback'), false);
  assert.equal(isAllowedRedirectUri('javascript:alert(1)'), false);

  // Basic auth OAuth authorize checks
  assert.deepEqual(
    parseBasicAuth(`Basic ${btoa(`santana:${secret}`)}`),
    { username: 'santana', password: secret },
  );
  assert.equal(parseBasicAuth('Bearer token'), null);
  assert.equal(await verifyAuthorizePassphrase(undefined, ''), 'unconfigured');
  assert.equal(await verifyAuthorizePassphrase(undefined, secret), 'unauthorized');
  assert.equal(
    await verifyAuthorizePassphrase(`Basic ${btoa('santana:wrong')}`, secret),
    'unauthorized',
  );
  assert.equal(
    await verifyAuthorizePassphrase(`Basic ${btoa(`santana:${secret}`)}`, secret),
    'ok',
  );
  assert.equal(
    await verifyAuthorizePassphrase(`Basic ${btoa(`${secret}:anything`)}`, secret),
    'ok',
  );
});
