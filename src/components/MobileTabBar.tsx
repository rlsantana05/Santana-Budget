import React from 'react';
import {
  CalendarClock,
  Compass,
  Landmark,
  Layers,
  Plus,
} from 'lucide-react';
import { buildPaycheckTimeline } from '../engine/paycheckPlanEngine';
import { useBudget } from '../store/BudgetContext';

export const MobileTabBar: React.FC = () => {
  const {
    state,
    accountSummary,
    selectedMonth,
    getPaycheckPlanMonth,
    activeView,
    activeAccountId,
    setActiveView,
    openAccountView,
    openAddTransaction,
    setIsAddAccountOpen,
  } = useBudget();

  const paycheckPlan = getPaycheckPlanMonth(selectedMonth);
  const paycheckTimeline = buildPaycheckTimeline(paycheckPlan.startingBuffer, paycheckPlan.items);
  const paycheckHighRisk = paycheckTimeline.riskLevel === 'HIGH';

  const handleAdd = () => {
    if (state.accounts.length === 0) {
      setIsAddAccountOpen(true);
    } else {
      openAddTransaction(
        activeView === 'account' && activeAccountId !== 'all' ? activeAccountId : undefined,
      );
    }
  };

  return (
    <nav
      aria-label="Mobile navigation"
      className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-[var(--surface)]/92 apple-vibrancy border-t border-[var(--border-subtle)] pb-[max(0.5rem,env(safe-area-inset-bottom))]"
    >
      <div className="grid grid-cols-5 items-center h-[60px] px-1.5 max-w-md mx-auto">
        <button
          type="button"
          onClick={() => setActiveView('workspace')}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-1 py-1.5 rounded-[6px] apple-transition ${
            activeView === 'workspace'
              ? 'text-[var(--text-primary)] font-semibold'
              : 'text-[var(--text-tertiary)] font-medium'
          }`}
        >
          <Compass
            className={`w-[20px] h-[20px] stroke-[1.8] ${
              activeView === 'workspace' ? 'text-[var(--text-primary)]' : ''
            }`}
            aria-hidden="true"
          />
          <span className="text-[11px] leading-none">Workspace</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveView('budget')}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-1 py-1.5 rounded-[6px] apple-transition ${
            activeView === 'budget'
              ? 'text-[var(--text-primary)] font-semibold'
              : 'text-[var(--text-tertiary)] font-medium'
          }`}
        >
          <Layers
            className={`w-[20px] h-[20px] stroke-[1.8] ${
              activeView === 'budget' ? 'text-[var(--text-primary)]' : ''
            }`}
            aria-hidden="true"
          />
          <span className="text-[11px] leading-none">Budget</span>
        </button>

        <button
          type="button"
          onClick={() => openAccountView(activeAccountId || 'all')}
          aria-label={
            accountSummary.unreviewedCount > 0
              ? `Accounts, ${accountSummary.unreviewedCount} unreviewed`
              : 'Accounts'
          }
          className={`relative min-h-[44px] flex flex-col items-center justify-center gap-1 py-1.5 rounded-[6px] apple-transition ${
            activeView === 'account'
              ? 'text-[var(--text-primary)] font-semibold'
              : 'text-[var(--text-tertiary)] font-medium'
          }`}
        >
          <span className="relative inline-flex">
            <Landmark
              className={`w-[20px] h-[20px] stroke-[1.8] ${
                activeView === 'account' ? 'text-[var(--text-primary)]' : ''
              }`}
              aria-hidden="true"
            />
            {accountSummary.unreviewedCount > 0 && (
              <span
                className="absolute -top-0.5 -right-1 w-1.5 h-1.5 rounded-full bg-[var(--triage-unreviewed)]"
                aria-hidden="true"
              />
            )}
          </span>
          <span className="text-[11px] leading-none">Accounts</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveView('cash')}
          className={`relative min-h-[44px] flex flex-col items-center justify-center gap-1 py-1.5 rounded-[6px] apple-transition ${
            activeView === 'cash'
              ? 'text-[var(--text-primary)] font-semibold'
              : 'text-[var(--text-tertiary)] font-medium'
          }`}
        >
          <span className="relative inline-flex">
            <CalendarClock
              className={`w-[20px] h-[20px] stroke-[1.8] ${
                activeView === 'cash' ? 'text-[var(--text-primary)]' : ''
              }`}
              aria-hidden="true"
            />
            {paycheckHighRisk && (
              <span
                className="absolute -top-0.5 -right-1 w-1.5 h-1.5 rounded-full bg-[var(--danger)]"
                aria-hidden="true"
              />
            )}
          </span>
          <span className="text-[11px] leading-none">Paycheck</span>
        </button>

        <button
          type="button"
          onClick={handleAdd}
          className="min-h-[44px] flex flex-col items-center justify-center gap-1 py-1.5 rounded-[6px] text-[var(--text-primary)] font-semibold active:scale-95 apple-transition"
          aria-label="New transaction"
        >
          <span className="cta-primary w-7 h-7 rounded-full flex items-center justify-center">
            <Plus className="w-4 h-4 stroke-[2.2]" aria-hidden="true" />
          </span>
          <span className="text-[11px] leading-none">Add</span>
        </button>
      </div>
    </nav>
  );
};
