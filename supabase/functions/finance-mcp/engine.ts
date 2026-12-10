export type CurrencyCode = 'USD';
export type IsoDateString = string; // YYYY-MM-DD
export type IsoTimestampString = string; // ISO-8601
export type PaymentAccountType = 'cash_checking' | 'credit_card';
export type PayCycleCadence = 'biweekly';
export type BillStatus = 'funded' | 'partial' | 'unfunded' | 'overdue';

export interface MoneyAmount {
  /** Signed or unsigned integer cents to prevent floating-point drift. */
  cents: number;
  currency: CurrencyCode;
}

export interface PayCycleWindow {
  cycleId: string;
  cadence: PayCycleCadence;
  startDate: IsoDateString;
  nextPaydayDate: IsoDateString;
  projectedPaycheckCents: number;
  safeToSpendCents: number;
}

export interface EnvelopeSummary {
  envelopeId: string;
  name: string;
  allocatedCents: number;
  spentCents: number;
  availableCents: number;
  /** Deterministic tie-breaker rank (lower = higher priority). */
  priorityRank: number;
  rolloverEnabled: boolean;
}

export interface UpcomingBillSummary {
  billId: string;
  name: string;
  dueDate: IsoDateString;
  amountDueCents: number;
  fundedCents: number;
  shortfallCents: number;
  linkedEnvelopeId: string | null;
  autoPay: boolean;
  status: BillStatus;
}

export interface CreditCardAccountSummary {
  accountId: string;
  name: string;
  statementBalanceCents: number;
  pendingChargesCents: number;
  /** Cash already reserved/swept in real-cash envelopes to cover card spend. */
  reservedCashCents: number;
  /** Uncovered card spend requiring cash sweep before statement/due date. */
  unsweptGapCents: number;
  nextDueDate: IsoDateString | null;
}

export interface TransactionRecord {
  transactionId: string;
  idempotencyKey: string;
  occurredAt: IsoTimestampString;
  merchant: string;
  note?: string;
  /** Negative for outflows/spend, positive for inflows/refunds. */
  amountCents: number;
  accountId: string;
  accountType: PaymentAccountType;
  envelopeId: string | null;
  linkedBillId: string | null;
  transferAccountId?: string | null;
  /** Cash swept from envelope when a credit card purchase is funded. */
  cashSweptCents: number;
  reviewed?: boolean;
}

export interface AccountSummary {
  accountId: string;
  name: string;
  accountType: PaymentAccountType;
  rawType: string;
  balanceCents: number;
  includeInBudget: boolean;
  closed: boolean;
}

export interface ListAccountsOutput {
  accounts: AccountSummary[];
  totalCashOnHandCents: number;
}

export interface LogTransactionInput {
  idempotencyKey: string;
  occurredAt: IsoTimestampString;
  merchant: string;
  note?: string;
  amountCents: number;
  direction?: 'outflow' | 'inflow';
  accountId: string;
  envelopeId?: string | null;
  linkedBillId?: string | null;
  transferAccountId?: string | null;
  dryRun?: boolean;
}

export interface LogTransactionOutput {
  status: 'created' | 'deduplicated' | 'dry_run';
  transaction: TransactionRecord;
  updatedEnvelope: EnvelopeSummary | null;
  updatedBill: UpcomingBillSummary | null;
  updatedCreditCard: CreditCardAccountSummary | null;
  payCycle: PayCycleWindow;
}

export interface GetEnvelopesAndBillsInput {
  asOfDate?: IsoDateString;
  horizonDays?: number;
  includeZeroBalanceEnvelopes?: boolean;
  billStatusFilter?: Array<BillStatus>;
}

export interface GetEnvelopesAndBillsOutput {
  asOfDate: IsoDateString;
  horizonDays: number;
  totalCashOnHandCents: number;
  envelopes: EnvelopeSummary[];
  upcomingBills: UpcomingBillSummary[];
  creditCards: CreditCardAccountSummary[];
  payCycle: PayCycleWindow;
}

export interface GenerateDailyFinanceBriefInput {
  briefDate?: IsoDateString;
  horizonDays?: number;
  recentTransactionLimit?: number;
  includePaycheckPlan?: boolean;
}

export interface DailyBriefActionItem {
  id: string;
  priority: 'high' | 'medium' | 'low';
  title: string;
  detail: string;
  relatedBillId?: string;
  relatedEnvelopeId?: string;
  relatedAccountId?: string;
}

export interface GenerateDailyFinanceBriefOutput {
  briefDate: IsoDateString;
  headline: string;
  snapshot: {
    cashOnHandCents: number;
    safeToSpendCents: number;
    nextPaydayDate: IsoDateString;
    projectedPaycheckCents: number;
    billsDueInHorizonCents: number;
    totalCreditCardUnsweptGapCents: number;
  };
  priorityBills: UpcomingBillSummary[];
  tightEnvelopes: EnvelopeSummary[];
  recentTransactions: TransactionRecord[];
  actionItems: DailyBriefActionItem[];
  markdownBrief: string;
}

/* ---------------- Underlying Budget State Types ---------------- */

export interface StoreAccount {
  id: string;
  name: string;
  type: 'checking' | 'savings' | 'cash' | 'credit' | string;
  closed: boolean;
  includeInBudget?: boolean;
  safetyCushion?: number;
  linkedPaymentCategoryId?: string | null;
  createdAt?: string;
}

export interface StoreCategoryGroup {
  id: string;
  name: string;
  sortOrder: number;
  isIncomeGroup?: boolean;
  isCreditCardGroup?: boolean;
}

export interface StoreCategory {
  id: string;
  groupId: string;
  name: string;
  sortOrder: number;
  tier?: 'bill' | 'goal' | 'flex' | string | null;
  dueDay?: number | null;
  isCreditCardPayment?: boolean;
  linkedAccountId?: string | null;
  target?: {
    type: 'monthly_spending' | 'monthly_savings' | 'balance_by_date' | string;
    amount: number;
    targetMonth?: string;
  } | null;
}

export interface StoreTransactionSplit {
  id: string;
  categoryId: string | null;
  memo: string;
  amount: number;
}

export interface StoreTransaction {
  id: string;
  accountId: string;
  date: string; // YYYY-MM-DD
  payee: string;
  categoryId: string | null;
  memo: string;
  amount: number;
  cleared: 'uncleared' | 'cleared' | 'reconciled' | string;
  reviewed?: boolean | null;
  transferAccountId?: string | null;
  transferTransactionId?: string | null;
  splits?: StoreTransactionSplit[] | null;
  idempotencyKey?: string | null;
  occurredAt?: string | null;
  linkedBillId?: string | null;
  cashSweptCents?: number;
}

export interface StoreScheduledTransaction {
  id: string;
  accountId: string;
  payee: string;
  categoryId: string | null;
  memo: string;
  amount: number;
  frequency: 'once' | 'weekly' | 'biweekly' | 'semimonthly' | 'monthly' | 'yearly' | string;
  nextDate: string;
  autoPost?: boolean;
  paused?: boolean;
  transferAccountId?: string | null;
}

export interface PaycheckPlanItem {
  id: string;
  name: string;
  kind: 'income' | 'expense';
  monthlyTotal: number;
  dates: number[];
  splitMode: 'even' | 'custom';
  customAmounts: Record<number, number>;
}

export interface PaycheckPlanMonth {
  monthKey: string;
  startingBuffer: number;
  items: PaycheckPlanItem[];
}

export interface BudgetSnapshot {
  ownerId: string;
  budgetName: string;
  accounts: StoreAccount[];
  categoryGroups: StoreCategoryGroup[];
  categories: StoreCategory[];
  assignments: Record<string, Record<string, number>>;
  transactions: StoreTransaction[];
  scheduledTransactions: StoreScheduledTransaction[];
  paycheckPlans?: Record<string, PaycheckPlanMonth> | null;
}

export interface PersistedTransactionRow {
  id: string;
  owner_id: string;
  account_id: string;
  date: string;
  payee: string;
  category_id: string | null;
  memo: string;
  amount: number;
  cleared: 'uncleared' | 'cleared' | 'reconciled';
  reviewed?: boolean | null;
  transfer_account_id: string | null;
  transfer_transaction_id: string | null;
  splits: null;
  idempotency_key: string;
  occurred_at: string;
  linked_bill_id: string | null;
  cash_swept_cents: number;
}

/* ---------------- Pure Date & Formatting Helpers ---------------- */

export function formatUsd(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(Math.round(cents));
  const dollars = Math.floor(abs / 100);
  const rem = String(abs % 100).padStart(2, '0');
  const withCommas = dollars.toLocaleString('en-US');
  return `${sign}$${withCommas}.${rem}`;
}

export function todayIsoDate(): IsoDateString {
  return new Date().toISOString().slice(0, 10);
}

export function addDaysIso(isoDate: string, days: number): IsoDateString {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

function addMonths(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
}

function monthDiff(fromMonth: string, toMonth: string): number {
  const [y1, m1] = fromMonth.split('-').map(Number);
  const [y2, m2] = toMonth.split('-').map(Number);
  return (y2 - y1) * 12 + (m2 - m1);
}

function addMonthsClampedUTC(isoDate: string, deltaMonths: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const monthStart = new Date(Date.UTC(y, m - 1 + deltaMonths, 1));
  const ty = monthStart.getUTCFullYear();
  const tm = monthStart.getUTCMonth();
  const lastDay = new Date(Date.UTC(ty, tm + 1, 0)).getUTCDate();
  return new Date(Date.UTC(ty, tm, Math.min(d, lastDay))).toISOString().slice(0, 10);
}

export function advanceScheduleDate(isoDate: string, frequency: string): string | null {
  if (frequency === 'once') return null;
  if (frequency === 'weekly') return addDaysIso(isoDate, 7);
  if (frequency === 'biweekly') return addDaysIso(isoDate, 14);
  if (frequency === 'semimonthly') {
    const [y, m, d] = isoDate.split('-').map(Number);
    if (d < 15) return new Date(Date.UTC(y, m - 1, 15)).toISOString().slice(0, 10);
    return new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
  }
  if (frequency === 'monthly') return addMonthsClampedUTC(isoDate, 1);
  if (frequency === 'yearly') return addMonthsClampedUTC(isoDate, 12);
  return null;
}

function isBudgetAccount(account: StoreAccount | undefined): boolean {
  if (!account) return false;
  return account.includeInBudget !== false;
}

function isCashAccount(account: StoreAccount | undefined): boolean {
  if (!account) return false;
  return account.type === 'checking' || account.type === 'savings' || account.type === 'cash';
}

export function toPaymentAccountType(account: StoreAccount): PaymentAccountType {
  return account.type === 'credit' ? 'credit_card' : 'cash_checking';
}

/* ---------------- Account & YNAB Envelope Ledger ---------------- */

export interface AccountBalanceSnapshot {
  clearedBalance: number;
  unclearedBalance: number;
  workingBalance: number;
}

export function computeAccountBalances(
  snapshot: BudgetSnapshot,
  asOfDate?: IsoDateString,
): Record<string, AccountBalanceSnapshot> {
  const map: Record<string, AccountBalanceSnapshot> = {};
  for (const acc of snapshot.accounts) {
    map[acc.id] = { clearedBalance: 0, unclearedBalance: 0, workingBalance: 0 };
  }
  for (const tx of snapshot.transactions) {
    if (asOfDate && tx.date > asOfDate) continue;
    const b = map[tx.accountId];
    if (!b) continue;
    b.workingBalance += tx.amount;
    if (tx.cleared === 'cleared' || tx.cleared === 'reconciled') {
      b.clearedBalance += tx.amount;
    } else {
      b.unclearedBalance += tx.amount;
    }
  }
  return map;
}

export interface CategoryMonthLedger {
  carryover: number;
  assigned: number;
  activity: number;
  cashActivity: number;
  creditActivity: number;
  available: number;
  creditCardBalance: number;
}

export interface MonthLedgerResult {
  month: string;
  readyToAssign: number;
  categories: Record<string, CategoryMonthLedger>;
}

export function computeEnvelopeLedger(
  snapshot: BudgetSnapshot,
  upToMonth: string,
): Record<string, MonthLedgerResult> {
  let minMonth = upToMonth;
  let maxMonth = upToMonth;

  for (const tx of snapshot.transactions) {
    const m = tx.date.slice(0, 7);
    if (m < minMonth) minMonth = m;
    if (m > maxMonth) maxMonth = m;
  }
  for (const m of Object.keys(snapshot.assignments)) {
    if (m < minMonth) minMonth = m;
    if (m > maxMonth) maxMonth = m;
  }

  const months: string[] = [];
  let cursor = minMonth;
  let guard = 0;
  while (cursor <= maxMonth && guard < 240) {
    months.push(cursor);
    cursor = addMonths(cursor, 1);
    guard += 1;
  }

  const accountMap = new Map(snapshot.accounts.map((a) => [a.id, a]));
  const incomeGroupIds = new Set(
    snapshot.categoryGroups.filter((g) => g.isIncomeGroup).map((g) => g.id),
  );
  const incomeCatIds = new Set(
    snapshot.categories.filter((c) => incomeGroupIds.has(c.groupId)).map((c) => c.id),
  );

  const txByMonth = new Map<string, StoreTransaction[]>();
  for (const tx of snapshot.transactions) {
    const m = tx.date.slice(0, 7);
    const list = txByMonth.get(m);
    if (list) list.push(tx);
    else txByMonth.set(m, [tx]);
  }

  const results: Record<string, MonthLedgerResult> = {};
  let runningRta = 0;
  let prevCashOverspending = 0;
  const prevAvailableByCat: Record<string, number> = {};
  const runningCardBalance: Record<string, number> = {};

  for (const acc of snapshot.accounts) {
    if (acc.type === 'credit') runningCardBalance[acc.id] = 0;
  }

  for (const month of months) {
    const monthTxs = txByMonth.get(month) ?? [];
    const monthAssignments = snapshot.assignments[month] ?? {};

    let inflowsToRta = 0;
    const cashActivityByCat: Record<string, number> = {};
    const creditActivityByCat: Record<string, number> = {};
    const creditByCatAndCard: Record<string, Record<string, number>> = {};
    const cardPaymentTransfers: Record<string, number> = {};

    for (const tx of monthTxs) {
      const acc = accountMap.get(tx.accountId);
      if (!acc || !isBudgetAccount(acc)) continue;

      if (acc.type === 'credit') {
        runningCardBalance[acc.id] = (runningCardBalance[acc.id] ?? 0) + tx.amount;
      }

      if (tx.transferAccountId) {
        const otherAcc = accountMap.get(tx.transferAccountId);
        if (!isBudgetAccount(otherAcc)) {
          if (isCashAccount(acc)) inflowsToRta += tx.amount;
          continue;
        }
        if (acc.type === 'credit' && isCashAccount(otherAcc)) {
          cardPaymentTransfers[acc.id] = (cardPaymentTransfers[acc.id] ?? 0) + tx.amount;
        }
        continue;
      }

      const lines = tx.splits && tx.splits.length > 0
        ? tx.splits.map((s) => ({ categoryId: s.categoryId, amount: s.amount }))
        : [{ categoryId: tx.categoryId, amount: tx.amount }];

      for (const line of lines) {
        if (line.categoryId === null) {
          if (isCashAccount(acc)) inflowsToRta += line.amount;
        } else if (isCashAccount(acc)) {
          cashActivityByCat[line.categoryId] =
            (cashActivityByCat[line.categoryId] ?? 0) + line.amount;
          if (incomeCatIds.has(line.categoryId)) {
            inflowsToRta += line.amount;
          }
        } else if (acc.type === 'credit') {
          creditActivityByCat[line.categoryId] =
            (creditActivityByCat[line.categoryId] ?? 0) + line.amount;
          if (!creditByCatAndCard[line.categoryId]) {
            creditByCatAndCard[line.categoryId] = {};
          }
          creditByCatAndCard[line.categoryId][acc.id] =
            (creditByCatAndCard[line.categoryId][acc.id] ?? 0) + line.amount;
        }
      }
    }

    const fundedSpendingByCard: Record<string, number> = {};
    const catResults: Record<string, CategoryMonthLedger> = {};
    let totalAssigned = 0;
    let currentMonthCashOverspending = 0;

    for (const cat of snapshot.categories) {
      if (cat.isCreditCardPayment) continue;

      if (incomeCatIds.has(cat.id)) {
        const planned = monthAssignments[cat.id] ?? 0;
        const received = cashActivityByCat[cat.id] ?? 0;
        catResults[cat.id] = {
          carryover: 0,
          assigned: planned,
          activity: received,
          cashActivity: received,
          creditActivity: 0,
          available: received - planned,
          creditCardBalance: 0,
        };
        prevAvailableByCat[cat.id] = 0;
        continue;
      }

      const carryover = Math.max(0, prevAvailableByCat[cat.id] ?? 0);
      const assigned = monthAssignments[cat.id] ?? 0;
      const cashAct = cashActivityByCat[cat.id] ?? 0;
      const creditAct = creditActivityByCat[cat.id] ?? 0;
      const activity = cashAct + creditAct;
      const available = carryover + assigned + activity;

      totalAssigned += assigned;

      const cashAfterCashActivity = carryover + assigned + cashAct;
      if (cashAfterCashActivity < 0) {
        currentMonthCashOverspending += Math.abs(cashAfterCashActivity);
      }

      const cardMap = creditByCatAndCard[cat.id];
      if (cardMap) {
        let totalCardOutflows = 0;
        for (const [cardId, netAmt] of Object.entries(cardMap)) {
          if (netAmt > 0) {
            fundedSpendingByCard[cardId] = (fundedSpendingByCard[cardId] ?? 0) - netAmt;
          } else if (netAmt < 0) {
            totalCardOutflows += Math.abs(netAmt);
          }
        }
        if (totalCardOutflows > 0) {
          const cashAvailableForCredit = Math.max(0, cashAfterCashActivity);
          const totalFunded = Math.min(cashAvailableForCredit, totalCardOutflows);
          let remainingFunded = totalFunded;
          const spendingCards = Object.entries(cardMap).filter(([, amt]) => amt < 0);
          spendingCards.forEach(([cardId, amt], idx) => {
            const share = idx === spendingCards.length - 1
              ? remainingFunded
              : Math.round((Math.abs(amt) / totalCardOutflows) * totalFunded);
            remainingFunded -= share;
            fundedSpendingByCard[cardId] = (fundedSpendingByCard[cardId] ?? 0) + share;
          });
        }
      }

      catResults[cat.id] = {
        carryover,
        assigned,
        activity,
        cashActivity: cashAct,
        creditActivity: creditAct,
        available,
        creditCardBalance: 0,
      };

      prevAvailableByCat[cat.id] = available;
    }

    for (const cat of snapshot.categories) {
      if (!cat.isCreditCardPayment || !cat.linkedAccountId) continue;

      const cardId = cat.linkedAccountId;
      const carryover = prevAvailableByCat[cat.id] ?? 0;
      const assigned = monthAssignments[cat.id] ?? 0;
      const fundedSpending = fundedSpendingByCard[cardId] ?? 0;
      const paymentsToCard = cardPaymentTransfers[cardId] ?? 0;
      const activity = fundedSpending - paymentsToCard;
      const available = carryover + assigned + activity;

      totalAssigned += assigned;

      catResults[cat.id] = {
        carryover,
        assigned,
        activity,
        cashActivity: -paymentsToCard,
        creditActivity: fundedSpending,
        available,
        creditCardBalance: runningCardBalance[cardId] ?? 0,
      };

      prevAvailableByCat[cat.id] = available;
    }

    runningRta = runningRta + inflowsToRta - totalAssigned - prevCashOverspending;
    results[month] = {
      month,
      readyToAssign: runningRta,
      categories: catResults,
    };
    prevCashOverspending = currentMonthCashOverspending;
  }

  return results;
}

/* ---------------- Core MCP Tool Builders ---------------- */

function computeBillStatus(
  dueDate: string,
  amountDueCents: number,
  fundedCents: number,
  asOfDate: string,
): BillStatus {
  if (dueDate < asOfDate && fundedCents < amountDueCents) return 'overdue';
  if (fundedCents >= amountDueCents) return 'funded';
  if (fundedCents > 0) return 'partial';
  return 'unfunded';
}

function buildPayCycleWindow(
  snapshot: BudgetSnapshot,
  asOfDate: IsoDateString,
  safeToSpendCents: number,
): PayCycleWindow {
  const incomingNextDates: Array<{ date: string; amount: number }> = [];
  for (const s of snapshot.scheduledTransactions) {
    if (s.paused || s.amount <= 0 || !s.nextDate) continue;
    let cursor: string | null = s.nextDate;
    let guard = 0;
    while (cursor && cursor < asOfDate && guard < 120) {
      cursor = advanceScheduleDate(cursor, s.frequency);
      guard += 1;
    }
    if (cursor && cursor >= asOfDate) {
      incomingNextDates.push({ date: cursor, amount: s.amount });
    }
  }

  incomingNextDates.sort((a, b) => a.date.localeCompare(b.date));
  const nextPaydayDate = incomingNextDates[0]?.date ?? addDaysIso(asOfDate, 14);
  const projectedPaycheckCents = incomingNextDates
    .filter((d) => d.date === nextPaydayDate)
    .reduce((sum, d) => sum + d.amount, 0);

  return {
    cycleId: `biweekly-${nextPaydayDate}`,
    cadence: 'biweekly',
    startDate: addDaysIso(nextPaydayDate, -14),
    nextPaydayDate,
    projectedPaycheckCents,
    safeToSpendCents,
  };
}

function sumCashOnHandCents(
  snapshot: BudgetSnapshot,
  balances: Record<string, AccountBalanceSnapshot>,
): number {
  const activeCash = snapshot.accounts.filter((a) => !a.closed && isCashAccount(a));
  const budgetedCash = activeCash.filter((a) => isBudgetAccount(a));
  const pool = budgetedCash.length > 0 ? budgetedCash : activeCash;
  return pool.reduce((sum, a) => sum + (balances[a.id]?.workingBalance ?? 0), 0);
}

export function buildAccountList(snapshot: BudgetSnapshot): ListAccountsOutput {
  const balances = computeAccountBalances(snapshot);
  const accounts: AccountSummary[] = [...snapshot.accounts]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((a) => ({
      accountId: a.id,
      name: a.name,
      accountType: toPaymentAccountType(a),
      rawType: a.type,
      balanceCents: balances[a.id]?.workingBalance ?? 0,
      includeInBudget: isBudgetAccount(a),
      closed: Boolean(a.closed),
    }));

  return {
    accounts,
    totalCashOnHandCents: sumCashOnHandCents(snapshot, balances),
  };
}

export function buildEnvelopesAndBills(
  snapshot: BudgetSnapshot,
  input: GetEnvelopesAndBillsInput = {},
): GetEnvelopesAndBillsOutput {
  const asOfDate = input.asOfDate ?? todayIsoDate();
  const horizonDays = Math.min(90, Math.max(1, input.horizonDays ?? 14));
  const includeZero = input.includeZeroBalanceEnvelopes ?? true;
  const activeMonth = asOfDate.slice(0, 7);

  const ledgerByMonth = computeEnvelopeLedger(snapshot, activeMonth);
  const monthLedger = ledgerByMonth[activeMonth] ?? {
    month: activeMonth,
    readyToAssign: 0,
    categories: {},
  };
  const balances = computeAccountBalances(snapshot);
  const totalCashOnHandCents = sumCashOnHandCents(snapshot, balances);

  const groupMap = new Map(snapshot.categoryGroups.map((g) => [g.id, g]));
  const incomeGroupIds = new Set(
    snapshot.categoryGroups.filter((g) => g.isIncomeGroup).map((g) => g.id),
  );

  let envelopes: EnvelopeSummary[] = [];
  for (const cat of snapshot.categories) {
    if (cat.isCreditCardPayment || incomeGroupIds.has(cat.groupId)) continue;
    const calc = monthLedger.categories[cat.id];
    const groupOrder = groupMap.get(cat.groupId)?.sortOrder ?? 99;
    const tierOffset = cat.tier === 'bill' ? 0 : 10000;
    const priorityRank = tierOffset + groupOrder * 100 + cat.sortOrder;

    const carryover = calc?.carryover ?? 0;
    const assigned = calc?.assigned ?? 0;
    const activity = calc?.activity ?? 0;
    const availableCents = calc?.available ?? 0;

    envelopes.push({
      envelopeId: cat.id,
      name: cat.name,
      allocatedCents: Math.max(0, carryover) + assigned,
      spentCents: Math.max(0, -activity),
      availableCents,
      priorityRank,
      rolloverEnabled: true,
    });
  }

  envelopes.sort((a, b) => a.priorityRank - b.priorityRank || a.envelopeId.localeCompare(b.envelopeId));
  if (!includeZero) {
    envelopes = envelopes.filter((e) => e.availableCents !== 0);
  }

  // Pool available envelope cash chronologically across upcoming bills that reference the same envelope.
  const remainingEnvelopeCash = new Map<string, number>();
  for (const env of envelopes) {
    remainingEnvelopeCash.set(env.envelopeId, Math.max(0, env.availableCents));
  }

  const linkedBillPayments = new Map<string, number>();
  for (const tx of snapshot.transactions) {
    if (!tx.linkedBillId || tx.amount >= 0) continue;
    linkedBillPayments.set(
      tx.linkedBillId,
      (linkedBillPayments.get(tx.linkedBillId) ?? 0) + Math.abs(tx.amount),
    );
  }

  const cutoffDate = addDaysIso(asOfDate, horizonDays);
  const rawBills: Array<{
    billId: string;
    scheduleId: string;
    name: string;
    dueDate: string;
    amountDueCents: number;
    linkedEnvelopeId: string | null;
    autoPay: boolean;
  }> = [];

  for (const s of snapshot.scheduledTransactions) {
    if (s.paused || s.amount >= 0 || !s.nextDate) continue;
    let cursor: string | null = s.nextDate;
    let occurrenceIndex = 0;

    while (cursor && cursor <= cutoffDate && occurrenceIndex < 120) {
      const billId = occurrenceIndex === 0 ? s.id : `${s.id}:${cursor}`;
      rawBills.push({
        billId,
        scheduleId: s.id,
        name: s.payee,
        dueDate: cursor,
        amountDueCents: Math.abs(s.amount),
        linkedEnvelopeId: s.categoryId ?? null,
        autoPay: Boolean(s.autoPost),
      });
      cursor = advanceScheduleDate(cursor, s.frequency);
      occurrenceIndex += 1;
    }
  }

  rawBills.sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.billId.localeCompare(b.billId));

  let upcomingBills: UpcomingBillSummary[] = rawBills.map((b) => {
    const directPaid =
      (linkedBillPayments.get(b.billId) ?? 0) +
      (b.billId !== b.scheduleId ? 0 : 0);

    let pooledEnvelopeFunding = 0;
    if (b.linkedEnvelopeId) {
      const pool = remainingEnvelopeCash.get(b.linkedEnvelopeId) ?? 0;
      const neededAfterDirect = Math.max(0, b.amountDueCents - directPaid);
      pooledEnvelopeFunding = Math.min(pool, neededAfterDirect);
      remainingEnvelopeCash.set(b.linkedEnvelopeId, pool - pooledEnvelopeFunding);
    }

    const fundedCents = Math.min(b.amountDueCents, directPaid + pooledEnvelopeFunding);
    const shortfallCents = Math.max(0, b.amountDueCents - fundedCents);

    return {
      billId: b.billId,
      name: b.name,
      dueDate: b.dueDate,
      amountDueCents: b.amountDueCents,
      fundedCents,
      shortfallCents,
      linkedEnvelopeId: b.linkedEnvelopeId,
      autoPay: b.autoPay,
      status: computeBillStatus(b.dueDate, b.amountDueCents, fundedCents, asOfDate),
    };
  });

  if (input.billStatusFilter && input.billStatusFilter.length > 0) {
    const allowed = new Set(input.billStatusFilter);
    upcomingBills = upcomingBills.filter((b) => allowed.has(b.status));
  }

  const ccPaymentCatByCard = new Map<string, string>();
  for (const cat of snapshot.categories) {
    if (cat.isCreditCardPayment && cat.linkedAccountId) {
      ccPaymentCatByCard.set(cat.linkedAccountId, cat.id);
    }
  }

  const creditCards: CreditCardAccountSummary[] = snapshot.accounts
    .filter((a) => !a.closed && a.type === 'credit')
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((card) => {
      const bal = balances[card.id] ?? {
        clearedBalance: 0,
        unclearedBalance: 0,
        workingBalance: 0,
      };
      const statementBalanceCents = Math.max(0, -bal.clearedBalance);
      const pendingChargesCents = Math.max(0, -bal.unclearedBalance);
      const paymentCatId = card.linkedPaymentCategoryId || ccPaymentCatByCard.get(card.id) || null;
      const reservedCashCents = paymentCatId
        ? Math.max(0, monthLedger.categories[paymentCatId]?.available ?? 0)
        : 0;
      const totalOwed = statementBalanceCents + pendingChargesCents;
      const unsweptGapCents = Math.max(0, totalOwed - reservedCashCents);

      const cardDueDates = snapshot.scheduledTransactions
        .filter(
          (s) =>
            !s.paused &&
            s.nextDate &&
            (s.transferAccountId === card.id || (paymentCatId && s.categoryId === paymentCatId)),
        )
        .map((s) => s.nextDate)
        .sort((a, b) => a.localeCompare(b));

      return {
        accountId: card.id,
        name: card.name,
        statementBalanceCents,
        pendingChargesCents,
        reservedCashCents,
        unsweptGapCents,
        nextDueDate: cardDueDates[0] ?? null,
      };
    });

  const payCycle = buildPayCycleWindow(snapshot, asOfDate, monthLedger.readyToAssign);

  return {
    asOfDate,
    horizonDays,
    totalCashOnHandCents,
    envelopes,
    upcomingBills,
    creditCards,
    payCycle,
  };
}

export function mapStoreTransactionToRecord(
  tx: StoreTransaction,
  account: StoreAccount | undefined,
): TransactionRecord {
  const occurredAt =
    tx.occurredAt ||
    `${tx.date}T12:00:00.000Z`;
  const reviewed = tx.reviewed !== null && tx.reviewed !== undefined
    ? Boolean(tx.reviewed)
    : undefined;
  return {
    transactionId: tx.id,
    idempotencyKey: tx.idempotencyKey || `legacy_${tx.id}`,
    occurredAt,
    merchant: tx.payee,
    note: tx.memo || undefined,
    amountCents: tx.amount,
    accountId: tx.accountId,
    accountType: account ? toPaymentAccountType(account) : 'cash_checking',
    envelopeId: tx.categoryId ?? null,
    linkedBillId: tx.linkedBillId ?? null,
    transferAccountId: tx.transferAccountId ?? null,
    cashSweptCents: tx.cashSweptCents ?? 0,
    ...(reviewed !== undefined ? { reviewed } : {}),
  };
}

export function prepareLogTransaction(
  snapshot: BudgetSnapshot,
  input: LogTransactionInput,
  existingTx?: StoreTransaction | null,
): { output: LogTransactionOutput; dbRows: PersistedTransactionRow[] } {
  const accountMap = new Map(snapshot.accounts.map((a) => [a.id, a]));
  const txDate = input.occurredAt.slice(0, 10);

  if (existingTx) {
    const view = buildEnvelopesAndBills(snapshot, { asOfDate: existingTx.date, horizonDays: 30 });
    const record = mapStoreTransactionToRecord(existingTx, accountMap.get(existingTx.accountId));
    const existingCounterparty = existingTx.transferAccountId
      ? accountMap.get(existingTx.transferAccountId)
      : undefined;
    const creditCardId = record.accountType === 'credit_card'
      ? existingTx.accountId
      : existingCounterparty && toPaymentAccountType(existingCounterparty) === 'credit_card'
        ? existingCounterparty.id
        : null;
    return {
      output: {
        status: 'deduplicated',
        transaction: record,
        updatedEnvelope: existingTx.categoryId
          ? view.envelopes.find((e) => e.envelopeId === existingTx.categoryId) ?? null
          : null,
        updatedBill: existingTx.linkedBillId
          ? view.upcomingBills.find((b) => b.billId === existingTx.linkedBillId) ?? null
          : null,
        updatedCreditCard: creditCardId
          ? view.creditCards.find((c) => c.accountId === creditCardId) ?? null
          : null,
        payCycle: view.payCycle,
      },
      dbRows: [],
    };
  }

  const account = accountMap.get(input.accountId);
  if (!account || account.closed) {
    throw new Error(`Active account not found: ${input.accountId}`);
  }

  const transferAccountId = input.transferAccountId ?? null;
  const targetAccount = transferAccountId ? accountMap.get(transferAccountId) : undefined;
  if (transferAccountId) {
    if (!targetAccount || targetAccount.closed) {
      throw new Error(`Active transfer account not found: ${transferAccountId}`);
    }
    if (transferAccountId === account.id) {
      throw new Error('Transfer source and destination accounts must differ.');
    }
  }

  const envelopeId = transferAccountId ? null : (input.envelopeId ?? null);
  if (envelopeId) {
    const catExists = snapshot.categories.some((c) => c.id === envelopeId);
    if (!catExists) {
      throw new Error(`Envelope (category) not found: ${envelopeId}`);
    }
  }

  const linkedBillId = transferAccountId ? null : (input.linkedBillId ?? null);
  if (linkedBillId) {
    const baseBillId = linkedBillId.split(':')[0];
    const billExists = snapshot.scheduledTransactions.some(
      (s) => s.id === linkedBillId || s.id === baseBillId,
    );
    if (!billExists) {
      throw new Error(`Scheduled bill not found: ${linkedBillId}`);
    }
  }

  const direction = input.direction ?? 'outflow';
  const signedAmountCents = direction === 'inflow' ? input.amountCents : -input.amountCents;
  const accountType = toPaymentAccountType(account);

  const preView = buildEnvelopesAndBills(snapshot, { asOfDate: txDate, horizonDays: 30 });
  const preEnv = envelopeId
    ? preView.envelopes.find((e) => e.envelopeId === envelopeId) ?? null
    : null;

  let cashSweptCents = 0;
  if (accountType === 'credit_card' && direction === 'outflow' && preEnv) {
    cashSweptCents = Math.min(input.amountCents, Math.max(0, preEnv.availableCents));
  }

  const txId = `tx_mcp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const mirrorTxId = transferAccountId ? `${txId}_mirror` : null;
  const primaryPayee = input.merchant.trim() || (targetAccount ? `Transfer : ${targetAccount.name}` : 'Transaction');
  const noteText = input.note?.trim() ?? '';

  const newStoreTx: StoreTransaction = {
    id: txId,
    accountId: account.id,
    date: txDate,
    payee: primaryPayee,
    categoryId: envelopeId,
    memo: noteText,
    amount: signedAmountCents,
    cleared: 'uncleared',
    reviewed: false,
    transferAccountId,
    transferTransactionId: mirrorTxId,
    idempotencyKey: input.idempotencyKey,
    occurredAt: input.occurredAt,
    linkedBillId,
    cashSweptCents,
  };

  const addedTransactions: StoreTransaction[] = [newStoreTx];
  const dbRows: PersistedTransactionRow[] = [];

  if (!input.dryRun) {
    dbRows.push({
      id: txId,
      owner_id: snapshot.ownerId,
      account_id: account.id,
      date: txDate,
      payee: newStoreTx.payee,
      category_id: envelopeId,
      memo: noteText,
      amount: signedAmountCents,
      cleared: 'uncleared',
      reviewed: false,
      transfer_account_id: transferAccountId,
      transfer_transaction_id: mirrorTxId,
      splits: null,
      idempotency_key: input.idempotencyKey,
      occurred_at: input.occurredAt,
      linked_bill_id: linkedBillId,
      cash_swept_cents: cashSweptCents,
    });
  }

  if (transferAccountId && targetAccount && mirrorTxId) {
    const mirrorIdempotencyKey = `${input.idempotencyKey}:mirror`;
    const mirrorStoreTx: StoreTransaction = {
      id: mirrorTxId,
      accountId: targetAccount.id,
      date: txDate,
      payee: `Transfer : ${account.name}`,
      categoryId: null,
      memo: noteText,
      amount: -signedAmountCents,
      cleared: 'uncleared',
      reviewed: false,
      transferAccountId: account.id,
      transferTransactionId: txId,
      idempotencyKey: mirrorIdempotencyKey,
      occurredAt: input.occurredAt,
      linkedBillId: null,
      cashSweptCents: 0,
    };
    addedTransactions.push(mirrorStoreTx);

    if (!input.dryRun) {
      dbRows.push({
        id: mirrorTxId,
        owner_id: snapshot.ownerId,
        account_id: targetAccount.id,
        date: txDate,
        payee: mirrorStoreTx.payee,
        category_id: null,
        memo: noteText,
        amount: -signedAmountCents,
        cleared: 'uncleared',
        reviewed: false,
        transfer_account_id: account.id,
        transfer_transaction_id: txId,
        splits: null,
        idempotency_key: mirrorIdempotencyKey,
        occurred_at: input.occurredAt,
        linked_bill_id: null,
        cash_swept_cents: 0,
      });
    }
  }

  const simulatedSnapshot: BudgetSnapshot = {
    ...snapshot,
    transactions: [...snapshot.transactions, ...addedTransactions],
  };

  const postView = buildEnvelopesAndBills(simulatedSnapshot, { asOfDate: txDate, horizonDays: 30 });
  const transactionRecord = mapStoreTransactionToRecord(newStoreTx, account);

  const creditCardId = accountType === 'credit_card'
    ? account.id
    : targetAccount && toPaymentAccountType(targetAccount) === 'credit_card'
      ? targetAccount.id
      : null;

  const output: LogTransactionOutput = {
    status: input.dryRun ? 'dry_run' : 'created',
    transaction: transactionRecord,
    updatedEnvelope: envelopeId
      ? postView.envelopes.find((e) => e.envelopeId === envelopeId) ?? null
      : null,
    updatedBill: linkedBillId
      ? postView.upcomingBills.find((b) => b.billId === linkedBillId) ?? null
      : null,
    updatedCreditCard: creditCardId
      ? postView.creditCards.find((c) => c.accountId === creditCardId) ?? null
      : null,
    payCycle: postView.payCycle,
  };

  return { output, dbRows };
}

function findPaycheckPlanDip(
  plan: PaycheckPlanMonth | undefined,
): { lowestCents: number; lowestDay: number } | null {
  if (!plan || !Array.isArray(plan.items) || plan.items.length === 0) return null;
  const events: Array<{ day: number; signedDollars: number; kind: 'income' | 'expense' }> = [];

  for (const item of plan.items) {
    const dates = [...new Set(item.dates)].sort((a, b) => a - b);
    if (dates.length === 0) continue;
    const perDay = item.monthlyTotal / dates.length;
    dates.forEach((day, idx) => {
      const amt = item.splitMode === 'custom'
        ? Number(item.customAmounts?.[day] ?? 0)
        : idx === dates.length - 1
          ? item.monthlyTotal - Math.round(perDay * 100) / 100 * (dates.length - 1)
          : Math.round(perDay * 100) / 100;
      events.push({
        day,
        kind: item.kind,
        signedDollars: item.kind === 'income' ? amt : -amt,
      });
    });
  }

  events.sort((a, b) => a.day - b.day || (a.kind === b.kind ? 0 : a.kind === 'income' ? -1 : 1));
  let balCents = Math.round((plan.startingBuffer || 0) * 100);
  let lowestCents = balCents;
  let lowestDay = events[0]?.day ?? 1;

  for (const ev of events) {
    balCents += Math.round(ev.signedDollars * 100);
    if (balCents < lowestCents) {
      lowestCents = balCents;
      lowestDay = ev.day;
    }
  }

  return lowestCents < 0 ? { lowestCents, lowestDay } : null;
}

export function buildDailyFinanceBrief(
  snapshot: BudgetSnapshot,
  input: GenerateDailyFinanceBriefInput = {},
): GenerateDailyFinanceBriefOutput {
  const briefDate = input.briefDate ?? todayIsoDate();
  const horizonDays = Math.min(30, Math.max(1, input.horizonDays ?? 7));
  const recentLimit = Math.min(50, Math.max(1, input.recentTransactionLimit ?? 10));
  const includePaycheckPlan = input.includePaycheckPlan ?? true;

  const stateView = buildEnvelopesAndBills(snapshot, {
    asOfDate: briefDate,
    horizonDays,
    includeZeroBalanceEnvelopes: true,
  });

  const priorityBills = stateView.upcomingBills.filter((b) => b.status !== 'funded');
  const tightEnvelopes = stateView.envelopes
    .filter((e) => e.allocatedCents > 0 || e.spentCents > 0 || e.availableCents < 0)
    .sort((a, b) => a.availableCents - b.availableCents || a.priorityRank - b.priorityRank)
    .slice(0, 5);

  const accountMap = new Map(snapshot.accounts.map((a) => [a.id, a]));
  const recentTransactions = [...snapshot.transactions]
    .sort((a, b) => {
      const byDate = b.date.localeCompare(a.date);
      if (byDate !== 0) return byDate;
      return (b.occurredAt || '').localeCompare(a.occurredAt || '') || b.id.localeCompare(a.id);
    })
    .slice(0, recentLimit)
    .map((tx) => mapStoreTransactionToRecord(tx, accountMap.get(tx.accountId)));

  const billsDueInHorizonCents = stateView.upcomingBills.reduce(
    (sum, b) => sum + b.amountDueCents,
    0,
  );
  const totalCreditCardUnsweptGapCents = stateView.creditCards.reduce(
    (sum, c) => sum + c.unsweptGapCents,
    0,
  );

  const actionItems: DailyBriefActionItem[] = [];

  for (const bill of priorityBills) {
    actionItems.push({
      id: `act_bill_${bill.billId}`,
      priority: bill.status === 'overdue' ? 'high' : 'medium',
      title: `Fund ${bill.name} (${formatUsd(bill.shortfallCents)} short)`,
      detail: `Due ${bill.dueDate}: ${formatUsd(bill.fundedCents)} of ${formatUsd(bill.amountDueCents)} funded.`,
      relatedBillId: bill.billId,
      relatedEnvelopeId: bill.linkedEnvelopeId ?? undefined,
    });
  }

  for (const card of stateView.creditCards) {
    if (card.unsweptGapCents > 0) {
      actionItems.push({
        id: `act_cc_${card.accountId}`,
        priority: 'high',
        title: `Sweep cash for ${card.name} (${formatUsd(card.unsweptGapCents)} gap)`,
        detail: `${formatUsd(card.reservedCashCents)} reserved against ${formatUsd(card.statementBalanceCents + card.pendingChargesCents)} owed.`,
        relatedAccountId: card.accountId,
      });
    }
  }

  for (const env of tightEnvelopes) {
    if (env.availableCents < 0) {
      actionItems.push({
        id: `act_env_${env.envelopeId}`,
        priority: 'high',
        title: `Cover overspending in ${env.name} (${formatUsd(env.availableCents)})`,
        detail: `Envelope is over budget by ${formatUsd(Math.abs(env.availableCents))}.`,
        relatedEnvelopeId: env.envelopeId,
      });
    }
  }

  if (includePaycheckPlan) {
    const activeMonth = briefDate.slice(0, 7);
    const dip = findPaycheckPlanDip(snapshot.paycheckPlans?.[activeMonth]);
    if (dip) {
      actionItems.push({
        id: `act_payplan_${activeMonth}`,
        priority: 'high',
        title: `Paycheck plan dips to ${formatUsd(dip.lowestCents)} on day ${dip.lowestDay}`,
        detail: `Adjust scheduled bill dates or increase starting buffer in ${activeMonth} paycheck plan.`,
      });
    }
  }

  const headline = `${formatUsd(stateView.totalCashOnHandCents)} cash on hand · ${formatUsd(stateView.payCycle.safeToSpendCents)} Ready to Assign · Next payday ${stateView.payCycle.nextPaydayDate}`;

  const lines = [
    `# Daily Finance Brief (${briefDate})`,
    `**Cash on Hand:** ${formatUsd(stateView.totalCashOnHandCents)} | **Ready to Assign:** ${formatUsd(stateView.payCycle.safeToSpendCents)}`,
    includePaycheckPlan
      ? `**Next Payday:** ${stateView.payCycle.nextPaydayDate} (${formatUsd(stateView.payCycle.projectedPaycheckCents)} projected)`
      : '',
    '',
    `## Bills Due (${horizonDays}d Window: ${formatUsd(billsDueInHorizonCents)} total)`,
    ...(stateView.upcomingBills.length > 0
      ? stateView.upcomingBills.map(
          (b) =>
            `- **${b.name}** (${b.dueDate}, ${b.status}): ${formatUsd(b.fundedCents)}/${formatUsd(b.amountDueCents)} funded${b.shortfallCents > 0 ? ` — ${formatUsd(b.shortfallCents)} shortfall` : ''}`,
        )
      : ['- No bills due in this window.']),
    '',
    '## Tight Envelopes',
    ...(tightEnvelopes.length > 0
      ? tightEnvelopes.map((e) => `- **${e.name}:** ${formatUsd(e.availableCents)} available`)
      : ['- No active envelopes yet.']),
    '',
    '## Action Items',
    ...(actionItems.length > 0
      ? actionItems.map((a) => `- **[${a.priority.toUpperCase()}]** ${a.title} — ${a.detail}`)
      : ['- Cash, bills, and envelopes are all covered cleanly.']),
  ].filter((l) => l !== undefined);

  return {
    briefDate,
    headline,
    snapshot: {
      cashOnHandCents: stateView.totalCashOnHandCents,
      safeToSpendCents: stateView.payCycle.safeToSpendCents,
      nextPaydayDate: stateView.payCycle.nextPaydayDate,
      projectedPaycheckCents: stateView.payCycle.projectedPaycheckCents,
      billsDueInHorizonCents,
      totalCreditCardUnsweptGapCents,
    },
    priorityBills,
    tightEnvelopes,
    recentTransactions,
    actionItems,
    markdownBrief: lines.join('\n'),
  };
}
