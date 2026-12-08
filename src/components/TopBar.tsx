import React from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Command,
  Menu,
  PanelRight,
  Plus,
  Sparkles,
  Upload,
} from 'lucide-react';
import { useBudget } from '../store/BudgetContext';
import { addMonths, formatMonthLabel, getCurrentMonthKey } from '../utils/format';

interface TopBarProps {
  onOpenMobileSidebar: () => void;
  inspectorOpen: boolean;
  onToggleInspector: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  onOpenMobileSidebar,
  inspectorOpen,
  onToggleInspector,
}) => {
  const {
    state,
    activeView,
    setActiveView,
    activeAccountId,
    selectedMonth,
    setSelectedMonth,
    openAddTransaction,
    setIsAddAccountOpen,
    setIsSettingsOpen,
    setIsQuickAddOpen,
  } = useBudget();

  const currentMonthKey = getCurrentMonthKey();
  const activeAccount = activeView === 'account' && activeAccountId !== 'all'
    ? state.accounts.find((a) => a.id === activeAccountId)
    : null;

  return (
    <header className="min-h-[56px] lg:h-[60px] pt-[env(safe-area-inset-top)] shrink-0 px-4 lg:px-7 grid grid-cols-[1fr_auto_1fr] items-center gap-2 bg-[var(--canvas)]/88 apple-vibrancy z-20">
      {/* Left Zone: Mobile Menu + Contextual Title */}
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileSidebar}
          className="lg:hidden p-2.5 -ml-2 rounded-full text-[var(--text-secondary)] hover:bg-[var(--control-bg)] apple-transition"
          aria-label="Open navigation"
        >
          <Menu className="w-5 h-5" />
        </button>

        {activeView === 'budget' && (
          <div className="hidden sm:flex items-center gap-2">
            <h1 className="font-display font-semibold text-[16px] text-[var(--text-primary)]">
              Budget
            </h1>
            {selectedMonth !== currentMonthKey && (
              <button
                type="button"
                onClick={() => setSelectedMonth(currentMonthKey)}
                className="px-2.5 py-0.5 rounded-full text-[13px] font-medium text-[var(--accent)] bg-[var(--accent-soft)] hover:opacity-85 apple-transition"
              >
                Today
              </button>
            )}
          </div>
        )}

        {activeView === 'account' && (
          <div className="flex items-center gap-2 min-w-0">
            <h1 className="font-display font-semibold text-[16px] text-[var(--text-primary)] truncate">
              {activeAccount ? activeAccount.name : 'All Accounts'}
            </h1>
            {activeAccount && (
              <span className="text-[13px] font-medium text-[var(--text-tertiary)] capitalize hidden md:inline">
                {activeAccount.type === 'credit' ? 'Credit card' : activeAccount.type}
              </span>
            )}
          </div>
        )}

        {activeView === 'reports' && (
          <div className="flex items-center gap-2 min-w-0">
            <h1 className="font-display font-semibold text-[16px] text-[var(--text-primary)] truncate">
              Reports
            </h1>
          </div>
        )}

        {activeView === 'cash' && (
          <div className="hidden sm:flex items-center gap-2 min-w-0">
            <h1 className="font-display font-semibold text-[16px] text-[var(--text-primary)] truncate">
              Paycheck Plan
            </h1>
            {selectedMonth !== currentMonthKey && (
              <button
                type="button"
                onClick={() => setSelectedMonth(currentMonthKey)}
                className="px-2.5 py-0.5 rounded-full text-[13px] font-medium text-[var(--accent)] bg-[var(--accent-soft)] hover:opacity-85 apple-transition"
              >
                Today
              </button>
            )}
          </div>
        )}

        {activeView === 'bot' && (
          <div className="hidden sm:flex items-center gap-2 min-w-0">
            <h1 className="font-display font-semibold text-[16px] text-[var(--text-primary)] truncate">
              Bot Mode
            </h1>
          </div>
        )}
      </div>

      {/* Center Zone: Apple Capsule Month Switcher */}
      <div className="flex items-center justify-center">
        {(activeView === 'budget' || activeView === 'cash' || activeView === 'bot') && (
          <div
            className="flex items-center bg-[var(--surface)] border border-[var(--border)] rounded-full p-0.5"
            style={{ boxShadow: 'var(--shadow-pill)' }}
          >
            <button
              type="button"
              onClick={() => setSelectedMonth(addMonths(selectedMonth, -1))}
              className="w-9 h-9 sm:w-7 sm:h-7 flex items-center justify-center rounded-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--control-bg)] apple-transition"
              aria-label="Previous month"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-2.5 sm:px-4 font-display font-semibold text-[14px] text-[var(--text-primary)] min-w-[126px] sm:min-w-[144px] text-center select-none">
              {formatMonthLabel(selectedMonth, 'long')}
            </span>
            <button
              type="button"
              onClick={() => setSelectedMonth(addMonths(selectedMonth, 1))}
              className="w-9 h-9 sm:w-7 sm:h-7 flex items-center justify-center rounded-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--control-bg)] apple-transition"
              aria-label="Next month"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Right Zone: Refined Pill Actions */}
      <div className="flex items-center justify-end gap-2 shrink-0">
        <button
          type="button"
          onClick={() => setActiveView(activeView === 'bot' ? 'budget' : 'bot')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[13px] font-medium border apple-transition ${
            activeView === 'bot'
              ? 'bg-[var(--accent-soft)] border-[var(--accent)]/40 text-[var(--accent)] font-semibold'
              : 'bg-[var(--surface)] border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]'
          }`}
          style={{ boxShadow: 'var(--shadow-pill)' }}
          title="Toggle Generative UI Bot Mode"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Bot</span>
        </button>

        <button
          type="button"
          onClick={() => setIsSettingsOpen(true)}
          className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[13px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--border-strong)] apple-transition"
          style={{ boxShadow: 'var(--shadow-pill)' }}
          title="Export, Import, or Reset Budget"
        >
          <Upload className="w-3.5 h-3.5" />
          <span>Export</span>
        </button>

        {state.accounts.length > 0 && (
          <button
            type="button"
            onClick={() => setIsQuickAddOpen(true)}
            className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[13px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--border-strong)] apple-transition"
            style={{ boxShadow: 'var(--shadow-pill)' }}
            title="Quick Add transaction (⌘K)"
          >
            <Command className="w-3.5 h-3.5" />
            <span>K</span>
          </button>
        )}

        {state.accounts.length === 0 ? (
          <button
            type="button"
            onClick={() => setIsAddAccountOpen(true)}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[13px] font-semibold text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] active:scale-[0.98] apple-transition"
            style={{ boxShadow: '0 2px 8px rgba(0, 122, 255, 0.28)' }}
          >
            <Plus className="w-4 h-4 stroke-[2.4]" />
            <span>Add Account</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => openAddTransaction(
              activeView === 'account' && activeAccountId !== 'all' ? activeAccountId : undefined,
            )}
            className="hidden lg:flex items-center gap-1.5 whitespace-nowrap shrink-0 px-3.5 py-1.5 rounded-full text-[13px] font-semibold text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] active:scale-[0.98] apple-transition"
            style={{ boxShadow: '0 2px 8px rgba(0, 122, 255, 0.28)' }}
          >
            <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
            <span>New Transaction</span>
          </button>
        )}

        {activeView === 'budget' && (
          <button
            type="button"
            onClick={onToggleInspector}
            className={`xl:hidden p-2.5 rounded-full apple-transition ${
              inspectorOpen
                ? 'bg-[var(--row-selected)] text-[var(--accent)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--control-bg)]'
            }`}
            title={inspectorOpen ? 'Hide Summary' : 'Show Summary'}
            aria-label="Toggle Summary"
          >
            <PanelRight className="w-4 h-4" />
          </button>
        )}
      </div>
    </header>
  );
};
