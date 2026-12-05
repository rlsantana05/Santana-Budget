import React, { useState } from 'react';
import { ArrowRightLeft, X } from 'lucide-react';
import { useBudget } from '../../store/BudgetContext';
import { evaluateCurrencyExpression, formatCents, formatCentsPlain } from '../../utils/format';

interface MoveMoneyModalProps {
  initialFromId: string;
  initialToId?: string;
  initialAmountCents?: number;
  onClose: () => void;
}

export const MoveMoneyModal: React.FC<MoveMoneyModalProps> = ({
  initialFromId,
  initialToId,
  initialAmountCents,
  onClose,
}) => {
  const {
    state, selectedMonth, currentMonthData, moveMoney,
  } = useBudget();

  const [fromId, setFromId] = useState<string>(initialFromId);
  const [toId, setToId] = useState<string>(
    initialToId ?? (initialFromId === 'rta' ? state.categories[0]?.id ?? 'rta' : 'rta'),
  );
  const [amountInput, setAmountInput] = useState<string>(
    initialAmountCents && initialAmountCents > 0 ? formatCentsPlain(initialAmountCents) : '',
  );
  const [error, setError] = useState<string>('');

  const getAvailable = (id: string): number => {
    if (id === 'rta') return currentMonthData.readyToAssign;
    return currentMonthData.categories[id]?.available ?? 0;
  };

  const fromAvailable = getAvailable(fromId);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cents = evaluateCurrencyExpression(amountInput);
    if (cents === null || cents <= 0) {
      setError('Enter a valid amount greater than $0.00.');
      return;
    }
    if (fromId === toId) {
      setError('Choose two different categories.');
      return;
    }
    moveMoney(selectedMonth, fromId, toId, cents);
    onClose();
  };

  const sortedGroups = [...state.categoryGroups].sort((a, b) => a.sortOrder - b.sortOrder);

  const renderOptions = () => (
    <>
      <option value="rta">
        Cash to Plan (
        {formatCents(currentMonthData.readyToAssign)}
        )
      </option>
      {sortedGroups.map((grp) => {
        const cats = state.categories
          .filter((c) => c.groupId === grp.id)
          .sort((a, b) => a.sortOrder - b.sortOrder);
        if (cats.length === 0) return null;
        return (
          <optgroup key={grp.id} label={grp.name}>
            {cats.map((cat) => {
              const avail = currentMonthData.categories[cat.id]?.available ?? 0;
              return (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                  {' '}
                  (
                  {formatCents(avail)}
                  )
                </option>
              );
            })}
          </optgroup>
        );
      })}
    </>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <button
        type="button"
        aria-label="Close move money dialog"
        className="fixed inset-0 bg-black/30 dark:bg-black/60 backdrop-blur-md cursor-default"
        onClick={onClose}
      />
      <div
        className="relative z-10 w-full max-w-md rounded-t-[26px] sm:rounded-[22px] bg-[var(--surface)] border-t sm:border border-[var(--border)] p-5 sm:p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:pb-6 animate-sheet"
        style={{ boxShadow: 'var(--shadow-sheet)' }}
      >
        <div className="sm:hidden w-9 h-1 rounded-full bg-[var(--border-strong)] mx-auto mb-3.5" />
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-[10px] bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center">
              <ArrowRightLeft className="w-4 h-4" />
            </div>
            <h2 className="font-display font-semibold text-[17px] text-[var(--text-primary)]">
              Move Money
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full text-[var(--text-secondary)] hover:bg-[var(--control-bg)] apple-transition"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="move-money-from"
                className="text-[12px] font-medium text-[var(--text-secondary)]"
              >
                From
              </label>
              {fromAvailable > 0 && (
                <button
                  type="button"
                  onClick={() => setAmountInput(formatCentsPlain(fromAvailable))}
                  className="text-[11.5px] font-semibold text-[var(--accent)] hover:opacity-80"
                >
                  Move all (
                  {formatCents(fromAvailable)}
                  )
                </button>
              )}
            </div>
            <select
              id="move-money-from"
              value={fromId}
              onChange={(e) => {
                setFromId(e.target.value);
                setError('');
              }}
              className="w-full px-3.5 py-2.5 rounded-[12px] bg-[var(--surface-nested)] border border-[var(--border)] text-[13.5px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20 apple-transition"
            >
              {renderOptions()}
            </select>
          </div>

          <div>
            <label
              htmlFor="move-money-to"
              className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1.5"
            >
              To
            </label>
            <select
              id="move-money-to"
              value={toId}
              onChange={(e) => {
                setToId(e.target.value);
                setError('');
              }}
              className="w-full px-3.5 py-2.5 rounded-[12px] bg-[var(--surface-nested)] border border-[var(--border)] text-[13.5px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20 apple-transition"
            >
              {renderOptions()}
            </select>
          </div>

          <div>
            <label
              htmlFor="move-money-amount"
              className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1.5"
            >
              Amount
            </label>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-secondary)] font-mono-num text-[14px]">
                $
              </span>
              <input
                id="move-money-amount"
                type="text"
                autoFocus
                placeholder="0.00"
                value={amountInput}
                onChange={(e) => {
                  setAmountInput(e.target.value);
                  setError('');
                }}
                className="w-full pl-7 pr-3.5 py-2.5 rounded-[12px] bg-[var(--surface-nested)] border border-[var(--border)] font-mono-num text-[14.5px] font-medium text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20 apple-transition"
              />
            </div>
          </div>

          {error && <p className="text-[12px] text-[var(--danger)]">{error}</p>}

          <div className="flex items-center justify-end gap-2 pt-2">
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
              Move Money
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
