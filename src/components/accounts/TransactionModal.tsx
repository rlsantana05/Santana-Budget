import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight, GitBranch, Plus, Receipt, Trash2, X,
} from 'lucide-react';
import { useBudget } from '../../store/BudgetContext';
import type { ClearedStatus, TransactionSplit } from '../../types/budget';
import {
  evaluateCurrencyExpression,
  formatCents,
  formatCentsPlain,
  generateId,
  getTodayISO,
} from '../../utils/format';

type TxMode = 'standard' | 'transfer' | 'split';

interface SplitDraft {
  id: string;
  categoryId: string; // '__rta__' or actual categoryId
  memo: string;
  amountStr: string;
}

export const TransactionModal: React.FC = () => {
  const {
    state,
    isAddTxOpen,
    editingTx,
    defaultTxAccountId,
    closeTxModal,
    saveTransaction,
    deleteTransaction,
  } = useBudget();

  if (!isAddTxOpen) return null;

  return (
    <TransactionModalInner
      key={editingTx?.id ?? `new_${defaultTxAccountId ?? 'any'}`}
      editingTx={editingTx}
      defaultTxAccountId={defaultTxAccountId}
      accounts={state.accounts}
      categoryGroups={state.categoryGroups}
      categories={state.categories}
      transactions={state.transactions}
      onClose={closeTxModal}
      onSave={saveTransaction}
      onDelete={deleteTransaction}
    />
  );
};

interface InnerProps {
  editingTx: ReturnType<typeof useBudget>['editingTx'];
  defaultTxAccountId: string | null;
  accounts: ReturnType<typeof useBudget>['state']['accounts'];
  categoryGroups: ReturnType<typeof useBudget>['state']['categoryGroups'];
  categories: ReturnType<typeof useBudget>['state']['categories'];
  transactions: ReturnType<typeof useBudget>['state']['transactions'];
  onClose: () => void;
  onSave: ReturnType<typeof useBudget>['saveTransaction'];
  onDelete: ReturnType<typeof useBudget>['deleteTransaction'];
}

const TransactionModalInner: React.FC<InnerProps> = ({
  editingTx,
  defaultTxAccountId,
  accounts,
  categoryGroups,
  categories,
  transactions,
  onClose,
  onSave,
  onDelete,
}) => {
  let initialMode: TxMode = 'standard';
  if (editingTx?.transferAccountId) {
    initialMode = 'transfer';
  } else if (editingTx?.splits && editingTx.splits.length > 0) {
    initialMode = 'split';
  }

  let initialDirection: 'outflow' | 'inflow' = 'outflow';
  if (editingTx && editingTx.amount >= 0) {
    initialDirection = 'inflow';
  }

  const incomeGroupIds = useMemo(
    () => new Set(categoryGroups.filter((g) => g.isIncomeGroup).map((g) => g.id)),
    [categoryGroups],
  );
  const firstExpenseCatId = useMemo(
    () => categories.find((c) => !c.isCreditCardPayment && !incomeGroupIds.has(c.groupId))?.id
      ?? '__rta__',
    [categories, incomeGroupIds],
  );

  let initialCategoryId = firstExpenseCatId;
  if (editingTx) {
    initialCategoryId = editingTx.categoryId === null ? '__rta__' : editingTx.categoryId;
  }

  const [mode, setMode] = useState<TxMode>(initialMode);
  const [accountId, setAccountId] = useState<string>(
    editingTx?.accountId ?? defaultTxAccountId ?? accounts[0]?.id ?? '',
  );
  const [transferToAccountId, setTransferToAccountId] = useState<string>(
    editingTx?.transferAccountId
      ?? accounts.find((a) => a.id !== (editingTx?.accountId ?? defaultTxAccountId ?? accounts[0]?.id))?.id
      ?? '',
  );
  const [date, setDate] = useState<string>(editingTx?.date ?? getTodayISO());
  const [direction, setDirection] = useState<'outflow' | 'inflow'>(initialDirection);
  const [amountStr, setAmountStr] = useState<string>(
    editingTx ? formatCentsPlain(Math.abs(editingTx.amount)) : '',
  );
  const [payee, setPayee] = useState<string>(editingTx?.payee ?? '');
  const [categoryId, setCategoryId] = useState<string>(initialCategoryId);
  const [memo, setMemo] = useState<string>(editingTx?.memo ?? '');
  const [cleared, setCleared] = useState<ClearedStatus>(editingTx?.cleared ?? 'uncleared');
  const [error, setError] = useState<string>('');

  const regularCategories = useMemo(
    () => categories.filter((c) => !c.isCreditCardPayment),
    [categories],
  );

  const [splits, setSplits] = useState<SplitDraft[]>(() => {
    if (editingTx?.splits && editingTx.splits.length > 0) {
      return editingTx.splits.map((s) => ({
        id: s.id,
        categoryId: s.categoryId === null ? '__rta__' : s.categoryId,
        memo: s.memo,
        amountStr: formatCentsPlain(Math.abs(s.amount)),
      }));
    }
    const expenseCats = regularCategories.filter((c) => !incomeGroupIds.has(c.groupId));
    const defaultCat1 = expenseCats[0]?.id ?? regularCategories[0]?.id ?? '__rta__';
    const defaultCat2 = expenseCats[1]?.id ?? defaultCat1;
    return [
      {
        id: generateId('sp'), categoryId: defaultCat1, memo: '', amountStr: '',
      },
      {
        id: generateId('sp'), categoryId: defaultCat2, memo: '', amountStr: '',
      },
    ];
  });

  // Autocomplete payees from existing ledger
  const payeeSuggestions = useMemo(() => {
    const set = new Set<string>();
    for (const tx of transactions) {
      if (!tx.transferAccountId && tx.payee && tx.payee !== 'Starting Balance') {
        set.add(tx.payee);
      }
    }
    return Array.from(set).sort();
  }, [transactions]);

  const sortedGroups = useMemo(
    () => [...categoryGroups]
      .filter((g) => !g.isCreditCardGroup)
      .sort((a, b) => a.sortOrder - b.sortOrder),
    [categoryGroups],
  );

  const parentAbsCents = evaluateCurrencyExpression(amountStr) ?? 0;
  const splitsSumCents = splits.reduce((sum, s) => sum + Math.max(0, evaluateCurrencyExpression(s.amountStr) ?? 0), 0);
  const remainingSplitCents = parentAbsCents - splitsSumCents;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!accountId) {
      setError('Select an account.');
      return;
    }

    const absCents = evaluateCurrencyExpression(amountStr);
    if (absCents === null || absCents <= 0) {
      setError('Enter a valid amount greater than $0.00.');
      return;
    }

    const signedAmount = direction === 'outflow' ? -absCents : absCents;

    if (mode === 'transfer') {
      if (!transferToAccountId || transferToAccountId === accountId) {
        setError('Choose a different destination account for the transfer.');
        return;
      }
      onSave(
        {
          accountId,
          date,
          payee: '',
          categoryId: null,
          memo,
          amount: -absCents, // Transfer always leaves From Account and arrives in To Account
          cleared,
          transferAccountId: transferToAccountId,
        },
        editingTx?.id,
      );
      onClose();
      return;
    }

    if (!payee.trim()) {
      setError('Enter a payee name.');
      return;
    }

    if (mode === 'split') {
      if (splits.length < 2) {
        setError('A split transaction needs at least two category lines.');
        return;
      }
      if (remainingSplitCents !== 0) {
        setError(`Splits must sum to ${formatCents(absCents)} (${formatCents(Math.abs(remainingSplitCents))} ${remainingSplitCents > 0 ? 'remaining' : 'over'}).`);
        return;
      }
      const parsedSplits: TransactionSplit[] = splits.map((s) => {
        const lineAbs = evaluateCurrencyExpression(s.amountStr) ?? 0;
        return {
          id: s.id,
          categoryId: s.categoryId === '__rta__' ? null : s.categoryId,
          memo: s.memo.trim(),
          amount: direction === 'outflow' ? -lineAbs : lineAbs,
        };
      });

      onSave(
        {
          accountId,
          date,
          payee: payee.trim(),
          categoryId: null,
          memo: memo.trim(),
          amount: signedAmount,
          cleared,
          splits: parsedSplits,
        },
        editingTx?.id,
      );
      onClose();
      return;
    }

    // Standard
    onSave(
      {
        accountId,
        date,
        payee: payee.trim(),
        categoryId: categoryId === '__rta__' ? null : categoryId,
        memo: memo.trim(),
        amount: signedAmount,
        cleared,
      },
      editingTx?.id,
    );
    onClose();
  };

  const renderCategoryOptions = () => (
    <>
      <option value="__rta__">Income: Cash to Plan</option>
      {sortedGroups.map((grp) => {
        const cats = regularCategories
          .filter((c) => c.groupId === grp.id)
          .sort((a, b) => a.sortOrder - b.sortOrder);
        if (cats.length === 0) return null;
        return (
          <optgroup key={grp.id} label={grp.name}>
            {cats.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </optgroup>
        );
      })}
    </>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <button
        type="button"
        aria-label="Close transaction dialog"
        className="fixed inset-0 bg-black/30 dark:bg-black/60 backdrop-blur-md cursor-default"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={editingTx ? 'Edit Transaction' : 'New Transaction'}
        className="relative z-10 w-full max-w-lg max-h-[88dvh] flex flex-col overflow-hidden rounded-t-[26px] sm:rounded-[22px] bg-[var(--surface)] border-t sm:border border-[var(--border)] animate-sheet"
        style={{ boxShadow: 'var(--shadow-sheet)' }}
      >
        <div className="px-5 sm:px-6 pt-3 sm:pt-5 pb-3 shrink-0">
          <div className="sm:hidden w-9 h-1 rounded-full bg-[var(--border-strong)] mx-auto mb-3.5" />
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display font-semibold text-[17px] text-[var(--text-primary)]">
              {editingTx ? 'Edit Transaction' : 'New Transaction'}
            </h2>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-full text-[var(--text-secondary)] hover:bg-[var(--control-bg)] apple-transition"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Mode Segmented Control */}
          <div className="grid grid-cols-3 p-[3px] rounded-[11px] bg-[var(--control-bg)]">
            {[
              { id: 'standard' as TxMode, label: 'Standard', icon: <Receipt className="w-3.5 h-3.5" /> },
              { id: 'transfer' as TxMode, label: 'Transfer', icon: <ArrowLeftRight className="w-3.5 h-3.5" /> },
              { id: 'split' as TxMode, label: 'Split', icon: <GitBranch className="w-3.5 h-3.5" /> },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setMode(tab.id);
                  setError('');
                }}
                className={`flex items-center justify-center gap-1.5 py-1.5 rounded-[8.5px] text-[12.5px] font-medium apple-transition ${
                  mode === tab.id
                    ? 'apple-pill-active text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col">
          <div className="flex-1 overflow-y-auto px-5 sm:px-6 pb-4 space-y-3.5">
            {/* Account(s) & Date */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="tx-account"
                  className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
                >
                  {mode === 'transfer' ? 'From Account' : 'Account'}
                </label>
                <select
                  id="tx-account"
                  value={accountId}
                  onChange={(e) => setAccountId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[var(--canvas)] border border-[var(--border-strong)] text-[13px] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/40"
                >
                  {accounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name}
                    </option>
                  ))}
                </select>
              </div>

              {mode === 'transfer' ? (
                <div>
                  <label
                    htmlFor="tx-transfer-to"
                    className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
                  >
                    To Account
                  </label>
                  <select
                    id="tx-transfer-to"
                    value={transferToAccountId}
                    onChange={(e) => setTransferToAccountId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[var(--canvas)] border border-[var(--border-strong)] text-[13px] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/40"
                  >
                    {accounts
                      .filter((a) => a.id !== accountId)
                      .map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.name}
                        </option>
                      ))}
                  </select>
                </div>
              ) : (
                <div>
                  <label
                    htmlFor="tx-date"
                    className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
                  >
                    Date
                  </label>
                  <input
                    id="tx-date"
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[var(--canvas)] border border-[var(--border-strong)] text-[13px] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/40"
                  />
                </div>
              )}
            </div>

            {mode === 'transfer' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="tx-transfer-date"
                  className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
                >
                  Date
                </label>
                <input
                  id="tx-transfer-date"
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[var(--canvas)] border border-[var(--border-strong)] text-[13px] text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label
                  htmlFor="tx-transfer-amount"
                  className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
                >
                  Transfer Amount
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-secondary)] font-mono-num">
                    $
                  </span>
                  <input
                    id="tx-transfer-amount"
                    type="text"
                    placeholder="0.00"
                    value={amountStr}
                    onChange={(e) => setAmountStr(e.target.value)}
                    className="w-full pl-7 pr-3 py-2 rounded-lg bg-[var(--canvas)] border border-[var(--border-strong)] font-mono-num text-[13.5px] text-[var(--text-primary)]"
                  />
                </div>
              </div>
            </div>
            )}

            {/* Amount & Outflow/Inflow for Standard and Split */}
            {mode !== 'transfer' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <div className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
                  Type
                </div>
                <div className="grid grid-cols-2 p-[3px] rounded-[11px] bg-[var(--control-bg)]">
                  <button
                    type="button"
                    onClick={() => {
                      setDirection('outflow');
                      const selectedCatObj = categories.find((c) => c.id === categoryId);
                      if (
                        mode === 'standard'
                        && (categoryId === '__rta__'
                          || (selectedCatObj && incomeGroupIds.has(selectedCatObj.groupId)))
                      ) {
                        setCategoryId(firstExpenseCatId);
                      }
                    }}
                    className={`py-1.5 rounded-[8.5px] text-[12.5px] font-medium apple-transition ${
                      direction === 'outflow'
                        ? 'apple-pill-active text-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    Expense (−)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDirection('inflow');
                      if (mode === 'standard') setCategoryId('__rta__');
                    }}
                    className={`py-1.5 rounded-[8.5px] text-[12.5px] font-medium apple-transition ${
                      direction === 'inflow'
                        ? 'apple-pill-active text-[var(--positive)]'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    Income (+)
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="tx-total-amount"
                  className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
                >
                  Total Amount
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-secondary)] font-mono-num">
                    $
                  </span>
                  <input
                    id="tx-total-amount"
                    type="text"
                    autoFocus={!editingTx}
                    placeholder="0.00"
                    value={amountStr}
                    onChange={(e) => {
                      setAmountStr(e.target.value);
                      setError('');
                    }}
                    className="w-full pl-7 pr-3 py-2 rounded-lg bg-[var(--canvas)] border border-[var(--border-strong)] font-mono-num text-[14px] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/40"
                  />
                </div>
              </div>
            </div>
            )}

            {/* Payee (Standard & Split) */}
            {mode !== 'transfer' && (
            <div>
              <label
                htmlFor="tx-payee"
                className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
              >
                Payee
              </label>
              <input
                id="tx-payee"
                type="text"
                list="santana-payee-list"
                placeholder="e.g., Trader Joe's, Direct Deposit, Apple Store"
                value={payee}
                onChange={(e) => {
                  setPayee(e.target.value);
                  setError('');
                }}
                className="w-full px-3 py-2 rounded-lg bg-[var(--canvas)] border border-[var(--border-strong)] text-[13.5px] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/40"
              />
              <datalist id="santana-payee-list">
                {payeeSuggestions.map((p) => (
                  <option key={p} value={p} aria-label={p} />
                ))}
              </datalist>
            </div>
            )}

            {/* Category (Standard only) */}
            {mode === 'standard' && (
            <div>
              <label
                htmlFor="tx-category"
                className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
              >
                Category
              </label>
              <select
                id="tx-category"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[var(--canvas)] border border-[var(--border-strong)] text-[13.5px] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/40"
              >
                {renderCategoryOptions()}
              </select>
            </div>
            )}

            {/* Split Lines */}
            {mode === 'split' && (
            <div className="p-3.5 rounded-xl bg-[var(--canvas)] border border-[var(--border)] space-y-2.5">
              <div className="flex items-center justify-between text-[12px]">
                <span className="font-semibold text-[var(--text-primary)]">Split Breakdown</span>
                <span
                  className={`font-mono-num font-semibold ${
                    remainingSplitCents === 0 && parentAbsCents > 0
                      ? 'text-[var(--positive)]'
                      : 'text-[var(--warning)]'
                  }`}
                >
                  {remainingSplitCents === 0 && parentAbsCents > 0
                    ? 'Balanced ($0.00 left)'
                    : `${formatCents(Math.abs(remainingSplitCents))} ${
                      remainingSplitCents >= 0 ? 'remaining' : 'over'
                    }`}
                </span>
              </div>

              {splits.map((sp, idx) => (
                <div key={sp.id} className="grid grid-cols-[1fr_105px_28px] gap-2 items-center">
                  <select
                    value={sp.categoryId}
                    onChange={(e) => setSplits((prev) => prev.map((item, i) => (i === idx ? { ...item, categoryId: e.target.value } : item)))}
                    className="px-2.5 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--border-strong)] text-[12.5px] text-[var(--text-primary)]"
                  >
                    {renderCategoryOptions()}
                  </select>
                  <input
                    type="text"
                    placeholder="0.00"
                    value={sp.amountStr}
                    onChange={(e) => setSplits((prev) => prev.map((item, i) => (i === idx ? { ...item, amountStr: e.target.value } : item)))}
                    className="px-2.5 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--border-strong)] font-mono-num text-[12.5px] text-right text-[var(--text-primary)]"
                  />
                  <button
                    type="button"
                    disabled={splits.length <= 2}
                    onClick={() => setSplits((prev) => prev.filter((_, i) => i !== idx))}
                    className="p-1 rounded-md text-[var(--text-tertiary)] hover:text-[var(--danger)] disabled:opacity-30"
                    aria-label="Remove split line"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}

              <button
                type="button"
                onClick={() => setSplits((prev) => [
                  ...prev,
                  {
                    id: generateId('sp'),
                    categoryId: regularCategories[0]?.id ?? '__rta__',
                    memo: '',
                    amountStr: remainingSplitCents > 0 ? formatCentsPlain(remainingSplitCents) : '',
                  },
                ])}
                className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--accent)] hover:underline"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Split Line</span>
              </button>
            </div>
            )}

            {/* Memo & Cleared Status */}
            <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-3 items-end">
              <div>
                <label
                  htmlFor="tx-memo"
                  className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
                >
                  Memo
                </label>
                <input
                  id="tx-memo"
                  type="text"
                  placeholder="Optional note..."
                  value={memo}
                  onChange={(e) => setMemo(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[var(--canvas)] border border-[var(--border-strong)] text-[13px] text-[var(--text-primary)]"
                />
              </div>

              <label className="flex items-center gap-2 px-3 py-2 rounded-lg bg-[var(--canvas)] border border-[var(--border-strong)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={cleared === 'cleared' || cleared === 'reconciled'}
                  disabled={cleared === 'reconciled'}
                  onChange={(e) => setCleared(e.target.checked ? 'cleared' : 'uncleared')}
                  className="accent-[var(--positive)] w-4 h-4"
                />
                <span className="text-[12.5px] font-medium text-[var(--text-primary)]">
                  {cleared === 'reconciled' ? 'Verified' : 'Posted'}
                </span>
              </label>
            </div>

            {error && <p className="text-[12.5px] text-[var(--danger)]">{error}</p>}
          </div>

          {/* Sticky Footer Actions */}
          <div className="px-5 sm:px-6 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:pb-5 border-t border-[var(--border-subtle)] bg-[var(--surface)] flex items-center justify-between shrink-0">
            {editingTx ? (
              <button
                type="button"
                onClick={() => {
                  onDelete(editingTx.id);
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-[12.5px] font-medium text-[var(--danger)] hover:bg-[var(--danger-bg)] apple-transition"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete</span>
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-full text-[13px] font-medium text-[var(--text-secondary)] hover:bg-[var(--control-bg)] apple-transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-full text-[13px] font-semibold text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] active:scale-[0.98] apple-transition"
              >
                {editingTx ? 'Save Changes' : 'Save Transaction'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
