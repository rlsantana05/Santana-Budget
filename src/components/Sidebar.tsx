import React from 'react';
import {
  BarChart3,
  CalendarClock,
  CreditCard,
  Landmark,
  Layers,
  Monitor,
  Moon,
  Pencil,
  Plus,
  Settings,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import { useBudget } from '../store/BudgetContext';
import { buildPaycheckTimeline } from '../engine/paycheckPlanEngine';
import { formatCents } from '../utils/format';
import type { ThemeMode } from '../types/budget';

interface SidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const THEME_CYCLE: ThemeMode[] = ['system', 'light', 'dark'];

const SantanaMark: React.FC = () => (
  <svg viewBox="0 0 20 20" fill="none" className="w-4 h-4" aria-hidden="true">
    <rect x="3.5" y="4.5" width="9" height="4.2" rx="2.1" fill="currentColor" />
    <rect x="7.5" y="11.3" width="9" height="4.2" rx="2.1" fill="currentColor" opacity="0.68" />
    <circle cx="15" cy="6.6" r="1.6" fill="currentColor" opacity="0.45" />
  </svg>
);

export const Sidebar: React.FC<SidebarProps> = ({ mobileOpen, onCloseMobile }) => {
  const {
    state,
    accountBalances,
    selectedMonth,
    getPaycheckPlanMonth,
    activeView,
    setActiveView,
    activeAccountId,
    openAccountView,
    theme,
    setTheme,
    setIsAddAccountOpen,
    setEditingAccountId,
    setIsSettingsOpen,
  } = useBudget();

  const paycheckPlan = getPaycheckPlanMonth(selectedMonth);
  const paycheckTimeline = buildPaycheckTimeline(paycheckPlan.startingBuffer, paycheckPlan.items);
  const paycheckHighRisk = paycheckTimeline.riskLevel === 'HIGH';

  const budgetAccounts = state.accounts.filter((a) => !a.closed && a.includeInBudget !== false);
  const trackingAccounts = state.accounts.filter((a) => !a.closed && a.includeInBudget === false);
  const closedAccounts = state.accounts.filter((a) => a.closed);

  const budgetTotal = budgetAccounts.reduce((s, a) => s + (accountBalances[a.id]?.workingBalance ?? 0), 0);
  const trackingTotal = trackingAccounts.reduce((s, a) => s + (accountBalances[a.id]?.workingBalance ?? 0), 0);
  const netAccountsTotal = budgetTotal + trackingTotal;

  const handleNav = (fn: () => void) => {
    fn();
    onCloseMobile();
  };

  const nextTheme = THEME_CYCLE[(THEME_CYCLE.indexOf(theme) + 1) % THEME_CYCLE.length];
  let themeIcon = <Monitor className="w-3.5 h-3.5" />;
  let themeLabel = 'Auto';
  if (theme === 'light') {
    themeIcon = <Sun className="w-3.5 h-3.5" />;
    themeLabel = 'Light';
  } else if (theme === 'dark') {
    themeIcon = <Moon className="w-3.5 h-3.5" />;
    themeLabel = 'Dark';
  }

  const sidebarContent = (
    <aside className="flex flex-col h-full w-[266px] shrink-0 bg-[var(--sidebar)] border-r border-[var(--border-subtle)] select-none pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      {/* App Identity */}
      <div className="h-[58px] px-4 flex items-center justify-between">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className="w-7 h-7 rounded-[8px] bg-[var(--ink-cta)] text-[var(--ink-cta-text)] flex items-center justify-center shrink-0"
            style={{ boxShadow: '0 1px 3px rgba(0,0,0,0.18), inset 0 0.5px 0 rgba(255,255,255,0.22)' }}
          >
            <SantanaMark />
          </div>
          <div className="font-display font-semibold text-[15px] leading-tight text-[var(--text-primary)] truncate">
            {state.budgetName}
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-2 rounded-full text-[var(--text-secondary)] hover:bg-[var(--control-bg)] apple-transition"
          aria-label="Close sidebar"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Navigation & Accounts */}
      <div className="flex-1 overflow-y-auto px-3 py-2 space-y-5">
        {/* 4 Primary Views */}
        <nav className="space-y-0.5" aria-label="Primary navigation">
          <button
            type="button"
            onClick={() => handleNav(() => setActiveView('budget'))}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-[10px] text-[13.5px] apple-transition ${
              activeView === 'budget'
                ? 'bg-[var(--surface)] shadow-[var(--shadow-pill)] text-[var(--text-primary)] font-semibold'
                : 'text-[var(--text-secondary)] font-medium hover:text-[var(--text-primary)] hover:bg-[var(--row-hover)]'
            }`}
          >
            <Layers
              className={`w-4 h-4 stroke-[1.8] shrink-0 ${
                activeView === 'budget' ? 'text-[var(--text-primary)]' : 'text-[var(--text-tertiary)]'
              }`}
            />
            <span>Budget</span>
          </button>

          <button
            type="button"
            data-testid="nav-real-cash"
            onClick={() => handleNav(() => setActiveView('cash'))}
            className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-[10px] text-[13.5px] apple-transition ${
              activeView === 'cash'
                ? 'bg-[var(--surface)] shadow-[var(--shadow-pill)] text-[var(--text-primary)] font-semibold'
                : 'text-[var(--text-secondary)] font-medium hover:text-[var(--text-primary)] hover:bg-[var(--row-hover)]'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <CalendarClock
                className={`w-4 h-4 stroke-[1.8] shrink-0 ${
                  activeView === 'cash' ? 'text-[var(--text-primary)]' : 'text-[var(--text-tertiary)]'
                }`}
              />
              <span>Paycheck</span>
            </span>
            {paycheckHighRisk && (
              <span
                className="w-1.5 h-1.5 rounded-full shrink-0 bg-[var(--danger)]"
                title="High risk of overspending in selected month"
              />
            )}
          </button>

          <button
            type="button"
            onClick={() => handleNav(() => setActiveView('reports'))}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-[10px] text-[13.5px] apple-transition ${
              activeView === 'reports'
                ? 'bg-[var(--surface)] shadow-[var(--shadow-pill)] text-[var(--text-primary)] font-semibold'
                : 'text-[var(--text-secondary)] font-medium hover:text-[var(--text-primary)] hover:bg-[var(--row-hover)]'
            }`}
          >
            <BarChart3
              className={`w-4 h-4 stroke-[1.8] shrink-0 ${
                activeView === 'reports' ? 'text-[var(--text-primary)]' : 'text-[var(--text-tertiary)]'
              }`}
            />
            <span>Reports</span>
          </button>

          <button
            type="button"
            data-testid="nav-bot-mode"
            onClick={() => handleNav(() => setActiveView('bot'))}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-[10px] text-[13.5px] apple-transition ${
              activeView === 'bot'
                ? 'bg-[var(--surface)] shadow-[var(--shadow-pill)] text-[var(--text-primary)] font-semibold'
                : 'text-[var(--text-secondary)] font-medium hover:text-[var(--text-primary)] hover:bg-[var(--row-hover)]'
            }`}
          >
            <Sparkles
              className={`w-4 h-4 stroke-[1.8] shrink-0 ${
                activeView === 'bot' ? 'text-[var(--text-primary)]' : 'text-[var(--text-tertiary)]'
              }`}
            />
            <span>Assistant</span>
          </button>
        </nav>

        {/* Accounts Section */}
        <div className="pt-3 border-t border-[var(--border-subtle)] space-y-3">
          <div className="px-3 flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-tertiary)]">
              Accounts
            </span>
            <button
              type="button"
              onClick={() => handleNav(() => setIsAddAccountOpen(true))}
              aria-label="Add Account"
              title="Add Account"
              className="p-1 -mr-1 rounded-md text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--control-bg)] apple-transition"
            >
              <Plus className="w-3.5 h-3.5 stroke-[2]" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => handleNav(() => openAccountView('all'))}
            className={`w-full flex items-center justify-between gap-2 px-3 py-1.5 rounded-[9px] text-[13px] apple-transition ${
              activeView === 'account' && activeAccountId === 'all'
                ? 'bg-[var(--surface)] shadow-[var(--shadow-pill)] text-[var(--text-primary)] font-semibold'
                : 'text-[var(--text-secondary)] font-medium hover:text-[var(--text-primary)] hover:bg-[var(--row-hover)]'
            }`}
          >
            <span className="flex items-center gap-2 min-w-0">
              <Landmark className="w-3.5 h-3.5 stroke-[1.8] text-[var(--text-tertiary)] shrink-0" />
              <span className="truncate">All Accounts</span>
            </span>
            <span className="font-mono-num text-[12.5px] shrink-0 text-[var(--text-secondary)]">
              {formatCents(netAccountsTotal)}
            </span>
          </button>

          {/* Budget Accounts */}
          {budgetAccounts.length > 0 && (
            <div>
              <div className="px-3 mb-1 flex items-center justify-between text-[11.5px] font-medium text-[var(--text-tertiary)]">
                <span>Budget</span>
                <span className="font-mono-num">{formatCents(budgetTotal)}</span>
              </div>
              <div className="space-y-0.5">
                {budgetAccounts.map((acc) => {
                  const bal = accountBalances[acc.id]?.workingBalance ?? 0;
                  const isSelected = activeView === 'account' && activeAccountId === acc.id;
                  let balClass = 'text-[var(--text-secondary)]';
                  if (bal < 0) balClass = 'text-[var(--danger)]';
                  else if (isSelected) balClass = 'text-[var(--text-primary)]';
                  return (
                    <div
                      key={acc.id}
                      className={`group/acc flex items-center gap-0.5 rounded-[8px] apple-transition ${
                        isSelected
                          ? 'bg-[var(--surface)] shadow-[var(--shadow-pill)]'
                          : 'hover:bg-[var(--row-hover)]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleNav(() => openAccountView(acc.id))}
                        className={`flex-1 min-w-0 flex items-center justify-between gap-1.5 pl-2.5 pr-2 py-1.5 text-[12.5px] apple-transition ${
                          isSelected
                            ? 'text-[var(--text-primary)] font-semibold'
                            : 'text-[var(--text-primary)]/85'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0 truncate">
                          {acc.type === 'credit' ? (
                            <CreditCard className="w-3.5 h-3.5 shrink-0 text-[var(--text-tertiary)]" />
                          ) : (
                            <span className="w-1.5 h-1.5 rounded-full bg-[var(--positive)] shrink-0" />
                          )}
                          <span className="truncate">{acc.name}</span>
                        </span>
                        <span className={`font-mono-num text-[12.5px] shrink-0 ${balClass}`}>
                          {formatCents(bal)}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleNav(() => setEditingAccountId(acc.id))}
                        aria-label={`Edit ${acc.name}`}
                        title={`Edit ${acc.name}`}
                        className="inline-flex lg:hidden lg:group-hover/acc:inline-flex lg:group-focus-within/acc:inline-flex p-1.5 mr-1 rounded-[6px] text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--control-bg)] apple-transition shrink-0"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Off-Budget Accounts */}
          {trackingAccounts.length > 0 && (
            <div>
              <div className="px-3 mb-1 flex items-center justify-between text-[11.5px] font-medium text-[var(--text-tertiary)]">
                <span>Off-Budget</span>
                <span className="font-mono-num">{formatCents(trackingTotal)}</span>
              </div>
              <div className="space-y-0.5">
                {trackingAccounts.map((acc) => {
                  const bal = accountBalances[acc.id]?.workingBalance ?? 0;
                  const isSelected = activeView === 'account' && activeAccountId === acc.id;
                  return (
                    <div
                      key={acc.id}
                      className={`group/acc flex items-center gap-0.5 rounded-[8px] apple-transition ${
                        isSelected
                          ? 'bg-[var(--surface)] shadow-[var(--shadow-pill)]'
                          : 'hover:bg-[var(--row-hover)]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleNav(() => openAccountView(acc.id))}
                        className={`flex-1 min-w-0 flex items-center justify-between gap-1.5 pl-2.5 pr-2 py-1.5 text-[12.5px] apple-transition ${
                          isSelected
                            ? 'text-[var(--text-primary)] font-semibold'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0 truncate">
                          {acc.type === 'credit' ? (
                            <CreditCard className="w-3.5 h-3.5 shrink-0 text-[var(--text-tertiary)]" />
                          ) : (
                            <span className="w-1.5 h-1.5 rounded-full bg-[var(--text-tertiary)] shrink-0" />
                          )}
                          <span className="truncate">{acc.name}</span>
                        </span>
                        <span className="font-mono-num text-[12.5px] shrink-0 text-[var(--text-secondary)]">
                          {formatCents(bal)}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleNav(() => setEditingAccountId(acc.id))}
                        aria-label={`Edit ${acc.name}`}
                        title={`Edit ${acc.name}`}
                        className="inline-flex lg:hidden lg:group-hover/acc:inline-flex lg:group-focus-within/acc:inline-flex p-1.5 mr-1 rounded-[6px] text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--control-bg)] apple-transition shrink-0"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Closed Accounts */}
          {closedAccounts.length > 0 && (
            <div>
              <div className="px-3 mb-1 text-[11.5px] font-medium text-[var(--text-tertiary)]">
                Closed
              </div>
              <div className="space-y-0.5">
                {closedAccounts.map((acc) => {
                  const isSelected = activeView === 'account' && activeAccountId === acc.id;
                  return (
                    <div
                      key={acc.id}
                      className={`group/acc flex items-center gap-0.5 rounded-[8px] apple-transition ${
                        isSelected
                          ? 'bg-[var(--surface)] shadow-[var(--shadow-pill)]'
                          : 'hover:bg-[var(--row-hover)]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleNav(() => openAccountView(acc.id))}
                        className="flex-1 min-w-0 flex items-center justify-between gap-2 pl-3 pr-1.5 py-1.5 text-[12.5px] text-[var(--text-tertiary)] hover:text-[var(--text-secondary)] apple-transition"
                      >
                        <span className="truncate">{acc.name}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleNav(() => setEditingAccountId(acc.id))}
                        aria-label={`Edit ${acc.name}`}
                        title={`Edit ${acc.name}`}
                        className="opacity-70 lg:opacity-0 lg:group-hover/acc:opacity-100 focus:opacity-100 p-1.5 mr-1 rounded-[6px] text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--control-bg)] apple-transition shrink-0"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Single Clean Footer Row */}
      <div className="px-3 py-2.5 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => handleNav(() => setIsSettingsOpen(true))}
          className="flex items-center gap-2 px-2.5 py-1.5 rounded-[8px] text-[12.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--row-hover)] apple-transition"
        >
          <Settings className="w-3.5 h-3.5" />
          <span>Settings</span>
        </button>

        <button
          type="button"
          onClick={() => setTheme(nextTheme)}
          aria-label={`Appearance: ${themeLabel}. Switch theme`}
          title={`Theme: ${themeLabel} (click to switch)`}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[8px] text-[12px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--control-bg)] apple-transition"
        >
          {themeIcon}
          <span>{themeLabel}</span>
        </button>
      </div>
    </aside>
  );

  return (
    <>
      <div className="hidden lg:block h-full">{sidebarContent}</div>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <button
            type="button"
            aria-label="Close navigation menu"
            className="fixed inset-0 bg-black/35 dark:bg-black/60 backdrop-blur-sm cursor-default"
            onClick={onCloseMobile}
          />
          <div className="relative z-10 h-full">{sidebarContent}</div>
        </div>
      )}
    </>
  );
};
