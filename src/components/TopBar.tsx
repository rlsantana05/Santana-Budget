import React, { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Command,
  HelpCircle,
  Menu,
  PanelRight,
  Plus,
  Sparkles,
} from 'lucide-react';
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverTitle,
  PopoverTrigger,
} from '@ui-sdk/react/popover';
import { useBudget } from '../store/BudgetContext';
import { addMonths, formatMonthLabel, getCurrentMonthKey } from '../utils/format';

interface TopBarProps {
  onOpenMobileSidebar: () => void;
  inspectorOpen: boolean;
  onToggleInspector: () => void;
}

const GLOBAL_SHORTCUTS = [
  { key: 'J / K', desc: 'Navigate triage rows' },
  { key: 'X', desc: 'Select row' },
  { key: 'R', desc: 'Mark reviewed' },
  { key: 'C', desc: 'Recategorize' },
  { key: 'S', desc: 'Split transaction' },
  { key: 'Enter', desc: 'Open drill-down drawer' },
  { key: '/', desc: 'Focus transaction filter' },
  { key: '⌘K', desc: 'Quick Add transaction' },
  { key: '?', desc: 'Toggle this shortcut guide' },
] as const;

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
    setIsQuickAddOpen,
    isSampleMode,
    isSampleBarDismissed,
    restoreSampleBanner,
  } = useBudget();

  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target
        && (target.tagName === 'INPUT'
          || target.tagName === 'TEXTAREA'
          || target.tagName === 'SELECT'
          || target.isContentEditable)
      ) {
        return;
      }
      if (e.key === '?' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const currentMonthKey = getCurrentMonthKey();
  const activeAccount = activeView === 'account' && activeAccountId !== 'all'
    ? state.accounts.find((a) => a.id === activeAccountId)
    : null;

  const isMonthScoped = activeView === 'workspace'
    || activeView === 'budget'
    || activeView === 'cash'
    || activeView === 'bot';

  let viewTitle = 'Workspace';
  if (activeView === 'budget') viewTitle = 'Budget';
  else if (activeView === 'account') viewTitle = activeAccount ? activeAccount.name : 'All Accounts';
  else if (activeView === 'reports') viewTitle = 'Reports';
  else if (activeView === 'cash') viewTitle = 'Paycheck Plan';
  else if (activeView === 'bot') viewTitle = 'Assistant';

  return (
    <header className="min-h-[56px] lg:h-[58px] pt-[env(safe-area-inset-top)] shrink-0 px-4 lg:px-7 grid grid-cols-[1fr_auto_1fr] items-center gap-2 bg-[var(--canvas)]/90 apple-vibrancy border-b border-[var(--border-subtle)] z-20">
      {/* Left Zone: Mobile Menu + Contextual Title + Demo Restore Pill */}
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileSidebar}
          className="lg:hidden p-2 -ml-2 rounded-full text-[var(--text-secondary)] hover:bg-[var(--control-bg)] apple-transition"
          aria-label="Open navigation"
        >
          <Menu className="w-5 h-5" aria-hidden="true" />
        </button>

        <div className="flex items-center gap-2 min-w-0">
          <h1 className="font-display font-semibold text-[15.5px] text-[var(--text-primary)] truncate">
            {viewTitle}
          </h1>

          {activeView === 'account' && activeAccount && (
            <span className="text-[12.5px] font-medium text-[var(--text-tertiary)] capitalize hidden md:inline">
              {activeAccount.type === 'credit' ? 'Credit card' : activeAccount.type}
            </span>
          )}

          {isMonthScoped && selectedMonth !== currentMonthKey && (
            <button
              type="button"
              onClick={() => setSelectedMonth(currentMonthKey)}
              className="hidden sm:inline-flex px-2.5 py-0.5 rounded-full text-[12px] font-medium text-[var(--text-secondary)] bg-[var(--control-bg)] hover:text-[var(--text-primary)] apple-transition"
            >
              Today
            </button>
          )}

          {isSampleMode && isSampleBarDismissed && (
            <button
              type="button"
              onClick={restoreSampleBanner}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--accent-soft)] text-[var(--accent)] hover:opacity-85 apple-transition shrink-0"
              title="Show sample workspace options"
            >
              <Sparkles className="w-3 h-3" aria-hidden="true" />
              <span>Demo</span>
            </button>
          )}
        </div>
      </div>

      {/* Center Zone: Clean Capsule Month Switcher */}
      <div className="flex items-center justify-center">
        {isMonthScoped && (
          <div className="flex items-center bg-[var(--surface)] border border-[var(--border)] rounded-full p-0.5">
            <button
              type="button"
              onClick={() => setSelectedMonth(addMonths(selectedMonth, -1))}
              className="w-8 h-8 sm:w-7 sm:h-7 flex items-center justify-center rounded-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--control-bg)] apple-transition"
              aria-label="Previous month"
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            </button>
            <span className="px-2.5 sm:px-3.5 font-display font-semibold text-[13.5px] text-[var(--text-primary)] min-w-[116px] sm:min-w-[138px] text-center select-none">
              {formatMonthLabel(selectedMonth, 'long')}
            </span>
            <button
              type="button"
              onClick={() => setSelectedMonth(addMonths(selectedMonth, 1))}
              className="w-8 h-8 sm:w-7 sm:h-7 flex items-center justify-center rounded-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--control-bg)] apple-transition"
              aria-label="Next month"
            >
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      {/* Right Zone: Minimal Actions */}
      <div className="flex items-center justify-end gap-2 shrink-0">
        {/* Compact Assistant toggle on mobile/tablet where sidebar is collapsed */}
        <button
          type="button"
          onClick={() => setActiveView(activeView === 'bot' ? 'workspace' : 'bot')}
          aria-label="Toggle Assistant"
          title="Assistant"
          className={`lg:hidden p-2 rounded-full border apple-transition ${
            activeView === 'bot'
              ? 'cta-primary border-transparent'
              : 'bg-[var(--surface)] border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Sparkles className="w-4 h-4" aria-hidden="true" />
        </button>

        {/* ? Shortcut Legend Popover */}
        <Popover open={shortcutsOpen} onOpenChange={setShortcutsOpen}>
          <PopoverTrigger
            type="button"
            aria-label="Keyboard shortcuts"
            title="Keyboard shortcuts (?)"
            className="hidden sm:inline-flex items-center justify-center w-8 h-8 rounded-full bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--border-strong)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] apple-transition"
          >
            <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
          </PopoverTrigger>
          <PopoverContent
            side="bottom"
            align="end"
            sideOffset={8}
            className="z-50 w-64 rounded-[8px] bg-[var(--surface)] border border-[var(--border)] p-3.5 shadow-[var(--shadow-popover)] text-[var(--text-primary)] outline-none"
          >
            <PopoverTitle className="font-display text-[13px] font-semibold">
              Keyboard Shortcuts
            </PopoverTitle>
            <PopoverDescription className="text-[11.5px] text-[var(--text-tertiary)] mb-2.5">
              Workspace triage and quick navigation
            </PopoverDescription>
            <div className="space-y-1.5 text-[12px]">
              {GLOBAL_SHORTCUTS.map((sc) => (
                <div key={sc.key} className="flex items-center justify-between gap-2">
                  <span className="text-[var(--text-secondary)]">{sc.desc}</span>
                  <kbd className="px-1.5 py-0.5 rounded-[4px] bg-[var(--surface-nested)] border border-[var(--border)] font-mono-num text-[11px] text-[var(--text-primary)]">
                    {sc.key}
                  </kbd>
                </div>
              ))}
            </div>
          </PopoverContent>
        </Popover>

        {state.accounts.length > 0 && (
          <button
            type="button"
            onClick={() => setIsQuickAddOpen(true)}
            className="hidden sm:flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[12.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--border-strong)] apple-transition"
            title="Quick Add transaction (⌘K)"
          >
            <Command className="w-3 h-3" aria-hidden="true" />
            <span>K</span>
          </button>
        )}

        {state.accounts.length === 0 ? (
          <button
            type="button"
            onClick={() => setIsAddAccountOpen(true)}
            className="cta-primary flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[13px] font-semibold active:scale-[0.98] apple-transition"
          >
            <Plus className="w-3.5 h-3.5 stroke-[2.2]" aria-hidden="true" />
            <span>Add Account</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => openAddTransaction(
              activeView === 'account' && activeAccountId !== 'all' ? activeAccountId : undefined,
            )}
            className="cta-primary hidden lg:flex items-center gap-1.5 whitespace-nowrap shrink-0 px-3.5 py-1.5 rounded-full text-[13px] font-semibold active:scale-[0.98] apple-transition"
          >
            <Plus className="w-3.5 h-3.5 stroke-[2.2]" aria-hidden="true" />
            <span>Transaction</span>
          </button>
        )}

        {activeView === 'budget' && (
          <button
            type="button"
            onClick={onToggleInspector}
            className={`xl:hidden p-2 rounded-full apple-transition ${
              inspectorOpen
                ? 'bg-[var(--row-selected)] text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--control-bg)]'
            }`}
            title={inspectorOpen ? 'Hide Brief' : 'Show Brief'}
            aria-label="Toggle Brief"
          >
            <PanelRight className="w-4 h-4" aria-hidden="true" />
          </button>
        )}
      </div>
    </header>
  );
};
