import React, { useMemo, useState } from 'react';
import { Check, Copy, HeartHandshake } from 'lucide-react';
import { useBudget } from '../../store/BudgetContext';
import { inferCategoryTier } from '../../engine/budgetEngine';
import {
  computeAccountCashFlow,
  getPrimaryCheckingAccount,
} from '../../engine/cashFlowEngine';
import { formatCents, formatShortDate, getTodayISO } from '../../utils/format';

export const HouseholdPulseCard: React.FC = () => {
  const {
    state,
    accountBalances,
    currentMonthData,
    setActiveView,
  } = useBudget();

  const [copied, setCopied] = useState(false);

  const todayISO = getTodayISO();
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

  let billsLine = 'No upcoming bills scheduled';
  let billsTone = 'text-[var(--text-secondary)]';
  if (cashFlow && cashFlow.totalBillsBeforePaycheck > 0) {
    if (cashFlow.unfundedBillsBeforePaycheck > 0) {
      billsLine = `${formatCents(cashFlow.unfundedBillsBeforePaycheck)} still to plan`;
      billsTone = 'text-[var(--warning)]';
    } else {
      billsLine = 'All upcoming bills funded ✓';
      billsTone = 'text-[var(--positive)]';
    }
  }

  const nextPaydaySummary = cashFlow?.nextPaydaySummary;
  let nextPaydayLine = 'Not scheduled yet';
  if (nextPaydaySummary) {
    const countSuffix = nextPaydaySummary.count > 1 ? ` (${nextPaydaySummary.count} deposits)` : '';
    nextPaydayLine = `+${formatCents(nextPaydaySummary.totalAmount)}${countSuffix} on ${formatShortDate(nextPaydaySummary.date)}`;
  }

  const flexSummary = flexHighlights.length > 0
    ? flexHighlights.map((f) => `${f.name} ${formatCents(f.left)}`).join(' · ')
    : 'None planned yet';

  const handleCopyPulse = async () => {
    const lines = [
      'Household Money Pulse',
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

  return (
    <div className="rounded-[20px] apple-card p-5 space-y-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <HeartHandshake className="w-4 h-4 text-[var(--positive)] shrink-0" />
          <h2 className="font-display font-semibold text-[15px] text-[var(--text-primary)]">
            Household Pulse
          </h2>
        </div>
        <button
          type="button"
          onClick={handleCopyPulse}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11.5px] font-medium bg-[var(--surface-nested)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] apple-transition"
          title="Copy a quick 4-line update to share with your partner"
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
      </div>

      <div className="space-y-2.5 text-[12.5px]">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[var(--text-tertiary)] shrink-0">Bills</span>
          <button
            type="button"
            onClick={() => setActiveView('cash')}
            className={`font-medium text-right truncate hover:underline ${billsTone}`}
          >
            {billsLine}
          </button>
        </div>

        <div className="flex items-center justify-between gap-2">
          <span className="text-[var(--text-tertiary)] shrink-0">Next Payday</span>
          <span className="font-mono-num font-medium text-[var(--text-primary)] text-right truncate">
            {nextPaydayLine}
          </span>
        </div>

        <div className="flex items-start justify-between gap-3">
          <span className="text-[var(--text-tertiary)] shrink-0">Everyday Spending</span>
          <span className="text-[var(--text-primary)] text-right leading-snug">
            {flexSummary}
          </span>
        </div>

        {offBudgetOrSavings && (
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]">
            <span className="text-[var(--text-tertiary)] truncate">{offBudgetOrSavings.label}</span>
            <span className="font-mono-num font-semibold text-[var(--text-primary)] shrink-0">
              {formatCents(offBudgetOrSavings.balance)}
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
