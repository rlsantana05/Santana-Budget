import React, { useMemo, useState } from 'react';
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@ui-sdk/react/dialog';
import {
  ArrowLeft, ArrowRight, CheckCircle2, Sparkles, X,
} from 'lucide-react';
import { useBudget } from '../../store/BudgetContext';
import {
  computePaydayRecommendations,
  type PaydayRecommendationItem,
} from '../../engine/cashFlowEngine';
import {
  evaluateCurrencyExpression,
  formatCents,
  formatCentsPlain,
  getTodayISO,
} from '../../utils/format';

interface PaydayRitualDialogProps {
  open: boolean;
  onClose: () => void;
}

export const PaydayRitualDialog: React.FC<PaydayRitualDialogProps> = ({ open, onClose }) => {
  const { currentMonthData, selectedMonth } = useBudget();
  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <DialogBackdrop className="fixed inset-0 z-50 bg-black/35 dark:bg-black/65 backdrop-blur-md transition-opacity duration-150 data-starting-style:opacity-0 data-ending-style:opacity-0" />
      <DialogContent
        className="fixed inset-x-0 bottom-0 sm:inset-0 sm:m-auto h-fit max-h-[88dvh] flex flex-col w-full sm:w-[calc(100%-2rem)] sm:max-w-lg rounded-t-[26px] sm:rounded-[22px] bg-[var(--surface)] border-t sm:border border-[var(--border)] text-[var(--text-primary)] outline-none overflow-hidden transition-[opacity,transform] duration-150 data-starting-style:opacity-0 data-starting-style:translate-y-4 sm:data-starting-style:translate-y-0 sm:data-starting-style:scale-95 data-ending-style:opacity-0 data-ending-style:translate-y-4 sm:data-ending-style:translate-y-0 sm:data-ending-style:scale-95"
        style={{ boxShadow: 'var(--shadow-sheet)' }}
      >
        {open && (
          <PaydayRitualInner
            key={`${selectedMonth}_${currentMonthData.readyToAssign}`}
            onClose={onClose}
          />
        )}
      </DialogContent>
    </Dialog>
  );
};

const STEPS: {
  id: 1 | 2 | 3;
  bucket: PaydayRecommendationItem['bucket'];
  shortLabel: string;
  mobileLabel: string;
  title: string;
  subtitle: string;
}[] = [
  {
    id: 1,
    bucket: 'bills',
    shortLabel: '1 · Bills',
    mobileLabel: '1 · Bills',
    title: 'Step 1 · Cover Upcoming Bills',
    subtitle: 'Protect essentials due before your next paycheck arrives.',
  },
  {
    id: 2,
    bucket: 'goals_debt',
    shortLabel: '2 · Goals & Debt',
    mobileLabel: '2 · Goals',
    title: 'Step 2 · Feed Goals & Card Debt',
    subtitle: 'Put money toward savings goals and paying down old card balances.',
  },
  {
    id: 3,
    bucket: 'flex',
    shortLabel: '3 · Flex',
    mobileLabel: '3 · Flex',
    title: 'Step 3 · Set Everyday Flex',
    subtitle: 'Decide your guilt-free spending for groceries, dining, and life.',
  },
];

const PaydayRitualInner: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const {
    state,
    selectedMonth,
    currentMonthData,
    applyPaydayPlan,
  } = useBudget();

  const initialRta = Math.max(0, currentMonthData.readyToAssign);
  const recommendations = useMemo(
    () => computePaydayRecommendations(state, currentMonthData, getTodayISO()),
    [state, currentMonthData],
  );

  // Pre-fill Step 1 bills automatically up to available cash
  const [drafts, setDrafts] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    let remaining = initialRta;
    for (const item of recommendations) {
      if (item.bucket === 'bills' && item.recommendedCents > 0 && remaining > 0) {
        const give = Math.min(item.recommendedCents, remaining);
        initial[item.categoryId] = formatCentsPlain(give);
        remaining -= give;
      } else {
        initial[item.categoryId] = '';
      }
    }
    return initial;
  });

  const [stepIndex, setStepIndex] = useState<number>(0);

  const parsedAmounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const [catId, raw] of Object.entries(drafts)) {
      const val = raw.trim() ? evaluateCurrencyExpression(raw) : 0;
      if (val !== null && val > 0) {
        map[catId] = val;
      }
    }
    return map;
  }, [drafts]);

  const totalAllocated = Object.values(parsedAmounts).reduce((s, n) => s + n, 0);
  const remainingToPlan = initialRta - totalAllocated;
  const activeStep = STEPS[stepIndex];
  const stepItems = recommendations.filter((r) => r.bucket === activeStep.bucket);

  const handleAutoFillStep = () => {
    let budgetLeft = Math.max(0, remainingToPlan);
    if (budgetLeft <= 0) return;

    setDrafts((prev) => {
      const next = { ...prev };
      for (const item of stepItems) {
        if (budgetLeft <= 0) break;
        const currentVal = parsedAmounts[item.categoryId] ?? 0;
        const needed = Math.max(0, item.recommendedCents - currentVal);
        if (needed > 0) {
          const add = Math.min(needed, budgetLeft);
          next[item.categoryId] = formatCentsPlain(currentVal + add);
          budgetLeft -= add;
        }
      }
      return next;
    });
  };

  const handleClearStep = () => {
    setDrafts((prev) => {
      const next = { ...prev };
      for (const item of stepItems) {
        next[item.categoryId] = '';
      }
      return next;
    });
  };

  const handlePutRemainingHere = (catId: string) => {
    if (remainingToPlan <= 0) return;
    const currentVal = parsedAmounts[catId] ?? 0;
    setDrafts((prev) => ({
      ...prev,
      [catId]: formatCentsPlain(currentVal + remainingToPlan),
    }));
  };

  const handleApply = () => {
    applyPaydayPlan(selectedMonth, parsedAmounts);
    onClose();
  };

  let remainingTone = 'text-[var(--text-primary)]';
  if (remainingToPlan === 0) remainingTone = 'text-[var(--positive)]';
  else if (remainingToPlan < 0) remainingTone = 'text-[var(--danger)]';

  return (
    <>
      {/* Sticky Header */}
      <div className="px-5 pt-3 sm:pt-5 pb-4 border-b border-[var(--border-subtle)] space-y-3 shrink-0">
        <div className="sm:hidden w-9 h-1 rounded-full bg-[var(--border-strong)] mx-auto" />
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-[10px] bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <DialogTitle className="font-display font-semibold text-[16.5px] leading-tight">
                Plan This Cash
              </DialogTitle>
              <DialogDescription className="text-[12px] text-[var(--text-tertiary)] mt-0.5">
                {activeStep.subtitle}
              </DialogDescription>
            </div>
          </div>
          <DialogClose
            aria-label="Close"
            className="p-1.5 rounded-full text-[var(--text-secondary)] hover:bg-[var(--control-bg)] apple-transition"
          >
            <X className="w-4 h-4" />
          </DialogClose>
        </div>

        <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-[14px] bg-[var(--surface-nested)]">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--text-tertiary)]">
              Cash Left to Plan
            </div>
            <div className={`font-mono-num text-[22px] font-bold tracking-[-0.02em] ${remainingTone}`}>
              {formatCents(remainingToPlan)}
            </div>
          </div>
          {remainingToPlan === 0 && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[12px] font-semibold bg-[var(--positive-bg)] text-[var(--positive)]">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Every dollar planned</span>
            </span>
          )}
          {remainingToPlan < 0 && (
            <span className="px-2.5 py-1 rounded-full text-[12px] font-semibold bg-[var(--danger-bg)] text-[var(--danger)]">
              Over by
              {' '}
              {formatCents(Math.abs(remainingToPlan))}
            </span>
          )}
        </div>

        {/* Step Indicator */}
        <div className="grid grid-cols-3 gap-1.5">
          {STEPS.map((st, idx) => (
            <button
              key={st.id}
              type="button"
              onClick={() => setStepIndex(idx)}
              className={`py-1.5 px-2 rounded-lg text-[11.5px] font-semibold truncate apple-transition ${
                stepIndex === idx
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'bg-[var(--surface-nested)] text-[var(--text-tertiary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <span className="sm:hidden">{st.mobileLabel}</span>
              <span className="hidden sm:inline">{st.shortLabel}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Scrollable Step Rows */}
      <div className="p-5 overflow-y-auto space-y-3 flex-1">
        <div className="flex items-center justify-between">
          <h3 className="text-[13px] font-semibold text-[var(--text-secondary)]">
            {activeStep.title}
          </h3>
          <div className="flex items-center gap-2">
            {stepItems.some((i) => i.recommendedCents > 0) && remainingToPlan > 0 && (
              <button
                type="button"
                onClick={handleAutoFillStep}
                className="text-[12px] font-semibold text-[var(--accent)] hover:opacity-80"
              >
                Fill Recommended
              </button>
            )}
            <button
              type="button"
              onClick={handleClearStep}
              className="px-2.5 py-1 rounded-full text-[12px] font-medium text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--control-bg)]"
            >
              Clear
            </button>
          </div>
        </div>

        {stepItems.length === 0 ? (
          <div className="py-8 text-center text-[13px] text-[var(--text-tertiary)] bg-[var(--surface-nested)] rounded-2xl">
            Everything in this step is already covered ✓
          </div>
        ) : (
          <div className="space-y-2">
            {stepItems.map((item) => {
              const inputId = `payday_${item.categoryId}`;
              return (
                <div
                  key={item.categoryId}
                  className="flex items-center justify-between gap-3 p-3 rounded-[14px] bg-[var(--surface-nested)]"
                >
                  <div className="min-w-0">
                    <label
                      htmlFor={inputId}
                      className="block text-[13.5px] font-medium text-[var(--text-primary)] truncate cursor-pointer"
                    >
                      {item.name}
                    </label>
                    <div className="text-[11.5px] text-[var(--text-tertiary)] truncate">
                      {item.reason}
                      {item.recommendedCents > 0
                        ? ` · Rec ${formatCents(item.recommendedCents)}`
                        : ` · Now ${formatCents(item.currentAvailable)}`}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {remainingToPlan > 0 && (
                      <button
                        type="button"
                        onClick={() => handlePutRemainingHere(item.categoryId)}
                        className="px-2.5 py-1.5 rounded-full text-[11px] font-semibold text-[var(--accent)] bg-[var(--accent-soft)] hover:opacity-85"
                        title="Put all remaining cash here"
                      >
                        +Rest
                      </button>
                    )}
                    <div className="relative">
                      <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[12px] text-[var(--text-secondary)] font-mono-num">
                        $
                      </span>
                      <input
                        id={inputId}
                        type="text"
                        inputMode="decimal"
                        placeholder="0.00"
                        value={drafts[item.categoryId] ?? ''}
                        onChange={(e) => {
                          const { value } = e.target;
                          setDrafts((prev) => ({ ...prev, [item.categoryId]: value }));
                        }}
                        className="w-24 pl-6 pr-2.5 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] font-mono-num text-[13px] text-right text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Footer Actions */}
      <div className="px-5 pt-3.5 pb-[max(1rem,env(safe-area-inset-bottom))] sm:pb-4 border-t border-[var(--border-subtle)] bg-[var(--surface)] flex items-center justify-between gap-2 shrink-0">
        <div>
          {stepIndex > 0 && (
            <button
              type="button"
              onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
              className="inline-flex items-center gap-1 px-3.5 py-2 rounded-full text-[13px] font-medium text-[var(--text-secondary)] hover:bg-[var(--control-bg)] apple-transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <DialogClose className="px-3.5 py-2 rounded-full text-[13px] font-medium text-[var(--text-secondary)] hover:bg-[var(--control-bg)] apple-transition">
            Cancel
          </DialogClose>
          {stepIndex < STEPS.length - 1 ? (
            <button
              type="button"
              onClick={() => setStepIndex((i) => Math.min(STEPS.length - 1, i + 1))}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-[13px] font-semibold text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] apple-transition"
            >
              <span>Next</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              type="button"
              disabled={totalAllocated <= 0 || remainingToPlan < 0}
              onClick={handleApply}
              className="px-5 py-2 rounded-full text-[13px] font-semibold text-white bg-[var(--positive)] hover:opacity-90 disabled:opacity-40 apple-transition"
            >
              Apply
              {' '}
              {formatCents(totalAllocated)}
            </button>
          )}
        </div>
      </div>
    </>
  );
};
