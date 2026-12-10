import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight, Check, GitBranch, Plus, Receipt, Trash2, X,
} from 'lucide-react';
import { Checkbox, CheckboxIndicator } from '@ui-sdk/react/checkbox';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectGroupLabel,
  SelectItem,
  SelectItemIndicator,
  SelectTrigger,
  SelectValue,
} from '@ui-sdk/react/select';
import { Tabs, TabsList, TabsTab } from '@ui-sdk/react/tabs';
import { computeTransactionSplitRemainder } from '../../engine/transactionMutations';
import { useBudget } from '../../store/BudgetContext';
import type { ClearedStatus, TransactionSplit } from '../../types/budget';
import {
  evaluateCurrencyExpression,
  formatCents,
  formatCentsPlain,
  generateId,
  getTodayISO,
} from '../../utils/format';
import { AppDialog, DialogClose, DialogTitle } from '../ui/AppDialog';
import { DatePickerField } from '../ui/DatePickerField';

type TxMode = 'standard' | 'transfer' | 'split';

interface SplitDraft {
  id: string;
  categoryId: string;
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

  return (
    <AppDialog
      open={isAddTxOpen}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) closeTxModal();
      }}
      maxWidthClass="sm:max-w-lg"
      contentClassName=""
    >
      {isAddTxOpen && (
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
      )}
    </AppDialog>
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
  const splitAmountsCents = useMemo(
    () => splits.map((s) => Math.max(0, evaluateCurrencyExpression(s.amountStr) ?? 0)),
    [splits],
  );
  const { remainingSplitCents } = useMemo(
    () => computeTransactionSplitRemainder(parentAbsCents, splitAmountsCents),
    [parentAbsCents, splitAmountsCents],
  );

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
          amount: -absCents,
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
      const parsedSplits: TransactionSplit[] = splits.map((s, idx) => {
        const lineAbs = splitAmountsCents[idx] ?? 0;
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

  const renderCategorySelectItems = () => (
    <>
      <SelectItem
        value="__rta__"
        label="Income: Cash to Plan"
        className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[4px] text-[12.5px] text-[var(--text-primary)] data-highlighted:bg-[var(--row-hover)] cursor-pointer outline-none"
      >
        <span>Income: Cash to Plan</span>
        <SelectItemIndicator>
          <Check className="w-3.5 h-3.5 text-[var(--accent)]" />
        </SelectItemIndicator>
      </SelectItem>
      {sortedGroups.map((grp) => {
        const cats = regularCategories
          .filter((c) => c.groupId === grp.id)
          .sort((a, b) => a.sortOrder - b.sortOrder);
        if (cats.length === 0) return null;
        return (
          <SelectGroup key={grp.id}>
            <SelectGroupLabel className="px-2.5 pt-2 pb-1 text-[10.5px] font-semibold uppercase tracking-[0.04em] text-[var(--text-tertiary)]">
              {grp.name}
            </SelectGroupLabel>
            {cats.map((c) => (
              <SelectItem
                key={c.id}
                value={c.id}
                label={c.name}
                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[4px] text-[12.5px] text-[var(--text-primary)] data-highlighted:bg-[var(--row-hover)] cursor-pointer outline-none"
              >
                <span>{c.name}</span>
                <SelectItemIndicator>
                  <Check className="w-3.5 h-3.5 text-[var(--accent)]" />
                </SelectItemIndicator>
              </SelectItem>
            ))}
          </SelectGroup>
        );
      })}
    </>
  );

  return (
    <>
      <div className="px-5 sm:px-6 pt-3 sm:pt-5 pb-3 shrink-0">
        <div className="sm:hidden w-9 h-1 rounded-full bg-[var(--border-strong)] mx-auto mb-3.5" />
        <div className="flex items-center justify-between mb-4">
          <DialogTitle className="font-display font-semibold text-[17px] text-[var(--text-primary)]">
            {editingTx ? 'Edit Transaction' : 'New Transaction'}
          </DialogTitle>
          <DialogClose
            className="p-2 rounded-full text-[var(--text-secondary)] hover:bg-[var(--control-bg)] apple-transition"
            aria-label="Close"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </DialogClose>
        </div>

        {/* Mode Segmented Control */}
        <Tabs
          value={mode}
          onValueChange={(next) => {
            if (next === 'standard' || next === 'transfer' || next === 'split') {
              setMode(next);
              setError('');
            }
          }}
        >
          <TabsList
            aria-label="Transaction mode"
            className="grid grid-cols-3 p-[3px] rounded-full bg-[var(--control-bg)]"
          >
            {[
              { id: 'standard' as TxMode, label: 'Standard', icon: <Receipt className="w-3.5 h-3.5" aria-hidden="true" /> },
              { id: 'transfer' as TxMode, label: 'Transfer', icon: <ArrowLeftRight className="w-3.5 h-3.5" aria-hidden="true" /> },
              { id: 'split' as TxMode, label: 'Split', icon: <GitBranch className="w-3.5 h-3.5" aria-hidden="true" /> },
            ].map((tab) => (
              <TabsTab
                key={tab.id}
                value={tab.id}
                className="flex items-center justify-center gap-1.5 py-1.5 rounded-full text-[12.5px] font-medium text-[var(--text-secondary)] data-selected:bg-[var(--surface-elevated)] data-selected:text-[var(--text-primary)] data-selected:font-semibold data-selected:shadow-[var(--shadow-pill)] apple-transition"
              >
                {tab.icon}
                <span>{tab.label}</span>
              </TabsTab>
            ))}
          </TabsList>
        </Tabs>
      </div>

      <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col">
        <div className="flex-1 overflow-y-auto px-5 sm:px-6 pb-4 space-y-3.5">
          {/* Account(s) & Date */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <span className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
                {mode === 'transfer' ? 'From Account' : 'Account'}
              </span>
              <Select
                value={accountId}
                onValueChange={(val) => {
                  if (typeof val === 'string') setAccountId(val);
                }}
              >
                <SelectTrigger
                  aria-label={mode === 'transfer' ? 'From Account' : 'Account'}
                  className="w-full px-3 py-2 rounded-[6px] bg-[var(--canvas)] border border-[var(--border-strong)] text-[13px] text-[var(--text-primary)] text-left focus:outline-none focus:border-[var(--accent)]"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent
                  sideOffset={4}
                  className="z-[60] max-h-60 overflow-y-auto rounded-[8px] bg-[var(--surface)] border border-[var(--border)] p-1 shadow-[var(--shadow-popover)]"
                >
                  {accounts.map((acc) => (
                    <SelectItem
                      key={acc.id}
                      value={acc.id}
                      label={acc.name}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[4px] text-[12.5px] text-[var(--text-primary)] data-highlighted:bg-[var(--row-hover)] cursor-pointer outline-none"
                    >
                      <span>{acc.name}</span>
                      <SelectItemIndicator>
                        <Check className="w-3.5 h-3.5 text-[var(--accent)]" />
                      </SelectItemIndicator>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {mode === 'transfer' ? (
              <div>
                <span className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
                  To Account
                </span>
                <Select
                  value={transferToAccountId}
                  onValueChange={(val) => {
                    if (typeof val === 'string') setTransferToAccountId(val);
                  }}
                >
                  <SelectTrigger
                    aria-label="To Account"
                    className="w-full px-3 py-2 rounded-[6px] bg-[var(--canvas)] border border-[var(--border-strong)] text-[13px] text-[var(--text-primary)] text-left focus:outline-none focus:border-[var(--accent)]"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent
                    sideOffset={4}
                    className="z-[60] max-h-60 overflow-y-auto rounded-[8px] bg-[var(--surface)] border border-[var(--border)] p-1 shadow-[var(--shadow-popover)]"
                  >
                    {accounts
                      .filter((a) => a.id !== accountId)
                      .map((acc) => (
                        <SelectItem
                          key={acc.id}
                          value={acc.id}
                          label={acc.name}
                          className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[4px] text-[12.5px] text-[var(--text-primary)] data-highlighted:bg-[var(--row-hover)] cursor-pointer outline-none"
                        >
                          <span>{acc.name}</span>
                          <SelectItemIndicator>
                            <Check className="w-3.5 h-3.5 text-[var(--accent)]" />
                          </SelectItemIndicator>
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
            ) : (
              <div>
                <label
                  htmlFor="tx-date"
                  className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
                >
                  Date
                </label>
                <DatePickerField
                  id="tx-date"
                  value={date}
                  onChange={setDate}
                  ariaLabel="Date"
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
                <DatePickerField
                  id="tx-transfer-date"
                  value={date}
                  onChange={setDate}
                  ariaLabel="Date"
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
                    className="w-full pl-7 pr-3 py-2 rounded-[6px] bg-[var(--canvas)] border border-[var(--border-strong)] font-mono-num text-[13.5px] text-[var(--text-primary)]"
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
                <Tabs
                  value={direction}
                  onValueChange={(next) => {
                    if (next === 'outflow') {
                      setDirection('outflow');
                      const selectedCatObj = categories.find((c) => c.id === categoryId);
                      if (
                        mode === 'standard'
                        && (categoryId === '__rta__'
                          || (selectedCatObj && incomeGroupIds.has(selectedCatObj.groupId)))
                      ) {
                        setCategoryId(firstExpenseCatId);
                      }
                    } else if (next === 'inflow') {
                      setDirection('inflow');
                      if (mode === 'standard') setCategoryId('__rta__');
                    }
                  }}
                >
                  <TabsList
                    aria-label="Transaction direction"
                    className="grid grid-cols-2 p-[3px] rounded-full bg-[var(--control-bg)]"
                  >
                    <TabsTab
                      value="outflow"
                      className="py-1.5 rounded-full text-[12.5px] font-medium text-[var(--text-secondary)] data-selected:bg-[var(--surface-elevated)] data-selected:text-[var(--text-primary)] data-selected:font-semibold data-selected:shadow-[var(--shadow-pill)] apple-transition"
                    >
                      Expense (−)
                    </TabsTab>
                    <TabsTab
                      value="inflow"
                      className="py-1.5 rounded-full text-[12.5px] font-medium text-[var(--text-secondary)] data-selected:bg-[var(--surface-elevated)] data-selected:text-[var(--positive)] data-selected:font-semibold data-selected:shadow-[var(--shadow-pill)] apple-transition"
                    >
                      Income (+)
                    </TabsTab>
                  </TabsList>
                </Tabs>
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
                    className="w-full pl-7 pr-3 py-2 rounded-[6px] bg-[var(--canvas)] border border-[var(--border-strong)] font-mono-num text-[14px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Payee */}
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
                className="w-full px-3 py-2 rounded-[6px] bg-[var(--canvas)] border border-[var(--border-strong)] text-[13.5px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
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
              <span className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
                Category
              </span>
              <Select
                value={categoryId}
                onValueChange={(val) => {
                  if (typeof val === 'string') setCategoryId(val);
                }}
              >
                <SelectTrigger
                  aria-label="Category"
                  className="w-full px-3 py-2 rounded-[6px] bg-[var(--canvas)] border border-[var(--border-strong)] text-[13.5px] text-[var(--text-primary)] text-left focus:outline-none focus:border-[var(--accent)]"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent
                  sideOffset={4}
                  className="z-[60] max-h-60 overflow-y-auto rounded-[8px] bg-[var(--surface)] border border-[var(--border)] p-1 shadow-[var(--shadow-popover)]"
                >
                  {renderCategorySelectItems()}
                </SelectContent>
              </Select>
            </div>
          )}

          {/* Split Lines */}
          {mode === 'split' && (
            <div className="p-3.5 rounded-[6px] bg-[var(--canvas)] border border-[var(--border)] space-y-2.5">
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
                  <Select
                    value={sp.categoryId}
                    onValueChange={(val) => {
                      if (typeof val === 'string') {
                        setSplits((prev) => prev.map((item, i) => (
                          i === idx ? { ...item, categoryId: val } : item
                        )));
                      }
                    }}
                  >
                    <SelectTrigger
                      aria-label={`Split ${idx + 1} category`}
                      className="px-2.5 py-1.5 rounded-[6px] bg-[var(--surface)] border border-[var(--border-strong)] text-[12.5px] text-[var(--text-primary)] truncate text-left"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent
                      sideOffset={4}
                      className="z-[60] max-h-56 overflow-y-auto rounded-[8px] bg-[var(--surface)] border border-[var(--border)] p-1 shadow-[var(--shadow-popover)]"
                    >
                      {renderCategorySelectItems()}
                    </SelectContent>
                  </Select>
                  <input
                    type="text"
                    placeholder="0.00"
                    aria-label={`Split ${idx + 1} amount`}
                    value={sp.amountStr}
                    onChange={(e) => setSplits((prev) => prev.map((item, i) => (
                      i === idx ? { ...item, amountStr: e.target.value } : item
                    )))}
                    className="px-2.5 py-1.5 rounded-[6px] bg-[var(--surface)] border border-[var(--border-strong)] font-mono-num text-[12.5px] text-right text-[var(--text-primary)]"
                  />
                  <button
                    type="button"
                    disabled={splits.length <= 2}
                    onClick={() => setSplits((prev) => prev.filter((_, i) => i !== idx))}
                    className="p-1 rounded-[4px] text-[var(--text-tertiary)] hover:text-[var(--danger)] disabled:opacity-30"
                    aria-label="Remove split line"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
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
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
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
                className="w-full px-3 py-2 rounded-[6px] bg-[var(--canvas)] border border-[var(--border-strong)] text-[13px] text-[var(--text-primary)]"
              />
            </div>

            <label className="flex items-center gap-2 px-3 py-2 rounded-[6px] bg-[var(--canvas)] border border-[var(--border-strong)] cursor-pointer select-none">
              <Checkbox
                checked={cleared === 'cleared' || cleared === 'reconciled'}
                disabled={cleared === 'reconciled'}
                onCheckedChange={(checked) => setCleared(checked ? 'cleared' : 'uncleared')}
                className="w-4 h-4 rounded-[4px] border border-[var(--border-strong)] bg-[var(--surface)] flex items-center justify-center data-checked:bg-[var(--positive)] data-checked:border-[var(--positive)]"
              >
                <CheckboxIndicator className="text-white">
                  <Check className="w-3 h-3" aria-hidden="true" />
                </CheckboxIndicator>
              </Checkbox>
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
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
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
              className="cta-primary px-5 py-2 rounded-full text-[13px] font-semibold active:scale-[0.98] apple-transition"
            >
              {editingTx ? 'Save Changes' : 'Save Transaction'}
            </button>
          </div>
        </div>
      </form>
    </>
  );
};
