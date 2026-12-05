import React, { useState } from 'react';
import { ArrowRight, Plus, Trash2 } from 'lucide-react';
import {
  formatDollars,
  formatScheduledDatesSummary,
  round2,
  type PlannedBudgetItem,
} from '../../engine/paycheckPlanEngine';
import { getCategoryVisual } from '../../utils/categoryVisuals';
import { toDisplayTitleCase } from '../../utils/format';
import { DollarInput } from './DollarInput';

interface MonthlyBudgetSubViewProps {
  monthKey: string;
  items: PlannedBudgetItem[];
  onAddItem: (item: { name: string; kind: 'income' | 'expense'; monthlyTotal: number }) => void;
  onScheduleItem: (itemId: string) => void;
  onDeleteItem: (itemId: string) => void;
}

export const MonthlyBudgetSubView: React.FC<MonthlyBudgetSubViewProps> = ({
  monthKey,
  items,
  onAddItem,
  onScheduleItem,
  onDeleteItem,
}) => {
  const [name, setName] = useState('');
  const [kind, setKind] = useState<'income' | 'expense'>('expense');
  const [monthlyAmount, setMonthlyAmount] = useState(0);
  const [formError, setFormError] = useState<string | null>(null);

  const incomeItems = items.filter((i) => i.kind === 'income');
  const expenseItems = items.filter((i) => i.kind === 'expense');

  const totalIncome = round2(incomeItems.reduce((sum, i) => sum + i.monthlyTotal, 0));
  const totalExpenses = round2(expenseItems.reduce((sum, i) => sum + i.monthlyTotal, 0));
  const netPlanned = round2(totalIncome - totalExpenses);

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const cleanedName = toDisplayTitleCase(name);
    if (!cleanedName) {
      setFormError('Enter an item name first.');
      return;
    }
    if (monthlyAmount <= 0) {
      setFormError('Enter a monthly amount greater than $0.');
      return;
    }
    setFormError(null);
    onAddItem({
      name: cleanedName,
      kind,
      monthlyTotal: round2(monthlyAmount),
    });
    setName('');
    setMonthlyAmount(0);
  };

  const renderSection = (
    title: string,
    sectionItems: PlannedBudgetItem[],
    sectionTotal: number,
    isIncomeSection: boolean,
  ) => (
    <section className="rounded-[20px] apple-card overflow-hidden">
      <div className="px-5 py-3.5 bg-[var(--surface-nested)] border-b border-[var(--border-subtle)] flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h2 className="font-display text-[15px] font-semibold text-[var(--text-primary)]">
            {title}
          </h2>
          <span className="px-2 py-0.5 rounded-full bg-[var(--surface)] border border-[var(--border)] text-[11.5px] font-medium font-mono-num text-[var(--text-secondary)]">
            {sectionItems.length}
          </span>
        </div>
        <div
          className={`text-[15px] font-semibold font-mono-num ${
            isIncomeSection ? 'text-[var(--positive)]' : 'text-[var(--text-primary)]'
          }`}
        >
          {formatDollars(sectionTotal)}
        </div>
      </div>

      {sectionItems.length === 0 ? (
        <div className="px-5 py-8 text-center text-[13px] text-[var(--text-tertiary)]">
          {`No ${title.toLowerCase()} added for this month yet.`}
        </div>
      ) : (
        <div className="divide-y divide-[var(--border-subtle)]">
          {sectionItems.map((item) => {
            const visual = getCategoryVisual(item.name, item.kind === 'income' ? 'income' : '');
            return (
              <div
                key={item.id}
                data-testid={`budget-row-${item.id}`}
                className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 hover:bg-[var(--row-hover)] apple-transition"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    aria-hidden="true"
                    className="w-8 h-8 rounded-[10px] shrink-0 flex items-center justify-center"
                    style={{
                      backgroundColor: `${visual.color}1F`,
                      color: visual.color,
                    }}
                  >
                    {visual.icon}
                  </span>

                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[14px] font-medium text-[var(--text-primary)] truncate">
                        {item.name}
                      </span>
                      {item.splitMode === 'custom' && (
                        <span className="px-2 py-0.5 rounded-full bg-[var(--surface-nested)] text-[10.5px] font-medium text-[var(--text-secondary)]">
                          Custom
                        </span>
                      )}
                    </div>
                    <div>
                      <span className="inline-block px-2.5 py-0.5 rounded-full bg-[var(--surface-nested)] text-[11.5px] font-medium font-mono-num text-[var(--text-secondary)]">
                        {formatScheduledDatesSummary(monthKey, item.dates)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                  <span
                    className={`text-[14.5px] font-semibold font-mono-num ${
                      isIncomeSection ? 'text-[var(--positive)]' : 'text-[var(--text-primary)]'
                    }`}
                  >
                    {formatDollars(item.monthlyTotal)}
                  </span>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onScheduleItem(item.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[var(--surface-nested)] hover:bg-[var(--control-bg)] text-[12.5px] font-semibold text-[var(--accent)] apple-transition"
                    >
                      <span>Schedule</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => onDeleteItem(item.id)}
                      aria-label={`Delete ${item.name}`}
                      title={`Delete ${item.name}`}
                      className="p-1.5 rounded-full text-[var(--text-tertiary)] hover:text-[var(--danger)] hover:bg-[var(--danger-bg)] apple-transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );

  return (
    <div className="space-y-5">
      {/* Inline + Add to Budget & Plan Card */}
      <form
        onSubmit={handleSubmit}
        data-testid="add-budget-plan-form"
        className="rounded-[20px] apple-card p-5 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-display text-[15px] font-semibold text-[var(--text-primary)]">
            + Add to Budget &amp; Plan
          </div>
          <div className="text-[12px] text-[var(--text-tertiary)] font-mono-num">
            {`Net Monthly Plan: ${formatDollars(netPlanned, { showSign: true })}`}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto_160px_auto] gap-2.5 items-end">
          <div>
            <label
              htmlFor="add-plan-item-name"
              className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-tertiary)] mb-1"
            >
              Name
            </label>
            <input
              id="add-plan-item-name"
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (formError) setFormError(null);
              }}
              placeholder="e.g. Side Freelance or Water Bill"
              className="w-full px-3.5 py-2 rounded-[11px] bg-[var(--surface-nested)] border border-[var(--border)] focus:border-[var(--accent)] focus:outline-none text-[13.5px] font-medium text-[var(--text-primary)] apple-transition"
            />
          </div>

          <div>
            <span className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-tertiary)] mb-1">
              Type
            </span>
            <div
              role="group"
              aria-label="Item Type"
              className="inline-flex rounded-[10px] bg-[var(--control-bg)] p-[3px]"
            >
              <button
                type="button"
                onClick={() => setKind('income')}
                className={`px-3 py-1.5 rounded-[7.5px] text-[12.5px] apple-transition ${
                  kind === 'income'
                    ? 'apple-pill-active text-[var(--positive)] font-semibold'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] font-medium'
                }`}
              >
                Income
              </button>
              <button
                type="button"
                onClick={() => setKind('expense')}
                className={`px-3 py-1.5 rounded-[7.5px] text-[12.5px] apple-transition ${
                  kind === 'expense'
                    ? 'apple-pill-active text-[var(--text-primary)] font-semibold'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] font-medium'
                }`}
              >
                Expense
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="add-plan-item-amount"
              className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-tertiary)] mb-1"
            >
              Monthly Amount ($)
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[13px] font-medium text-[var(--text-tertiary)]">
                $
              </span>
              <DollarInput
                id="add-plan-item-amount"
                value={monthlyAmount}
                onChangeValue={(next) => {
                  setMonthlyAmount(next);
                  if (formError) setFormError(null);
                }}
                className="w-full pl-6 pr-3 py-2 rounded-[11px] bg-[var(--surface-nested)] border border-[var(--border)] focus:border-[var(--accent)] focus:outline-none text-right text-[13.5px] font-semibold font-mono-num text-[var(--text-primary)] apple-transition"
              />
            </div>
          </div>

          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[13px] font-semibold active:scale-[0.98] apple-transition"
            style={{ boxShadow: '0 2px 8px rgba(0, 122, 255, 0.28)' }}
          >
            <Plus className="w-4 h-4 stroke-[2.2]" />
            <span>Add</span>
          </button>
        </div>

        {formError && (
          <p className="text-[12px] font-medium text-[var(--danger)]">
            {formError}
          </p>
        )}
      </form>

      {/* Two Synchronized Budget Sections */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 items-start">
        {renderSection('Planned Income', incomeItems, totalIncome, true)}
        {renderSection('Planned Expenses', expenseItems, totalExpenses, false)}
      </div>
    </div>
  );
};
