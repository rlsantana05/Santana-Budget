import React, { useMemo, useState } from 'react';
import {
  Check,
  RotateCcw,
  Shield,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { useBudget } from '../../store/BudgetContext';
import {
  generateHouseholdIntelligence,
  type HouseholdProposal,
} from '../../engine/insightsEngine';
import { formatCents, getTodayISO } from '../../utils/format';
import { AppDialog, DialogClose, DialogTitle } from '../ui/AppDialog';

function severityDotClass(severity: HouseholdProposal['severity']): string {
  if (severity === 'urgent') return 'bg-[var(--warning)]';
  if (severity === 'suggestion') return 'bg-[var(--accent)]';
  return 'bg-[var(--text-tertiary)]';
}

export const HouseholdCfoCard: React.FC = () => {
  const {
    state,
    currentMonthData,
    selectedMonth,
    approveProposal,
    dismissProposal,
    toggleProtectedCategory,
    resetDismissedProposals,
  } = useBudget();

  const [memoryOpen, setMemoryOpen] = useState(false);

  const todayISO = getTodayISO();
  const intelligence = useMemo(
    () => generateHouseholdIntelligence(state, currentMonthData, selectedMonth, todayISO),
    [state, currentMonthData, selectedMonth, todayISO],
  );

  const { memory, proposals, spendRhythms } = intelligence;
  const visibleProposals = proposals.slice(0, 3);
  const dismissedCount = Object.keys(memory.dismissedProposalSignatures).length;
  const protectedSet = new Set(memory.protectedCategoryIds);

  const selectableCategories = useMemo(() => {
    const groupMap = new Map(state.categoryGroups.map((g) => [g.id, g]));
    return state.categories
      .filter((c) => !c.isCreditCardPayment && !groupMap.get(c.groupId)?.isIncomeGroup)
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [state.categories, state.categoryGroups]);

  return (
    <div className="rounded-[20px] apple-card p-5 space-y-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles className="w-4 h-4 text-[var(--accent)] shrink-0" />
          <h2 className="font-display font-semibold text-[15px] text-[var(--text-primary)] truncate">
            Household CFO
          </h2>
          {visibleProposals.length > 0 ? (
            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--accent-soft)] text-[var(--accent)]">
              {proposals.length}
            </span>
          ) : (
            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--positive-bg)] text-[var(--positive)]">
              All clear
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => setMemoryOpen(true)}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11.5px] font-medium bg-[var(--surface-nested)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] apple-transition shrink-0"
        >
          <Shield className="w-3 h-3" />
          <span>Memory</span>
        </button>
      </div>

      {visibleProposals.length === 0 ? (
        <p className="text-[12.5px] text-[var(--text-secondary)] leading-relaxed">
          {intelligence.quietSummary}
        </p>
      ) : (
        <div className="space-y-2.5">
          {visibleProposals.map((proposal) => (
            <div
              key={proposal.id}
              className="rounded-[14px] bg-[var(--surface-nested)] p-3 space-y-2"
            >
              <div className="flex items-start gap-2">
                <span
                  className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${severityDotClass(proposal.severity)}`}
                />
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="text-[12.5px] font-semibold text-[var(--text-primary)] leading-snug">
                    {proposal.title}
                  </div>
                  <p className="text-[11.5px] text-[var(--text-secondary)] leading-snug">
                    {proposal.rationale}
                  </p>
                  <div className="text-[11px] font-mono-num text-[var(--text-tertiary)]">
                    {proposal.impactSummary}
                  </div>
                </div>
              </div>

              <div className="flex items-center flex-wrap gap-1.5 pt-0.5">
                <button
                  type="button"
                  onClick={() => approveProposal(proposal)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11.5px] font-semibold text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] active:scale-[0.98] apple-transition"
                >
                  <Check className="w-3 h-3" />
                  <span>{proposal.ctaLabel}</span>
                </button>

                {proposal.action.type === 'move_money'
                  && proposal.sourceCategoryId
                  && proposal.sourceCategoryName && (
                    <button
                      type="button"
                      onClick={() => toggleProtectedCategory(proposal.sourceCategoryId!)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11.5px] font-medium bg-[var(--control-bg)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] apple-transition"
                    >
                      <Shield className="w-3 h-3" />
                      <span>
                        Protect
                        {' '}
                        {proposal.sourceCategoryName}
                      </span>
                    </button>
                )}

                <button
                  type="button"
                  onClick={() => dismissProposal(proposal.signature, proposal.title)}
                  className="px-2 py-1 rounded-full text-[11.5px] font-medium text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--control-bg)] apple-transition ml-auto"
                >
                  Dismiss
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {spendRhythms.length > 0 && (
        <div className="pt-2 border-t border-[var(--border-subtle)] space-y-1">
          <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-tertiary)]">
            Learned Rhythm
          </div>
          <div className="text-[12px] text-[var(--text-secondary)] leading-snug">
            {spendRhythms
              .slice(0, 2)
              .map((r) => `${r.categoryName}: ${r.weekendSharePct}% Fri–Sun (${formatCents(r.avgMonthlyCents)}/mo)`)
              .join(' · ')}
          </div>
        </div>
      )}

      <AppDialog open={memoryOpen} onOpenChange={setMemoryOpen}>
        {memoryOpen && (
          <>
            <div className="sm:hidden w-9 h-1 rounded-full bg-[var(--border-strong)] mx-auto mb-3.5" />
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-[10px] bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div>
                  <DialogTitle className="font-display font-semibold text-[16.5px] text-[var(--text-primary)]">
                    Household CFO Memory
                  </DialogTitle>
                  <p className="text-[11.5px] text-[var(--text-tertiary)]">
                    Protected categories are never trimmed automatically
                  </p>
                </div>
              </div>
              <DialogClose
                aria-label="Close"
                className="p-1.5 rounded-full text-[var(--text-secondary)] hover:bg-[var(--control-bg)] apple-transition"
              >
                <X className="w-4 h-4" />
              </DialogClose>
            </div>

            <div className="space-y-4">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-tertiary)] mb-2">
                  Protected Categories (
                  {memory.protectedCategoryIds.length}
                  )
                </div>
                <div className="max-h-60 overflow-y-auto space-y-1.5 pr-1">
                  {selectableCategories.map((cat) => {
                    const isProtected = protectedSet.has(cat.id);
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => toggleProtectedCategory(cat.id)}
                        className={`w-full flex items-center justify-between px-3 py-2 rounded-[12px] text-[13px] apple-transition ${
                          isProtected
                            ? 'bg-[var(--positive-bg)] text-[var(--positive)] font-medium'
                            : 'bg-[var(--surface-nested)] text-[var(--text-primary)] hover:bg-[var(--control-bg)]'
                        }`}
                      >
                        <span className="truncate">{cat.name}</span>
                        <span className="inline-flex items-center gap-1 text-[11.5px] shrink-0 ml-2">
                          {isProtected ? (
                            <>
                              <ShieldCheck className="w-3.5 h-3.5" />
                              <span>Protected</span>
                            </>
                          ) : (
                            <span className="text-[var(--text-tertiary)]">Flexible</span>
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-[var(--border-subtle)] text-[12px] text-[var(--text-secondary)]">
                <span>
                  {memory.approvedProposalCount}
                  {' '}
                  approved ·
                  {' '}
                  {dismissedCount}
                  {' '}
                  dismissed
                </span>
                {dismissedCount > 0 && (
                  <button
                    type="button"
                    onClick={resetDismissedProposals}
                    className="inline-flex items-center gap-1 font-medium text-[var(--accent)] hover:opacity-80"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Restore dismissed</span>
                  </button>
                )}
              </div>
            </div>
          </>
        )}
      </AppDialog>
    </div>
  );
};
