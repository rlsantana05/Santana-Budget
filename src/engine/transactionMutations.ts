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
 * Pure transaction upsert/edit helper used by BudgetContext.
 * Preserves MCP-originated metadata (idempotencyKey, occurredAt, linkedBillId, cashSweptCents)
 * when editing existing transactions from the web UI.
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

  if (input.transferAccountId && input.transferAccountId !== input.accountId) {
    const fromAcc = accounts.find((a) => a.id === input.accountId);
    const toAcc = accounts.find((a) => a.id === input.transferAccountId);
    const pairId = createId('tx');
    const pairMeta = pickMcpMetadata(oldPair);

    const primaryTx: Transaction = {
      id,
      accountId: input.accountId,
      date: input.date,
      payee: `Transfer : ${toAcc?.name ?? 'Account'}`,
      categoryId: null,
      memo: input.memo,
      amount: input.amount,
      cleared: input.cleared,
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
      ...(hasSplits ? { splits: input.splits } : {}),
      ...primaryMeta,
    };
    nextTxs.push(tx);
  }

  return nextTxs;
}
