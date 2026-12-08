import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Check, CheckCircle2 } from 'lucide-react';
import type { RebalanceActionProps } from '../../../engine/sduiContract';
import { formatCents } from '../../../utils/format';

interface RebalanceActionCardViewProps extends RebalanceActionProps {
  approved?: boolean;
  onApprove?: (action: RebalanceActionProps) => void;
}

export const RebalanceActionCard: React.FC<RebalanceActionCardViewProps> = ({
  approved = false,
  onApprove,
  ...props
}) => {
  const {
    id,
    fromName,
    toName,
    amountCents,
    fromBeforeCents,
    fromAfterCents,
    toBeforeCents,
    toAfterCents,
    rationale,
  } = props;

  const [draftAmountCents, setDraftAmountCents] = useState(amountCents);

  useEffect(() => {
    setDraftAmountCents(amountCents);
  }, [id, amountCents]);

  const maxTransfer = Math.max(amountCents, fromBeforeCents);
  const liveAmountCents = approved ? amountCents : draftAmountCents;
  const liveFromAfter = approved ? fromAfterCents : fromBeforeCents - draftAmountCents;
  const liveToAfter = approved ? toAfterCents : toBeforeCents + draftAmountCents;

  return (
    <motion.div
      data-sdui-component="rebalance_action"
      initial={{ opacity: 0, y: 8, scale: 0.99 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.22, ease: 'easeOut' }}
      className="rounded-[18px] apple-card p-4.5 space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--text-tertiary)]">
          Envelope Transfer
        </span>
        <span className="font-mono-num text-[14px] font-bold text-[var(--accent)]">
          {formatCents(liveAmountCents)}
        </span>
      </div>

      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2.5">
        <div className="rounded-[12px] bg-[var(--surface-nested)] p-3 min-w-0">
          <div className="text-[11px] text-[var(--text-tertiary)]">From</div>
          <div className="text-[13px] font-semibold text-[var(--text-primary)] truncate">
            {fromName}
          </div>
          <div className="text-[11.5px] font-mono-num text-[var(--text-secondary)] mt-0.5">
            {formatCents(fromBeforeCents)}
            {' -> '}
            <span className="font-semibold text-[var(--text-primary)]">
              {formatCents(liveFromAfter)}
            </span>
          </div>
        </div>

        <div className="w-7 h-7 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
          <ArrowRight className="w-3.5 h-3.5" />
        </div>

        <div className="rounded-[12px] bg-[var(--surface-nested)] p-3 min-w-0">
          <div className="text-[11px] text-[var(--text-tertiary)]">To</div>
          <div className="text-[13px] font-semibold text-[var(--text-primary)] truncate">
            {toName}
          </div>
          <div className="text-[11.5px] font-mono-num text-[var(--text-secondary)] mt-0.5">
            {formatCents(toBeforeCents)}
            {' -> '}
            <span className="font-semibold text-[var(--positive)]">
              {formatCents(liveToAfter)}
            </span>
          </div>
        </div>
      </div>

      {!approved && maxTransfer > 500 && (
        <div className="space-y-1 pt-0.5">
          <div className="flex items-center justify-between text-[11px] text-[var(--text-tertiary)]">
            <span>Adjust transfer amount</span>
            <span className="font-mono-num">
              {formatCents(500)}
              {' – '}
              {formatCents(maxTransfer)}
            </span>
          </div>
          <input
            type="range"
            min={500}
            max={maxTransfer}
            step={500}
            value={Math.min(maxTransfer, Math.max(500, draftAmountCents))}
            onChange={(e) => setDraftAmountCents(Number(e.target.value))}
            aria-label="Adjust transfer amount"
            className="w-full accent-[var(--accent)] cursor-pointer h-1.5"
          />
        </div>
      )}

      <p className="text-[12px] text-[var(--text-secondary)] leading-snug">
        {rationale}
      </p>

      <div className="flex items-center justify-end">
        {approved ? (
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-semibold bg-[var(--positive-bg)] text-[var(--positive)]">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Approved</span>
          </span>
        ) : (
          <button
            type="button"
            onClick={() => onApprove?.({
              ...props,
              amountCents: liveAmountCents,
              fromAfterCents: liveFromAfter,
              toAfterCents: liveToAfter,
            })}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-[12.5px] font-semibold text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] active:scale-[0.98] apple-transition"
          >
            <Check className="w-3.5 h-3.5" />
            <span>Approve Transfer</span>
          </button>
        )}
      </div>
    </motion.div>
  );
};
