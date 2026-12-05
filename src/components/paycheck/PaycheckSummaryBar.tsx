import React from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import {
  formatDollars,
  formatMonthDay,
  type PaycheckTimelineResult,
} from '../../engine/paycheckPlanEngine';

interface PaycheckSummaryBarProps {
  monthKey: string;
  startingBuffer: number;
  timeline: PaycheckTimelineResult;
}

export const PaycheckSummaryBar: React.FC<PaycheckSummaryBarProps> = ({
  monthKey,
  startingBuffer,
  timeline,
}) => {
  const isHighRisk = timeline.riskLevel === 'HIGH';

  let hintText = `Lowest balance stays at ${formatDollars(timeline.lowest, { showSign: true })} all month`;
  if (isHighRisk) {
    const dipDayLabel = formatMonthDay(monthKey, timeline.lowestDay ?? 1);
    hintText = `Balance drops to ${formatDollars(timeline.lowest)} on ${dipDayLabel}`;
  } else if (timeline.lowestDay !== null) {
    const lowDayLabel = formatMonthDay(monthKey, timeline.lowestDay);
    hintText = `Lowest balance stays at ${formatDollars(timeline.lowest, { showSign: true })} on ${lowDayLabel}`;
  }

  const lowestToneClass = timeline.lowest < 0
    ? 'text-[var(--danger)]'
    : 'text-[var(--positive)]';

  const endingToneClass = timeline.ending < 0
    ? 'text-[var(--danger)]'
    : 'text-[var(--text-primary)]';

  return (
    <section
      aria-label="Paycheck risk and cash summary"
      className="rounded-[22px] apple-card px-5 py-5 sm:px-6 sm:py-5"
    >
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-tertiary)]">
              Risk of Overspending
            </span>
            <span
              data-testid="risk-badge"
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11.5px] font-semibold tracking-[0.03em] uppercase ${
                isHighRisk
                  ? 'bg-[var(--danger-bg)] text-[var(--danger)]'
                  : 'bg-[var(--positive-bg)] text-[var(--positive)]'
              }`}
            >
              {isHighRisk ? (
                <AlertTriangle className="w-3.5 h-3.5 stroke-[2.2]" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5 stroke-[2.2]" />
              )}
              <span>{isHighRisk ? 'HIGH RISK' : 'LOW RISK'}</span>
            </span>
          </div>

          <p
            data-testid="risk-hint"
            className={`text-[13.5px] font-medium font-mono-num ${
              isHighRisk ? 'text-[var(--danger)]' : 'text-[var(--text-secondary)]'
            }`}
          >
            {hintText}
          </p>
        </div>

        <div className="grid grid-cols-3 gap-3 sm:gap-7 pt-3.5 lg:pt-0 border-t lg:border-t-0 lg:border-l border-[var(--border-subtle)] lg:pl-7 shrink-0">
          <div className="flex flex-col justify-between">
            <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-tertiary)]">
              Starting Buffer
            </div>
            <div
              data-testid="kpi-starting-buffer"
              className="mt-1 font-hero-num text-[20px] sm:text-[24px] font-semibold leading-tight text-[var(--text-primary)]"
            >
              {formatDollars(startingBuffer)}
            </div>
          </div>

          <div className="flex flex-col justify-between">
            <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-tertiary)]">
              Lowest Balance
            </div>
            <div
              data-testid="kpi-lowest-balance"
              className={`mt-1 font-hero-num text-[20px] sm:text-[24px] font-semibold leading-tight ${lowestToneClass}`}
            >
              {formatDollars(timeline.lowest)}
            </div>
          </div>

          <div className="flex flex-col justify-between">
            <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-tertiary)]">
              Month-End Ending Balance
            </div>
            <div
              data-testid="kpi-ending-balance"
              className={`mt-1 font-hero-num text-[20px] sm:text-[24px] font-semibold leading-tight ${endingToneClass}`}
            >
              {formatDollars(timeline.ending)}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
