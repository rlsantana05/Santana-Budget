import React from 'react';
import { motion } from 'framer-motion';
import type { EnvelopeBarProps } from '../../../engine/sduiContract';
import { formatCents } from '../../../utils/format';

export const EnvelopeBarCard: React.FC<EnvelopeBarProps> = ({
  name,
  spentCents,
  limitCents,
  availableCents,
  pacePct,
  status,
}) => {
  let rawPct = 0;
  if (limitCents > 0) {
    rawPct = Math.round((spentCents / limitCents) * 100);
  } else if (spentCents > 0) {
    rawPct = 100;
  }
  const clampedFillPct = Math.max(0, Math.min(100, rawPct));
  const clampedPace = Math.max(2, Math.min(98, pacePct));

  let barColorClass = 'bg-[var(--positive)]';
  let statusBadgeClass = 'bg-[var(--positive-bg)] text-[var(--positive)]';
  let statusLabel = 'On pace';
  if (status === 'tight') {
    barColorClass = 'bg-[var(--warning)]';
    statusBadgeClass = 'bg-[var(--warning-bg)] text-[var(--warning)]';
    statusLabel = 'Tight';
  } else if (status === 'overspent') {
    barColorClass = 'bg-[var(--danger)]';
    statusBadgeClass = 'bg-[var(--danger-bg)] text-[var(--danger)]';
    statusLabel = 'Overspent';
  }

  return (
    <motion.div
      data-sdui-component="envelope_bar"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: 'easeOut' }}
      className="rounded-[18px] apple-card p-4.5 space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[14px] font-semibold text-[var(--text-primary)] truncate">
            {name}
          </div>
          <div className="text-[12px] text-[var(--text-secondary)] font-mono-num">
            {formatCents(spentCents)}
            {' '}
            of
            {' '}
            {formatCents(limitCents)}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${statusBadgeClass}`}>
            {statusLabel}
          </span>
          <span
            className={`font-mono-num text-[13.5px] font-bold ${
              availableCents < 0 ? 'text-[var(--danger)]' : 'text-[var(--text-primary)]'
            }`}
          >
            {formatCents(availableCents)}
            {' '}
            left
          </span>
        </div>
      </div>

      <div className="relative pt-4 pb-1">
        <div
          className="absolute top-0 -translate-x-1/2 text-[10px] font-semibold text-[var(--text-tertiary)] select-none"
          style={{ left: `${clampedPace}%` }}
        >
          Today
        </div>

        <div className="relative h-2.5 w-full rounded-full bg-[var(--control-bg)] overflow-visible">
          <motion.div
            initial={{ width: 0 }}
            animate={{ width: `${clampedFillPct}%` }}
            transition={{ type: 'spring', stiffness: 180, damping: 24 }}
            className={`h-full rounded-full ${barColorClass}`}
          />
          <div
            aria-label={`Today pace marker at ${pacePct}%`}
            className="absolute -top-1 -bottom-1 w-0.5 rounded-full bg-[var(--text-primary)]/70"
            style={{ left: `${clampedPace}%` }}
          />
        </div>
      </div>
    </motion.div>
  );
};
