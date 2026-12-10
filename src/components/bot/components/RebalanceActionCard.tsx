import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Check, CheckCircle2 } from 'lucide-react';
import { Field, FieldLabel } from '@ui-sdk/react/field';
import {
  Slider,
  SliderControl,
  SliderIndicator,
  SliderThumb,
  SliderTrack,
  SliderValue,
} from '@ui-sdk/react/slider';
import type { RebalanceActionProps } from '../../../engine/sduiContract';
import { previewRebalanceTransfer } from '../../../engine/sduiTools';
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

  const preview = useMemo(
    () => previewRebalanceTransfer(fromBeforeCents, toBeforeCents, draftAmountCents, amountCents),
    [fromBeforeCents, toBeforeCents, draftAmountCents, amountCents],
  );

  const liveAmountCents = approved ? amountCents : draftAmountCents;
  const liveFromAfter = approved ? fromAfterCents : preview.fromAfterCents;
  const liveToAfter = approved ? toAfterCents : preview.toAfterCents;

  return (
    <motion.div
      data-sdui-component="rebalance_action"
      initial={{ opacity: 0, y: 8, scale: 0.99 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.2, ease: 'easeOut' }}
      className="rounded-[6px] surface-card p-5 space-y-3.5"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-tertiary)]">
          Envelope Transfer
        </span>
        <span className="font-mono-num text-[14px] font-semibold text-[var(--text-primary)]">
          {formatCents(liveAmountCents)}
        </span>
      </div>

      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2.5">
        <div className="rounded-[6px] bg-[var(--surface-nested)] border border-[var(--border-subtle)] p-3 min-w-0">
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

        <div className="w-7 h-7 rounded-full bg-[var(--surface-nested)] text-[var(--text-primary)] flex items-center justify-center shrink-0">
          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </div>

        <div className="rounded-[6px] bg-[var(--surface-nested)] border border-[var(--border-subtle)] p-3 min-w-0">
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

      {!approved && preview.maxTransferCents > 500 && (
        <div data-drawer-no-drag className="pt-0.5">
          <Field>
            <Slider
              min={500}
              max={preview.maxTransferCents}
              step={500}
              value={draftAmountCents}
              onValueChange={(next) => {
                const val = Array.isArray(next) ? next[0] : next;
                setDraftAmountCents(val);
              }}
              format={(v) => formatCents(v)}
            >
              <div className="flex items-center justify-between text-[11.5px]">
                <FieldLabel className="text-[var(--text-secondary)]">Adjust transfer amount</FieldLabel>
                <SliderValue className="font-mono-num font-semibold text-[var(--text-primary)]" />
              </div>
              <SliderControl className="relative flex items-center w-full h-9 sm:h-7 touch-none cursor-pointer select-none">
                <SliderTrack className="relative h-1.5 w-full rounded-full bg-[var(--control-bg)]">
                  <SliderIndicator className="h-full rounded-full bg-[var(--accent)]" />
                  <SliderThumb
                    aria-label="Adjust transfer amount"
                    className="block w-4 h-4 rounded-full bg-[var(--surface)] border-2 border-[var(--accent)] shadow-[var(--shadow-pill)] -translate-x-1/2 -translate-y-1/2 top-1/2 [&:has(:focus-visible)]:outline-2 [&:has(:focus-visible)]:outline-offset-2 [&:has(:focus-visible)]:outline-[var(--accent)] data-dragging:scale-110 apple-transition"
                  />
                </SliderTrack>
              </SliderControl>
            </Slider>
          </Field>
        </div>
      )}

      <p className="text-[12px] text-[var(--text-secondary)] leading-snug">
        {rationale}
      </p>

      <div className="flex items-center justify-end">
        {approved ? (
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-semibold bg-[var(--positive-bg)] text-[var(--positive)]">
            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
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
            className="cta-primary inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-[12.5px] font-semibold active:scale-[0.98] apple-transition"
          >
            <Check className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Approve Transfer</span>
          </button>
        )}
      </div>
    </motion.div>
  );
};
