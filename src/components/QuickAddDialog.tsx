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
  Command, CornerDownLeft, Sparkles, X,
} from 'lucide-react';
import { useBudget } from '../store/BudgetContext';
import { parseQuickTransaction } from '../engine/quickAddParser';
import { formatCents, getTodayISO } from '../utils/format';

export const QuickAddDialog: React.FC = () => {
  const {
    isQuickAddOpen,
    setIsQuickAddOpen,
  } = useBudget();

  return (
    <Dialog
      open={isQuickAddOpen}
      onOpenChange={(nextOpen) => setIsQuickAddOpen(nextOpen)}
    >
      <DialogBackdrop className="fixed inset-0 z-50 bg-black/35 dark:bg-black/65 backdrop-blur-md transition-opacity duration-150 data-starting-style:opacity-0 data-ending-style:opacity-0" />
      <DialogContent
        className="fixed inset-0 z-50 m-auto h-fit w-[calc(100%-2rem)] max-w-lg rounded-[22px] bg-[var(--surface)] border border-[var(--border)] p-5 sm:p-6 text-[var(--text-primary)] outline-none transition-[opacity,transform] duration-150 data-starting-style:opacity-0 data-starting-style:scale-95 data-ending-style:opacity-0 data-ending-style:scale-95"
        style={{ boxShadow: 'var(--shadow-sheet)' }}
      >
        {isQuickAddOpen && <QuickAddForm onClose={() => setIsQuickAddOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
};

const QuickAddForm: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const {
    state,
    activeView,
    activeAccountId,
    saveTransaction,
  } = useBudget();

  const todayISO = getTodayISO();
  const defaultAccId = activeView === 'account' && activeAccountId !== 'all'
    ? activeAccountId
    : null;

  const [rawText, setRawText] = useState('');
  const [accountOverride, setAccountOverride] = useState<string | null>(null);
  const [categoryOverride, setCategoryOverride] = useState<string | null | undefined>(undefined);
  const [dateOverride, setDateOverride] = useState<string | null>(null);
  const [signOverride, setSignOverride] = useState<'income' | 'expense' | null>(null);
  const [error, setError] = useState('');

  const parsed = useMemo(
    () => parseQuickTransaction(rawText, state, defaultAccId, todayISO),
    [rawText, state, defaultAccId, todayISO],
  );

  const activeAccounts = useMemo(
    () => state.accounts.filter((a) => !a.closed),
    [state.accounts],
  );
  const selectableCategories = useMemo(
    () => state.categories.filter((c) => !c.isCreditCardPayment),
    [state.categories],
  );
  const sortedGroups = useMemo(
    () => [...state.categoryGroups]
      .filter((g) => !g.isCreditCardGroup)
      .sort((a, b) => a.sortOrder - b.sortOrder),
    [state.categoryGroups],
  );

  const effectiveAccountId = accountOverride ?? parsed.accountId;
  const effectiveCategoryId = categoryOverride !== undefined ? categoryOverride : parsed.categoryId;
  const effectiveDate = dateOverride ?? parsed.date;
  const effectiveIsIncome = signOverride ? signOverride === 'income' : parsed.isIncome;
  const absAmount = parsed.amountCents !== null ? Math.abs(parsed.amountCents) : null;
  let effectiveSignedAmount: number | null = null;
  if (absAmount !== null) {
    effectiveSignedAmount = effectiveIsIncome ? absAmount : -absAmount;
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (effectiveSignedAmount === null || effectiveSignedAmount === 0) {
      setError('Type an amount, like 42.50 Trader Joes groceries');
      return;
    }
    if (!effectiveAccountId) {
      setError('Choose an account.');
      return;
    }

    saveTransaction({
      accountId: effectiveAccountId,
      date: effectiveDate,
      payee: parsed.payee || (effectiveIsIncome ? 'Income' : 'Quick Expense'),
      categoryId: effectiveCategoryId,
      memo: 'Quick Add (⌘K)',
      amount: effectiveSignedAmount,
      cleared: 'cleared',
    });
    onClose();
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-[10px] bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
            <Command className="w-4 h-4" />
          </div>
          <div>
            <DialogTitle className="font-display font-semibold text-[16.5px] leading-tight">
              Quick Add Transaction
            </DialogTitle>
            <DialogDescription className="text-[12px] text-[var(--text-tertiary)] mt-0.5">
              Type amount, payee, category or account — e.g. &ldquo;42.50 Trader Joes groceries&rdquo;
            </DialogDescription>
          </div>
        </div>
        <DialogClose
          aria-label="Close"
          className="p-1.5 rounded-full text-[var(--text-secondary)] hover:bg-[var(--control-bg)] apple-transition"
        >
          <X className="w-4 h-4" />
        </DialogClose>
      </div>

      <div>
        <label htmlFor="quick-add-input" className="sr-only">
          Transaction phrase
        </label>
        <input
          id="quick-add-input"
          type="text"
          autoFocus
          placeholder="42.50 Trader Joe's groceries checking..."
          value={rawText}
          onChange={(e) => {
            setRawText(e.target.value);
            setError('');
          }}
          className="w-full px-3.5 py-3 rounded-[14px] bg-[var(--surface-nested)] border border-[var(--border-strong)] text-[15px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/25"
        />
      </div>

      {/* Live Parsed Preview */}
      <div className="p-3.5 rounded-[16px] bg-[var(--surface-nested)] space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-medium uppercase tracking-[0.05em] text-[var(--text-tertiary)]">
              Payee
            </div>
            <div className="text-[14.5px] font-semibold text-[var(--text-primary)] mt-0.5">
              {parsed.payee || 'Waiting for payee...'}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setSignOverride(effectiveIsIncome ? 'expense' : 'income')}
            className={`px-3 py-1 rounded-full font-mono-num text-[14.5px] font-bold apple-transition ${
              effectiveIsIncome
                ? 'bg-[var(--positive-bg)] text-[var(--positive)]'
                : 'bg-[var(--surface)] border border-[var(--border)] text-[var(--text-primary)]'
            }`}
            title="Click to switch between Expense and Income"
          >
            {effectiveSignedAmount !== null
              ? formatCents(effectiveSignedAmount, { showSign: effectiveIsIncome })
              : '$0.00'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-[var(--border-subtle)]">
          <div className="min-w-0">
            <label
              htmlFor="quick-add-cat"
              className="flex items-center justify-between text-[11px] text-[var(--text-tertiary)] mb-1"
            >
              <span>Category</span>
              {categoryOverride === undefined && parsed.categorySource === 'history' && (
                <span className="inline-flex items-center gap-0.5 text-[var(--accent)]">
                  <Sparkles className="w-2.5 h-2.5" />
                  <span>Auto</span>
                </span>
              )}
            </label>
            <select
              id="quick-add-cat"
              value={effectiveCategoryId ?? '__rta__'}
              onChange={(e) => setCategoryOverride(e.target.value === '__rta__' ? null : e.target.value)}
              className="w-full h-9 truncate px-2.5 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[12.5px] text-[var(--text-primary)]"
            >
              <option value="__rta__">Income: Cash to Plan</option>
              {sortedGroups.map((grp) => {
                const cats = selectableCategories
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

          <div className="min-w-0">
            <label
              htmlFor="quick-add-acc"
              className="block text-[11px] text-[var(--text-tertiary)] mb-1"
            >
              Account
            </label>
            <select
              id="quick-add-acc"
              value={effectiveAccountId}
              onChange={(e) => setAccountOverride(e.target.value)}
              className="w-full h-9 truncate px-2.5 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[12.5px] text-[var(--text-primary)]"
            >
              {activeAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>

          <div className="min-w-0">
            <label
              htmlFor="quick-add-date"
              className="block text-[11px] text-[var(--text-tertiary)] mb-1"
            >
              Date
            </label>
            <input
              id="quick-add-date"
              type="date"
              value={effectiveDate}
              onChange={(e) => setDateOverride(e.target.value)}
              className="w-full h-9 px-2.5 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[12.5px] text-[var(--text-primary)]"
            />
          </div>
        </div>
      </div>

      {error && <p className="text-[12.5px] text-[var(--danger)]">{error}</p>}

      <div className="flex items-center justify-between pt-2 border-t border-[var(--border-subtle)]">
        <span className="text-[11.5px] text-[var(--text-tertiary)]">
          Prefix with + for income · Type &ldquo;yesterday&rdquo; for date
        </span>
        <div className="flex items-center gap-2">
          <DialogClose className="px-3.5 py-1.5 rounded-full text-[13px] font-medium text-[var(--text-secondary)] hover:bg-[var(--control-bg)]">
            Cancel
          </DialogClose>
          <button
            type="submit"
            disabled={effectiveSignedAmount === null || effectiveSignedAmount === 0}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-[13px] font-semibold text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-40 apple-transition"
          >
            <CornerDownLeft className="w-3.5 h-3.5" />
            <span>Save</span>
          </button>
        </div>
      </div>
    </form>
  );
};
