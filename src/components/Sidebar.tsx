import React from 'react';
import {
  BarChart3,
  CalendarClock,
  Compass,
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
import {
  Drawer,
  DrawerBackdrop,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
} from '@ui-sdk/react/drawer';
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
    accountSummary,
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

  const handleNav = (fn: () => void) => {
    fn();
    onCloseMobile();
  };

  const nextTheme = THEME_CYCLE[(THEME_CYCLE.indexOf(theme) + 1) % THEME_CYCLE.length];
  let themeIcon = <Monitor className="w-3.5 h-3.5" aria-hidden="true" />;
  let themeLabel = 'Auto';
  if (theme === 'light') {
    themeIcon = <Sun className="w-3.5 h-3.5" aria-hidden="true" />;
    themeLabel = 'Light';
  } else if (theme === 'dark') {
    themeIcon = <Moon className="w-3.5 h-3.5" aria-hidden="true" />;
    themeLabel = 'Dark';
  }

  const navItemClass = (active: boolean) => (
    `w-full flex items-center justify-between gap-2 px-3 py-2 rounded-[6px] text-[13.5px] apple-transition ${
      active
        ? 'bg-[var(--surface)] border border-[var(--border)] text-[var(--text-primary)] font-semibold'
        : 'border border-transparent text-[var(--text-secondary)] font-medium hover:text-[var(--text-primary)] hover:bg-[var(--row-hover)]'
    }`
  );

  const sidebarContent = (
    <aside className="flex flex-col h-full w-[232px] shrink-0 bg-[var(--sidebar)] border-r border-[var(--border-subtle)] select-none pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      {/* App Identity */}
      <div className="h-[58px] px-4 flex items-center justify-between">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-[6px] bg-[var(--ink-cta)] text-[var(--ink-cta-text)] flex items-center justify-center shrink-0">
            <SantanaMark />
          </div>
          <div className="font-display font-semibold text-[14.5px] leading-tight text-[var(--text-primary)] truncate">
            {state.budgetName}
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-2 rounded-full text-[var(--text-secondary)] hover:bg-[var(--control-bg)] apple-transition"
          aria-label="Close sidebar"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {/* Navigation & Accounts */}
      <div className="flex-1 overflow-y-auto px-3 py-2 space-y-5">
        {/* 6 Primary Views */}
        <nav className="space-y-0.5" aria-label="Primary navigation">
          <button
            type="button"
            onClick={() => handleNav(() => setActiveView('workspace'))}
            className={navItemClass(activeView === 'workspace')}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Compass
                className={`w-4 h-4 stroke-[1.8] shrink-0 ${
                  activeView === 'workspace' ? 'text-[var(--text-primary)]' : 'text-[var(--text-tertiary)]'
                }`}
                aria-hidden="true"
              />
              <span>Workspace</span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleNav(() => setActiveView('budget'))}
            className={navItemClass(activeView === 'budget')}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Layers
                className={`w-4 h-4 stroke-[1.8] shrink-0 ${
                  activeView === 'budget' ? 'text-[var(--text-primary)]' : 'text-[var(--text-tertiary)]'
                }`}
                aria-hidden="true"
              />
              <span>Budget</span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleNav(() => openAccountView('all'))}
            className={navItemClass(activeView === 'account' && activeAccountId === 'all')}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Landmark
                className={`w-4 h-4 stroke-[1.8] shrink-0 ${
                  activeView === 'account' && activeAccountId === 'all'
                    ? 'text-[var(--text-primary)]'
                    : 'text-[var(--text-tertiary)]'
                }`}
                aria-hidden="true"
              />
              <span>Accounts</span>
            </span>
            {accountSummary.unreviewedCount > 0 && (
              <span
                className="px-1.5 py-0.5 rounded-[4px] bg-[var(--triage-unreviewed-bg)] text-[var(--triage-unreviewed)] font-mono-num text-[11px] font-semibold"
                aria-label={`${accountSummary.unreviewedCount} unreviewed`}
              >
                {accountSummary.unreviewedCount}
              </span>
            )}
          </button>

          <button
            type="button"
            data-testid="nav-real-cash"
            onClick={() => handleNav(() => setActiveView('cash'))}
            className={navItemClass(activeView === 'cash')}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <CalendarClock
                className={`w-4 h-4 stroke-[1.8] shrink-0 ${
                  activeView === 'cash' ? 'text-[var(--text-primary)]' : 'text-[var(--text-tertiary)]'
                }`}
                aria-hidden="true"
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
            className={navItemClass(activeView === 'reports')}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <BarChart3
                className={`w-4 h-4 stroke-[1.8] shrink-0 ${
                  activeView === 'reports' ? 'text-[var(--text-primary)]' : 'text-[var(--text-tertiary)]'
                }`}
                aria-hidden="true"
              />
              <span>Reports</span>
            </span>
          </button>

          <button
            type="button"
            data-testid="nav-bot-mode"
            onClick={() => handleNav(() => setActiveView('bot'))}
            className={navItemClass(activeView === 'bot')}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Sparkles
                className={`w-4 h-4 stroke-[1.8] shrink-0 ${
                  activeView === 'bot' ? 'text-[var(--text-primary)]' : 'text-[var(--text-tertiary)]'
                }`}
                aria-hidden="true"
              />
              <span>Assistant</span>
            </span>
          </button>
        </nav>

        {/* Accounts Section */}
        <div className="pt-3 border-t border-[var(--border-subtle)] space-y-3">
          <div className="px-2.5 flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-tertiary)]">
              Accounts
            </span>
            <button
              type="button"
              onClick={() => handleNav(() => setIsAddAccountOpen(true))}
              aria-label="Add Account"
              title="Add Account"
              className="p-1 -mr-1 rounded-[4px] text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--control-bg)] apple-transition"
            >
              <Plus className="w-3.5 h-3.5 stroke-[2]" aria-hidden="true" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => handleNav(() => openAccountView('all'))}
            className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[6px] text-[13px] apple-transition ${
              activeView === 'account' && activeAccountId === 'all'
                ? 'bg-[var(--surface)] border border-[var(--border)] text-[var(--text-primary)] font-semibold'
                : 'border border-transparent text-[var(--text-secondary)] font-medium hover:text-[var(--text-primary)] hover:bg-[var(--row-hover)]'
            }`}
          >
            <span className="flex items-center gap-2 min-w-0">
              <Landmark className="w-3.5 h-3.5 stroke-[1.8] text-[var(--text-tertiary)] shrink-0" aria-hidden="true" />
              <span className="truncate">All Accounts</span>
            </span>
            <span className="font-mono-num text-[12px] shrink-0 text-[var(--text-secondary)]">
              {formatCents(accountSummary.netAccountsCents)}
            </span>
          </button>

          {/* Budget Accounts */}
          {budgetAccounts.length > 0 && (
            <div>
              <div className="px-2.5 mb-1 flex items-center justify-between text-[11.5px] font-medium text-[var(--text-tertiary)]">
                <span>Budget</span>
                <span className="font-mono-num">{formatCents(accountSummary.budgetTotalCents)}</span>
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
                      className={`group/acc flex items-center gap-0.5 rounded-[6px] apple-transition ${
                        isSelected
                          ? 'bg-[var(--surface)] border border-[var(--border)]'
                          : 'border border-transparent hover:bg-[var(--row-hover)]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleNav(() => openAccountView(acc.id))}
                        className={`flex-1 min-w-0 flex items-center justify-between gap-1.5 pl-2.5 pr-1.5 py-1.5 text-[12.5px] apple-transition ${
                          isSelected
                            ? 'text-[var(--text-primary)] font-semibold'
                            : 'text-[var(--text-primary)]/85'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0 truncate">
                          {acc.type === 'credit' ? (
                            <CreditCard className="w-3.5 h-3.5 shrink-0 text-[var(--text-tertiary)]" aria-hidden="true" />
                          ) : (
                            <span className="w-1.5 h-1.5 rounded-full bg-[var(--positive)] shrink-0" aria-hidden="true" />
                          )}
                          <span className="truncate">{acc.name}</span>
                        </span>
                        <span className={`font-mono-num text-[12px] shrink-0 ${balClass}`}>
                          {formatCents(bal)}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleNav(() => setEditingAccountId(acc.id))}
                        aria-label={`Edit ${acc.name}`}
                        title={`Edit ${acc.name}`}
                        className="inline-flex lg:hidden lg:group-hover/acc:inline-flex lg:group-focus-within/acc:inline-flex p-1.5 mr-1 rounded-[4px] text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--control-bg)] apple-transition shrink-0"
                      >
                        <Pencil className="w-3 h-3" aria-hidden="true" />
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
              <div className="px-2.5 mb-1 flex items-center justify-between text-[11.5px] font-medium text-[var(--text-tertiary)]">
                <span>Off-Budget</span>
                <span className="font-mono-num">{formatCents(accountSummary.trackingTotalCents)}</span>
              </div>
              <div className="space-y-0.5">
                {trackingAccounts.map((acc) => {
                  const bal = accountBalances[acc.id]?.workingBalance ?? 0;
                  const isSelected = activeView === 'account' && activeAccountId === acc.id;
                  return (
                    <div
                      key={acc.id}
                      className={`group/acc flex items-center gap-0.5 rounded-[6px] apple-transition ${
                        isSelected
                          ? 'bg-[var(--surface)] border border-[var(--border)]'
                          : 'border border-transparent hover:bg-[var(--row-hover)]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleNav(() => openAccountView(acc.id))}
                        className={`flex-1 min-w-0 flex items-center justify-between gap-1.5 pl-2.5 pr-1.5 py-1.5 text-[12.5px] apple-transition ${
                          isSelected
                            ? 'text-[var(--text-primary)] font-semibold'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0 truncate">
                          {acc.type === 'credit' ? (
                            <CreditCard className="w-3.5 h-3.5 shrink-0 text-[var(--text-tertiary)]" aria-hidden="true" />
                          ) : (
                            <span className="w-1.5 h-1.5 rounded-full bg-[var(--text-tertiary)] shrink-0" aria-hidden="true" />
                          )}
                          <span className="truncate">{acc.name}</span>
                        </span>
                        <span className="font-mono-num text-[12px] shrink-0 text-[var(--text-secondary)]">
                          {formatCents(bal)}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleNav(() => setEditingAccountId(acc.id))}
                        aria-label={`Edit ${acc.name}`}
                        title={`Edit ${acc.name}`}
                        className="inline-flex lg:hidden lg:group-hover/acc:inline-flex lg:group-focus-within/acc:inline-flex p-1.5 mr-1 rounded-[4px] text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--control-bg)] apple-transition shrink-0"
                      >
                        <Pencil className="w-3 h-3" aria-hidden="true" />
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
              <div className="px-2.5 mb-1 text-[11.5px] font-medium text-[var(--text-tertiary)]">
                Closed
              </div>
              <div className="space-y-0.5">
                {closedAccounts.map((acc) => {
                  const isSelected = activeView === 'account' && activeAccountId === acc.id;
                  return (
                    <div
                      key={acc.id}
                      className={`group/acc flex items-center gap-0.5 rounded-[6px] apple-transition ${
                        isSelected
                          ? 'bg-[var(--surface)] border border-[var(--border)]'
                          : 'border border-transparent hover:bg-[var(--row-hover)]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleNav(() => openAccountView(acc.id))}
                        className="flex-1 min-w-0 flex items-center justify-between gap-2 pl-2.5 pr-1.5 py-1.5 text-[12.5px] text-[var(--text-tertiary)] hover:text-[var(--text-secondary)] apple-transition"
                      >
                        <span className="truncate">{acc.name}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleNav(() => setEditingAccountId(acc.id))}
                        aria-label={`Edit ${acc.name}`}
                        title={`Edit ${acc.name}`}
                        className="opacity-70 lg:opacity-0 lg:group-hover/acc:opacity-100 focus:opacity-100 p-1.5 mr-1 rounded-[4px] text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--control-bg)] apple-transition shrink-0"
                      >
                        <Pencil className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Footer Utility Row */}
      <div className="px-3 py-2.5 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => handleNav(() => setIsSettingsOpen(true))}
          className="flex items-center gap-2 px-2.5 py-1.5 rounded-[6px] text-[12.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--row-hover)] apple-transition"
        >
          <Settings className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Settings</span>
        </button>

        <button
          type="button"
          onClick={() => setTheme(nextTheme)}
          aria-label={`Appearance: ${themeLabel}. Switch theme`}
          title={`Theme: ${themeLabel} (click to switch)`}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[6px] text-[12px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--control-bg)] apple-transition"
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

      <Drawer
        open={mobileOpen}
        onOpenChange={(open) => {
          if (!open) onCloseMobile();
        }}
        side="left"
        preventEdgeSwipe
      >
        <DrawerBackdrop className="fixed inset-0 z-50 bg-black/35 dark:bg-black/60 backdrop-blur-xs transition-opacity duration-150 data-starting-style:opacity-0 data-ending-style:opacity-0 lg:hidden" />
        <DrawerContent className="fixed inset-y-0 left-0 z-50 w-[232px] max-w-[85vw] bg-[var(--sidebar)] border-r border-[var(--border)] outline-none flex flex-col lg:hidden">
          <DrawerTitle className="sr-only">Workspace navigation</DrawerTitle>
          <DrawerDescription className="sr-only">
            Switch views, accounts, and settings
          </DrawerDescription>
          {sidebarContent}
        </DrawerContent>
      </Drawer>
    </>
  );
};
