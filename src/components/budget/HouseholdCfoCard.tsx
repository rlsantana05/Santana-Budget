import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  RotateCcw,
  Shield,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useBudget } from '../../store/BudgetContext';
import { inferCategoryTier } from '../../engine/budgetEngine';
import {
  computeAccountCashFlow,
  getPrimaryCheckingAccount,
} from '../../engine/cashFlowEngine';
import {
  generateHouseholdIntelligence,
  type HouseholdProposal,
} from '../../engine/insightsEngine';
import { formatCents, formatShortDate, getTodayISO } from '../../utils/format';
import { AppDialog, DialogClose, DialogTitle } from '../ui/AppDialog';

function severityDotClass(severity: HouseholdProposal['severity']): string {
  if (severity === 'urgent') return 'bg-[var(--warning)]';
  if (severity === 'suggestion') return 'bg-[var(--accent)]';
  return 'bg-[var(--text-tertiary)]';
}

export const HouseholdCfoCard: React.FC = () => {
  const {
    state,
    accountBalances,
    currentMonthData,
    selectedMonth,
    setActiveView,
    approveProposal,
    dismissProposal,
    toggleProtectedCategory,
    resetDismissedProposals,
  } = useBudget();

  const [memoryOpen, setMemoryOpen] = useState(false);
  const [showAllProposals, setShowAllProposals] = useState(false);
  const [copied, setCopied] = useState(false);

  const todayISO = getTodayISO();
  const intelligence = useMemo(
    () => generateHouseholdIntelligence(state, currentMonthData, selectedMonth, todayISO),
    [state, currentMonthData, selectedMonth, todayISO],
  );

  const primaryChecking = useMemo(
    () => getPrimaryCheckingAccount(state.accounts),
    [state.accounts],
  );
  const cashFlow = useMemo(() => {
    if (!primaryChecking) return null;
    return computeAccountCashFlow(state, primaryChecking.id, todayISO, 21, currentMonthData);
  }, [state, primaryChecking, todayISO, currentMonthData]);

  const flexHighlights = useMemo(() => {
    const groupMap = new Map(state.categoryGroups.map((g) => [g.id, g]));
    return state.categories
      .filter((c) => !c.isCreditCardPayment)
      .filter((c) => {
        const grp = groupMap.get(c.groupId);
        return !grp?.isIncomeGroup && inferCategoryTier(c, grp) === 'flex';
      })
      .map((c) => ({
        id: c.id,
        name: c.name,
        left: currentMonthData.categories[c.id]?.available ?? 0,
      }))
      .filter((c) => c.left !== 0)
      .slice(0, 3);
  }, [state.categories, state.categoryGroups, currentMonthData.categories]);

  const offBudgetOrSavings = useMemo(() => {
    const offBudget = state.accounts.find((a) => !a.closed && a.includeInBudget === false);
    if (offBudget) {
      return {
        label: offBudget.name,
        balance: accountBalances[offBudget.id]?.workingBalance ?? 0,
      };
    }
    const savings = state.accounts.find((a) => !a.closed && a.type === 'savings');
    if (savings) {
      return {
        label: savings.name,
        balance: accountBalances[savings.id]?.workingBalance ?? 0,
      };
    }
    return null;
  }, [state.accounts, accountBalances]);

  let billsLine = 'No upcoming bills';
  let billsTone = 'text-[var(--text-secondary)]';
  if (cashFlow && cashFlow.totalBillsBeforePaycheck > 0) {
    if (cashFlow.unfundedBillsBeforePaycheck > 0) {
      billsLine = `${formatCents(cashFlow.unfundedBillsBeforePaycheck)} to plan`;
      billsTone = 'text-[var(--warning)]';
    } else {
      billsLine = 'All funded ✓';
      billsTone = 'text-[var(--positive)]';
    }
  }

  const nextPaydaySummary = cashFlow?.nextPaydaySummary;
  let nextPaydayLine = 'Not scheduled';
  if (nextPaydaySummary) {
    const countSuffix = nextPaydaySummary.count > 1 ? ` (${nextPaydaySummary.count})` : '';
    nextPaydayLine = `+${formatCents(nextPaydaySummary.totalAmount)}${countSuffix} · ${formatShortDate(nextPaydaySummary.date)}`;
  }

  const flexSummary = flexHighlights.length > 0
    ? flexHighlights.map((f) => `${f.name} ${formatCents(f.left)}`).join(' · ')
    : 'None planned yet';

  const handleCopyPulse = async () => {
    const lines = [
      'Household Money Brief',
      `• Bills: ${billsLine}`,
      `• Next Payday: ${nextPaydayLine}`,
      `• Everyday Spending: ${flexSummary}`,
      ...(offBudgetOrSavings
        ? [`• ${offBudgetOrSavings.label}: ${formatCents(offBudgetOrSavings.balance)}`]
        : []),
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors in restricted contexts
    }
  };

  const { memory, proposals, spendRhythms } = intelligence;
  const visibleProposals = showAllProposals ? proposals : proposals.slice(0, 2);
  const remainingProposalCount = proposals.length - visibleProposals.length;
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
    <div className="rounded-[6px] surface-card p-5 space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <h2 className="font-display font-semibold text-[15px] text-[var(--text-primary)] truncate">
            Brief
          </h2>
          {proposals.length > 0 ? (
            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--control-bg)] text-[var(--text-primary)]">
              {proposals.length}
            </span>
          ) : (
            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--positive-bg)] text-[var(--positive)]">
              All clear
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={handleCopyPulse}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--control-bg)] apple-transition"
            title="Copy quick summary to share"
          >
            {copied ? (
              <>
                <Check className="w-3 h-3 text-[var(--positive)]" />
                <span className="text-[var(--positive)]">Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3 h-3" />
                <span>Copy</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setMemoryOpen(true)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--control-bg)] apple-transition"
            title="Protected categories and dismissed suggestions"
          >
            <Shield className="w-3 h-3" />
            <span>Rules</span>
          </button>
        </div>
      </div>

      {/* Pulse Rows */}
      <div className="divide-y divide-[var(--border-subtle)] text-[12.5px]">
        <div className="flex items-center justify-between gap-2 py-2 first:pt-0">
          <span className="text-[var(--text-tertiary)] shrink-0">Bills</span>
          <button
            type="button"
            onClick={() => setActiveView('cash')}
            className={`font-medium text-right truncate hover:underline ${billsTone}`}
          >
            {billsLine}
          </button>
        </div>

        <div className="flex items-center justify-between gap-2 py-2">
          <span className="text-[var(--text-tertiary)] shrink-0">Next payday</span>
          <span className="font-mono-num font-medium text-[var(--text-primary)] text-right truncate">
            {nextPaydayLine}
          </span>
        </div>

        {offBudgetOrSavings && (
          <div className="flex items-center justify-between gap-2 py-2 last:pb-0">
            <span className="text-[var(--text-tertiary)] truncate">{offBudgetOrSavings.label}</span>
            <span className="font-mono-num font-semibold text-[var(--text-primary)] shrink-0">
              {formatCents(offBudgetOrSavings.balance)}
            </span>
          </div>
        )}
      </div>

      {/* Actionable Proposals */}
      {visibleProposals.length === 0 ? (
        <p className="pt-2 border-t border-[var(--border-subtle)] text-[12.5px] text-[var(--text-secondary)] leading-relaxed">
          Everything is funded and on pace.
        </p>
      ) : (
        <div className="pt-2.5 border-t border-[var(--border-subtle)] space-y-2.5">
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
                </div>
              </div>

              <div className="flex items-center flex-wrap gap-1.5 pt-0.5">
                <button
                  type="button"
                  onClick={() => approveProposal(proposal)}
                  className="cta-primary inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11.5px] font-semibold active:scale-[0.98] apple-transition"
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

          {remainingProposalCount > 0 && (
            <button
              type="button"
              onClick={() => setShowAllProposals(true)}
              className="w-full text-center py-1 text-[12px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] apple-transition"
            >
              {`Show ${remainingProposalCount} more`}
            </button>
          )}
        </div>
      )}

      {/* Rules & Memory Dialog */}
      <AppDialog open={memoryOpen} onOpenChange={setMemoryOpen}>
        {memoryOpen && (
          <>
            <div className="sm:hidden w-9 h-1 rounded-full bg-[var(--border-strong)] mx-auto mb-3.5" />
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-[10px] bg-[var(--surface-nested)] text-[var(--text-primary)] flex items-center justify-center">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div>
                  <DialogTitle className="font-display font-semibold text-[16.5px] text-[var(--text-primary)]">
                    Protected Categories & Rules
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
                <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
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

              {spendRhythms.length > 0 && (
                <div className="pt-3 border-t border-[var(--border-subtle)] space-y-1">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-tertiary)]">
                    Observed Spend Rhythm
                  </div>
                  <div className="text-[12px] text-[var(--text-secondary)] leading-snug">
                    {spendRhythms
                      .slice(0, 2)
                      .map((r) => `${r.categoryName}: ${r.weekendSharePct}% Fri–Sun (${formatCents(r.avgMonthlyCents)}/mo)`)
                      .join(' · ')}
                  </div>
                </div>
              )}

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
                    className="inline-flex items-center gap-1 font-medium text-[var(--text-primary)] hover:opacity-80"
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
