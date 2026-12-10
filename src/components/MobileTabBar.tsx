import React from 'react';
import {
  BarChart3, CalendarClock, Landmark, Layers, Plus,
} from 'lucide-react';
import { useBudget } from '../store/BudgetContext';

export const MobileTabBar: React.FC = () => {
  const {
    state,
    activeView,
    activeAccountId,
    setActiveView,
    openAccountView,
    openAddTransaction,
    setIsAddAccountOpen,
  } = useBudget();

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
          onClick={() => setActiveView('budget')}
          className={`flex flex-col items-center justify-center gap-1 py-1.5 rounded-xl apple-transition ${
            activeView === 'budget'
              ? 'text-[var(--text-primary)] font-semibold'
              : 'text-[var(--text-tertiary)] font-medium'
          }`}
        >
          <Layers
            className={`w-[20px] h-[20px] stroke-[1.8] ${
              activeView === 'budget' ? 'text-[var(--text-primary)]' : ''
            }`}
          />
          <span className="text-[11px] leading-none">Budget</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveView('cash')}
          className={`flex flex-col items-center justify-center gap-1 py-1.5 rounded-xl apple-transition ${
            activeView === 'cash'
              ? 'text-[var(--text-primary)] font-semibold'
              : 'text-[var(--text-tertiary)] font-medium'
          }`}
        >
          <CalendarClock
            className={`w-[20px] h-[20px] stroke-[1.8] ${
              activeView === 'cash' ? 'text-[var(--text-primary)]' : ''
            }`}
          />
          <span className="text-[11px] leading-none">Paycheck</span>
        </button>

        <button
          type="button"
          onClick={() => openAccountView(activeAccountId || 'all')}
          className={`flex flex-col items-center justify-center gap-1 py-1.5 rounded-xl apple-transition ${
            activeView === 'account'
              ? 'text-[var(--text-primary)] font-semibold'
              : 'text-[var(--text-tertiary)] font-medium'
          }`}
        >
          <Landmark
            className={`w-[20px] h-[20px] stroke-[1.8] ${
              activeView === 'account' ? 'text-[var(--text-primary)]' : ''
            }`}
          />
          <span className="text-[11px] leading-none">Accounts</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveView('reports')}
          className={`flex flex-col items-center justify-center gap-1 py-1.5 rounded-xl apple-transition ${
            activeView === 'reports'
              ? 'text-[var(--text-primary)] font-semibold'
              : 'text-[var(--text-tertiary)] font-medium'
          }`}
        >
          <BarChart3
            className={`w-[20px] h-[20px] stroke-[1.8] ${
              activeView === 'reports' ? 'text-[var(--text-primary)]' : ''
            }`}
          />
          <span className="text-[11px] leading-none">Reports</span>
        </button>

        <button
          type="button"
          onClick={handleAdd}
          className="flex flex-col items-center justify-center gap-1 py-1.5 rounded-xl text-[var(--text-primary)] font-semibold active:scale-95 apple-transition"
          aria-label="New transaction"
        >
          <span className="cta-primary w-7 h-7 rounded-full flex items-center justify-center">
            <Plus className="w-4 h-4 stroke-[2.2]" />
          </span>
          <span className="text-[11px] leading-none">Add</span>
        </button>
      </div>
    </nav>
  );
};
