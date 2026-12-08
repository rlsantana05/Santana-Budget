import React from 'react';
import { motion } from 'framer-motion';
import type { TxSliceProps } from '../../../engine/sduiContract';
import { formatCents, formatCompactDate } from '../../../utils/format';

export const TxSliceCard: React.FC<TxSliceProps> = ({ title, rows }) => (
  <motion.div
    data-sdui-component="tx_slice"
    initial={{ opacity: 0, y: 8 }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ duration: 0.22, ease: 'easeOut' }}
    className="rounded-[18px] apple-card overflow-hidden"
  >
    <div className="px-4.5 py-3 border-b border-[var(--border-subtle)] flex items-center justify-between">
      <span className="text-[13.5px] font-semibold text-[var(--text-primary)]">{title}</span>
      <span className="text-[11.5px] text-[var(--text-tertiary)]">
        {rows.length}
        {' '}
        {rows.length === 1 ? 'item' : 'items'}
      </span>
    </div>

    {rows.length === 0 ? (
      <div className="px-4.5 py-4 text-[12.5px] text-[var(--text-tertiary)]">
        No matching transactions found.
      </div>
    ) : (
      <div className="divide-y divide-[var(--border-subtle)]">
        {rows.map((row, idx) => (
          <motion.div
            key={row.id}
            initial={{ opacity: 0, x: -6 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.16, delay: idx * 0.03 }}
            className="px-4.5 py-2.5 grid grid-cols-[1fr_auto] sm:grid-cols-[1.4fr_auto_auto_auto] items-center gap-3 text-[12.5px]"
          >
            <div className="min-w-0">
              <div className="font-medium text-[var(--text-primary)] truncate">
                {row.merchant}
              </div>
              <div className="sm:hidden text-[11px] text-[var(--text-tertiary)] truncate">
                {formatCompactDate(row.date)}
                {' · '}
                {row.categoryName}
              </div>
            </div>

            <span className="hidden sm:inline text-[11.5px] text-[var(--text-tertiary)] whitespace-nowrap">
              {formatCompactDate(row.date)}
            </span>

            <span className="hidden sm:inline px-2 py-0.5 rounded-full bg-[var(--surface-nested)] text-[11px] text-[var(--text-secondary)] truncate max-w-[130px]">
              {row.categoryName}
            </span>

            <span
              className={`font-mono-num font-semibold text-right whitespace-nowrap ${
                row.amountCents > 0 ? 'text-[var(--positive)]' : 'text-[var(--text-primary)]'
              }`}
            >
              {formatCents(row.amountCents)}
            </span>
          </motion.div>
        ))}
      </div>
    )}
  </motion.div>
);
