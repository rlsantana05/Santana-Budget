import React from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  ChevronRight,
  Minus,
} from 'lucide-react';
import type { DrillDownRef, MetricBlockProps, MetricUnit } from '../../engine/sduiContract';
import { formatBps, formatCents } from '../../utils/format';

export interface MetricBlockCardProps {
  data: MetricBlockProps;
  active?: boolean;
  drawerId?: string;
  loading?: boolean;
  error?: string;
  onRetry?: () => void;
  onDrillDown?: (ref: DrillDownRef) => void;
  onSelect?: () => void;
}

function formatMetricValue(value: number, unit: MetricUnit): string {
  if (unit === 'currency_cents') return formatCents(value);
  if (unit === 'days') return `${value} days`;
  if (unit === 'percent_bps') return formatBps(value);
  return String(value);
}

function formatMetricDelta(deltaValue: number | undefined, deltaBps: number | undefined, unit: MetricUnit): string | null {
  if (deltaBps !== undefined) {
    return formatBps(deltaBps, { signed: true });
  }
  if (deltaValue === undefined) return null;
  if (unit === 'currency_cents') return formatCents(deltaValue, { showSign: true });
  if (unit === 'days') return `${deltaValue > 0 ? `+${deltaValue}` : deltaValue}d`;
  if (unit === 'percent_bps') return formatBps(deltaValue, { signed: true });
  return deltaValue > 0 ? `+${deltaValue}` : String(deltaValue);
}

export const MetricBlockCard: React.FC<MetricBlockCardProps> = ({
  data,
  active = false,
  drawerId,
  loading = false,
  error,
  onRetry,
  onDrillDown,
  onSelect,
}) => {
  const {
    id,
    label,
    unit,
    value,
    deltaValue,
    deltaBps,
    comparisonLabel,
    tone,
    subtitle,
    drillDownRef,
  } = data;
  if (loading) {
    return (
      <div
        aria-busy="true"
        className="surface-card rounded-[10px] p-4 min-h-[104px] flex flex-col justify-between gap-2.5"
      >
        <div className="h-3 w-24 rounded-[4px] bg-[var(--control-bg)] animate-pulse" />
        <div className="h-7 w-28 rounded-[4px] bg-[var(--control-bg)] animate-pulse" />
        <div className="h-3 w-32 rounded-[4px] bg-[var(--control-bg)] animate-pulse" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="surface-card rounded-[10px] border-[var(--danger)] p-4 min-h-[104px] flex flex-col justify-between gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[12px] font-medium text-[var(--text-secondary)]">{label}</span>
          <AlertTriangle className="w-3.5 h-3.5 text-[var(--danger)] shrink-0" aria-hidden="true" />
        </div>
        <div className="text-[13px] font-medium text-[var(--danger)]">Unavailable</div>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="self-start px-2.5 py-1 rounded-full text-[11.5px] font-semibold bg-[var(--danger-bg)] text-[var(--danger)] hover:opacity-85 apple-transition"
          >
            Retry
          </button>
        )}
      </div>
    );
  }

  const isUnreviewedMetric = id.includes('unreviewed');
  const isCaughtUp = isUnreviewedMetric && value === 0;
  const formattedValue = formatMetricValue(value, unit);
  const deltaText = formatMetricDelta(deltaValue, deltaBps, unit);

  let toneBadgeClass = 'bg-[var(--control-bg)] text-[var(--text-secondary)]';
  let ToneIcon = Minus;
  if (tone === 'positive') {
    toneBadgeClass = 'bg-[var(--positive-bg)] text-[var(--positive)]';
    ToneIcon = ArrowUpRight;
  } else if (tone === 'negative') {
    toneBadgeClass = 'bg-[var(--danger-bg)] text-[var(--danger)]';
    ToneIcon = ArrowDownRight;
  }

  const isInteractive = Boolean((drillDownRef && onDrillDown) || onSelect);

  const handleClick = () => {
    if (onSelect) {
      onSelect();
      return;
    }
    if (drillDownRef && onDrillDown) {
      onDrillDown(drillDownRef);
    }
  };

  const innerContent = (
    <>
      <div className="flex items-center justify-between gap-2 w-full">
        <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--text-secondary)] truncate">
          {isUnreviewedMetric && value > 0 && (
            <span
              className="w-1.5 h-1.5 rounded-full bg-[var(--triage-unreviewed)] shrink-0"
              aria-hidden="true"
            />
          )}
          <span className="truncate">{label}</span>
        </span>
        {isInteractive && (
          <ChevronRight
            className="w-3.5 h-3.5 text-[var(--text-tertiary)] shrink-0 group-hover:text-[var(--text-primary)] apple-transition"
            aria-hidden="true"
          />
        )}
      </div>

      <div className="font-hero-num text-[24px] sm:text-[26px] font-semibold leading-tight text-[var(--text-primary)] tabular-nums truncate">
        {formattedValue}
      </div>

      <div className="flex items-center gap-2 min-h-[20px] flex-wrap">
        {isCaughtUp && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[6px] text-[11px] font-semibold bg-[var(--positive-bg)] text-[var(--positive)]">
            <CheckCircle2 className="w-3 h-3 shrink-0" aria-hidden="true" />
            <span>All caught up</span>
          </span>
        )}
        {!isCaughtUp && deltaText && (
          <span className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-[6px] text-[11px] font-semibold font-mono-num ${toneBadgeClass}`}>
            <ToneIcon className="w-3 h-3 shrink-0" aria-hidden="true" />
            <span>{deltaText}</span>
          </span>
        )}
        {!isCaughtUp && comparisonLabel && (
          <span className="text-[11.5px] text-[var(--text-secondary)] truncate">
            {comparisonLabel}
          </span>
        )}
        {!isCaughtUp && !comparisonLabel && subtitle && (
          <span className="text-[11.5px] text-[var(--text-tertiary)] truncate">
            {subtitle}
          </span>
        )}
      </div>
    </>
  );

  const sharedClassName = `group text-left w-full rounded-[6px] p-4 min-h-[96px] flex flex-col justify-between gap-2 apple-transition ${
    active
      ? 'bg-[var(--accent-soft)] border border-[var(--accent)]'
      : 'surface-card hover:border-[var(--border-strong)] hover:bg-[var(--row-hover)]'
  }`;

  if (isInteractive) {
    return (
      <button
        type="button"
        data-sdui-component="metric_block"
        onClick={handleClick}
        aria-expanded={drillDownRef ? active : undefined}
        aria-controls={drillDownRef && drawerId ? drawerId : undefined}
        className={sharedClassName}
      >
        {innerContent}
      </button>
    );
  }

  return (
    <div data-sdui-component="metric_block" className={sharedClassName}>
      {innerContent}
    </div>
  );
};
