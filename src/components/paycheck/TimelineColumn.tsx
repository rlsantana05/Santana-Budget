import React, { useMemo } from 'react';
import { CalendarDays } from 'lucide-react';
import {
  formatDollars,
  formatMonthDay,
  groupPaycheckTimeline,
  type PaycheckTimelineRow,
  type TimelineGroupMode,
} from '../../engine/paycheckPlanEngine';
import { getCategoryVisual } from '../../utils/categoryVisuals';
import { DollarInput } from './DollarInput';

interface TimelineColumnProps {
  monthKey: string;
  startingBuffer: number;
  rows: PaycheckTimelineRow[];
  groupMode: TimelineGroupMode;
  selectedItemId: string | null;
  onChangeStartingBuffer: (next: number) => void;
  onSelectItem: (itemId: string) => void;
  onSwitchToBudget: () => void;
}

export const TimelineColumn: React.FC<TimelineColumnProps> = ({
  monthKey,
  startingBuffer,
  rows,
  groupMode,
  selectedItemId,
  onChangeStartingBuffer,
  onSelectItem,
  onSwitchToBudget,
}) => {
  const groups = useMemo(
    () => groupPaycheckTimeline(rows, monthKey, groupMode),
    [rows, monthKey, groupMode],
  );

  return (
    <div className="space-y-4">
      {/* Pinned Starting Checking Buffer Card */}
      <div className="rounded-[18px] apple-card p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <label
              htmlFor="starting-buffer-input"
              className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)]"
            >
              Starting Checking Buffer ($)
            </label>
            <p className="text-[12.5px] text-[var(--text-tertiary)] mt-0.5">
              Opening balance before Day 1 deposits and bills
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[14px] font-medium text-[var(--text-tertiary)]">
                $
              </span>
              <DollarInput
                id="starting-buffer-input"
                value={startingBuffer}
                onChangeValue={onChangeStartingBuffer}
                className="w-[140px] pl-7 pr-3 py-2 rounded-[11px] bg-[var(--surface-nested)] border border-[var(--border)] focus:border-[var(--accent)] focus:outline-none text-right text-[14.5px] font-semibold font-mono-num text-[var(--text-primary)] apple-transition"
              />
            </div>

            <button
              type="button"
              onClick={() => onChangeStartingBuffer(0)}
              className="px-3.5 py-2 rounded-full bg-[var(--surface-nested)] hover:bg-[var(--control-bg)] text-[12.5px] font-medium text-[var(--text-primary)] apple-transition"
            >
              Set $0
            </button>
          </div>
        </div>
      </div>

      {/* Grouped Paycheck / Week Cycle Cards */}
      {rows.length === 0 ? (
        <div className="rounded-[20px] apple-card px-6 py-12 text-center space-y-3">
          <div className="w-10 h-10 rounded-[12px] bg-[var(--surface-nested)] mx-auto flex items-center justify-center text-[var(--text-secondary)]">
            <CalendarDays className="w-5 h-5" />
          </div>
          <div className="font-display text-[15px] font-semibold text-[var(--text-primary)]">
            No planned income or expenses this month
          </div>
          <p className="text-[13px] text-[var(--text-secondary)] max-w-sm mx-auto">
            Add paychecks and monthly bills in Monthly Budget to generate your chronological running-balance timeline.
          </p>
          <button
            type="button"
            onClick={onSwitchToBudget}
            className="inline-flex items-center px-4 py-2 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[13px] font-semibold apple-transition"
          >
            Go to Monthly Budget
          </button>
        </div>
      ) : (
        <div data-testid="paycheck-timeline" className="space-y-4">
          {groups.map((group) => (
            <section
              key={group.id}
              data-testid={`timeline-group-${group.id}`}
              className="rounded-[20px] apple-card overflow-hidden"
            >
              {/* Cycle Header Bar */}
              <header className="px-4 sm:px-5 py-3 bg-[var(--surface-nested)]/75 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    aria-hidden="true"
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      group.hasNegativeDip ? 'bg-[var(--danger)]' : 'bg-[var(--positive)]'
                    }`}
                  />
                  <h3 className="font-display text-[14px] font-semibold text-[var(--text-primary)] truncate">
                    {group.label}
                  </h3>
                  <span className="text-[12px] font-medium font-mono-num text-[var(--text-tertiary)] shrink-0">
                    {group.rangeLabel}
                  </span>
                </div>

                <div className="flex items-center gap-2 sm:gap-3 shrink-0 text-[12px] font-mono-num">
                  {group.totalIncome > 0 && (
                    <span className="hidden sm:inline font-semibold text-[var(--positive)]">
                      {`In +${formatDollars(group.totalIncome)}`}
                    </span>
                  )}
                  {group.totalExpense > 0 && (
                    <span className="hidden sm:inline font-medium text-[var(--text-secondary)]">
                      {`Out -${formatDollars(group.totalExpense)}`}
                    </span>
                  )}
                  <span
                    className={`px-2.5 py-0.5 rounded-full font-semibold ${
                      group.hasNegativeDip
                        ? 'bg-[var(--danger-bg)] text-[var(--danger)]'
                        : 'bg-[var(--positive-bg)] text-[var(--positive)]'
                    }`}
                  >
                    {`Low ${formatDollars(group.lowestBalance)}`}
                  </span>
                </div>
              </header>

              {/* Occurrence Rows with In-Card Green/Red Spine & Budget Icons */}
              <div className="divide-y divide-[var(--border-subtle)]">
                {group.rows.map((row, rowIdx) => {
                  const isSelected = row.itemId === selectedItemId;
                  const isPositiveBalance = row.runningBalance >= 0;
                  const prevPositive = rowIdx === 0
                    ? isPositiveBalance
                    : group.rows[rowIdx - 1].runningBalance >= 0;
                  const isIncome = row.kind === 'income';
                  const visual = getCategoryVisual(row.name, isIncome ? 'income' : '');

                  const upperSpineClass = prevPositive
                    ? 'bg-[var(--positive)]'
                    : 'bg-[var(--danger)]';
                  const nodeClass = isPositiveBalance
                    ? 'bg-[var(--positive)]'
                    : 'bg-[var(--danger)]';
                  const lowerSpineClass = isPositiveBalance
                    ? 'bg-[var(--positive)]'
                    : 'bg-[var(--danger)]';

                  return (
                    <button
                      key={row.key}
                      type="button"
                      onClick={() => onSelectItem(row.itemId)}
                      data-testid={`timeline-card-${row.key}`}
                      className={`w-full text-left flex items-stretch gap-2.5 sm:gap-3 px-3 sm:px-4 cursor-pointer apple-transition ${
                        isSelected
                          ? 'bg-[var(--row-selected)]'
                          : 'hover:bg-[var(--row-hover)]'
                      }`}
                    >
                      {/* In-Card Spine Gutter */}
                      <div
                        aria-hidden="true"
                        className="relative w-4 shrink-0 flex items-center justify-center"
                      >
                        {rowIdx > 0 && (
                          <span
                            data-testid={`spine-top-${row.key}`}
                            data-tone={prevPositive ? 'emerald' : 'coral'}
                            className={`absolute left-1/2 -translate-x-1/2 top-0 bottom-1/2 w-[2px] ${upperSpineClass}`}
                          />
                        )}
                        {rowIdx < group.rows.length - 1 && (
                          <span
                            data-testid={`spine-bottom-${row.key}`}
                            data-tone={isPositiveBalance ? 'emerald' : 'coral'}
                            className={`absolute left-1/2 -translate-x-1/2 top-1/2 bottom-0 w-[2px] ${lowerSpineClass}`}
                          />
                        )}
                        <span
                          data-testid={`spine-dot-${row.key}`}
                          data-tone={isPositiveBalance ? 'emerald' : 'coral'}
                          className={`relative z-10 w-2.5 h-2.5 rounded-full ring-2 ring-[var(--surface)] ${nodeClass}`}
                        />
                      </div>

                      {/* Row Content */}
                      <div className="flex-1 min-w-0 py-3 flex items-center justify-between gap-2.5 sm:gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="shrink-0 px-2 py-0.5 rounded-[7px] bg-[var(--surface-nested)] text-[11.5px] font-medium font-mono-num text-[var(--text-secondary)]">
                            {formatMonthDay(monthKey, row.day)}
                          </span>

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

                          <span className="font-medium text-[14px] text-[var(--text-primary)] truncate">
                            {row.name}
                          </span>

                          {row.occurrenceCount > 1 && (
                            <span className="shrink-0 px-2 py-0.5 rounded-full bg-[var(--surface-nested)] text-[11px] font-medium font-mono-num text-[var(--text-secondary)]">
                              {`${row.occurrenceIndex}/${row.occurrenceCount}`}
                            </span>
                          )}
                        </div>

                        <div className="text-right shrink-0 space-y-0.5">
                          <div
                            className={`text-[14px] font-semibold font-mono-num ${
                              isIncome ? 'text-[var(--positive)]' : 'text-[var(--text-primary)]'
                            }`}
                          >
                            {formatDollars(row.signedAmount, { showSign: true })}
                          </div>
                          <div
                            className={`text-[12px] font-mono-num ${
                              isPositiveBalance
                                ? 'text-[var(--text-secondary)] font-normal'
                                : 'text-[var(--danger)] font-semibold'
                            }`}
                          >
                            {`Bal: ${formatDollars(row.runningBalance)}`}
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
};
