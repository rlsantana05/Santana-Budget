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
  Wallet,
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

  const themeOptions: { mode: ThemeMode; icon: React.ReactNode; label: string }[] = [
    { mode: 'system', icon: <Monitor className="w-3.5 h-3.5" />, label: 'Auto' },
    { mode: 'light', icon: <Sun className="w-3.5 h-3.5" />, label: 'Light' },
    { mode: 'dark', icon: <Moon className="w-3.5 h-3.5" />, label: 'Dark' },
  ];

  const sidebarContent = (
    <aside className="flex flex-col h-full w-[284px] shrink-0 bg-[var(--sidebar)] border-r border-[var(--border-subtle)] apple-vibrancy select-none pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      {/* App Identity — Seamless borderless header (no crosshair lines) */}
      <div className="h-[60px] px-4 flex items-center justify-between">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className="w-8 h-8 rounded-[9px] bg-gradient-to-b from-[#2C2C2E] to-[#111113] dark:from-[#E5E7EB] dark:to-[#C5C8CE] flex items-center justify-center text-white dark:text-[#141517] shrink-0"
            style={{
              boxShadow:
                '0 2px 6px rgba(0,0,0,0.16), inset 0 0.5px 0 rgba(255,255,255,0.28)',
            }}
          >
            <Wallet className="w-4 h-4 stroke-[2.1]" />
          </div>
          <div className="font-display font-bold text-[16px] leading-tight text-[var(--text-primary)] truncate">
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
      <div className="flex-1 overflow-y-auto px-3 py-2 space-y-6">
        {/* Primary Views — Calm Monochrome Chrome */}
        <nav className="space-y-1">
          <button
            type="button"
            onClick={() => handleNav(() => setActiveView('budget'))}
            className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-[12px] text-[14px] apple-transition ${
              activeView === 'budget'
                ? 'bg-[var(--surface)] shadow-[var(--shadow-pill)] dark:bg-white/[0.08] dark:shadow-none text-[var(--text-primary)] font-semibold'
                : 'text-[var(--text-secondary)] font-medium hover:text-[var(--text-primary)] hover:bg-[var(--row-hover)]'
            }`}
          >
            <Layers
              className={`w-[17px] h-[17px] stroke-[1.75] shrink-0 ${
                activeView === 'budget' ? 'text-[var(--accent)]' : 'text-[var(--text-tertiary)]'
              }`}
            />
            <span>Budget</span>
          </button>

          <button
            type="button"
            data-testid="nav-real-cash"
            onClick={() => handleNav(() => setActiveView('cash'))}
            className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-[12px] text-[14px] apple-transition ${
              activeView === 'cash'
                ? 'bg-[var(--surface)] shadow-[var(--shadow-pill)] dark:bg-white/[0.08] dark:shadow-none text-[var(--text-primary)] font-semibold'
                : 'text-[var(--text-secondary)] font-medium hover:text-[var(--text-primary)] hover:bg-[var(--row-hover)]'
            }`}
          >
            <span className="flex items-center gap-3 min-w-0">
              <CalendarClock
                className={`w-[17px] h-[17px] stroke-[1.75] shrink-0 ${
                  activeView === 'cash' ? 'text-[var(--accent)]' : 'text-[var(--text-tertiary)]'
                }`}
              />
              <span>Paycheck Plan</span>
            </span>
            {paycheckHighRisk && (
              <span
                className="w-2 h-2 rounded-full shrink-0 bg-[var(--danger)]"
                title="High risk of overspending in selected month"
              />
            )}
          </button>

          <button
            type="button"
            onClick={() => handleNav(() => setActiveView('reports'))}
            className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-[12px] text-[14px] apple-transition ${
              activeView === 'reports'
                ? 'bg-[var(--surface)] shadow-[var(--shadow-pill)] dark:bg-white/[0.08] dark:shadow-none text-[var(--text-primary)] font-semibold'
                : 'text-[var(--text-secondary)] font-medium hover:text-[var(--text-primary)] hover:bg-[var(--row-hover)]'
            }`}
          >
            <BarChart3
              className={`w-[17px] h-[17px] stroke-[1.75] shrink-0 ${
                activeView === 'reports' ? 'text-[var(--accent)]' : 'text-[var(--text-tertiary)]'
              }`}
            />
            <span>Reports</span>
          </button>

          <button
            type="button"
            data-testid="nav-bot-mode"
            onClick={() => handleNav(() => setActiveView('bot'))}
            className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-[12px] text-[14px] apple-transition ${
              activeView === 'bot'
                ? 'bg-[var(--surface)] shadow-[var(--shadow-pill)] dark:bg-white/[0.08] dark:shadow-none text-[var(--text-primary)] font-semibold'
                : 'text-[var(--text-secondary)] font-medium hover:text-[var(--text-primary)] hover:bg-[var(--row-hover)]'
            }`}
          >
            <span className="flex items-center gap-3 min-w-0">
              <Sparkles
                className={`w-[17px] h-[17px] stroke-[1.75] shrink-0 ${
                  activeView === 'bot' ? 'text-[var(--accent)]' : 'text-[var(--text-tertiary)]'
                }`}
              />
              <span>Bot Mode</span>
            </span>
            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--accent-soft)] text-[var(--accent)]">
              SDUI
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleNav(() => openAccountView('all'))}
            className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-[12px] text-[14px] apple-transition ${
              activeView === 'account' && activeAccountId === 'all'
                ? 'bg-[var(--surface)] shadow-[var(--shadow-pill)] dark:bg-white/[0.08] dark:shadow-none text-[var(--text-primary)] font-semibold'
                : 'text-[var(--text-secondary)] font-medium hover:text-[var(--text-primary)] hover:bg-[var(--row-hover)]'
            }`}
          >
            <span className="flex items-center gap-3 min-w-0">
              <Landmark
                className={`w-[17px] h-[17px] stroke-[1.75] shrink-0 ${
                  activeView === 'account' && activeAccountId === 'all'
                    ? 'text-[var(--accent)]'
                    : 'text-[var(--text-tertiary)]'
                }`}
              />
              <span className="truncate">All Accounts</span>
            </span>
            <span className="font-mono-num text-[13px] shrink-0 text-[var(--text-secondary)]">
              {formatCents(netAccountsTotal)}
            </span>
          </button>
        </nav>

        {/* Budget Accounts (included in budget calculations) */}
        <div>
          <div className="px-3 mb-1.5 flex items-center justify-between text-[13px] font-semibold text-[var(--text-secondary)]">
            <span>Budget Accounts</span>
            <span className="font-mono-num font-medium text-[var(--text-secondary)]">
              {formatCents(budgetTotal)}
            </span>
          </div>
          {budgetAccounts.length === 0 ? (
            <div className="px-3 py-1.5 text-[13px] text-[var(--text-tertiary)]">
              No budget accounts
            </div>
          ) : (
            <div className="space-y-0.5">
              {budgetAccounts.map((acc) => {
                const bal = accountBalances[acc.id]?.workingBalance ?? 0;
                const isSelected = activeView === 'account' && activeAccountId === acc.id;
                let balClass = 'text-[var(--text-secondary)]';
                if (bal < 0) balClass = 'text-[var(--danger)]';
                else if (isSelected) balClass = 'text-[var(--accent)]';
                return (
                  <div
                    key={acc.id}
                    className={`group/acc flex items-center gap-0.5 rounded-[9px] apple-transition ${
                      isSelected
                        ? 'bg-[var(--row-selected)]'
                        : 'hover:bg-[var(--row-hover)]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleNav(() => openAccountView(acc.id))}
                      className={`flex-1 min-w-0 flex items-center justify-between gap-2 pl-3 pr-1.5 py-1.5 text-[13px] apple-transition ${
                        isSelected
                          ? 'text-[var(--accent)] font-semibold'
                          : 'text-[var(--text-primary)]/90'
                      }`}
                    >
                      <span className="flex items-center gap-2 truncate">
                        {acc.type === 'credit' ? (
                          <CreditCard className="w-3.5 h-3.5 shrink-0 text-[#AF52DE]" />
                        ) : (
                          <span className="w-1.5 h-1.5 rounded-full bg-[var(--positive)] shrink-0" />
                        )}
                        <span className="truncate">{acc.name}</span>
                      </span>
                      <span className={`font-mono-num text-[13px] shrink-0 ${balClass}`}>
                        {formatCents(bal)}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleNav(() => setEditingAccountId(acc.id))}
                      aria-label={`Edit ${acc.name}`}
                      title={`Edit ${acc.name}`}
                      className="opacity-70 lg:opacity-0 lg:group-hover/acc:opacity-100 focus:opacity-100 p-2 lg:p-1.5 mr-1 rounded-[7px] text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--control-bg)] apple-transition shrink-0"
                    >
                      <Pencil className="w-3.5 h-3.5 lg:w-3 lg:h-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Off-Budget Accounts */}
        {trackingAccounts.length > 0 && (
          <div>
            <div className="px-3 mb-1.5 flex items-center justify-between text-[13px] font-semibold text-[var(--text-secondary)]">
              <span>Off-Budget</span>
              <span className="font-mono-num font-medium text-[var(--text-secondary)]">
                {formatCents(trackingTotal)}
              </span>
            </div>
            <div className="space-y-0.5">
              {trackingAccounts.map((acc) => {
                const bal = accountBalances[acc.id]?.workingBalance ?? 0;
                const isSelected = activeView === 'account' && activeAccountId === acc.id;
                return (
                  <div
                    key={acc.id}
                    className={`group/acc flex items-center gap-0.5 rounded-[9px] apple-transition ${
                      isSelected
                        ? 'bg-[var(--row-selected)]'
                        : 'hover:bg-[var(--row-hover)]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleNav(() => openAccountView(acc.id))}
                      className={`flex-1 min-w-0 flex items-center justify-between gap-2 pl-3 pr-1.5 py-1.5 text-[13px] apple-transition ${
                        isSelected
                          ? 'text-[var(--accent)] font-semibold'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <span className="flex items-center gap-2 truncate">
                        {acc.type === 'credit' ? (
                          <CreditCard className="w-3.5 h-3.5 shrink-0 text-[var(--text-tertiary)]" />
                        ) : (
                          <span className="w-1.5 h-1.5 rounded-full bg-[var(--text-tertiary)] shrink-0" />
                        )}
                        <span className="truncate">{acc.name}</span>
                      </span>
                      <span
                        className={`font-mono-num text-[13px] shrink-0 ${
                          isSelected ? 'text-[var(--accent)]' : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        {formatCents(bal)}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleNav(() => setEditingAccountId(acc.id))}
                      aria-label={`Edit ${acc.name}`}
                      title={`Edit ${acc.name}`}
                      className="opacity-70 lg:opacity-0 lg:group-hover/acc:opacity-100 focus:opacity-100 p-2 lg:p-1.5 mr-1 rounded-[7px] text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--control-bg)] apple-transition shrink-0"
                    >
                      <Pencil className="w-3.5 h-3.5 lg:w-3 lg:h-3" />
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
            <div className="px-3 mb-1.5 text-[13px] font-semibold text-[var(--text-tertiary)]">
              Closed
            </div>
            <div className="space-y-0.5">
              {closedAccounts.map((acc) => {
                const isSelected = activeView === 'account' && activeAccountId === acc.id;
                return (
                  <div
                    key={acc.id}
                    className={`group/acc flex items-center gap-0.5 rounded-[9px] apple-transition ${
                      isSelected
                        ? 'bg-[var(--row-selected)]'
                        : 'hover:bg-[var(--row-hover)]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleNav(() => openAccountView(acc.id))}
                      className="flex-1 min-w-0 flex items-center justify-between gap-2 pl-3 pr-1.5 py-1.5 text-[13px] text-[var(--text-tertiary)] hover:text-[var(--text-secondary)] apple-transition"
                    >
                      <span className="truncate">{acc.name}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleNav(() => setEditingAccountId(acc.id))}
                      aria-label={`Edit ${acc.name}`}
                      title={`Edit ${acc.name}`}
                      className="opacity-70 lg:opacity-0 lg:group-hover/acc:opacity-100 focus:opacity-100 p-2 lg:p-1.5 mr-1 rounded-[7px] text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--control-bg)] apple-transition shrink-0"
                    >
                      <Pencil className="w-3.5 h-3.5 lg:w-3 lg:h-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Add Account Button */}
        <div className="px-0.5">
          <button
            type="button"
            onClick={() => handleNav(() => setIsAddAccountOpen(true))}
            className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-[10px] text-[13px] font-medium text-[var(--accent)] bg-[var(--accent-soft)]/70 hover:bg-[var(--accent-soft)] apple-transition"
          >
            <Plus className="w-3.5 h-3.5 stroke-[2.2]" />
            <span>Add Account</span>
          </button>
        </div>
      </div>

      {/* Footer: Apple Segmented Theme Switch + Settings */}
      <div className="p-3 border-t border-[var(--border-subtle)] space-y-2">
        <div
          className="grid grid-cols-3 p-[3px] rounded-[10px] bg-[var(--control-bg)]"
          role="radiogroup"
          aria-label="Appearance theme"
        >
          {themeOptions.map((opt) => {
            const active = theme === opt.mode;
            return (
              <button
                type="button"
                key={opt.mode}
                onClick={() => setTheme(opt.mode)}
                className={`flex items-center justify-center gap-1 py-1 rounded-[7.5px] text-[13px] font-medium apple-transition ${
                  active
                    ? 'apple-pill-active text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
                title={`${opt.label} theme`}
              >
                {opt.icon}
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => handleNav(() => setIsSettingsOpen(true))}
          className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-[9px] text-[13px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--row-hover)] apple-transition"
        >
          <span className="flex items-center gap-2">
            <Settings className="w-3.5 h-3.5" />
            <span>Settings</span>
          </span>
          <span className="text-[13px] text-[var(--text-tertiary)]">Backup</span>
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
