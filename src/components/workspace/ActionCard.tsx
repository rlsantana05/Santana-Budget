import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  Search,
  Sparkles,
} from 'lucide-react';
import type {
  ActionCardKind,
  ActionCardProps,
  DrillDownRef,
  UnifiedProposalAction,
} from '../../engine/sduiContract';
import { formatBps, formatCents } from '../../utils/format';

export interface ActionCardViewProps {
  data: ActionCardProps;
  applied?: boolean;
  onExecute?: (action: UnifiedProposalAction, signature: string) => void;
  onDrillDown?: (ref: DrillDownRef) => void;
  onDismiss?: (signature: string) => void;
}

const KIND_LABELS: Record<ActionCardKind, string> = {
  cash_crunch: 'Cash Crunch',
  subscription_creep: 'Price Creep',
  safe_to_spend_delta: 'Safe-to-Spend',
  rebalance_overspent: 'Rebalance',
  upcoming_bill: 'Upcoming Bill',
  unreviewed_batch: 'Triage Queue',
};

export const ActionCard: React.FC<ActionCardViewProps> = ({
  data,
  applied = false,
  onExecute,
  onDrillDown,
  onDismiss,
}) => {
  const {
    id,
    signature,
    kind,
    severity,
    title,
    rationale,
    impactSummary,
    headlineMetricCents,
    headlineMetricLabel,
    deltaCents,
    deltaBps,
    ctaLabel,
    secondaryCtaLabel = 'Inspect',
    action,
    drillDownRef,
    rebalancePreview,
  } = data;
  const titleId = `action-card-title-${id}`;

  let badgeClass = 'bg-[var(--accent-soft)] text-[var(--accent)]';
  let SeverityIcon = Sparkles;
  if (severity === 'urgent') {
    badgeClass = 'bg-[var(--danger-bg)] text-[var(--danger)]';
    SeverityIcon = AlertCircle;
  } else if (severity === 'suggestion') {
    badgeClass = 'bg-[var(--warning-bg)] text-[var(--warning)]';
    SeverityIcon = AlertTriangle;
  }

  let deltaBadgeText: string | null = null;
  if (deltaCents !== undefined) {
    deltaBadgeText = formatCents(deltaCents, { showSign: true });
  } else if (deltaBps !== undefined) {
    deltaBadgeText = formatBps(deltaBps, { signed: true });
  }

  return (
    <article
      aria-labelledby={titleId}
      data-sdui-component="action_card"
      className="surface-card rounded-[10px] p-4 flex flex-col justify-between gap-3 hover:border-[var(--border-strong)] apple-transition"
    >
      <div className="space-y-2.5">
        {/* Header Row */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className={`w-6 h-6 rounded-[6px] flex items-center justify-center shrink-0 ${badgeClass}`}>
              <SeverityIcon className="w-3.5 h-3.5" aria-hidden="true" />
            </span>
            <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-tertiary)] truncate">
              {KIND_LABELS[kind]}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {deltaBadgeText ? (
              <span className={`px-1.5 py-0.5 rounded-[6px] text-[11px] font-semibold font-mono-num ${badgeClass}`}>
                {deltaBadgeText}
              </span>
            ) : (
              <span
                className="font-mono-num text-[12px] font-semibold text-[var(--text-primary)]"
                title={headlineMetricLabel}
              >
                {formatCents(headlineMetricCents)}
              </span>
            )}
          </div>
        </div>

        {/* Title & Rationale */}
        <div className="space-y-1">
          <h3 id={titleId} className="font-display text-[14.5px] font-semibold text-[var(--text-primary)] leading-snug">
            {title}
          </h3>
          <p className="text-[12.5px] text-[var(--text-secondary)] leading-snug line-clamp-2">
            {rationale}
          </p>
        </div>

        {/* Optional Rebalance Preview */}
        {rebalancePreview && (
          <div className="rounded-[8px] bg-[var(--surface-nested)] border border-[var(--border-subtle)] px-2.5 py-2 space-y-1 text-[11.5px] font-mono-num">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[var(--text-secondary)] truncate">{rebalancePreview.fromName}</span>
              <span className="text-[var(--text-primary)] shrink-0">
                {formatCents(rebalancePreview.fromBeforeCents)}
                {' → '}
                <strong>{formatCents(rebalancePreview.fromAfterCents)}</strong>
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[var(--text-secondary)] truncate">{rebalancePreview.toName}</span>
              <span className="text-[var(--positive)] shrink-0">
                {formatCents(rebalancePreview.toBeforeCents)}
                {' → '}
                <strong>{formatCents(rebalancePreview.toAfterCents)}</strong>
              </span>
            </div>
          </div>
        )}

        <div className="text-[11.5px] font-medium text-[var(--text-tertiary)]">
          {impactSummary}
        </div>
      </div>

      {/* Footer Pills */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
        {applied ? (
          <span className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 min-h-[44px] sm:min-h-[32px] rounded-full text-[12px] font-semibold bg-[var(--positive-bg)] text-[var(--positive)]">
            <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Applied</span>
          </span>
        ) : (
          <button
            type="button"
            onClick={() => onExecute?.(action, signature)}
            className="cta-primary inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 min-h-[44px] sm:min-h-[32px] rounded-full text-[12px] font-semibold apple-transition"
          >
            <span>{ctaLabel}</span>
          </button>
        )}

        <div className="flex items-center gap-1.5">
          {onDrillDown && (
            <button
              type="button"
              onClick={() => onDrillDown(drillDownRef)}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1 px-3 py-1.5 min-h-[44px] sm:min-h-[32px] rounded-full text-[12px] font-medium bg-[var(--surface-nested)] border border-[var(--border)] hover:border-[var(--border-strong)] text-[var(--text-primary)] apple-transition"
            >
              <Search className="w-3 h-3 text-[var(--text-secondary)]" aria-hidden="true" />
              <span>{secondaryCtaLabel}</span>
            </button>
          )}
          {onDismiss && !applied && (
            <button
              type="button"
              onClick={() => onDismiss(signature)}
              className="px-2.5 py-1.5 min-h-[44px] sm:min-h-[32px] rounded-full text-[12px] font-medium text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--control-bg)] apple-transition"
            >
              Dismiss
            </button>
          )}
        </div>
      </div>
    </article>
  );
};

export const ActionCardSkeleton: React.FC = () => (
  <div
    aria-busy="true"
    className="surface-card rounded-[6px] p-4 min-h-[152px] flex flex-col justify-between gap-3"
  >
    <div className="h-3 w-24 rounded-[4px] bg-[var(--control-bg)] animate-pulse" />
    <div className="space-y-2">
      <div className="h-4 w-3/4 rounded-[4px] bg-[var(--control-bg)] animate-pulse" />
      <div className="h-3 w-[90%] rounded-[4px] bg-[var(--control-bg)] animate-pulse" />
    </div>
    <div className="flex items-center gap-2">
      <div className="h-8 w-[88px] rounded-full bg-[var(--control-bg)] animate-pulse" />
      <div className="h-8 w-[88px] rounded-full bg-[var(--control-bg)] animate-pulse" />
    </div>
  </div>
);

export const ActionFeedEmpty: React.FC<{ onAskAssistant?: () => void }> = ({ onAskAssistant }) => (
  <div className="surface-card rounded-[6px] min-h-[72px] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
    <div className="flex items-center gap-2.5">
      <span className="w-6 h-6 rounded-[4px] bg-[var(--positive-bg)] text-[var(--positive)] flex items-center justify-center shrink-0">
        <Check className="w-3.5 h-3.5" aria-hidden="true" />
      </span>
      <span className="text-[13.5px] font-medium text-[var(--text-primary)]">
        All envelopes on pace — no urgent actions
      </span>
    </div>
    {onAskAssistant && (
      <button
        type="button"
        onClick={onAskAssistant}
        className="px-3 py-1.5 rounded-full text-[12px] font-medium bg-[var(--surface-nested)] border border-[var(--border)] hover:border-[var(--border-strong)] text-[var(--text-primary)] apple-transition"
      >
        Ask CFO Bot
      </button>
    )}
  </div>
);

export const ActionFeedError: React.FC<{ onRetry?: () => void }> = ({ onRetry }) => (
  <div className="surface-card rounded-[6px] border-[var(--danger)] min-h-[72px] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
    <div className="flex items-center gap-2.5">
      <span className="w-6 h-6 rounded-[4px] bg-[var(--danger-bg)] text-[var(--danger)] flex items-center justify-center shrink-0">
        <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
      </span>
      <span className="text-[13px] font-medium text-[var(--danger)]">
        Could not load action recommendations
      </span>
    </div>
    {onRetry && (
      <button
        type="button"
        onClick={onRetry}
        className="px-3 py-1.5 rounded-full text-[12px] font-semibold bg-[var(--danger-bg)] text-[var(--danger)] hover:opacity-85 apple-transition"
      >
        Retry
      </button>
    )}
  </div>
);
