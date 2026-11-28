import React from 'react';
import { BarChart3, Landmark, Layers, Plus } from 'lucide-react';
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
        activeView === 'account' && activeAccountId !== 'all' ? activeAccountId : undefined
      );
    }
  };

  return (
    <nav
      aria-label="Mobile navigation"
      className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-[var(--sidebar)] apple-vibrancy border-t border-[var(--border-subtle)] pb-[env(safe-area-inset-bottom)]"
    >
      <div className="grid grid-cols-4 items-center h-[60px] px-2 max-w-md mx-auto">
        <button
          onClick={() => setActiveView('budget')}
          className={`flex flex-col items-center justify-center gap-1 py-1.5 rounded-xl apple-transition ${
            activeView === 'budget'
              ? 'text-[var(--text-primary)] font-semibold'
              : 'text-[var(--text-tertiary)] font-medium'
          }`}
        >
          <Layers
            className="w-[20px] h-[20px] stroke-[1.8]"
            style={{ color: activeView === 'budget' ? '#7B9CFF' : undefined }}
          />
          <span className="text-[11px] leading-none">Budget</span>
        </button>

        <button
          onClick={() => openAccountView(activeAccountId || 'all')}
          className={`flex flex-col items-center justify-center gap-1 py-1.5 rounded-xl apple-transition ${
            activeView === 'account'
              ? 'text-[var(--text-primary)] font-semibold'
              : 'text-[var(--text-tertiary)] font-medium'
          }`}
        >
          <Landmark
            className="w-[20px] h-[20px] stroke-[1.8]"
            style={{ color: activeView === 'account' ? '#4CD98B' : undefined }}
          />
          <span className="text-[11px] leading-none">Accounts</span>
        </button>

        <button
          onClick={() => setActiveView('reports')}
          className={`flex flex-col items-center justify-center gap-1 py-1.5 rounded-xl apple-transition ${
            activeView === 'reports'
              ? 'text-[var(--text-primary)] font-semibold'
              : 'text-[var(--text-tertiary)] font-medium'
          }`}
        >
          <BarChart3
            className="w-[20px] h-[20px] stroke-[1.8]"
            style={{ color: activeView === 'reports' ? '#F06292' : undefined }}
          />
          <span className="text-[11px] leading-none">Reports</span>
        </button>

        <button
          onClick={handleAdd}
          className="flex flex-col items-center justify-center gap-1 py-1.5 rounded-xl text-[var(--accent)] font-semibold active:scale-95 apple-transition"
          aria-label="New transaction"
        >
          <span className="w-7 h-7 rounded-full bg-[var(--accent-soft)] flex items-center justify-center">
            <Plus className="w-4 h-4 stroke-[2.4]" />
          </span>
          <span className="text-[11px] leading-none">Add</span>
        </button>
      </div>
    </nav>
  );
};
