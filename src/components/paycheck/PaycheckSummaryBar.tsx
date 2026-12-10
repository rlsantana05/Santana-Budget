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

const CashTrajectorySparkline: React.FC<{
  values: number[];
  isHighRisk: boolean;
}> = ({ values, isHighRisk }) => {
  if (values.length < 2) return null;

  const width = 164;
  const height = 44;
  const padX = 4;
  const padY = 6;
  const minVal = Math.min(0, ...values);
  const maxVal = Math.max(...values);
  const span = Math.max(1, maxVal - minVal);

  const coords = values.map((v, idx) => {
    const x = padX + (idx / (values.length - 1)) * (width - padX * 2);
    const y = padY + (1 - (v - minVal) / span) * (height - padY * 2);
    return { x, y };
  });

  const linePath = coords
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${height} L ${coords[0].x.toFixed(1)} ${height} Z`;
  const zeroY = padY + (1 - (0 - minVal) / span) * (height - padY * 2);
  const strokeColor = isHighRisk ? 'var(--danger)' : 'var(--positive)';
  const lastPt = coords[coords.length - 1];

  return (
    <div className="hidden md:flex flex-col items-end gap-1 shrink-0">
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        className="overflow-visible"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="paycheck-spark-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={strokeColor} stopOpacity="0.24" />
            <stop offset="100%" stopColor={strokeColor} stopOpacity="0.0" />
          </linearGradient>
        </defs>
        {minVal < 0 && (
          <line
            x1={padX}
            x2={width - padX}
            y1={zeroY}
            y2={zeroY}
            stroke="var(--danger)"
            strokeOpacity="0.35"
            strokeDasharray="2 3"
          />
        )}
        <path d={areaPath} fill="url(#paycheck-spark-grad)" />
        <path
          d={linePath}
          fill="none"
          stroke={strokeColor}
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle
          cx={lastPt.x}
          cy={lastPt.y}
          r={2.8}
          fill="var(--surface)"
          stroke={strokeColor}
          strokeWidth={1.8}
        />
      </svg>
      <span className="text-[10.5px] font-medium text-[var(--text-tertiary)]">
        Cash trajectory
      </span>
    </div>
  );
};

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

  const sparkValues = [
    startingBuffer,
    ...timeline.rows.map((r) => r.runningBalance),
  ];

  return (
    <section
      aria-label="Paycheck risk and cash summary"
      className="rounded-[6px] surface-card px-5 py-5 sm:px-6 sm:py-5"
    >
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-center justify-between gap-5 min-w-0 flex-1">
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
                <span>{isHighRisk ? 'High Risk' : 'On Track'}</span>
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

          <CashTrajectorySparkline values={sparkValues} isHighRisk={isHighRisk} />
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
