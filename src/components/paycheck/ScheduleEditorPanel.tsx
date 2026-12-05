import React, { useEffect, useState } from 'react';
import { Calendar, Trash2 } from 'lucide-react';
import {
  computeEvenSplitAmounts,
  formatDollars,
  formatMonthDay,
  getDaysInMonth,
  getMonthFirstWeekday,
  normalizeDates,
  type PlannedBudgetItem,
} from '../../engine/paycheckPlanEngine';
import { getCategoryVisual } from '../../utils/categoryVisuals';
import { formatMonthLabel } from '../../utils/format';
import { DollarInput } from './DollarInput';

interface ScheduleEditorPanelProps {
  monthKey: string;
  item: PlannedBudgetItem | null;
  otherScheduledDays: Set<number>;
  onChangeMonthlyTotal: (itemId: string, nextTotal: number) => void;
  onSwitchSplitMode: (itemId: string, nextMode: 'even' | 'custom') => void;
  onChangeCustomAmount: (itemId: string, day: number, nextAmount: number) => void;
  onToggleDate: (itemId: string, day: number) => void;
  onResetToDayOne: (itemId: string) => void;
  onDeleteItem: (itemId: string) => void;
  onSwitchToBudget: () => void;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const ScheduleEditorPanel: React.FC<ScheduleEditorPanelProps> = ({
  monthKey,
  item,
  otherScheduledDays,
  onChangeMonthlyTotal,
  onSwitchSplitMode,
  onChangeCustomAmount,
  onToggleDate,
  onResetToDayOne,
  onDeleteItem,
  onSwitchToBudget,
}) => {
  const [soleDateFeedback, setSoleDateFeedback] = useState(false);

  useEffect(() => {
    setSoleDateFeedback(false);
  }, [item?.id, item?.dates.length]);

  if (!item) {
    return (
      <aside className="rounded-[20px] apple-card p-5 text-center space-y-3">
        <div className="w-10 h-10 rounded-[12px] bg-[var(--surface-nested)] mx-auto flex items-center justify-center text-[var(--text-secondary)]">
          <Calendar className="w-5 h-5" />
        </div>
        <div className="font-display text-[15px] font-semibold text-[var(--text-primary)]">
          No Item Selected
        </div>
        <p className="text-[12.5px] text-[var(--text-secondary)]">
          Add an income or expense item in Monthly Budget to schedule its calendar dates.
        </p>
        <button
          type="button"
          onClick={onSwitchToBudget}
          className="px-4 py-2 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[12.5px] font-semibold apple-transition"
        >
          Open Monthly Budget
        </button>
      </aside>
    );
  }

  const daysInMonth = getDaysInMonth(monthKey);
  const firstWeekday = getMonthFirstWeekday(monthKey);
  const sortedDates = normalizeDates(item.dates, daysInMonth);
  const evenSplits = computeEvenSplitAmounts(item.monthlyTotal, sortedDates.length);
  const perDayBase = evenSplits[0] ?? 0;
  const isIncome = item.kind === 'income';
  const visual = getCategoryVisual(item.name, isIncome ? 'income' : '');
  const isLastRemainingDate = sortedDates.length <= 1;

  const blankSlots = Array.from({ length: firstWeekday }, (_, pos) => pos + 1);
  const dayNumbers = Array.from({ length: daysInMonth }, (_, pos) => pos + 1);

  const dayUnitLabel = sortedDates.length === 1 ? 'day' : 'days';
  const perDayReadout = item.splitMode === 'even'
    ? `${formatDollars(perDayBase)} × ${sortedDates.length} ${dayUnitLabel}`
    : `Custom · ${sortedDates.length} ${dayUnitLabel}`;

  const handleDayClick = (day: number, selected: boolean) => {
    if (selected && isLastRemainingDate) {
      setSoleDateFeedback(true);
      return;
    }
    setSoleDateFeedback(false);
    onToggleDate(item.id, day);
  };

  return (
    <aside
      data-testid="schedule-editor-panel"
      aria-label="Interactive Calendar Schedule Editor"
      className="rounded-[20px] apple-card p-5 space-y-5"
    >
      {/* Selected Item Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-3 min-w-0">
          <span
            aria-hidden="true"
            className="w-9 h-9 rounded-[11px] shrink-0 mt-0.5 flex items-center justify-center"
            style={{
              backgroundColor: `${visual.color}1F`,
              color: visual.color,
            }}
          >
            {visual.icon}
          </span>

          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold uppercase tracking-[0.03em] ${
                  isIncome
                    ? 'bg-[var(--positive-bg)] text-[var(--positive)]'
                    : 'bg-[var(--danger-bg)] text-[var(--danger)]'
                }`}
              >
                {isIncome ? 'Income' : 'Expense'}
              </span>
              <span className="text-[12px] font-medium text-[var(--text-tertiary)]">
                {formatMonthLabel(monthKey, 'short')}
              </span>
            </div>
            <h2
              data-testid="editor-item-name"
              className="font-display text-[18px] font-semibold text-[var(--text-primary)] leading-snug break-words"
            >
              {item.name}
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onResetToDayOne(item.id)}
            className="px-2.5 py-1 rounded-full text-[12px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-nested)] apple-transition"
          >
            Reset to Day 1
          </button>
          <button
            type="button"
            onClick={() => onDeleteItem(item.id)}
            title="Remove item from this month's plan"
            aria-label={`Remove ${item.name}`}
            className="p-1.5 rounded-full text-[var(--text-tertiary)] hover:text-[var(--danger)] hover:bg-[var(--danger-bg)] apple-transition"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Monthly Planned ($) + Live Per Selected Day */}
      <div className="rounded-[14px] bg-[var(--surface-nested)] border border-[var(--border-subtle)] p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-3">
          <label
            htmlFor="editor-monthly-planned-input"
            className="text-[12.5px] font-medium text-[var(--text-secondary)]"
          >
            Monthly Planned ($)
          </label>
          <div className="relative">
            <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[13.5px] font-medium text-[var(--text-tertiary)]">
              $
            </span>
            <DollarInput
              id="editor-monthly-planned-input"
              value={item.monthlyTotal}
              disabled={item.splitMode === 'custom'}
              onChangeValue={(next) => onChangeMonthlyTotal(item.id, next)}
              className={`w-[126px] pl-6 pr-2.5 py-1.5 rounded-[10px] border text-right text-[14px] font-semibold font-mono-num focus:outline-none apple-transition ${
                item.splitMode === 'custom'
                  ? 'bg-transparent border-transparent text-[var(--text-primary)]'
                  : 'bg-[var(--surface)] border-[var(--border)] focus:border-[var(--accent)] text-[var(--text-primary)]'
              }`}
            />
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)] text-[12.5px]">
          <span className="text-[var(--text-secondary)] font-medium">Per Selected Day</span>
          <span
            data-testid="editor-per-day-readout"
            className="font-semibold font-mono-num text-[var(--text-primary)]"
          >
            {perDayReadout}
          </span>
        </div>
      </div>

      {/* Split Mode Segmented Toggle */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-tertiary)]">
            Split Mode
          </span>
          <div
            role="group"
            aria-label="Split Mode"
            className="inline-flex rounded-[10px] bg-[var(--control-bg)] p-[3px]"
          >
            <button
              type="button"
              onClick={() => onSwitchSplitMode(item.id, 'even')}
              className={`px-3 py-1 rounded-[7.5px] text-[12px] apple-transition ${
                item.splitMode === 'even'
                  ? 'apple-pill-active text-[var(--text-primary)] font-semibold'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] font-medium'
              }`}
            >
              Even
            </button>
            <button
              type="button"
              onClick={() => onSwitchSplitMode(item.id, 'custom')}
              className={`px-3 py-1 rounded-[7.5px] text-[12px] apple-transition ${
                item.splitMode === 'custom'
                  ? 'apple-pill-active text-[var(--text-primary)] font-semibold'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] font-medium'
              }`}
            >
              Custom
            </button>
          </div>
        </div>

        {item.splitMode === 'custom' && (
          <div className="rounded-[14px] bg-[var(--surface-nested)] border border-[var(--border-subtle)] p-3 space-y-2 max-h-[190px] overflow-y-auto">
            {sortedDates.map((day) => {
              const dayInputId = `custom-day-${item.id}-${day}`;
              return (
                <div key={day} className="flex items-center justify-between gap-2">
                  <label
                    htmlFor={dayInputId}
                    className="text-[12.5px] font-medium font-mono-num text-[var(--text-secondary)]"
                  >
                    {formatMonthDay(monthKey, day)}
                  </label>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[12.5px] font-medium text-[var(--text-tertiary)]">
                      $
                    </span>
                    <DollarInput
                      id={dayInputId}
                      value={item.customAmounts[day] ?? 0}
                      onChangeValue={(nextAmt) => onChangeCustomAmount(item.id, day, nextAmt)}
                      className="w-[116px] pl-6 pr-2.5 py-1 rounded-[9px] bg-[var(--surface)] border border-[var(--border)] focus:border-[var(--accent)] focus:outline-none text-right text-[13px] font-semibold font-mono-num text-[var(--text-primary)]"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Interactive Monthly Calendar Grid */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-tertiary)]">
            Scheduled Calendar Dates
          </span>
          <span className="text-[11.5px] font-medium font-mono-num text-[var(--text-tertiary)]">
            {`${sortedDates.length} ${dayUnitLabel}`}
          </span>
        </div>

        <div className="grid grid-cols-7 gap-1 text-center">
          {WEEKDAYS.map((wd) => (
            <div
              key={wd}
              className="py-1 text-[11px] font-semibold uppercase tracking-[0.03em] text-[var(--text-tertiary)]"
            >
              {wd}
            </div>
          ))}

          {blankSlots.map((slot) => (
            <div key={`blank_${slot}`} aria-hidden="true" className="min-h-[40px]" />
          ))}

          {dayNumbers.map((day) => {
            const selected = sortedDates.includes(day);
            const hasOtherScheduled = otherScheduledDays.has(day);
            const lockedLastDate = selected && isLastRemainingDate;

            const dayClass = selected
              ? 'bg-[var(--accent)] text-white font-semibold shadow-[0_2px_8px_rgba(0,122,255,0.26)]'
              : 'bg-[var(--surface-nested)] border border-transparent text-[var(--text-primary)] font-medium hover:border-[var(--border-strong)]';

            const dotClass = selected
              ? 'bg-white/80'
              : 'bg-[var(--text-tertiary)]';

            return (
              <button
                key={`day_${day}`}
                type="button"
                data-testid={`calendar-day-${day}`}
                aria-pressed={selected}
                aria-label={`${formatMonthDay(monthKey, day)}${selected ? ' selected' : ''}`}
                title={
                  lockedLastDate
                    ? 'At least 1 scheduled date is required per item'
                    : `Toggle ${formatMonthDay(monthKey, day)}`
                }
                onClick={() => handleDayClick(day, selected)}
                className={`relative min-h-[40px] rounded-[10px] text-[13px] font-mono-num flex items-center justify-center apple-transition ${dayClass}`}
              >
                <span>{day}</span>
                {hasOtherScheduled && (
                  <span
                    aria-hidden="true"
                    className={`absolute bottom-[4px] left-1/2 -translate-x-1/2 w-1 h-1 rounded-full ${dotClass}`}
                  />
                )}
              </button>
            );
          })}
        </div>

        {soleDateFeedback ? (
          <p
            data-testid="sole-date-warning"
            className="text-[12px] font-medium text-[var(--danger)]"
          >
            At least 1 scheduled date is required per item.
          </p>
        ) : (
          isLastRemainingDate && (
            <p className="text-[11.5px] text-[var(--text-tertiary)]">
              Tap another date to split across multiple days. At least 1 date is always required.
            </p>
          )
        )}
      </div>
    </aside>
  );
};
