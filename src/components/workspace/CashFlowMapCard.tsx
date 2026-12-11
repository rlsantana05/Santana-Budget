import React, { useState } from 'react';
import {
  AlertCircle, ArrowDown, ArrowRight, FileSpreadsheet, Plus,
} from 'lucide-react';
import type { CashFlowMapProps, DrillDownRef } from '../../engine/sduiContract';
import {
  bpsToCssPercent,
  formatBps,
  formatCents,
  formatMonthLabel,
} from '../../utils/format';

export interface CashFlowMapCardProps {
  data: CashFlowMapProps;
  activeNodeKey?: string | null;
  loading?: boolean;
  error?: string;
  onRetry?: () => void;
  onDrillDown?: (ref: DrillDownRef) => void;
  onAddPaycheck?: () => void;
  onImportCsv?: () => void;
}

export const CashFlowMapCard: React.FC<CashFlowMapCardProps> = ({
  data,
  activeNodeKey = null,
  loading = false,
  error,
  onRetry,
  onDrillDown,
  onAddPaycheck,
  onImportCsv,
}) => {
  const {
    month,
    totalIncomeCents,
    totalAllocatedCents,
    totalSpentCents,
    unallocatedCents,
    shortfallCents,
    isShortfall,
    nodes,
  } = data;
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  if (loading) {
    return (
      <section
        aria-label="Monthly cash-flow routing map"
        aria-busy="true"
        className="surface-card rounded-[10px] p-4 sm:p-5 min-h-[196px] space-y-4"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="h-4 w-44 rounded-[4px] bg-[var(--control-bg)] animate-pulse" />
          <div className="h-6 w-28 rounded-full bg-[var(--control-bg)] animate-pulse" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {['s1', 's2', 's3', 's4'].map((k) => (
            <div key={k} className="h-[112px] rounded-[8px] bg-[var(--control-bg)] animate-pulse" />
          ))}
        </div>
      </section>
    );
  }

  if (error) {
    return (
      <section
        aria-label="Monthly cash-flow routing map"
        className="surface-card rounded-[10px] border-[var(--danger)] p-4 sm:p-5 flex items-center justify-between gap-3 flex-wrap"
      >
        <div className="flex items-center gap-2 text-[13px] font-medium text-[var(--danger)]">
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Cash-flow routing unavailable</span>
        </div>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="px-3 py-1.5 rounded-full text-[12px] font-semibold bg-[var(--danger-bg)] text-[var(--danger)] hover:opacity-85 apple-transition"
          >
            Reload
          </button>
        )}
      </section>
    );
  }

  const isEmpty = totalIncomeCents === 0 && totalAllocatedCents === 0 && totalSpentCents === 0;

  let routingBadgeText = '100% routed';
  let routingBadgeClass = 'bg-[var(--positive-bg)] text-[var(--positive)]';
  if (isShortfall) {
    routingBadgeText = `Shortfall: -${formatCents(shortfallCents)}`;
    routingBadgeClass = 'bg-[var(--danger-bg)] text-[var(--danger)]';
  } else if (unallocatedCents > 0) {
    routingBadgeText = `Unassigned: ${formatCents(unallocatedCents)}`;
    routingBadgeClass = 'bg-[var(--warning-bg)] text-[var(--warning)]';
  }

  const renderNodeButton = (node: (typeof nodes)[number]) => {
    const isOverspent = node.remainingCents < 0;
    const isSelected = activeNodeKey === node.key;
    const isHot = hoveredKey === node.key || isSelected;
    let barColorClass = 'bg-[var(--accent)]';
    if (isOverspent) barColorClass = 'bg-[var(--danger)]';
    else if (node.utilizationBarFillBps >= 8800) barColorClass = 'bg-[var(--warning)]';

    return (
      <button
        key={node.key}
        type="button"
        onMouseEnter={() => setHoveredKey(node.key)}
        onMouseLeave={() => setHoveredKey((curr) => (curr === node.key ? null : curr))}
        onFocus={() => setHoveredKey(node.key)}
        onBlur={() => setHoveredKey((curr) => (curr === node.key ? null : curr))}
        onClick={() => onDrillDown?.(node.drillDownRef)}
        aria-label={`${node.label}: ${formatCents(node.allocatedCents)} planned, ${formatCents(node.spentCents)} spent, ${formatCents(node.remainingCents)} remaining. Inspect line items.`}
        className={`text-left w-full rounded-[8px] p-3.5 border apple-transition flex flex-col justify-between gap-2.5 min-h-[112px] ${
          isHot
            ? 'bg-[var(--row-hover)] border-[var(--accent)]'
            : 'bg-[var(--surface-nested)] border-[var(--border)] hover:border-[var(--border-strong)]'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            {isOverspent && (
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--danger)] shrink-0" aria-hidden="true" />
            )}
            <span className="text-[13px] font-semibold text-[var(--text-primary)] truncate">
              {node.label}
            </span>
          </div>
          <span className="font-mono-num text-[11.5px] font-medium text-[var(--text-tertiary)] shrink-0">
            {formatBps(node.shareBps)}
          </span>
        </div>

        <div className="space-y-1">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[11px] uppercase tracking-[0.04em] font-semibold text-[var(--text-tertiary)]">
              Planned
            </span>
            <span className="font-mono-num text-[14.5px] font-semibold text-[var(--text-primary)]">
              {formatCents(node.allocatedCents)}
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2 text-[12px]">
            <span className="text-[var(--text-secondary)]">
              Spent
              {' '}
              <span className="font-mono-num text-[var(--text-primary)]">{formatCents(node.spentCents)}</span>
            </span>
            <span
              className={`font-mono-num font-semibold ${
                isOverspent ? 'text-[var(--danger)]' : 'text-[var(--positive)]'
              }`}
            >
              {formatCents(node.remainingCents)}
              {' '}
              left
            </span>
          </div>
        </div>

        <div className="h-[4px] w-full rounded-full bg-[var(--control-bg)] overflow-hidden">
          <div
            className={`h-full rounded-full apple-transition ${barColorClass}`}
            style={{ width: bpsToCssPercent(node.utilizationBarFillBps) }}
          />
        </div>
      </button>
    );
  };

  const connectorY = [24, 72, 120, 168];

  return (
    <section
      aria-label="Monthly cash-flow routing map"
      data-sdui-component="cash_flow_map"
      className="surface-card rounded-[10px] p-4 sm:p-5 space-y-4"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display font-semibold text-[15px] text-[var(--text-primary)]">
            Cash-Flow Routing ·
            {' '}
            {formatMonthLabel(month, 'long')}
          </h2>
          <p className="text-[12px] text-[var(--text-tertiary)]">
            Click any bucket to inspect reconciled transactions and categories
          </p>
        </div>
        <span className={`px-2.5 py-1 rounded-full text-[11.5px] font-semibold font-mono-num ${routingBadgeClass}`}>
          {routingBadgeText}
        </span>
      </div>

      {isEmpty ? (
        <div className="rounded-[6px] bg-[var(--surface-nested)] border border-[var(--border-subtle)] min-h-[140px] p-5 flex flex-col items-center justify-center text-center gap-3">
          <p className="text-[13px] font-medium text-[var(--text-secondary)]">
            No cash-flow activity recorded for this month
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {onAddPaycheck && (
              <button
                type="button"
                onClick={onAddPaycheck}
                className="cta-primary inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-[12.5px] font-semibold apple-transition"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Add Paycheck</span>
              </button>
            )}
            {onImportCsv && (
              <button
                type="button"
                onClick={onImportCsv}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-[12.5px] font-medium bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--border-strong)] text-[var(--text-primary)] apple-transition"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
                <span>Import CSV</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        <>
          {/* Desktop (>= 1024px): Income Source -> SVG Connectors -> 4 Bucket Columns */}
          <div className="hidden lg:grid lg:grid-cols-[200px_48px_1fr] items-center gap-0">
            <div className="rounded-[6px] bg-[var(--surface-nested)] border border-[var(--border)] p-4 space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-tertiary)]">
                Monthly Inflows
              </div>
              <div className="font-mono-num text-[22px] font-semibold text-[var(--text-primary)] tabular-nums">
                {formatCents(totalIncomeCents)}
              </div>
              <div className="text-[12px] text-[var(--text-secondary)] flex items-center gap-1">
                <span>{formatCents(totalAllocatedCents)}</span>
                <span>planned</span>
                <ArrowRight className="w-3 h-3 text-[var(--text-tertiary)]" aria-hidden="true" />
              </div>
            </div>

            <svg
              viewBox="0 0 48 192"
              className="w-12 h-32 overflow-visible shrink-0"
              aria-hidden="true"
            >
              {nodes.map((node, idx) => {
                const isHot = hoveredKey === node.key || activeNodeKey === node.key;
                const targetY = connectorY[idx];
                return (
                  <path
                    key={node.key}
                    d={`M 0 96 C 24 96, 24 ${targetY}, 48 ${targetY}`}
                    fill="none"
                    stroke={isHot ? 'var(--accent)' : 'var(--border-strong)'}
                    strokeWidth={isHot ? 2 : 1.5}
                    className="apple-transition"
                  />
                );
              })}
            </svg>

            <div className="grid grid-cols-4 gap-3">
              {nodes.map((node) => renderNodeButton(node))}
            </div>
          </div>

          {/* Tablet (640px - 1023px): Income Banner -> 2x2 Grid */}
          <div className="hidden sm:block lg:hidden space-y-3">
            <div className="rounded-[6px] bg-[var(--surface-nested)] border border-[var(--border)] px-4 py-3 flex items-center justify-between gap-3">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-tertiary)]">
                  Monthly Inflows
                </div>
                <div className="font-mono-num text-[18px] font-semibold text-[var(--text-primary)]">
                  {formatCents(totalIncomeCents)}
                </div>
              </div>
              <div className="text-[12px] text-[var(--text-secondary)] font-mono-num">
                {formatCents(totalAllocatedCents)}
                {' '}
                planned
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {nodes.map((node) => renderNodeButton(node))}
            </div>
          </div>

          {/* Mobile (< 640px): Vertical Connected Stack */}
          <div className="sm:hidden space-y-2">
            <div className="rounded-[6px] bg-[var(--surface-nested)] border border-[var(--border)] px-3.5 py-3 flex items-center justify-between gap-2">
              <span className="text-[12px] font-semibold text-[var(--text-secondary)]">
                Monthly Inflows
              </span>
              <span className="font-mono-num text-[16px] font-semibold text-[var(--text-primary)]">
                {formatCents(totalIncomeCents)}
              </span>
            </div>
            {nodes.map((node) => (
              <div key={node.key} className="space-y-2">
                <div className="flex justify-center text-[var(--text-tertiary)]" aria-hidden="true">
                  <ArrowDown className="w-3.5 h-3.5" />
                </div>
                {renderNodeButton(node)}
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
};
