import type {
  Account,
  AccountBalances,
  BudgetState,
  Category,
  CategoryGroup,
  CategoryMonthComputed,
  CategoryTier,
  MonthComputed,
  ScheduledTransaction,
  Transaction,
} from '../types/budget.ts';
import {
  addMonths, getCurrentMonthKey, getMonthFromDate, monthDiff,
} from '../utils/format.ts';
import { isTransactionReviewed } from './transactionMutations.ts';

export function isBudgetAccount(account: Account | undefined): boolean {
  if (!account) return false;
  return account.includeInBudget !== false;
}

export function isCashAccount(account: Account | undefined): boolean {
  if (!account) return false;
  return account.type === 'checking' || account.type === 'savings' || account.type === 'cash';
}

export function computeAccountBalances(state: BudgetState): Record<string, AccountBalances> {
  const map: Record<string, AccountBalances> = {};
  for (const acc of state.accounts) {
    map[acc.id] = {
      accountId: acc.id,
      clearedBalance: 0,
      unclearedBalance: 0,
      workingBalance: 0,
    };
  }

  for (const tx of state.transactions) {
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

export function getBudgetMonthRange(state: BudgetState, targetMonth: string): string[] {
  const currentMonth = getCurrentMonthKey();
  let minMonth = currentMonth;
  let maxMonth = currentMonth;

  if (targetMonth < minMonth) minMonth = targetMonth;
  if (targetMonth > maxMonth) maxMonth = targetMonth;

  for (const tx of state.transactions) {
    const m = getMonthFromDate(tx.date);
    if (m < minMonth) minMonth = m;
    if (m > maxMonth) maxMonth = m;
  }

  for (const m of Object.keys(state.assignments)) {
    if (m < minMonth) minMonth = m;
    if (m > maxMonth) maxMonth = m;
  }

  const months: string[] = [];
  let cursor = minMonth;
  let guard = 0;
  while (cursor <= maxMonth && guard < 240) {
    months.push(cursor);
    cursor = addMonths(cursor, 1);
    guard++;
  }
  return months;
}

/**
 * Deterministic pure-function YNAB zero-based budget calculation engine.
 * Computes every month from the earliest ledger entry through targetMonth,
 * ensuring exact rollovers, Ready to Assign, automatic credit card payment
 * tracking, and category target underfunded amounts.
 */
export function computeAllMonths(state: BudgetState, upToMonth: string): Record<string, MonthComputed> {
  const months = getBudgetMonthRange(state, upToMonth);
  const accountMap = new Map<string, Account>();
  for (const acc of state.accounts) {
    accountMap.set(acc.id, acc);
  }

  const ccPaymentCatByAccount = new Map<string, Category>();
  const incomeGroupIds = new Set(
    state.categoryGroups.filter((g) => g.isIncomeGroup).map((g) => g.id),
  );
  const incomeCatIds = new Set<string>();
  for (const cat of state.categories) {
    if (cat.isCreditCardPayment && cat.linkedAccountId) {
      ccPaymentCatByAccount.set(cat.linkedAccountId, cat);
    }
    if (incomeGroupIds.has(cat.groupId)) {
      incomeCatIds.add(cat.id);
    }
  }

  // Group transactions by month for O(N) processing
  const txByMonth = new Map<string, typeof state.transactions>();
  for (const tx of state.transactions) {
    const m = getMonthFromDate(tx.date);
    const list = txByMonth.get(m);
    if (list) list.push(tx);
    else txByMonth.set(m, [tx]);
  }

  const results: Record<string, MonthComputed> = {};
  let runningRta = 0;
  let prevCashOverspending = 0;
  const prevAvailableByCat: Record<string, number> = {};
  const runningCardBalance: Record<string, number> = {};

  for (const acc of state.accounts) {
    if (acc.type === 'credit') {
      runningCardBalance[acc.id] = 0;
    }
  }

  for (const month of months) {
    const monthTxs = txByMonth.get(month) ?? [];
    const monthAssignments = state.assignments[month] ?? {};

    let inflowsToRta = 0;
    const cashActivityByCat: Record<string, number> = {};
    const creditActivityByCat: Record<string, number> = {};
    // catId -> cardAccountId -> net credit amount (typically negative for spending)
    const creditByCatAndCard: Record<string, Record<string, number>> = {};
    // cardAccountId -> payment transfers received from cash accounts (positive on card = reduces payment envelope)
    const cardPaymentTransfers: Record<string, number> = {};

    for (const tx of monthTxs) {
      const acc = accountMap.get(tx.accountId);
      if (!acc || !isBudgetAccount(acc)) continue;

      if (acc.type === 'credit') {
        runningCardBalance[acc.id] = (runningCardBalance[acc.id] ?? 0) + tx.amount;
      }

      // Handle Transfers
      if (tx.transferAccountId) {
        const otherAcc = accountMap.get(tx.transferAccountId);
        // Transfer between an off-budget (tracking) account and an on-budget cash account
        // enters or leaves the budget's cash pool (Ready to Assign)
        if (!isBudgetAccount(otherAcc)) {
          if (isCashAccount(acc)) {
            inflowsToRta += tx.amount;
          }
          continue;
        }
        // Transfer from Cash -> Credit Card: the credit card side has positive amount (payment)
        // or Credit Card -> Cash (cash advance): credit card side has negative amount
        if (acc.type === 'credit' && isCashAccount(otherAcc)) {
          cardPaymentTransfers[acc.id] = (cardPaymentTransfers[acc.id] ?? 0) + tx.amount;
        }
        continue;
      }

      // Handle Split Transactions or Standard Transactions
      const lines = tx.splits && tx.splits.length > 0
        ? tx.splits.map((s) => ({ categoryId: s.categoryId, amount: s.amount }))
        : [{ categoryId: tx.categoryId, amount: tx.amount }];

      for (const line of lines) {
        if (line.categoryId === null) {
          // Inflow (or adjustment) directly to Ready to Assign
          if (isCashAccount(acc)) {
            inflowsToRta += line.amount;
          }
        } else if (isCashAccount(acc)) {
          cashActivityByCat[line.categoryId] = (cashActivityByCat[line.categoryId] ?? 0) + line.amount;
          if (incomeCatIds.has(line.categoryId)) {
            inflowsToRta += line.amount;
          }
        } else if (acc.type === 'credit') {
          creditActivityByCat[line.categoryId] = (creditActivityByCat[line.categoryId] ?? 0) + line.amount;
          if (!creditByCatAndCard[line.categoryId]) {
            creditByCatAndCard[line.categoryId] = {};
          }
          creditByCatAndCard[line.categoryId][acc.id] = (creditByCatAndCard[line.categoryId][acc.id] ?? 0) + line.amount;
        }
      }
    }

    // Track funded credit card spending moved automatically to each card's payment envelope
    const fundedSpendingByCard: Record<string, number> = {};
    const catResults: Record<string, CategoryMonthComputed> = {};

    let totalAssigned = 0;
    let totalActivity = 0;
    let totalAvailable = 0;
    let totalUnderfunded = 0;
    let totalOverspentCash = 0;
    let totalOverspentCredit = 0;
    let currentMonthCashOverspending = 0;

    // Pass 1: Compute all regular (non-CC-payment) categories
    for (const cat of state.categories) {
      if (cat.isCreditCardPayment) continue;

      if (incomeCatIds.has(cat.id)) {
        const planned = monthAssignments[cat.id] ?? 0;
        const received = cashActivityByCat[cat.id] ?? 0;
        catResults[cat.id] = {
          categoryId: cat.id,
          month,
          carryover: 0,
          assigned: planned,
          activity: received,
          cashActivity: received,
          creditActivity: 0,
          available: received - planned,
          cashOverspending: 0,
          creditOverspending: 0,
          overspendingType: 'none',
          targetUnderfunded: 0,
          targetProgress: planned > 0 ? Math.min(1, Math.max(0, received / planned)) : 1,
          targetStatus: 'none',
          targetMonthlyNeeded: 0,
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
      totalActivity += activity;

      // Determine cash vs credit overspending and funded credit card movement
      const cashAfterCashActivity = carryover + assigned + cashAct;
      let cashOverspending = 0;
      let creditOverspending = 0;

      if (cashAfterCashActivity < 0) {
        cashOverspending = cashAfterCashActivity;
        currentMonthCashOverspending += Math.abs(cashOverspending);
      }

      const cardMap = creditByCatAndCard[cat.id];
      if (cardMap) {
        // Positive credit activity (e.g. refund to credit card) moves money back from card payment envelope
        // Negative credit activity (spending on credit card) moves funded cash into card payment envelope
        let totalCardOutflows = 0;
        for (const [cardId, netAmt] of Object.entries(cardMap)) {
          if (netAmt > 0) {
            // Refund on credit card reduces the card's payment envelope
            fundedSpendingByCard[cardId] = (fundedSpendingByCard[cardId] ?? 0) - netAmt;
          } else if (netAmt < 0) {
            totalCardOutflows += Math.abs(netAmt);
          }
        }

        if (totalCardOutflows > 0) {
          const cashAvailableForCredit = Math.max(0, cashAfterCashActivity);
          const totalFunded = Math.min(cashAvailableForCredit, totalCardOutflows);
          const unfunded = totalCardOutflows - totalFunded;
          if (unfunded > 0) {
            creditOverspending = -unfunded;
          }

          // Distribute funded spending across cards used in this category
          let remainingFunded = totalFunded;
          const spendingCards = Object.entries(cardMap).filter(([, amt]) => amt < 0);
          spendingCards.forEach(([cardId, amt], idx) => {
            const absAmt = Math.abs(amt);
            const share = idx === spendingCards.length - 1
              ? remainingFunded
              : Math.round((absAmt / totalCardOutflows) * totalFunded);
            remainingFunded -= share;
            fundedSpendingByCard[cardId] = (fundedSpendingByCard[cardId] ?? 0) + share;
          });
        }
      }

      let overspendingType: 'none' | 'cash' | 'credit' = 'none';
      if (cashOverspending < 0) overspendingType = 'cash';
      else if (creditOverspending < 0) overspendingType = 'credit';

      if (cashOverspending < 0) totalOverspentCash += Math.abs(cashOverspending);
      if (creditOverspending < 0) totalOverspentCredit += Math.abs(creditOverspending);

      // Compute Target Underfunded & Progress
      const targetCalc = computeCategoryTarget(cat, month, carryover, assigned, available, overspendingType);
      totalUnderfunded += targetCalc.underfunded;
      if (available > 0) totalAvailable += available;

      catResults[cat.id] = {
        categoryId: cat.id,
        month,
        carryover,
        assigned,
        activity,
        cashActivity: cashAct,
        creditActivity: creditAct,
        available,
        cashOverspending,
        creditOverspending,
        overspendingType,
        targetUnderfunded: targetCalc.underfunded,
        targetProgress: targetCalc.progress,
        targetStatus: targetCalc.status,
        targetMonthlyNeeded: targetCalc.monthlyNeeded,
      };

      prevAvailableByCat[cat.id] = available;
    }

    // Pass 2: Compute Credit Card Payment categories
    for (const cat of state.categories) {
      if (!cat.isCreditCardPayment || !cat.linkedAccountId) continue;

      const cardId = cat.linkedAccountId;
      const carryover = prevAvailableByCat[cat.id] ?? 0;
      const assigned = monthAssignments[cat.id] ?? 0;
      const fundedSpending = fundedSpendingByCard[cardId] ?? 0;
      const paymentsToCard = cardPaymentTransfers[cardId] ?? 0; // positive when paying card
      const activity = fundedSpending - paymentsToCard;
      const available = carryover + assigned + activity;

      totalAssigned += assigned;
      totalActivity += activity;
      if (available > 0) totalAvailable += available;

      const cardBal = runningCardBalance[cardId] ?? 0;
      const overspendingType: 'none' | 'cash' | 'credit' = available < 0 ? 'cash' : 'none';
      if (available < 0) {
        totalOverspentCash += Math.abs(available);
      }

      catResults[cat.id] = {
        categoryId: cat.id,
        month,
        carryover,
        assigned,
        activity,
        cashActivity: -paymentsToCard,
        creditActivity: fundedSpending,
        available,
        cashOverspending: available < 0 ? available : 0,
        creditOverspending: 0,
        overspendingType,
        targetUnderfunded: 0,
        targetProgress: cardBal < 0 ? Math.min(1, Math.max(0, available / Math.abs(cardBal))) : 1,
        targetStatus: available < 0 ? 'overspent' : 'funded',
        targetMonthlyNeeded: 0,
        creditCardBalance: cardBal,
        creditCardFundedSpending: fundedSpending,
        creditCardPayments: paymentsToCard,
      };

      prevAvailableByCat[cat.id] = available;
    }

    // Update Ready to Assign
    runningRta = runningRta + inflowsToRta - totalAssigned - prevCashOverspending;

    results[month] = {
      month,
      inflowsToRta,
      totalAssigned,
      prevCashOverspending,
      readyToAssign: runningRta,
      assignedInFuture: 0,
      futureOverassigned: 0,
      totalActivity,
      totalAvailable,
      totalUnderfunded,
      totalOverspentCash,
      totalOverspentCredit,
      categories: catResults,
    };

    prevCashOverspending = currentMonthCashOverspending;
  }

  let futureAssignedSum = 0;
  let minFutureRta = Number.POSITIVE_INFINITY;
  for (let i = months.length - 1; i >= 0; i--) {
    const m = months[i];
    const entry = results[m];
    entry.assignedInFuture = futureAssignedSum;
    entry.futureOverassigned = entry.readyToAssign >= 0 && minFutureRta < 0
      ? Math.min(futureAssignedSum, Math.abs(minFutureRta))
      : 0;
    futureAssignedSum += entry.totalAssigned;
    minFutureRta = Math.min(minFutureRta, entry.readyToAssign);
  }

  return results;
}

function computeCategoryTarget(
  cat: Category,
  month: string,
  carryover: number,
  assigned: number,
  available: number,
  overspendingType: 'none' | 'cash' | 'credit',
): {
    underfunded: number;
    progress: number;
    status: 'none' | 'funded' | 'underfunded' | 'overspent';
    monthlyNeeded: number;
  } {
  if (!cat.target || cat.target.amount <= 0) {
    return {
      underfunded: 0,
      progress: 0,
      status: overspendingType !== 'none' ? 'overspent' : 'none',
      monthlyNeeded: 0,
    };
  }

  const { target } = cat;
  let monthlyNeeded = target.amount;
  let underfunded = 0;
  let progress = 0;

  if (target.type === 'monthly_spending') {
    monthlyNeeded = Math.max(0, target.amount - carryover);
    underfunded = Math.max(0, monthlyNeeded - assigned);
    progress = Math.min(1, Math.max(0, (carryover + assigned) / target.amount));
  } else if (target.type === 'monthly_savings') {
    monthlyNeeded = target.amount;
    underfunded = Math.max(0, target.amount - assigned);
    progress = Math.min(1, Math.max(0, assigned / target.amount));
  } else if (target.type === 'balance_by_date') {
    const targetM = target.targetMonth || addMonths(month, 6);
    const monthsLeft = Math.max(1, monthDiff(month, targetM) + 1);
    const remainingNeeded = Math.max(0, target.amount - carryover);
    monthlyNeeded = Math.ceil(remainingNeeded / monthsLeft);
    underfunded = Math.max(0, monthlyNeeded - assigned);
    progress = Math.min(1, Math.max(0, Math.max(0, available) / target.amount));
  }

  let status: 'none' | 'funded' | 'underfunded' | 'overspent' = 'funded';
  if (overspendingType !== 'none') {
    status = 'overspent';
  } else if (underfunded > 0) {
    status = 'underfunded';
  }

  return {
    underfunded, progress, status, monthlyNeeded,
  };
}

/**
 * Helper to compute Net Worth, Spending Breakdown, and Income vs Expense for Reports
 */
export interface MonthlyNetWorthPoint {
  month: string;
  assets: number;
  debts: number; // positive magnitude
  netWorth: number;
}

export function computeNetWorthHistory(
  state: BudgetState,
  months: string[],
  selectedAccountIds?: Set<string>,
): MonthlyNetWorthPoint[] {
  const accountMap = new Map(state.accounts.map((a) => [a.id, a]));
  const filteredAccounts = state.accounts.filter(
    (a) => !selectedAccountIds || selectedAccountIds.size === 0 || selectedAccountIds.has(a.id),
  );
  const includedIds = new Set(filteredAccounts.map((a) => a.id));

  // Sort transactions by date
  const sortedTxs = [...state.transactions]
    .filter((tx) => includedIds.has(tx.accountId))
    .sort((a, b) => a.date.localeCompare(b.date));

  const balances: Record<string, number> = {};
  for (const acc of filteredAccounts) balances[acc.id] = 0;

  let txIdx = 0;
  const points: MonthlyNetWorthPoint[] = [];

  for (const month of months) {
    while (txIdx < sortedTxs.length && getMonthFromDate(sortedTxs[txIdx].date) <= month) {
      const tx = sortedTxs[txIdx];
      balances[tx.accountId] = (balances[tx.accountId] ?? 0) + tx.amount;
      txIdx++;
    }

    let assets = 0;
    let debts = 0;
    for (const [accId, bal] of Object.entries(balances)) {
      const acc = accountMap.get(accId);
      if (!acc) continue;
      if (acc.type === 'credit') {
        if (bal < 0) debts += Math.abs(bal);
        else assets += bal;
      } else if (bal >= 0) assets += bal;
      else debts += Math.abs(bal);
    }

    points.push({
      month,
      assets,
      debts,
      netWorth: assets - debts,
    });
  }

  return points;
}

export interface SpendingCategorySummary {
  categoryId: string;
  categoryName: string;
  groupName: string;
  amount: number; // positive cents spent
  percentage: number;
  color: string;
}

const REPORT_COLORS = [
  '#007AFF', // Apple Blue
  '#30D158', // Apple Green
  '#FF9F0A', // Apple Orange
  '#AF52DE', // Apple Purple
  '#FF375F', // Apple Pink
  '#5AC8FA', // Apple Teal
  '#FF6961', // Coral
  '#64D2FF', // Sky
  '#FFD60A', // Yellow
  '#BF5AF2', // Violet
];

export function computeSpendingBreakdown(
  state: BudgetState,
  months: Set<string>,
  selectedAccountIds?: Set<string>,
): { total: number; items: SpendingCategorySummary[] } {
  const catMap = new Map(state.categories.map((c) => [c.id, c]));
  const groupMap = new Map(state.categoryGroups.map((g) => [g.id, g]));
  const totalsByCat: Record<string, number> = {};

  for (const tx of state.transactions) {
    if (tx.transferAccountId) continue;
    if (!months.has(getMonthFromDate(tx.date))) continue;
    if (selectedAccountIds && selectedAccountIds.size > 0 && !selectedAccountIds.has(tx.accountId)) {
      continue;
    }

    const lines = tx.splits && tx.splits.length > 0
      ? tx.splits.map((s) => ({ categoryId: s.categoryId, amount: s.amount }))
      : [{ categoryId: tx.categoryId, amount: tx.amount }];

    for (const line of lines) {
      if (!line.categoryId) continue;
      const cat = catMap.get(line.categoryId);
      if (!cat || cat.isCreditCardPayment) continue;
      totalsByCat[line.categoryId] = (totalsByCat[line.categoryId] ?? 0) + line.amount;
    }
  }

  const rawItems = Object.entries(totalsByCat)
    .filter(([, amt]) => amt < 0) // net outflows
    .map(([catId, amt]) => {
      const cat = catMap.get(catId)!;
      const group = groupMap.get(cat.groupId);
      return {
        categoryId: catId,
        categoryName: cat.name,
        groupName: group?.name ?? 'Other',
        amount: Math.abs(amt),
      };
    })
    .sort((a, b) => b.amount - a.amount);

  const total = rawItems.reduce((sum, i) => sum + i.amount, 0);
  const items: SpendingCategorySummary[] = rawItems.map((item, idx) => ({
    ...item,
    percentage: total > 0 ? (item.amount / total) * 100 : 0,
    color: REPORT_COLORS[idx % REPORT_COLORS.length],
  }));

  return { total, items };
}

export interface MonthlyIncomeExpensePoint {
  month: string;
  income: number;
  expense: number;
  net: number;
}

export interface CreditCardHealth {
  totalOwed: number;
  coveredByCash: number;
  uncoveredDebt: number;
  status: 'paid_in_full' | 'cash_backed' | 'carrying_debt';
}

export function computeCreditCardHealth(
  cardBalanceCents: number,
  paymentEnvelopeAvailableCents: number,
): CreditCardHealth {
  const totalOwed = Math.max(0, -cardBalanceCents);
  const coveredByCash = Math.min(totalOwed, Math.max(0, paymentEnvelopeAvailableCents));
  const uncoveredDebt = Math.max(0, totalOwed - coveredByCash);

  let status: CreditCardHealth['status'] = 'carrying_debt';
  if (totalOwed === 0) status = 'paid_in_full';
  else if (uncoveredDebt === 0) status = 'cash_backed';

  return {
    totalOwed,
    coveredByCash,
    uncoveredDebt,
    status,
  };
}

export function estimateDebtPayoffMonths(
  balanceCents: number,
  monthlyPaymentCents: number,
  apr = 0,
): number | null {
  if (balanceCents <= 0) return 0;
  if (monthlyPaymentCents <= 0) return null;

  let remaining = Math.round(balanceCents);
  const monthlyRate = Math.max(0, apr) / 100 / 12;
  let months = 0;

  while (remaining > 0 && months < 600) {
    const interest = monthlyRate > 0 ? Math.round(remaining * monthlyRate) : 0;
    if (interest >= monthlyPaymentCents) return null;
    remaining = Math.max(0, remaining + interest - monthlyPaymentCents);
    months += 1;
  }

  return remaining === 0 ? months : null;
}

export function inferCategoryTier(cat: Category, group?: CategoryGroup): CategoryTier {
  if (cat.tier) return cat.tier;
  if (cat.target?.type === 'monthly_savings' || cat.target?.type === 'balance_by_date') {
    return 'goal';
  }
  const combined = `${group?.name ?? ''} ${cat.name}`;
  if (/saving|goal|emergency|debt|fund|trip|upgrade/i.test(combined)) {
    return 'goal';
  }
  if (
    cat.dueDay !== undefined
    || /bill|fixed|housing|rent|mortgage|utilit|internet|phone|mobile|insur|subscrip|giving|church|loan|payment/i.test(combined)
  ) {
    return 'bill';
  }
  return 'flex';
}

export function computeIncomeVsExpense(
  state: BudgetState,
  months: string[],
  selectedAccountIds?: Set<string>,
): MonthlyIncomeExpensePoint[] {
  const accountMap = new Map(state.accounts.map((a) => [a.id, a]));
  const incomeGroupIds = new Set(
    state.categoryGroups.filter((g) => g.isIncomeGroup).map((g) => g.id),
  );
  const incomeCatIds = new Set(
    state.categories.filter((c) => incomeGroupIds.has(c.groupId)).map((c) => c.id),
  );

  const map: Record<string, { income: number; expense: number }> = {};
  for (const m of months) map[m] = { income: 0, expense: 0 };

  for (const tx of state.transactions) {
    if (tx.transferAccountId) continue;
    const m = getMonthFromDate(tx.date);
    if (!map[m]) continue;
    if (selectedAccountIds && selectedAccountIds.size > 0 && !selectedAccountIds.has(tx.accountId)) {
      continue;
    }
    const acc = accountMap.get(tx.accountId);
    if (!acc) continue;

    const lines = tx.splits && tx.splits.length > 0
      ? tx.splits.map((s) => ({ categoryId: s.categoryId, amount: s.amount }))
      : [{ categoryId: tx.categoryId, amount: tx.amount }];

    for (const line of lines) {
      const isIncomeLine = line.categoryId === null || incomeCatIds.has(line.categoryId);
      if (isIncomeLine && isCashAccount(acc)) {
        if (line.amount > 0) map[m].income += line.amount;
        else map[m].expense += Math.abs(line.amount);
      } else if (line.categoryId !== null) {
        if (line.amount < 0) map[m].expense += Math.abs(line.amount);
        else map[m].expense = Math.max(0, map[m].expense - line.amount);
      }
    }
  }

  return months.map((m) => ({
    month: m,
    income: map[m].income,
    expense: map[m].expense,
    net: map[m].income - map[m].expense,
  }));
}

export interface FinancialVitals {
  totalLiquidCash: number;
  avgMonthlyIncome: number;
  avgMonthlyTotalSpend: number;
  avgMonthlyEssentialSpend: number;
  monthlyNet: number;
  runwayDays: number;
  totalSpendRunwayDays: number;
  totalCardOwed: number;
  totalCardCovered: number;
  totalCardFloat: number;
  cardCount: number;
}

export interface WhatIfScenario {
  monthlyIncomeDeltaCents: number;
  monthlyExpenseDeltaCents: number;
  oneTimeCashDeltaCents: number;
}

export interface WhatIfResult {
  projectedLiquidCash: number;
  projectedMonthlyNet: number;
  annualImpactCents: number;
  projectedRunwayDays: number;
  runwayDeltaDays: number;
}

export function computeFinancialVitals(
  state: BudgetState,
  currentMonthData: MonthComputed,
  currentMonthKey: string,
): FinancialVitals {
  const balances = computeAccountBalances(state);
  const nonCreditActive = state.accounts.filter((a) => !a.closed && a.type !== 'credit');
  const budgetCashAccounts = nonCreditActive.filter((a) => a.includeInBudget !== false);
  const cashPoolAccounts = budgetCashAccounts.length > 0 ? budgetCashAccounts : nonCreditActive;

  const totalLiquidCash = Math.max(
    0,
    cashPoolAccounts.reduce((sum, acc) => sum + (balances[acc.id]?.workingBalance ?? 0), 0),
  );

  const recentMonths = [
    addMonths(currentMonthKey, -2),
    addMonths(currentMonthKey, -1),
    currentMonthKey,
  ];
  const incExpPoints = computeIncomeVsExpense(state, recentMonths);
  const activeIncExp = incExpPoints.filter((p) => p.income > 0 || p.expense > 0);
  const divisor = activeIncExp.length > 0 ? activeIncExp.length : 1;

  const avgMonthlyIncome = Math.round(
    activeIncExp.reduce((s, p) => s + p.income, 0) / divisor,
  );
  const avgMonthlyTotalSpend = Math.round(
    activeIncExp.reduce((s, p) => s + p.expense, 0) / divisor,
  );

  // Essential monthly spend = bills + groceries/fuel/health/medical across active recent months
  const activeMonthSet = new Set(activeIncExp.map((p) => p.month));
  const groupMap = new Map(state.categoryGroups.map((g) => [g.id, g]));
  const catMap = new Map(state.categories.map((c) => [c.id, c]));
  let essentialTotalCents = 0;

  for (const tx of state.transactions) {
    if (tx.transferAccountId) continue;
    const m = getMonthFromDate(tx.date);
    if (!activeMonthSet.has(m)) continue;

    const lines = tx.splits && tx.splits.length > 0
      ? tx.splits.map((s) => ({ categoryId: s.categoryId, amount: s.amount }))
      : [{ categoryId: tx.categoryId, amount: tx.amount }];

    for (const line of lines) {
      if (!line.categoryId || line.amount >= 0) continue;
      const cat = catMap.get(line.categoryId);
      if (!cat || cat.isCreditCardPayment) continue;
      const grp = groupMap.get(cat.groupId);
      const tier = inferCategoryTier(cat, grp);
      const isEssentialFlex = /grocer|food|fuel|gas|transit|health|medical|child|daycare|pharma/i.test(
        `${grp?.name ?? ''} ${cat.name}`,
      );
      if (tier === 'bill' || isEssentialFlex) {
        essentialTotalCents += Math.abs(line.amount);
      }
    }
  }

  const avgEssentialComputed = Math.round(essentialTotalCents / divisor);
  const avgMonthlyEssentialSpend = avgEssentialComputed > 0
    ? avgEssentialComputed
    : avgMonthlyTotalSpend;

  const runwayDays = avgMonthlyEssentialSpend > 0
    ? Math.round((totalLiquidCash / avgMonthlyEssentialSpend) * 30)
    : 0;
  const totalSpendRunwayDays = avgMonthlyTotalSpend > 0
    ? Math.round((totalLiquidCash / avgMonthlyTotalSpend) * 30)
    : 0;

  const activeCards = state.accounts.filter((a) => !a.closed && a.type === 'credit');
  let totalCardOwed = 0;
  let totalCardCovered = 0;
  let totalCardFloat = 0;

  for (const card of activeCards) {
    const cardBal = balances[card.id]?.workingBalance ?? 0;
    const envelopeAvail = card.linkedPaymentCategoryId
      ? (currentMonthData.categories[card.linkedPaymentCategoryId]?.available ?? 0)
      : 0;
    const health = computeCreditCardHealth(cardBal, envelopeAvail);
    totalCardOwed += health.totalOwed;
    totalCardCovered += health.coveredByCash;
    totalCardFloat += health.uncoveredDebt;
  }

  return {
    totalLiquidCash,
    avgMonthlyIncome,
    avgMonthlyTotalSpend,
    avgMonthlyEssentialSpend,
    monthlyNet: avgMonthlyIncome - avgMonthlyTotalSpend,
    runwayDays,
    totalSpendRunwayDays,
    totalCardOwed,
    totalCardCovered,
    totalCardFloat,
    cardCount: activeCards.length,
  };
}

export function simulateWhatIf(
  vitals: FinancialVitals,
  scenario: WhatIfScenario,
): WhatIfResult {
  const projectedLiquidCash = Math.max(0, vitals.totalLiquidCash + scenario.oneTimeCashDeltaCents);
  const projectedMonthlyNet = vitals.monthlyNet
    + scenario.monthlyIncomeDeltaCents
    - scenario.monthlyExpenseDeltaCents;
  const annualImpactCents = (
    scenario.monthlyIncomeDeltaCents - scenario.monthlyExpenseDeltaCents
  ) * 12 + scenario.oneTimeCashDeltaCents;

  const rawEssential = vitals.avgMonthlyEssentialSpend + scenario.monthlyExpenseDeltaCents;
  const projectedRunwayDays = rawEssential > 0
    ? Math.round((projectedLiquidCash / rawEssential) * 30)
    : 0;

  return {
    projectedLiquidCash,
    projectedMonthlyNet,
    annualImpactCents,
    projectedRunwayDays,
    runwayDeltaDays: projectedRunwayDays - vitals.runwayDays,
  };
}

/** Integer basis points: 10000 = 100.00%. Returns 0 when denominator is 0. */
export function computeBps(numerator: number, denominator: number): number {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator === 0) {
    return 0;
  }
  return Math.round((numerator * 10000) / denominator);
}

/**
 * Largest-remainder (Hamilton) basis-point distribution.
 * Guarantees sum(result) === totalTargetBps whenever sum(amounts) > 0,
 * and all 0s when sum(amounts) <= 0.
 * Ties in remainder are broken deterministically by lowest array index.
 */
export function distributeShareBps(
  amounts: readonly number[],
  totalTargetBps = 10000,
): number[] {
  const safe = amounts.map((n) => (Number.isFinite(n) && n > 0 ? Math.round(n) : 0));
  const total = safe.reduce((acc, n) => acc + n, 0);
  if (total <= 0) return safe.map(() => 0);

  const shares = safe.map((n) => Math.floor((n * totalTargetBps) / total));
  const remainders = safe.map((n, index) => ({
    index,
    rem: (n * totalTargetBps) % total,
  }));

  const deficit = totalTargetBps - shares.reduce((acc, s) => acc + s, 0);
  remainders.sort((a, b) => b.rem - a.rem || a.index - b.index);
  for (let i = 0; i < deficit; i += 1) {
    shares[remainders[i].index] += 1;
  }
  return shares;
}

function isTransactionUncategorized(tx: Transaction, validCategoryIds: Set<string>): boolean {
  if (tx.transferAccountId) return false;
  if (tx.splits && tx.splits.length > 0) {
    return tx.splits.some((s) => s.amount <= 0 && (!s.categoryId || !validCategoryIds.has(s.categoryId)));
  }
  if (tx.amount <= 0) {
    return !tx.categoryId || !validCategoryIds.has(tx.categoryId);
  }
  return tx.categoryId !== null && !validCategoryIds.has(tx.categoryId);
}

export interface WorkspaceAccountSummary {
  budgetTotalCents: number;
  trackingTotalCents: number;
  netAccountsCents: number;
  allAccountsClearedCents: number;
  allAccountsUnclearedCents: number;
  allAccountsWorkingCents: number;
  unreviewedCount: number;
  uncategorizedCount: number;
  byAccountId: Record<string, AccountBalances>;
}

/**
 * Pure summary of active budget/tracking account balances and triage queue counts.
 */
export function computeWorkspaceAccountSummary(
  state: BudgetState,
  accountBalances?: Record<string, AccountBalances>,
): WorkspaceAccountSummary {
  const balances = accountBalances ?? computeAccountBalances(state);
  const byAccountId: Record<string, AccountBalances> = {};
  let budgetTotalCents = 0;
  let trackingTotalCents = 0;
  let allAccountsClearedCents = 0;
  let allAccountsUnclearedCents = 0;
  let allAccountsWorkingCents = 0;

  for (const acc of state.accounts) {
    const bal = balances[acc.id] ?? {
      accountId: acc.id,
      clearedBalance: 0,
      unclearedBalance: 0,
      workingBalance: 0,
    };
    byAccountId[acc.id] = bal;
    if (acc.closed) continue;
    if (isBudgetAccount(acc)) {
      budgetTotalCents += bal.workingBalance;
    } else {
      trackingTotalCents += bal.workingBalance;
    }
    allAccountsClearedCents += bal.clearedBalance;
    allAccountsUnclearedCents += bal.unclearedBalance;
    allAccountsWorkingCents += bal.workingBalance;
  }

  for (const [accId, bal] of Object.entries(balances)) {
    if (!byAccountId[accId]) {
      byAccountId[accId] = bal;
    }
  }

  const validCategoryIds = new Set(state.categories.map((c) => c.id));
  let unreviewedCount = 0;
  let uncategorizedCount = 0;
  for (const tx of state.transactions) {
    if (!isTransactionReviewed(tx)) unreviewedCount += 1;
    if (isTransactionUncategorized(tx, validCategoryIds)) uncategorizedCount += 1;
  }

  return {
    budgetTotalCents,
    trackingTotalCents,
    netAccountsCents: budgetTotalCents + trackingTotalCents,
    allAccountsClearedCents,
    allAccountsUnclearedCents,
    allAccountsWorkingCents,
    unreviewedCount,
    uncategorizedCount,
    byAccountId,
  };
}

export interface BudgetViewGroupMetrics {
  assignedCents: number;
  activityCents: number;
  availableCents: number;
}

export interface BudgetViewCategoryRowMetrics {
  schedShortfallCents: number;
  neededCents: number;
  poolCents: number;
  spentOutCents: number;
  barFillBps: number;
}

export interface BudgetViewMetrics {
  totalOverspentCents: number;
  fundedTargetsCount: number;
  targetsTotalCount: number;
  targetsPctBps: number;
  totalSpentCents: number;
  envelopeLeftCents: number;
  spentRibbonBps: number;
  envRibbonBps: number;
  rtaRibbonBps: number;
  groupTotals: Record<string, BudgetViewGroupMetrics>;
  categoryRows: Record<string, BudgetViewCategoryRowMetrics>;
}

/**
 * Pure pre-computed metrics for BudgetView (ribbons, group totals, category progress bars & shortfalls).
 */
export function computeBudgetViewMetrics(
  state: BudgetState,
  monthData: MonthComputed,
  selectedMonth: string,
): BudgetViewMetrics {
  const catMap = new Map(state.categories.map((c) => [c.id, c]));
  const totalOverspentCents = monthData.totalOverspentCash + monthData.totalOverspentCredit;

  const regularCatsWithTargets = state.categories.filter((c) => !c.isCreditCardPayment && Boolean(c.target));
  const targetsTotalCount = regularCatsWithTargets.length;
  const fundedTargetsCount = regularCatsWithTargets.filter(
    (c) => (monthData.categories[c.id]?.targetUnderfunded ?? 0) === 0,
  ).length;
  const targetsPctBps = targetsTotalCount > 0
    ? computeBps(fundedTargetsCount, targetsTotalCount)
    : 10000;

  let totalSpentCents = 0;
  let envelopeLeftCents = 0;
  for (const comp of Object.values(monthData.categories)) {
    const cat = catMap.get(comp.categoryId);
    if (!cat || cat.isCreditCardPayment) continue;
    if (comp.activity < 0) totalSpentCents += Math.abs(comp.activity);
    if (comp.available > 0) envelopeLeftCents += comp.available;
  }

  const rtaPositiveCents = Math.max(0, monthData.readyToAssign);
  const [spentRibbonBps, envRibbonBps, rtaRibbonBps] = distributeShareBps(
    [totalSpentCents, envelopeLeftCents, rtaPositiveCents],
    10000,
  );

  const scheduledBillByCatId = new Map<string, ScheduledTransaction>();
  for (const sc of state.scheduledTransactions ?? []) {
    if (sc.paused || sc.amount >= 0 || !sc.categoryId) continue;
    const existing = scheduledBillByCatId.get(sc.categoryId);
    if (!existing || sc.nextDate < existing.nextDate) {
      scheduledBillByCatId.set(sc.categoryId, sc);
    }
  }

  const groupTotals: Record<string, BudgetViewGroupMetrics> = {};
  for (const grp of state.categoryGroups) {
    groupTotals[grp.id] = {
      assignedCents: 0,
      activityCents: 0,
      availableCents: 0,
    };
  }

  const categoryRows: Record<string, BudgetViewCategoryRowMetrics> = {};
  for (const cat of state.categories) {
    const comp = monthData.categories[cat.id];
    const assigned = comp?.assigned ?? 0;
    const activity = comp?.activity ?? 0;
    const available = comp?.available ?? 0;
    const carryover = comp?.carryover ?? 0;
    const targetUnderfunded = comp?.targetUnderfunded ?? 0;

    const grpTotal = groupTotals[cat.groupId];
    if (grpTotal) {
      grpTotal.assignedCents += assigned;
      grpTotal.activityCents += activity;
      grpTotal.availableCents += available;
    }

    const linkedSched = scheduledBillByCatId.get(cat.id);
    const schedInViewedMonth = Boolean(
      linkedSched && linkedSched.nextDate.slice(0, 7) <= selectedMonth,
    );
    const schedAmount = linkedSched ? Math.abs(linkedSched.amount) : 0;
    const schedShortfallCents = schedInViewedMonth
      ? Math.max(0, schedAmount - Math.max(0, available))
      : 0;
    const neededCents = Math.max(targetUnderfunded, schedShortfallCents);

    const poolCents = Math.max(0, carryover + assigned);
    const spentOutCents = Math.max(0, -activity);
    let barFillBps = 0;
    if (poolCents > 0) {
      barFillBps = Math.min(10000, Math.max(0, computeBps(spentOutCents, poolCents)));
    } else if (spentOutCents > 0) {
      barFillBps = 10000;
    }

    categoryRows[cat.id] = {
      schedShortfallCents,
      neededCents,
      poolCents,
      spentOutCents,
      barFillBps,
    };
  }

  return {
    totalOverspentCents,
    fundedTargetsCount,
    targetsTotalCount,
    targetsPctBps,
    totalSpentCents,
    envelopeLeftCents,
    spentRibbonBps,
    envRibbonBps,
    rtaRibbonBps,
    groupTotals,
    categoryRows,
  };
}

export interface BudgetInspectorMetrics {
  prevAssignedCents: number;
  prevSpentCents: number;
  groupAvailableCents: Record<string, number>;
}

/**
 * Pure prior-month comparison and group available totals for BudgetInspector.
 */
export function computeBudgetInspectorMetrics(
  state: BudgetState,
  allMonths: Record<string, MonthComputed>,
  selectedMonth: string,
  selectedCategoryId: string | null,
): BudgetInspectorMetrics {
  const prevMonthKey = addMonths(selectedMonth, -1);
  const prevMonthData = allMonths[prevMonthKey];
  const currentMonthData = allMonths[selectedMonth];
  const catMap = new Map(state.categories.map((c) => [c.id, c]));
  const selectedCat = selectedCategoryId ? catMap.get(selectedCategoryId) ?? null : null;

  let prevAssignedCents = 0;
  let prevSpentCents = 0;
  if (selectedCat) {
    prevAssignedCents = state.assignments[prevMonthKey]?.[selectedCat.id] ?? 0;
    prevSpentCents = Math.max(0, -(prevMonthData?.categories[selectedCat.id]?.activity ?? 0));
  } else {
    for (const v of Object.values(state.assignments[prevMonthKey] ?? {})) {
      prevAssignedCents += v;
    }
    for (const comp of Object.values(prevMonthData?.categories ?? {})) {
      const catObj = catMap.get(comp.categoryId);
      if (catObj && !catObj.isCreditCardPayment) {
        prevSpentCents += Math.max(0, -comp.activity);
      }
    }
  }

  const groupAvailableCents: Record<string, number> = {};
  for (const grp of state.categoryGroups) {
    groupAvailableCents[grp.id] = 0;
  }
  for (const cat of state.categories) {
    if (groupAvailableCents[cat.groupId] === undefined) {
      groupAvailableCents[cat.groupId] = 0;
    }
    groupAvailableCents[cat.groupId] += currentMonthData?.categories[cat.id]?.available ?? 0;
  }

  return {
    prevAssignedCents,
    prevSpentCents,
    groupAvailableCents,
  };
}

/**
 * Pure reconciliation delta check in integer cents.
 */
export function computeReconcileDifference(
  bankBalanceCents: number | null,
  clearedBalanceCents: number,
): { diffCents: number; isMatched: boolean } {
  if (bankBalanceCents === null || !Number.isFinite(bankBalanceCents)) {
    return { diffCents: 0, isMatched: false };
  }
  const diffCents = Math.round(bankBalanceCents) - Math.round(clearedBalanceCents);
  return {
    diffCents,
    isMatched: diffCents === 0,
  };
}

export interface ReportsDonutItem {
  categoryId: string;
  categoryName: string;
  groupName: string;
  amount: number;
  shareBps: number;
  color: string;
}

export interface ReportsSummary {
  totalSpendingCents: number;
  spendingItems: Array<SpendingCategorySummary & { shareBps: number }>;
  donutItems: ReportsDonutItem[];
  netWorthPoints: MonthlyNetWorthPoint[];
  latestNetWorthCents: number;
  latestAssetsCents: number;
  latestDebtsCents: number;
  netWorthDeltaCents: number;
  incomeExpensePoints: MonthlyIncomeExpensePoint[];
  totalIncomeCents: number;
  totalExpenseCents: number;
  netCashFlowCents: number;
  savingsRateBps: number;
}

/**
 * Pure pre-aggregated Reports summary (spending donut with top-6 + reconciled Other,
 * net worth delta, and income vs expense totals with basis-point savings rate).
 */
export function computeReportsSummary(
  state: BudgetState,
  months: readonly string[],
  accountIds?: Set<string>,
): ReportsSummary {
  const monthList = [...months];
  const monthSet = new Set(monthList);
  const spendingRaw = computeSpendingBreakdown(state, monthSet, accountIds);
  const itemShares = distributeShareBps(
    spendingRaw.items.map((item) => item.amount),
    10000,
  );
  const spendingItems = spendingRaw.items.map((item, idx) => ({
    ...item,
    shareBps: itemShares[idx] ?? 0,
  }));

  let donutItems: ReportsDonutItem[];
  if (spendingItems.length <= 6) {
    donutItems = spendingItems.map((item) => ({
      categoryId: item.categoryId,
      categoryName: item.categoryName,
      groupName: item.groupName,
      amount: item.amount,
      shareBps: item.shareBps,
      color: item.color,
    }));
  } else {
    const top6 = spendingItems.slice(0, 6);
    const rest = spendingItems.slice(6);
    const otherAmount = rest.reduce((s, item) => s + item.amount, 0);
    const donutShares = distributeShareBps(
      [...top6.map((item) => item.amount), otherAmount],
      10000,
    );
    donutItems = [
      ...top6.map((item, idx) => ({
        categoryId: item.categoryId,
        categoryName: item.categoryName,
        groupName: item.groupName,
        amount: item.amount,
        shareBps: donutShares[idx] ?? 0,
        color: item.color,
      })),
      {
        categoryId: '__other__',
        categoryName: `Other (${rest.length})`,
        groupName: '',
        amount: otherAmount,
        shareBps: donutShares[6] ?? 0,
        color: '#8E8E93',
      },
    ];
  }

  const netWorthPoints = computeNetWorthHistory(state, monthList, accountIds);
  const latestNw = netWorthPoints.length > 0 ? netWorthPoints[netWorthPoints.length - 1] : null;
  const firstNw = netWorthPoints.length > 0 ? netWorthPoints[0] : null;

  const incomeExpensePoints = computeIncomeVsExpense(state, monthList, accountIds);
  const totalIncomeCents = incomeExpensePoints.reduce((s, p) => s + p.income, 0);
  const totalExpenseCents = incomeExpensePoints.reduce((s, p) => s + p.expense, 0);
  const netCashFlowCents = totalIncomeCents - totalExpenseCents;
  const savingsRateBps = totalIncomeCents > 0
    ? computeBps(netCashFlowCents, totalIncomeCents)
    : 0;

  return {
    totalSpendingCents: spendingRaw.total,
    spendingItems,
    donutItems,
    netWorthPoints,
    latestNetWorthCents: latestNw?.netWorth ?? 0,
    latestAssetsCents: latestNw?.assets ?? 0,
    latestDebtsCents: latestNw?.debts ?? 0,
    netWorthDeltaCents: latestNw && firstNw ? latestNw.netWorth - firstNw.netWorth : 0,
    incomeExpensePoints,
    totalIncomeCents,
    totalExpenseCents,
    netCashFlowCents,
    savingsRateBps,
  };
}
