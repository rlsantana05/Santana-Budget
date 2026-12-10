import React from 'react';
import { motion } from 'framer-motion';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import type { KpiDeltaProps } from '../../../engine/sduiContract';
import { formatCents } from '../../../utils/format';

export const KpiDeltaCard: React.FC<KpiDeltaProps> = ({
  label,
  valueCents,
  deltaPct,
  comparisonLabel,
  tone,
  subtitle,
}) => {
  let badgeClass = 'bg-[var(--control-bg)] text-[var(--text-secondary)]';
  if (tone === 'positive') {
    badgeClass = 'bg-[var(--positive-bg)] text-[var(--positive)]';
  } else if (tone === 'negative') {
    badgeClass = 'bg-[var(--danger-bg)] text-[var(--danger)]';
  }

  let Icon = Minus;
  if (deltaPct > 0.05) Icon = ArrowUpRight;
  else if (deltaPct < -0.05) Icon = ArrowDownRight;

  const formattedPct = `${deltaPct > 0 ? '+' : ''}${deltaPct.toFixed(1)}%`;

  return (
    <motion.div
      data-sdui-component="kpi_delta"
      initial={{ opacity: 0, y: 8, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.22, ease: 'easeOut' }}
      className="rounded-[20px] apple-card p-5 space-y-2"
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="text-[12.5px] font-medium text-[var(--text-secondary)]">
          {label}
        </span>
        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold font-mono-num whitespace-nowrap shrink-0 ${badgeClass}`}>
          <Icon className="w-3 h-3 shrink-0" />
          <span>{formattedPct}</span>
          <span className="font-sans font-medium opacity-85">{comparisonLabel}</span>
        </span>
      </div>

      <div className="font-mono-num text-[26px] font-bold tracking-[-0.03em] text-[var(--text-primary)]">
        {formatCents(valueCents)}
      </div>

      {subtitle && (
        <div className="text-[12px] text-[var(--text-tertiary)]">
          {subtitle}
        </div>
      )}
    </motion.div>
  );
};
