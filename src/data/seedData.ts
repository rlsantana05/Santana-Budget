import type { BudgetState, ScheduledTransaction, Transaction } from '../types/budget';
import { addMonths, getCurrentMonthKey, getTodayISO } from '../utils/format';
import { addDaysISO } from '../engine/cashFlowEngine';

export const CURRENT_SCHEMA_VERSION = 1;

export function createBlankBudgetState(): BudgetState {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    budgetName: 'Santana Budget',
    isSampleData: false,
    accounts: [],
    categoryGroups: [
      { id: 'grp_bills', name: 'Bills', sortOrder: 1 },
      { id: 'grp_needs', name: 'Needs', sortOrder: 2 },
      { id: 'grp_wants', name: 'Wants', sortOrder: 3 },
      { id: 'grp_savings', name: 'Savings Goals', sortOrder: 4 },
    ],
    categories: [
      {
        id: 'cat_rent', groupId: 'grp_bills', name: 'Rent / Mortgage', sortOrder: 1,
      },
      {
        id: 'cat_utilities', groupId: 'grp_bills', name: 'Utilities', sortOrder: 2,
      },
      {
        id: 'cat_groceries', groupId: 'grp_needs', name: 'Groceries', sortOrder: 1,
      },
      {
        id: 'cat_dining', groupId: 'grp_wants', name: 'Dining Out', sortOrder: 1,
      },
      {
        id: 'cat_emergency', groupId: 'grp_savings', name: 'Emergency Fund', sortOrder: 1,
      },
    ],
    assignments: {},
    transactions: [],
    scheduledTransactions: [],
  };
}

/**
 * Generates realistic multi-month household seed data covering
 * the current month and 3 prior months so rollovers, credit card
 * payment tracking, targets, and reports work immediately.
 */
export function createSeedBudgetState(): BudgetState {
  const m0 = getCurrentMonthKey(); // Current month
  const m1 = addMonths(m0, -1); // 1 month ago
  const m2 = addMonths(m0, -2); // 2 months ago
  const m3 = addMonths(m0, -3); // 3 months ago
  const travelTargetMonth = addMonths(m0, 5);
  const createdAt = `${m3}-01T09:00:00.000Z`;

  const accounts = [
    {
      id: 'acc_checking',
      name: 'Chase Checking',
      type: 'checking' as const,
      closed: false,
      safetyCushion: 25000,
      lastReconciledAt: `${m1}-28T18:00:00.000Z`,
      createdAt,
    },
    {
      id: 'acc_savings',
      name: 'Apple Savings (HYSA)',
      type: 'savings' as const,
      closed: false,
      lastReconciledAt: `${m1}-28T18:00:00.000Z`,
      createdAt,
    },
    {
      id: 'acc_cash',
      name: 'Wallet Cash',
      type: 'cash' as const,
      closed: false,
      createdAt,
    },
    {
      id: 'acc_apple_card',
      name: 'Apple Card',
      type: 'credit' as const,
      closed: false,
      linkedPaymentCategoryId: 'cat_cc_apple',
      lastReconciledAt: `${m1}-28T18:00:00.000Z`,
      createdAt,
    },
    {
      id: 'acc_sapphire',
      name: 'Sapphire Preferred',
      type: 'credit' as const,
      closed: false,
      linkedPaymentCategoryId: 'cat_cc_sapphire',
      lastReconciledAt: `${m1}-28T18:00:00.000Z`,
      createdAt,
    },
  ];

  const categoryGroups = [
    {
      id: 'grp_cc', name: 'Credit Card Payments', sortOrder: 0, isCreditCardGroup: true,
    },
    { id: 'grp_bills', name: 'Bills & Fixed', sortOrder: 1 },
    { id: 'grp_needs', name: 'Everyday Needs', sortOrder: 2 },
    { id: 'grp_wants', name: 'Lifestyle & Wants', sortOrder: 3 },
    { id: 'grp_savings', name: 'Savings & True Expenses', sortOrder: 4 },
  ];

  const categories = [
    {
      id: 'cat_cc_apple',
      groupId: 'grp_cc',
      name: 'Apple Card',
      sortOrder: 0,
      isCreditCardPayment: true,
      linkedAccountId: 'acc_apple_card',
    },
    {
      id: 'cat_cc_sapphire',
      groupId: 'grp_cc',
      name: 'Sapphire Preferred',
      sortOrder: 1,
      isCreditCardPayment: true,
      linkedAccountId: 'acc_sapphire',
    },
    // Bills
    {
      id: 'cat_rent',
      groupId: 'grp_bills',
      name: 'Rent & Housing',
      sortOrder: 0,
      tier: 'bill' as const,
      dueDay: 1,
      target: { type: 'monthly_spending' as const, amount: 225000 },
      note: 'Due on the 1st via ACH auto-pay.',
    },
    {
      id: 'cat_utilities',
      groupId: 'grp_bills',
      name: 'Electric & Gas',
      sortOrder: 1,
      tier: 'bill' as const,
      dueDay: 12,
      target: { type: 'monthly_spending' as const, amount: 14500 },
    },
    {
      id: 'cat_internet',
      groupId: 'grp_bills',
      name: 'Fiber Internet & Mobile',
      sortOrder: 2,
      tier: 'bill' as const,
      dueDay: 18,
      target: { type: 'monthly_spending' as const, amount: 13500 },
    },
    {
      id: 'cat_subscriptions',
      groupId: 'grp_bills',
      name: 'Apple One & Subscriptions',
      sortOrder: 3,
      tier: 'bill' as const,
      dueDay: 22,
      target: { type: 'monthly_spending' as const, amount: 6500 },
    },
    // Everyday Needs
    {
      id: 'cat_groceries',
      groupId: 'grp_needs',
      name: 'Groceries',
      sortOrder: 0,
      tier: 'flex' as const,
      target: { type: 'monthly_spending' as const, amount: 65000 },
      note: 'Trader Joe’s, Whole Foods, and local farmers market.',
    },
    {
      id: 'cat_transport',
      groupId: 'grp_needs',
      name: 'Transit & Fuel',
      sortOrder: 1,
      tier: 'flex' as const,
      target: { type: 'monthly_spending' as const, amount: 18000 },
    },
    {
      id: 'cat_health',
      groupId: 'grp_needs',
      name: 'Health & Fitness',
      sortOrder: 2,
      tier: 'flex' as const,
      target: { type: 'monthly_spending' as const, amount: 12000 },
    },
    // Wants
    {
      id: 'cat_dining',
      groupId: 'grp_wants',
      name: 'Dining & Coffee',
      sortOrder: 0,
      tier: 'flex' as const,
      target: { type: 'monthly_spending' as const, amount: 32000 },
    },
    {
      id: 'cat_shopping',
      groupId: 'grp_wants',
      name: 'Shopping & Home',
      sortOrder: 1,
      tier: 'flex' as const,
      target: { type: 'monthly_spending' as const, amount: 20000 },
    },
    {
      id: 'cat_entertainment',
      groupId: 'grp_wants',
      name: 'Entertainment',
      sortOrder: 2,
      tier: 'flex' as const,
      target: { type: 'monthly_spending' as const, amount: 12000 },
    },
    // Savings & True Expenses
    {
      id: 'cat_emergency',
      groupId: 'grp_savings',
      name: 'Emergency Reserve',
      sortOrder: 0,
      tier: 'goal' as const,
      target: { type: 'monthly_savings' as const, amount: 60000 },
      note: '6-month living expense buffer held in Apple Savings.',
    },
    {
      id: 'cat_travel',
      groupId: 'grp_savings',
      name: 'Kyoto Trip Fund',
      sortOrder: 1,
      tier: 'goal' as const,
      target: { type: 'balance_by_date' as const, amount: 420000, targetMonth: travelTargetMonth },
      note: 'Flights, ryokan stay, and JR Pass.',
    },
    {
      id: 'cat_tech',
      groupId: 'grp_savings',
      name: 'Hardware Upgrade',
      sortOrder: 2,
      tier: 'goal' as const,
      target: { type: 'monthly_savings' as const, amount: 15000 },
    },
  ];

  const transactions: Transaction[] = [];
  let txSeq = 1;
  const addTx = (tx: Omit<Transaction, 'id'>) => {
    transactions.push({
      ...tx,
      reviewed: tx.reviewed ?? true,
      id: `tx_seed_${txSeq++}`,
    });
  };

  const addTransfer = (
    date: string,
    fromAccId: string,
    toAccId: string,
    fromName: string,
    toName: string,
    amountCents: number, // positive amount transferred
    cleared: 'reconciled' | 'cleared' | 'uncleared',
    memo = '',
  ) => {
    const idFrom = `tx_seed_${txSeq++}`;
    const idTo = `tx_seed_${txSeq++}`;
    transactions.push({
      id: idFrom,
      accountId: fromAccId,
      date,
      payee: `Transfer : ${toName}`,
      categoryId: null,
      memo,
      amount: -Math.abs(amountCents),
      cleared,
      reviewed: true,
      transferAccountId: toAccId,
      transferTransactionId: idTo,
    });
    transactions.push({
      id: idTo,
      accountId: toAccId,
      date,
      payee: `Transfer : ${fromName}`,
      categoryId: null,
      memo,
      amount: Math.abs(amountCents),
      cleared,
      reviewed: true,
      transferAccountId: fromAccId,
      transferTransactionId: idFrom,
    });
  };

  // Starting Balances at start of m3
  addTx({
    accountId: 'acc_checking',
    date: `${m3}-01`,
    payee: 'Starting Balance',
    categoryId: null,
    memo: 'Initial checking balance',
    amount: 485000,
    cleared: 'reconciled',
  });
  addTx({
    accountId: 'acc_savings',
    date: `${m3}-01`,
    payee: 'Starting Balance',
    categoryId: null,
    memo: 'Initial HYSA savings',
    amount: 1420000,
    cleared: 'reconciled',
  });
  addTx({
    accountId: 'acc_cash',
    date: `${m3}-01`,
    payee: 'Starting Balance',
    categoryId: null,
    memo: 'Cash on hand',
    amount: 18000,
    cleared: 'cleared',
  });

  // Helper to seed a full historical month (m3, m2, m1)
  const seedHistoricalMonth = (
    m: string,
    idx: number, // 0 = m3, 1 = m2, 2 = m1
  ) => {
    const status = 'reconciled' as const;
    // Two bi-monthly paychecks ($3,150 each = $6,300/mo)
    addTx({
      accountId: 'acc_checking',
      date: `${m}-01`,
      payee: 'Direct Deposit — Studio Payroll',
      categoryId: null,
      memo: 'Bi-monthly paycheck',
      amount: 315000,
      cleared: status,
    });
    addTx({
      accountId: 'acc_checking',
      date: `${m}-15`,
      payee: 'Direct Deposit — Studio Payroll',
      categoryId: null,
      memo: 'Bi-monthly paycheck',
      amount: 315000,
      cleared: status,
    });
    // HYSA Monthly Interest
    addTx({
      accountId: 'acc_savings',
      date: `${m}-28`,
      payee: 'Apple Savings Interest',
      categoryId: null,
      memo: '4.15% APY monthly interest',
      amount: 5240 + idx * 310,
      cleared: status,
    });

    // Rent
    addTx({
      accountId: 'acc_checking',
      date: `${m}-02`,
      payee: 'Avalon Residential',
      categoryId: 'cat_rent',
      memo: 'Monthly apartment rent',
      amount: -225000,
      cleared: status,
    });
    // Utilities
    addTx({
      accountId: 'acc_checking',
      date: `${m}-08`,
      payee: 'Con Edison',
      categoryId: 'cat_utilities',
      memo: 'Electric & gas service',
      amount: -(12800 + idx * 750),
      cleared: status,
    });
    // Internet & Mobile on Apple Card
    addTx({
      accountId: 'acc_apple_card',
      date: `${m}-06`,
      payee: 'Verizon Fios & Wireless',
      categoryId: 'cat_internet',
      memo: 'Autopay',
      amount: -13500,
      cleared: status,
    });
    // Subscriptions on Apple Card
    addTx({
      accountId: 'acc_apple_card',
      date: `${m}-10`,
      payee: 'Apple Services',
      categoryId: 'cat_subscriptions',
      memo: 'Apple One Premier + iCloud+',
      amount: -6495,
      cleared: status,
    });

    // Groceries on Apple Card & Sapphire
    addTx({
      accountId: 'acc_apple_card',
      date: `${m}-04`,
      payee: "Trader Joe's",
      categoryId: 'cat_groceries',
      memo: 'Weekly pantry & produce',
      amount: -(15840 + idx * 620),
      cleared: status,
    });
    addTx({
      accountId: 'acc_apple_card',
      date: `${m}-12`,
      payee: 'Whole Foods Market',
      categoryId: 'cat_groceries',
      memo: 'Organic groceries',
      amount: -(19420 + idx * 410),
      cleared: status,
    });
    addTx({
      accountId: 'acc_apple_card',
      date: `${m}-20`,
      payee: "Trader Joe's",
      categoryId: 'cat_groceries',
      memo: 'Weekly grocery run',
      amount: -(16230 - idx * 300),
      cleared: status,
    });
    addTx({
      accountId: 'acc_cash',
      date: `${m}-24`,
      payee: 'Union Square Farmers Market',
      categoryId: 'cat_groceries',
      memo: 'Fresh fruit & bread',
      amount: -4200,
      cleared: 'cleared',
    });

    // Transit
    addTx({
      accountId: 'acc_apple_card',
      date: `${m}-05`,
      payee: 'MTA OMNY',
      categoryId: 'cat_transport',
      memo: 'Weekly subway cap',
      amount: -13600,
      cleared: status,
    });

    // Health
    addTx({
      accountId: 'acc_apple_card',
      date: `${m}-03`,
      payee: 'Equinox / Fitness Club',
      categoryId: 'cat_health',
      memo: 'Monthly membership',
      amount: -11500,
      cleared: status,
    });

    // Dining on Sapphire (3x points)
    addTx({
      accountId: 'acc_sapphire',
      date: `${m}-09`,
      payee: 'Blue Bottle Coffee',
      categoryId: 'cat_dining',
      memo: 'Morning espresso & beans',
      amount: -3850,
      cleared: status,
    });
    addTx({
      accountId: 'acc_sapphire',
      date: `${m}-16`,
      payee: 'Via Carota',
      categoryId: 'cat_dining',
      memo: 'Dinner with friends',
      amount: -(14200 + idx * 1200),
      cleared: status,
    });
    addTx({
      accountId: 'acc_sapphire',
      date: `${m}-23`,
      payee: 'Sweetgreen',
      categoryId: 'cat_dining',
      memo: 'Lunches',
      amount: -7460,
      cleared: status,
    });

    // Split Transaction at Target (Groceries + Shopping)
    const splitGroc = 5400;
    const splitShop = 8250 + idx * 500;
    addTx({
      accountId: 'acc_apple_card',
      date: `${m}-18`,
      payee: 'Target',
      categoryId: null,
      memo: 'Household restock & snacks',
      amount: -(splitGroc + splitShop),
      cleared: status,
      splits: [
        {
          id: `sp_${txSeq}_1`, categoryId: 'cat_groceries', memo: 'Pantry staples', amount: -splitGroc,
        },
        {
          id: `sp_${txSeq}_2`, categoryId: 'cat_shopping', memo: 'Home essentials', amount: -splitShop,
        },
      ],
    });

    // Entertainment
    addTx({
      accountId: 'acc_sapphire',
      date: `${m}-21`,
      payee: 'AMC Lincoln Square',
      categoryId: 'cat_entertainment',
      memo: 'IMAX tickets',
      amount: -5800,
      cleared: status,
    });

    // Transfer to Savings
    addTransfer(
      `${m}-16`,
      'acc_checking',
      'acc_savings',
      'Chase Checking',
      'Apple Savings (HYSA)',
      95000,
      status,
      'Monthly savings transfer',
    );

    // Pay off Apple Card & Sapphire in full at end of month
    const appleTotal = 13500 + 6495 + (15840 + idx * 620) + (19420 + idx * 410) + (16230 - idx * 300) + 13600 + 11500 + splitGroc + splitShop;
    const sapphireTotal = 3850 + (14200 + idx * 1200) + 7460 + 5800;

    addTransfer(
      `${m}-27`,
      'acc_checking',
      'acc_apple_card',
      'Chase Checking',
      'Apple Card',
      appleTotal,
      status,
      'Auto-pay statement in full',
    );
    addTransfer(
      `${m}-27`,
      'acc_checking',
      'acc_sapphire',
      'Chase Checking',
      'Sapphire Preferred',
      sapphireTotal,
      status,
      'Auto-pay statement in full',
    );
  };

  seedHistoricalMonth(m3, 0);
  seedHistoricalMonth(m2, 1);
  seedHistoricalMonth(m1, 2);

  // Current Month (m0) — Realistic mid-month snapshot with:
  // - Funded credit card spending sitting ready in Apple Card & Sapphire Payment envelopes
  // - A small amount of Ready to Assign available (~$420) so the user can assign right away
  // - Some underfunded targets to demonstrate one-click Underfunded auto-assign
  // - Mix of cleared and uncleared transactions
  addTx({
    accountId: 'acc_checking',
    date: `${m0}-01`,
    payee: 'Direct Deposit — Studio Payroll',
    categoryId: null,
    memo: 'Bi-monthly paycheck',
    amount: 315000,
    cleared: 'cleared',
  });
  addTx({
    accountId: 'acc_checking',
    date: `${m0}-15`,
    payee: 'Direct Deposit — Studio Payroll',
    categoryId: null,
    memo: 'Bi-monthly paycheck',
    amount: 315000,
    cleared: 'cleared',
  });
  addTx({
    accountId: 'acc_checking',
    date: `${m0}-02`,
    payee: 'Avalon Residential',
    categoryId: 'cat_rent',
    memo: 'Monthly apartment rent',
    amount: -225000,
    cleared: 'cleared',
  });
  addTx({
    accountId: 'acc_checking',
    date: `${m0}-07`,
    payee: 'Con Edison',
    categoryId: 'cat_utilities',
    memo: 'Electric & gas',
    amount: -13920,
    cleared: 'cleared',
  });
  addTx({
    accountId: 'acc_apple_card',
    date: `${m0}-05`,
    payee: 'Verizon Fios & Wireless',
    categoryId: 'cat_internet',
    memo: 'Autopay',
    amount: -13500,
    cleared: 'cleared',
  });
  addTx({
    accountId: 'acc_apple_card',
    date: `${m0}-09`,
    payee: 'Apple Services',
    categoryId: 'cat_subscriptions',
    memo: 'Apple One Premier',
    amount: -6495,
    cleared: 'cleared',
  });
  addTx({
    accountId: 'acc_apple_card',
    date: `${m0}-04`,
    payee: "Trader Joe's",
    categoryId: 'cat_groceries',
    memo: 'Weekly groceries',
    amount: -16450,
    cleared: 'cleared',
  });
  addTx({
    accountId: 'acc_apple_card',
    date: `${m0}-11`,
    payee: 'Whole Foods Market',
    categoryId: 'cat_groceries',
    memo: 'Produce & dinner ingredients',
    amount: -18230,
    cleared: 'cleared',
    reviewed: false,
  });
  addTx({
    accountId: 'acc_apple_card',
    date: `${m0}-18`,
    payee: 'Target',
    categoryId: null,
    memo: 'Groceries + desk lamp',
    amount: -14890,
    cleared: 'uncleared',
    reviewed: false,
    splits: [
      {
        id: 'sp_cur_1', categoryId: 'cat_groceries', memo: 'Snacks & coffee', amount: -6240,
      },
      {
        id: 'sp_cur_2', categoryId: 'cat_shopping', memo: 'Minimalist desk lamp', amount: -8650,
      },
    ],
  });
  addTx({
    accountId: 'acc_apple_card',
    date: `${m0}-06`,
    payee: 'MTA OMNY',
    categoryId: 'cat_transport',
    memo: 'Subway rides',
    amount: -8400,
    cleared: 'cleared',
  });
  addTx({
    accountId: 'acc_apple_card',
    date: `${m0}-03`,
    payee: 'Equinox / Fitness Club',
    categoryId: 'cat_health',
    memo: 'Monthly membership',
    amount: -11500,
    cleared: 'cleared',
  });
  addTx({
    accountId: 'acc_sapphire',
    date: `${m0}-08`,
    payee: 'Blue Bottle Coffee',
    categoryId: 'cat_dining',
    memo: 'Coffee & pastries',
    amount: -2840,
    cleared: 'cleared',
  });
  addTx({
    accountId: 'acc_sapphire',
    date: `${m0}-14`,
    payee: 'Lilia Ristorante',
    categoryId: 'cat_dining',
    memo: 'Anniversary dinner',
    amount: -18600,
    cleared: 'cleared',
  });
  addTx({
    accountId: 'acc_sapphire',
    date: `${m0}-19`,
    payee: 'Sweetgreen',
    categoryId: 'cat_dining',
    memo: 'Lunch bowl',
    amount: -2150,
    cleared: 'uncleared',
    reviewed: false,
  });
  addTx({
    accountId: 'acc_sapphire',
    date: `${m0}-17`,
    payee: 'Film Forum',
    categoryId: 'cat_entertainment',
    memo: 'Evening screening',
    amount: -3600,
    cleared: 'uncleared',
    reviewed: false,
  });
  addTransfer(
    `${m0}-16`,
    'acc_checking',
    'acc_savings',
    'Chase Checking',
    'Apple Savings (HYSA)',
    60000,
    'cleared',
    'Emergency reserve transfer',
  );

  // Monthly Assignments
  // Starting balances ($4,850 + $14,200 + $180 = $19,230) + m3 income ($6,352.40) = $25,582.40
  const assignments = {
    [m3]: {
      cat_rent: 225000,
      cat_utilities: 14500,
      cat_internet: 13500,
      cat_subscriptions: 6500,
      cat_groceries: 65000,
      cat_transport: 18000,
      cat_health: 12000,
      cat_dining: 32000,
      cat_shopping: 20000,
      cat_entertainment: 12000,
      cat_emergency: 1850000, // Parks initial savings + monthly savings into Emergency Reserve
      cat_travel: 200000, // Initial Kyoto fund seed
      cat_tech: 89740,
    },
    [m2]: {
      cat_rent: 225000,
      cat_utilities: 14500,
      cat_internet: 13500,
      cat_subscriptions: 6500,
      cat_groceries: 62000,
      cat_transport: 15000,
      cat_health: 12000,
      cat_dining: 30000,
      cat_shopping: 18000,
      cat_entertainment: 10000,
      cat_emergency: 145000,
      cat_travel: 65000,
      cat_tech: 19050,
    },
    [m1]: {
      cat_rent: 225000,
      cat_utilities: 14500,
      cat_internet: 13500,
      cat_subscriptions: 6500,
      cat_groceries: 65000,
      cat_transport: 15000,
      cat_health: 12000,
      cat_dining: 32000,
      cat_shopping: 18000,
      cat_entertainment: 10000,
      cat_emergency: 145000,
      cat_travel: 65000,
      cat_tech: 14360,
    },
    [m0]: {
      cat_rent: 225000,
      cat_utilities: 14500,
      cat_internet: 13500,
      cat_subscriptions: 6500,
      cat_groceries: 65000,
      cat_transport: 15000, // Slightly underfunded ($30)
      cat_health: 12000,
      cat_dining: 30000, // Slightly underfunded ($20)
      cat_shopping: 15000, // Underfunded ($50)
      cat_entertainment: 8000,
      cat_emergency: 60000,
      cat_travel: 20000, // Underfunded vs Balance by Date target
      cat_tech: 10000, // Underfunded ($50)
    },
  };

  const today = getTodayISO();
  const scheduledTransactions: ScheduledTransaction[] = [
    {
      id: 'sched_pay_1',
      accountId: 'acc_checking',
      payee: 'Paycheck — Primary',
      categoryId: null,
      memo: 'Biweekly direct deposit',
      amount: 210000,
      frequency: 'biweekly',
      nextDate: addDaysISO(today, 6),
    },
    {
      id: 'sched_pay_2',
      accountId: 'acc_checking',
      payee: 'Paycheck — Partner',
      categoryId: null,
      memo: 'Semimonthly direct deposit',
      amount: 165000,
      frequency: 'semimonthly',
      nextDate: addDaysISO(today, 10),
    },
    {
      id: 'sched_rent',
      accountId: 'acc_checking',
      payee: 'Avalon Apartments',
      categoryId: 'cat_rent',
      memo: 'Monthly rent ACH',
      amount: -225000,
      frequency: 'monthly',
      nextDate: addDaysISO(today, 3),
    },
    {
      id: 'sched_utilities',
      accountId: 'acc_checking',
      payee: 'ConEdison Electric & Gas',
      categoryId: 'cat_utilities',
      memo: 'Variable utility bill',
      amount: -14500,
      frequency: 'monthly',
      nextDate: addDaysISO(today, 8),
    },
    {
      id: 'sched_internet',
      accountId: 'acc_checking',
      payee: 'Sonic Fiber & Mobile',
      categoryId: 'cat_internet',
      memo: 'Auto-pay internet',
      amount: -13500,
      frequency: 'monthly',
      nextDate: addDaysISO(today, 14),
    },
    {
      id: 'sched_subs',
      accountId: 'acc_checking',
      payee: 'Apple One Premier',
      categoryId: 'cat_subscriptions',
      memo: 'Monthly subscription bundle',
      amount: -6500,
      frequency: 'monthly',
      nextDate: addDaysISO(today, 18),
    },
  ];

  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    budgetName: 'Santana Budget',
    isSampleData: true,
    accounts,
    categoryGroups,
    categories,
    assignments,
    transactions,
    scheduledTransactions,
  };
}
