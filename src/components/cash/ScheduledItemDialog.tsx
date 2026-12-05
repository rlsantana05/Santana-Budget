import React, { useMemo, useState } from 'react';
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@ui-sdk/react/dialog';
import {
  ArrowLeftRight, CalendarClock, Receipt, TrendingUp, X,
} from 'lucide-react';
import { useBudget } from '../../store/BudgetContext';
import type { ScheduleFrequency, ScheduledTransaction } from '../../types/budget';
import {
  evaluateCurrencyExpression,
  formatCentsPlain,
  getTodayISO,
} from '../../utils/format';
import { DatePickerField } from '../ui/DatePickerField';

type SchedKind = 'expense' | 'income' | 'transfer';

interface ScheduledItemDialogProps {
  open: boolean;
  editingItem: ScheduledTransaction | null;
  defaultAccountId: string;
  onClose: () => void;
}

const FREQUENCIES: { id: ScheduleFrequency; label: string }[] = [
  { id: 'monthly', label: 'Monthly' },
  { id: 'biweekly', label: 'Every 2 Weeks' },
  { id: 'semimonthly', label: 'Twice a Month (1st & 15th)' },
  { id: 'weekly', label: 'Weekly' },
  { id: 'yearly', label: 'Yearly' },
  { id: 'once', label: 'One Time' },
];

export const ScheduledItemDialog: React.FC<ScheduledItemDialogProps> = ({
  open,
  editingItem,
  defaultAccountId,
  onClose,
}) => (
  <Dialog
    open={open}
    onOpenChange={(nextOpen) => {
      if (!nextOpen) onClose();
    }}
  >
    <DialogBackdrop className="fixed inset-0 z-50 bg-black/35 dark:bg-black/65 backdrop-blur-md transition-opacity duration-150 data-starting-style:opacity-0 data-ending-style:opacity-0" />
    <DialogContent
      className="fixed inset-x-0 bottom-0 sm:inset-0 sm:m-auto h-fit max-h-[88dvh] flex flex-col w-full sm:w-[calc(100%-2rem)] sm:max-w-md rounded-t-[26px] sm:rounded-[22px] bg-[var(--surface)] border-t sm:border border-[var(--border)] overflow-hidden text-[var(--text-primary)] outline-none transition-[opacity,transform] duration-150 data-starting-style:opacity-0 data-starting-style:translate-y-4 sm:data-starting-style:translate-y-0 sm:data-starting-style:scale-95 data-ending-style:opacity-0 data-ending-style:translate-y-4 sm:data-ending-style:translate-y-0 sm:data-ending-style:scale-95"
      style={{ boxShadow: 'var(--shadow-sheet)' }}
    >
      <ScheduledItemForm
        key={`${editingItem?.id ?? 'new'}_${defaultAccountId}`}
        editingItem={editingItem}
        defaultAccountId={defaultAccountId}
        onClose={onClose}
      />
    </DialogContent>
  </Dialog>
);

interface FormProps {
  editingItem: ScheduledTransaction | null;
  defaultAccountId: string;
  onClose: () => void;
}

const ScheduledItemForm: React.FC<FormProps> = ({
  editingItem,
  defaultAccountId,
  onClose,
}) => {
  const { state, saveScheduledTransaction } = useBudget();

  let initialKind: SchedKind = 'expense';
  if (editingItem?.transferAccountId) {
    initialKind = 'transfer';
  } else if (editingItem && editingItem.amount > 0) {
    initialKind = 'income';
  }

  const activeAccounts = useMemo(
    () => state.accounts.filter((a) => !a.closed),
    [state.accounts],
  );
  const regularCategories = useMemo(
    () => state.categories.filter((c) => !c.isCreditCardPayment),
    [state.categories],
  );
  const sortedGroups = useMemo(
    () => [...state.categoryGroups]
      .filter((g) => !g.isCreditCardGroup && !g.isIncomeGroup)
      .sort((a, b) => a.sortOrder - b.sortOrder),
    [state.categoryGroups],
  );

  const initialAccountId = editingItem?.accountId
    ?? (defaultAccountId || activeAccounts[0]?.id)
    ?? '';
  const fallbackDest = activeAccounts.find((a) => a.id !== initialAccountId)?.id ?? '';

  const [kind, setKind] = useState<SchedKind>(initialKind);
  const [payee, setPayee] = useState(editingItem?.payee ?? '');
  const [amountStr, setAmountStr] = useState(
    editingItem ? formatCentsPlain(Math.abs(editingItem.amount)) : '',
  );
  const [accountId, setAccountId] = useState(initialAccountId);
  const [transferToAccountId, setTransferToAccountId] = useState(
    editingItem?.transferAccountId ?? fallbackDest,
  );
  const [categoryId, setCategoryId] = useState<string>(
    editingItem?.categoryId ?? regularCategories[0]?.id ?? '__rta__',
  );
  const [frequency, setFrequency] = useState<ScheduleFrequency>(
    editingItem?.frequency ?? 'monthly',
  );
  const [nextDate, setNextDate] = useState(editingItem?.nextDate ?? getTodayISO());
  const [memo, setMemo] = useState(editingItem?.memo ?? '');
  const [autoPost, setAutoPost] = useState(Boolean(editingItem?.autoPost));
  const [error, setError] = useState('');

  const handleKindChange = (nextKind: SchedKind) => {
    setKind(nextKind);
    setError('');
    if (nextKind === 'income') {
      setCategoryId('__rta__');
    } else if (nextKind === 'expense' && categoryId === '__rta__') {
      setCategoryId(regularCategories[0]?.id ?? '__rta__');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const absCents = evaluateCurrencyExpression(amountStr);
    if (absCents === null || absCents <= 0) {
      setError('Enter an amount greater than $0.00.');
      return;
    }
    if (!accountId) {
      setError('Select an account.');
      return;
    }
    if (kind === 'transfer' && (!transferToAccountId || transferToAccountId === accountId)) {
      setError('Choose a different destination account.');
      return;
    }
    if (kind !== 'transfer' && !payee.trim()) {
      setError(kind === 'income' ? 'Enter a paycheck or income name.' : 'Enter a bill or merchant name.');
      return;
    }

    const signedAmount = kind === 'income' ? absCents : -absCents;
    let resolvedCategoryId: string | null = null;
    if (kind === 'expense' && categoryId !== '__rta__') {
      resolvedCategoryId = categoryId;
    }

    saveScheduledTransaction(
      {
        accountId,
        payee: kind === 'transfer' ? 'Scheduled Transfer' : payee.trim(),
        categoryId: resolvedCategoryId,
        memo: memo.trim(),
        amount: signedAmount,
        frequency,
        nextDate,
        autoPost,
        paused: editingItem?.paused ?? false,
        ...(kind === 'transfer' ? { transferAccountId: transferToAccountId } : {}),
      },
      editingItem?.id,
    );
    onClose();
  };

  const kindTabs: {
    id: SchedKind; label: string; shortLabel: string; icon: React.ReactNode;
  }[] = [
    {
      id: 'expense', label: 'Bill / Expense', shortLabel: 'Bill', icon: <Receipt className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'income', label: 'Payday / Income', shortLabel: 'Payday', icon: <TrendingUp className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'transfer', label: 'Transfer', shortLabel: 'Transfer', icon: <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />,
    },
  ];

  return (
    <div className="flex flex-col max-h-[88dvh]">
      <div className="px-5 sm:px-6 pt-3 sm:pt-5 pb-3.5 shrink-0 space-y-3.5 border-b border-[var(--border-subtle)]">
        <div className="sm:hidden w-9 h-1 rounded-full bg-[var(--border-strong)] mx-auto" />
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-[10px] bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
              <CalendarClock className="w-4 h-4" />
            </div>
            <div>
              <DialogTitle className="font-display font-semibold text-[16.5px] leading-tight text-[var(--text-primary)]">
                {editingItem ? 'Edit Recurring Item' : 'Add Recurring Bill or Payday'}
              </DialogTitle>
              <DialogDescription className="text-[12px] text-[var(--text-tertiary)] mt-0.5">
                Powers your Cash Flow Overdraft Radar without changing real cash until paid.
              </DialogDescription>
            </div>
          </div>
          <DialogClose
            aria-label="Close"
            className="p-2 rounded-full text-[var(--text-secondary)] hover:bg-[var(--control-bg)] apple-transition"
          >
            <X className="w-4 h-4" />
          </DialogClose>
        </div>

        <div className="grid grid-cols-3 p-[3px] rounded-[11px] bg-[var(--control-bg)]">
          {kindTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleKindChange(tab.id)}
              className={`flex items-center justify-center gap-1 py-1.5 px-1.5 rounded-[8.5px] text-[12px] font-medium apple-transition ${
                kind === tab.id
                  ? 'apple-pill-active text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {tab.icon}
              <span className="sm:hidden truncate">{tab.shortLabel}</span>
              <span className="hidden sm:inline truncate">{tab.label}</span>
            </button>
          ))}
        </div>
      </div>

      <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col">
        <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-4 space-y-3.5">
          {kind !== 'transfer' && (
          <div>
            <label
              htmlFor="sched-payee"
              className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
            >
              {kind === 'income' ? 'Paycheck / Income Name' : 'Bill / Merchant Name'}
            </label>
            <input
              id="sched-payee"
              type="text"
              autoFocus
              placeholder={kind === 'income' ? 'e.g., Paycheck — Primary' : 'e.g., Electric Bill, Rent'}
              value={payee}
              onChange={(e) => {
                setPayee(e.target.value);
                setError('');
              }}
              className="w-full px-3 py-2 rounded-lg bg-[var(--canvas)] border border-[var(--border-strong)] text-[13.5px] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/40"
            />
          </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="sched-amount"
                className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
              >
                Amount
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-secondary)] font-mono-num">
                  $
                </span>
                <input
                  id="sched-amount"
                  type="text"
                  inputMode="decimal"
                  placeholder="0.00"
                  value={amountStr}
                  onChange={(e) => {
                    setAmountStr(e.target.value);
                    setError('');
                  }}
                  className="w-full pl-7 pr-3 py-2 rounded-lg bg-[var(--canvas)] border border-[var(--border-strong)] font-mono-num text-[13.5px] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/40"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="sched-date"
                className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
              >
                Next Date
              </label>
              <DatePickerField
                id="sched-date"
                value={nextDate}
                onChange={setNextDate}
                ariaLabel="Next date"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="sched-account"
                className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
              >
                {kind === 'transfer' ? 'From Account' : 'Account'}
              </label>
              <select
                id="sched-account"
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[var(--canvas)] border border-[var(--border-strong)] text-[13px] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/40"
              >
                {activeAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name}
                  </option>
                ))}
              </select>
            </div>

            {kind === 'transfer' ? (
              <div>
                <label
                  htmlFor="sched-transfer-to"
                  className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
                >
                  To Account
                </label>
                <select
                  id="sched-transfer-to"
                  value={transferToAccountId}
                  onChange={(e) => setTransferToAccountId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[var(--canvas)] border border-[var(--border-strong)] text-[13px] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/40"
                >
                  {activeAccounts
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
                  htmlFor="sched-frequency"
                  className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
                >
                  Repeats
                </label>
                <select
                  id="sched-frequency"
                  value={frequency}
                  onChange={(e) => setFrequency(e.target.value as ScheduleFrequency)}
                  className="w-full px-3 py-2 rounded-lg bg-[var(--canvas)] border border-[var(--border-strong)] text-[13px] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/40"
                >
                  {FREQUENCIES.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {kind === 'transfer' && (
          <div>
            <label
              htmlFor="sched-transfer-frequency"
              className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
            >
              Repeats
            </label>
            <select
              id="sched-transfer-frequency"
              value={frequency}
              onChange={(e) => setFrequency(e.target.value as ScheduleFrequency)}
              className="w-full px-3 py-2 rounded-lg bg-[var(--canvas)] border border-[var(--border-strong)] text-[13px] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/40"
            >
              {FREQUENCIES.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
          </div>
          )}

          {kind === 'expense' && (
          <div>
            <label
              htmlFor="sched-category"
              className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
            >
              Budget Category
            </label>
            <select
              id="sched-category"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[var(--canvas)] border border-[var(--border-strong)] text-[13px] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/40"
            >
              <option value="__rta__">Unassigned (Cash to Plan)</option>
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
            </select>
          </div>
          )}

          <div>
            <label
              htmlFor="sched-memo"
              className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
            >
              Note (optional)
            </label>
            <input
              id="sched-memo"
              type="text"
              placeholder="e.g., Auto-pay from primary checking"
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[var(--canvas)] border border-[var(--border-strong)] text-[13px] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/40"
            />
          </div>

          <div className="flex items-start gap-2.5 px-3 py-2.5 rounded-xl bg-[var(--surface-nested)] select-none">
            <input
              id="sched-autopost"
              type="checkbox"
              checked={autoPost}
              onChange={(e) => setAutoPost(e.target.checked)}
              className="accent-[var(--accent)] w-4 h-4 mt-0.5 shrink-0 cursor-pointer"
            />
            <label htmlFor="sched-autopost" className="cursor-pointer">
              <div className="text-[12.5px] font-medium text-[var(--text-primary)]">
                Add automatically on due date
              </div>
              <div className="text-[11.5px] text-[var(--text-tertiary)]">
                Leave off for variable bills or paychecks so you can confirm the exact amount first.
              </div>
            </label>
          </div>

          {error && <p className="text-[12.5px] text-[var(--danger)]">{error}</p>}
        </div>

        <div className="px-5 sm:px-6 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:pb-5 border-t border-[var(--border-subtle)] bg-[var(--surface)] flex items-center justify-end gap-2 shrink-0">
          <DialogClose className="px-4 py-2 rounded-full text-[13px] font-medium text-[var(--text-secondary)] hover:bg-[var(--control-bg)] apple-transition">
            Cancel
          </DialogClose>
          <button
            type="submit"
            className="px-5 py-2 rounded-full text-[13px] font-semibold text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] active:scale-[0.98] apple-transition"
          >
            {editingItem ? 'Save Changes' : 'Save Recurring'}
          </button>
        </div>
      </form>
    </div>
  );
};
