import type {
  Account,
  ClearedStatus,
  Transaction,
  TransactionSplit,
} from '../types/budget.ts';
import { generateId } from '../utils/format.ts';

export interface SaveTransactionInput {
  accountId: string;
  date: string;
  payee: string;
  categoryId: string | null;
  memo: string;
  amount: number;
  cleared: ClearedStatus;
  reviewed?: boolean;
  transferAccountId?: string;
  splits?: TransactionSplit[];
}

type McpTransactionMetadata = Pick<
Transaction,
'idempotencyKey' | 'occurredAt' | 'linkedBillId' | 'cashSweptCents'
>;

function pickMcpMetadata(tx: Transaction | undefined): McpTransactionMetadata {
  if (!tx) return {};
  return {
    ...(tx.idempotencyKey !== undefined ? { idempotencyKey: tx.idempotencyKey } : {}),
    ...(tx.occurredAt !== undefined ? { occurredAt: tx.occurredAt } : {}),
    ...(tx.linkedBillId !== undefined ? { linkedBillId: tx.linkedBillId } : {}),
    ...(tx.cashSweptCents !== undefined ? { cashSweptCents: tx.cashSweptCents } : {}),
  };
}

/**
 * Resolve whether a transaction has been reviewed by the household.
 * Legacy rows with `reviewed === undefined` infer reviewed when `cleared !== 'uncleared'`.
 */
export function isTransactionReviewed(
  tx: Pick<Transaction, 'reviewed' | 'cleared'>,
): boolean {
  if (tx.reviewed !== undefined) return tx.reviewed;
  return tx.cleared !== 'uncleared';
}

/**
 * Pure split-sum remainder check in integer cents.
 */
export function computeTransactionSplitRemainder(
  parentAmountCents: number,
  splitAmountsCents: readonly number[],
): {
    splitsSumCents: number;
    remainingSplitCents: number;
    isBalanced: boolean;
  } {
  const parentAbs = Math.abs(Math.round(parentAmountCents));
  const splitsSumCents = splitAmountsCents.reduce((sum, amt) => sum + Math.round(amt), 0);
  const remainingSplitCents = parentAbs - splitsSumCents;
  return {
    splitsSumCents,
    remainingSplitCents,
    isBalanced: remainingSplitCents === 0,
  };
}

/**
 * Pure transaction upsert/edit helper used by BudgetContext.
 * Preserves MCP-originated metadata (idempotencyKey, occurredAt, linkedBillId, cashSweptCents)
 * and `reviewed` triage state when editing existing transactions from the web UI.
 */
export function applySaveTransaction(
  prevTransactions: Transaction[],
  accounts: Account[],
  input: SaveTransactionInput,
  existingId?: string,
  createId: (prefix: string) => string = generateId,
): Transaction[] {
  let nextTxs = [...prevTransactions];
  const oldTx = existingId ? nextTxs.find((t) => t.id === existingId) : undefined;
  const oldPair = oldTx?.transferTransactionId
    ? nextTxs.find((t) => t.id === oldTx.transferTransactionId)
    : undefined;

  if (existingId) {
    if (oldTx?.transferTransactionId) {
      nextTxs = nextTxs.filter((t) => t.id !== oldTx.transferTransactionId);
    }
    nextTxs = nextTxs.filter((t) => t.id !== existingId);
  }

  const id = existingId ?? createId('tx');
  const primaryMeta = pickMcpMetadata(oldTx);
  const resolvedReviewed = input.reviewed ?? oldTx?.reviewed ?? true;

  if (input.transferAccountId && input.transferAccountId !== input.accountId) {
    const fromAcc = accounts.find((a) => a.id === input.accountId);
    const toAcc = accounts.find((a) => a.id === input.transferAccountId);
    const pairId = createId('tx');
    const pairMeta = pickMcpMetadata(oldPair);
    const pairedReviewed = input.reviewed ?? oldPair?.reviewed ?? resolvedReviewed;

    const primaryTx: Transaction = {
      id,
      accountId: input.accountId,
      date: input.date,
      payee: `Transfer : ${toAcc?.name ?? 'Account'}`,
      categoryId: null,
      memo: input.memo,
      amount: input.amount,
      cleared: input.cleared,
      reviewed: resolvedReviewed,
      transferAccountId: input.transferAccountId,
      transferTransactionId: pairId,
      ...primaryMeta,
    };

    const pairedTx: Transaction = {
      id: pairId,
      accountId: input.transferAccountId,
      date: input.date,
      payee: `Transfer : ${fromAcc?.name ?? 'Account'}`,
      categoryId: null,
      memo: input.memo,
      amount: -input.amount,
      cleared: input.cleared === 'reconciled' ? 'cleared' : input.cleared,
      reviewed: pairedReviewed,
      transferAccountId: input.accountId,
      transferTransactionId: id,
      ...pairMeta,
    };

    nextTxs.push(primaryTx, pairedTx);
  } else {
    const hasSplits = input.splits && input.splits.length > 0;
    const tx: Transaction = {
      id,
      accountId: input.accountId,
      date: input.date,
      payee: input.payee.trim() || 'Untitled Transaction',
      categoryId: hasSplits ? null : input.categoryId,
      memo: input.memo,
      amount: input.amount,
      cleared: input.cleared,
      reviewed: resolvedReviewed,
      ...(hasSplits ? { splits: input.splits } : {}),
      ...primaryMeta,
    };
    nextTxs.push(tx);
  }

  return nextTxs;
}

/**
 * Pure triage helper to mark target transactions (and paired transfer legs) reviewed/unreviewed
 * while preserving all MCP metadata and ledger attributes.
 */
export function applySetTransactionsReviewed(
  prevTransactions: Transaction[],
  txIds: readonly string[],
  reviewed: boolean,
): Transaction[] {
  if (txIds.length === 0) return prevTransactions;
  const targetSet = new Set(txIds);
  for (const tx of prevTransactions) {
    if (targetSet.has(tx.id) && tx.transferTransactionId) {
      targetSet.add(tx.transferTransactionId);
    }
  }
  return prevTransactions.map((tx) => (
    targetSet.has(tx.id) ? { ...tx, reviewed } : tx
  ));
}

/**
 * Pure triage helper for quick single/bulk recategorization.
 * Skips transfer transactions, marks recategorized entries `reviewed: true`,
 * and preserves all MCP metadata.
 */
export function applyQuickRecategorizeTransactions(
  prevTransactions: Transaction[],
  txIds: readonly string[],
  categoryId: string | null,
): Transaction[] {
  if (txIds.length === 0) return prevTransactions;
  const targetSet = new Set(txIds);
  return prevTransactions.map((tx) => {
    if (!targetSet.has(tx.id)) return tx;
    if (tx.transferAccountId) return tx;
    return {
      ...tx,
      categoryId,
      splits: undefined,
      reviewed: true,
    };
  });
}

/**
 * Pure split-save helper routing through `applySaveTransaction` after verifying
 * that split amounts sum strictly to the parent transaction's integer cents.
 */
export function applySaveTransactionSplits(
  prevTransactions: Transaction[],
  accounts: Account[],
  txId: string,
  splits: TransactionSplit[],
): Transaction[] {
  const existing = prevTransactions.find((t) => t.id === txId);
  if (!existing || existing.transferAccountId) return prevTransactions;
  if (splits.length === 0) return prevTransactions;

  const sumSplits = splits.reduce((sum, s) => sum + Math.round(s.amount), 0);
  if (sumSplits !== existing.amount) {
    return prevTransactions;
  }

  return applySaveTransaction(
    prevTransactions,
    accounts,
    {
      accountId: existing.accountId,
      date: existing.date,
      payee: existing.payee,
      categoryId: null,
      memo: existing.memo,
      amount: existing.amount,
      cleared: existing.cleared,
      reviewed: true,
      splits,
    },
    txId,
  );
}
