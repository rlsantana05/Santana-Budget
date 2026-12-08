import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { SlidersHorizontal } from 'lucide-react';
import type { WhatIfSimProps } from '../../../engine/sduiContract';
import { formatCents } from '../../../utils/format';

const PRESET_AMOUNTS = [10000, 25000, 40000, 75000] as const;

export const WhatIfSimCard: React.FC<WhatIfSimProps> = ({
  scenarioLabel,
  defaultAmountCents,
  maxAmountCents,
  accountName,
  currentCashCents,
  billsBeforePaydayCents,
  safetyCushionCents,
  nextPaydayDate,
  nextPaydayAmountCents,
  categoryName,
  categoryAvailableCents,
}) => {
  const [amountCents, setAmountCents] = useState(defaultAmountCents);

  useEffect(() => {
    setAmountCents(defaultAmountCents);
  }, [defaultAmountCents]);

  const sliderMax = Math.max(1000, maxAmountCents);
  const projectedPrePayday = currentCashCents - billsBeforePaydayCents - amountCents;
  const cushionDelta = projectedPrePayday - safetyCushionCents;
  const postPaydayCash = projectedPrePayday + nextPaydayAmountCents;

  let statusLabel = 'Safe above cushion';
  let statusClass = 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400';
  let barClass = 'bg-emerald-500';
  if (projectedPrePayday < 0) {
    statusLabel = 'Overdraft risk';
    statusClass = 'bg-rose-500/12 text-rose-600 dark:text-rose-400';
    barClass = 'bg-rose-500';
  } else if (projectedPrePayday < safetyCushionCents) {
    statusLabel = 'Dips into cushion';
    statusClass = 'bg-amber-500/12 text-amber-600 dark:text-amber-400';
    barClass = 'bg-amber-500';
  }

  const runwayScale = Math.max(1, currentCashCents, Math.round(safetyCushionCents * 1.5));
  const projectedBarPct = Math.max(
    0,
    Math.min(100, Math.round((Math.max(0, projectedPrePayday) / runwayScale) * 100)),
  );
  const cushionMarkerPct = Math.max(
    4,
    Math.min(96, Math.round((safetyCushionCents / runwayScale) * 100)),
  );

  const categoryAfterCents = categoryAvailableCents !== undefined
    ? categoryAvailableCents - amountCents
    : null;

  return (
    <motion.div
      data-sdui-component="what_if_sim"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: 'easeOut' }}
      className="rounded-[18px] apple-card p-4.5 space-y-4"
    >
      <div className="flex items-start justify-between gap-2.5">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--accent)]">
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Cash Runway Simulator</span>
          </div>
          <div className="mt-0.5 text-[14px] font-semibold text-[var(--text-primary)] truncate">
            {scenarioLabel}
          </div>
          <div className="text-[11.5px] text-[var(--text-tertiary)]">
            {`Modeled against ${accountName} (${formatCents(currentCashCents)} cash, ${formatCents(billsBeforePaydayCents)} bills before payday)`}
          </div>
        </div>
        <span className={`shrink-0 px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${statusClass}`}>
          {statusLabel}
        </span>
      </div>

      {/* Live Amount Readout + Presets + Slider */}
      <div className="rounded-[14px] bg-[var(--control-bg)]/60 border border-[var(--border-subtle)] p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <div className="text-[11px] font-medium text-[var(--text-tertiary)]">Simulated Spend</div>
            <div
              data-testid="whatif-amount-value"
              className="font-display text-[22px] font-bold tracking-tight tabular-nums text-[var(--text-primary)]"
            >
              {formatCents(amountCents)}
            </div>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            {PRESET_AMOUNTS.map((preset) => {
              const clamped = Math.min(sliderMax, preset);
              const isActive = amountCents === clamped;
              return (
                <button
                  key={preset}
                  type="button"
                  data-testid={`whatif-preset-${preset}`}
                  onClick={() => setAmountCents(clamped)}
                  className={`px-2.5 py-1 rounded-full text-[11.5px] font-semibold tabular-nums apple-transition ${
                    isActive
                      ? 'bg-[var(--accent)] text-white shadow-sm'
                      : 'bg-[var(--surface)] border border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {formatCents(preset)}
                </button>
              );
            })}
          </div>
        </div>

        <input
          type="range"
          min={1000}
          max={sliderMax}
          step={2500}
          value={Math.min(sliderMax, Math.max(1000, amountCents))}
          onChange={(e) => setAmountCents(Number(e.target.value))}
          aria-label="Simulate extra spend amount"
          className="w-full accent-[var(--accent)] cursor-pointer h-1.5"
        />

        <div className="flex items-center justify-between text-[11px] text-[var(--text-tertiary)] tabular-nums">
          <span>{formatCents(1000)}</span>
          <span>{formatCents(sliderMax)}</span>
        </div>
      </div>

      {/* Runway Progress Bar with Cushion Marker */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[12px]">
          <span className="text-[var(--text-secondary)]">Pre-payday projected cash</span>
          <span
            data-testid="whatif-projected-cash"
            className="font-semibold tabular-nums text-[var(--text-primary)]"
          >
            {formatCents(projectedPrePayday)}
          </span>
        </div>
        <div className="relative h-2.5 rounded-full bg-[var(--control-bg)] overflow-visible">
          <div
            className={`h-full rounded-full transition-all duration-200 ${barClass}`}
            style={{ width: `${projectedBarPct}%` }}
          />
          <div
            title={`Safety cushion: ${formatCents(safetyCushionCents)}`}
            className="absolute -top-1 -bottom-1 w-[2px] rounded-full bg-[var(--text-primary)]/70"
            style={{ left: `${cushionMarkerPct}%` }}
          />
        </div>
        <div className="flex items-center justify-between text-[11px] text-[var(--text-tertiary)] tabular-nums">
          <span>{`Safety cushion: ${formatCents(safetyCushionCents)}`}</span>
          <span>
            {cushionDelta >= 0
              ? `+${formatCents(cushionDelta)} buffer`
              : `${formatCents(Math.abs(cushionDelta))} short of cushion`}
          </span>
        </div>
      </div>

      {/* Post-Payday Recovery + Optional Envelope Impact */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[12px]">
        <div className="rounded-[12px] bg-[var(--control-bg)]/50 border border-[var(--border-subtle)] px-3 py-2">
          <div className="text-[11px] text-[var(--text-tertiary)]">
            {nextPaydayDate ? `After payday (${nextPaydayDate})` : 'After next paycheck'}
          </div>
          <div className="font-semibold tabular-nums text-[var(--text-primary)]">
            {formatCents(postPaydayCash)}
            {nextPaydayAmountCents > 0 && (
              <span className="text-[11px] font-normal text-emerald-600 dark:text-emerald-400">
                {` (+${formatCents(nextPaydayAmountCents)})`}
              </span>
            )}
          </div>
        </div>

        <div className="rounded-[12px] bg-[var(--control-bg)]/50 border border-[var(--border-subtle)] px-3 py-2">
          <div className="text-[11px] text-[var(--text-tertiary)]">
            {categoryName ? `${categoryName} envelope after` : 'Bills locked before payday'}
          </div>
          <div className="font-semibold tabular-nums text-[var(--text-primary)]">
            {categoryAfterCents !== null
              ? formatCents(categoryAfterCents)
              : formatCents(billsBeforePaydayCents)}
          </div>
        </div>
      </div>
    </motion.div>
  );
};
