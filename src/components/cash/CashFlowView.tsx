import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  CalendarClock,
  Check,
  CheckCircle2,
  Pause,
  Pencil,
  Play,
  Plus,
  ShieldCheck,
  SkipForward,
  Trash2,
} from 'lucide-react';
import { useBudget } from '../../store/BudgetContext';
import { confirmAction } from '../ConfirmDialog';
import {
  computeAccountCashFlow,
  getDefaultSafetyCushion,
  getPendingDueSchedules,
  getPrimaryCheckingAccount,
} from '../../engine/cashFlowEngine';
import type { ScheduleFrequency, ScheduledTransaction } from '../../types/budget';
import {
  evaluateCurrencyExpression,
  formatCents,
  formatCentsPlain,
  formatCompactDate,
  formatShortDate,
  getTodayISO,
  toDisplayTitleCase,
} from '../../utils/format';
import { ScheduledItemDialog } from './ScheduledItemDialog';
import { PaydayRitualDialog } from '../budget/PaydayRitualDialog';

const FREQ_LABELS: Record<ScheduleFrequency, string> = {
  once: 'One-time',
  weekly: 'Weekly',
  biweekly: 'Every 2 wks',
  semimonthly: '1st & 15th',
  monthly: 'Monthly',
  yearly: 'Yearly',
};

export const CashFlowView: React.FC = () => {
  const {
    state,
    accountBalances,
    currentMonthData,
    updateAccountSettings,
    confirmScheduledOccurrence,
    skipScheduledOccurrence,
    toggleScheduledPaused,
    deleteScheduledTransaction,
    setActiveView,
  } = useBudget();

  const cashAccounts = useMemo(
    () => state.accounts.filter((a) => !a.closed && a.type !== 'credit'),
    [state.accounts],
  );
  const primaryAccount = useMemo(
    () => getPrimaryCheckingAccount(state.accounts),
    [state.accounts],
  );

  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const [horizonDays, setHorizonDays] = useState<14 | 30 | 60>(30);
  const [editingCushion, setEditingCushion] = useState(false);
  const [cushionDraft, setCushionDraft] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [paydayOpen, setPaydayOpen] = useState(false);
  const [editingSchedule, setEditingSchedule] = useState<ScheduledTransaction | null>(null);
  const [pendingAmountDrafts, setPendingAmountDrafts] = useState<Record<string, string>>({});

  const effectiveAccountId = cashAccounts.some((a) => a.id === selectedAccountId)
    ? selectedAccountId
    : primaryAccount?.id ?? cashAccounts[0]?.id ?? '';
  const selectedAccount = cashAccounts.find((a) => a.id === effectiveAccountId) ?? null;

  const today = getTodayISO();
  const schedules = useMemo(
    () => state.scheduledTransactions ?? [],
    [state.scheduledTransactions],
  );

  const projection = useMemo(() => {
    if (!effectiveAccountId) return null;
    return computeAccountCashFlow(state, effectiveAccountId, today, horizonDays, currentMonthData);
  }, [state, effectiveAccountId, today, horizonDays, currentMonthData]);

  const pendingDue = useMemo(
    () => getPendingDueSchedules(schedules, today),
    [schedules, today],
  );

  const categoryMap = useMemo(
    () => new Map(state.categories.map((c) => [c.id, c])),
    [state.categories],
  );
  const accountMap = useMemo(
    () => new Map(state.accounts.map((a) => [a.id, a])),
    [state.accounts],
  );

  const savingsAccountsWithCash = useMemo(
    () => state.accounts.filter(
      (a) => !a.closed
        && a.id !== effectiveAccountId
        && (a.type === 'savings' || a.type === 'checking')
        && (accountBalances[a.id]?.workingBalance ?? 0) > 0,
    ),
    [state.accounts, effectiveAccountId, accountBalances],
  );

  const safetyCushion = getDefaultSafetyCushion(selectedAccount);

  const startEditingCushion = () => {
    setCushionDraft(formatCentsPlain(safetyCushion));
    setEditingCushion(true);
  };

  const commitCushion = () => {
    if (selectedAccount) {
      const parsed = evaluateCurrencyExpression(cushionDraft);
      if (parsed !== null && parsed >= 0) {
        updateAccountSettings(selectedAccount.id, { safetyCushion: parsed });
      }
    }
    setEditingCushion(false);
  };

  const openNewDialog = () => {
    setEditingSchedule(null);
    setDialogOpen(true);
  };

  const openEditDialog = (item: ScheduledTransaction) => {
    setEditingSchedule(item);
    setDialogOpen(true);
  };

  if (cashAccounts.length === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 bg-[var(--canvas)] text-center">
        <div className="w-12 h-12 rounded-2xl bg-[var(--control-bg)] flex items-center justify-center text-[var(--text-secondary)] mb-4">
          <CalendarClock className="w-6 h-6" />
        </div>
        <h2 className="font-display font-semibold text-[18px] text-[var(--text-primary)]">
          Add a Checking or Savings Account First
        </h2>
        <p className="text-[14px] text-[var(--text-secondary)] max-w-sm mt-1.5 mb-5">
          Cash Flow projects your day-by-day bank balance so you never get blindsided by a bill or overdraft.
        </p>
        <button
          type="button"
          onClick={() => setActiveView('budget')}
          className="px-4 py-2 rounded-full text-[13px] font-semibold text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] apple-transition"
        >
          Back to Budget
        </button>
      </div>
    );
  }

  let radarTone: 'clear' | 'cushion' | 'overdraft' = 'clear';
  if (projection?.firstOverdraftDate) {
    radarTone = 'overdraft';
  } else if (projection?.firstLowCushionDate) {
    radarTone = 'cushion';
  }

  let lowestBalanceColor = 'text-[var(--positive)]';
  if (projection) {
    if (projection.lowestBalance < 0) {
      lowestBalanceColor = 'text-[var(--danger)]';
    } else if (projection.lowestBalance < safetyCushion) {
      lowestBalanceColor = 'text-[var(--warning)]';
    }
  }

  const bestBackupSource = savingsAccountsWithCash.find(
    (a) => (accountBalances[a.id]?.workingBalance ?? 0) >= (projection?.suggestedTransferCents ?? 0),
  ) ?? savingsAccountsWithCash[0];

  return (
    <div className="flex-1 overflow-y-auto bg-[var(--canvas)] px-3.5 sm:px-4 lg:px-8 pt-4 sm:pt-6 pb-24 lg:pb-10">
      <div className="max-w-[1160px] mx-auto space-y-5">
        {/* Top Controls: Account Selector, Horizon Pills, Safety Buffer, Add CTA */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 max-w-full">
            <div className="max-w-full overflow-x-auto inline-flex items-center p-[3px] rounded-[12px] bg-[var(--control-bg)]">
              {cashAccounts.map((acc) => {
                const active = acc.id === effectiveAccountId;
                return (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() => setSelectedAccountId(acc.id)}
                    className={`px-3 py-1.5 rounded-[9px] text-[13px] font-medium whitespace-nowrap shrink-0 apple-transition ${
                      active
                        ? 'apple-pill-active text-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {acc.name}
                  </button>
                );
              })}
            </div>

            <div className="inline-flex items-center p-[3px] rounded-[12px] bg-[var(--control-bg)] shrink-0">
              {([14, 30, 60] as const).map((days) => (
                <button
                  key={days}
                  type="button"
                  onClick={() => setHorizonDays(days)}
                  className={`px-2.5 py-1.5 rounded-[9px] text-[12.5px] font-medium tabular-nums apple-transition ${
                    horizonDays === days
                      ? 'apple-pill-active text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {days}
                  d
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {editingCushion ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  commitCushion();
                }}
                className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--surface)] border border-[var(--accent)]"
              >
                <span className="text-[12px] text-[var(--text-secondary)]">Buffer $</span>
                <input
                  type="text"
                  autoFocus
                  aria-label="Safety buffer amount"
                  value={cushionDraft}
                  onChange={(e) => setCushionDraft(e.target.value)}
                  onBlur={commitCushion}
                  onKeyDown={(e) => e.key === 'Escape' && setEditingCushion(false)}
                  className="w-16 font-mono-num tabular-nums text-[13px] text-[var(--text-primary)] bg-transparent focus:outline-none"
                />
              </form>
            ) : (
              <button
                type="button"
                onClick={startEditingCushion}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12.5px] font-medium whitespace-nowrap bg-[var(--surface)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border)] apple-transition"
                title="Minimum balance floor you never want to drop below — Overdraft Radar warns you early if a bill would cross it"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-[var(--positive)] shrink-0" />
                <span>
                  Safety Buffer:
                  {' '}
                  <strong className="font-mono-num tabular-nums text-[var(--text-primary)]">
                    {formatCents(safetyCushion)}
                  </strong>
                </span>
              </button>
            )}

            {currentMonthData.readyToAssign > 0 && (
              <button
                type="button"
                onClick={() => setPaydayOpen(true)}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[13px] font-semibold tabular-nums whitespace-nowrap bg-[var(--accent-soft)] text-[var(--accent)] hover:opacity-85 apple-transition"
              >
                <span>
                  Plan
                  {' '}
                  {formatCents(currentMonthData.readyToAssign)}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={openNewDialog}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[13px] font-semibold whitespace-nowrap text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] active:scale-[0.98] apple-transition"
            >
              <Plus className="w-3.5 h-3.5 stroke-[2.5] shrink-0" />
              <span className="sm:hidden">Add Bill</span>
              <span className="hidden sm:inline">Add Bill / Payday</span>
            </button>
          </div>
        </div>

        {/* Overdraft Radar Hero Card */}
        {projection && (
          <section className="rounded-[22px] apple-card p-5 sm:p-7 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-5">
              <div>
                <div className="text-[12.5px] font-medium text-[var(--text-secondary)] tabular-nums">
                  Overdraft Radar · Next
                  {' '}
                  {horizonDays}
                  {' '}
                  Days
                </div>
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 mt-2">
                  <span
                    className={`font-hero-num tabular-nums text-[40px] sm:text-[46px] font-bold tracking-[-0.04em] leading-none ${lowestBalanceColor}`}
                  >
                    {formatCents(projection.lowestBalance)}
                  </span>
                  <span className="text-[13px] font-medium text-[var(--text-secondary)] tabular-nums">
                    {projection.lowestBalanceDate
                      ? `Projected low · ${formatShortDate(projection.lowestBalanceDate)}`
                      : 'Current balance'}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:flex sm:items-center gap-5 sm:gap-7">
                <div>
                  <div className="text-[12px] font-medium text-[var(--text-tertiary)]">
                    Current Balance
                  </div>
                  <div className="font-mono-num tabular-nums text-[18px] font-semibold text-[var(--text-primary)] mt-1">
                    {formatCents(projection.startingBalance)}
                  </div>
                </div>
                <div className="sm:pl-7 sm:border-l sm:border-[var(--border-subtle)]">
                  <div className="text-[12px] font-medium text-[var(--text-tertiary)] tabular-nums">
                    {projection.nextPaydaySummary
                      ? `Due Before ${formatCompactDate(projection.nextPaydaySummary.date)}`
                      : 'Due Next 14 Days'}
                  </div>
                  <div className="font-mono-num tabular-nums text-[18px] font-semibold text-[var(--text-primary)] mt-1">
                    {formatCents(projection.totalBillsBeforePaycheck)}
                  </div>
                </div>
              </div>
            </div>

            {/* Calm Radar Alert Strip */}
            {radarTone === 'overdraft' && (
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-[14px] bg-[var(--danger-bg)] text-[var(--danger)] text-[13px]">
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div className="tabular-nums">
                    <span className="font-semibold">
                      Overdraft risk on
                      {' '}
                      {formatCompactDate(projection.firstOverdraftDate!)}
                    </span>
                    {' · '}
                    <span>
                      {selectedAccount?.name}
                      {' '}
                      dips to
                      {' '}
                      <strong className="font-mono-num">{formatCents(projection.lowestBalance)}</strong>
                      {bestBackupSource && projection.suggestedTransferCents > 0
                        ? ` — transfer ${formatCents(projection.suggestedTransferCents)} from ${bestBackupSource.name} to keep your ${formatCents(safetyCushion)} buffer.`
                        : ' — trim or delay an expense before then.'}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {radarTone === 'cushion' && (
              <div className="flex items-start gap-2.5 px-4 py-3 rounded-[14px] bg-[var(--warning-bg)] text-[var(--warning)] text-[13px]">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="tabular-nums">
                  <span className="font-semibold">
                    Below
                    {' '}
                    {formatCents(safetyCushion)}
                    {' '}
                    buffer on
                    {' '}
                    {formatCompactDate(projection.firstLowCushionDate!)}
                  </span>
                  {' · '}
                  <span>
                    {bestBackupSource && projection.suggestedTransferCents > 0
                      ? `Move ${formatCents(projection.suggestedTransferCents)} from ${bestBackupSource.name} for extra breathing room.`
                      : 'No overdraft expected, just tighter headroom.'}
                  </span>
                </div>
              </div>
            )}

            {radarTone === 'clear' && (
              <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-3 rounded-[14px] bg-[var(--positive-bg)] text-[var(--positive)] text-[13px]">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span className="font-medium tabular-nums">
                    {projection.events.length > 0
                      ? (
                        <>
                          <strong className="font-semibold">
                            All clear for
                            {' '}
                            {horizonDays}
                            {' '}
                            days
                          </strong>
                          {' · Stays above '}
                          {formatCents(safetyCushion)}
                          {' buffer'}
                        </>
                      )
                      : 'No upcoming bills or paydays scheduled in this window.'}
                  </span>
                </div>
                {projection.nextPaydaySummary && (
                  <span className="text-[12.5px] font-medium tabular-nums">
                    Next payday:
                    {' '}
                    <strong className="font-mono-num">
                      +
                      {formatCents(projection.nextPaydaySummary.totalAmount)}
                    </strong>
                    {projection.nextPaydaySummary.count > 1 && (
                      <span>
                        {' '}
                        (
                        {projection.nextPaydaySummary.count}
                        {' '}
                        deposits)
                      </span>
                    )}
                    {' · '}
                    {formatCompactDate(projection.nextPaydaySummary.date)}
                  </span>
                )}
              </div>
            )}
          </section>
        )}

        {/* Waiting for Confirmation Queue */}
        {pendingDue.length > 0 && (
          <section
            className="rounded-[20px] bg-[var(--surface)] border border-[var(--border-subtle)] overflow-hidden"
            style={{ boxShadow: 'var(--shadow-card)' }}
          >
            <div className="px-4 sm:px-6 py-4 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-[var(--accent)]" />
                <h2 className="font-display font-semibold text-[15px] text-[var(--text-primary)] tabular-nums">
                  Waiting to Confirm (
                  {pendingDue.length}
                  )
                </h2>
              </div>
              <span className="text-[12px] text-[var(--text-tertiary)]">
                Confirm final amount to post
              </span>
            </div>

            <div className="divide-y divide-[var(--border-subtle)]">
              {pendingDue.map((item) => {
                const isIncome = item.amount > 0;
                const draftVal = pendingAmountDrafts[item.id] ?? formatCentsPlain(Math.abs(item.amount));
                const accName = accountMap.get(item.accountId)?.name ?? '';
                const catName = item.categoryId ? categoryMap.get(item.categoryId)?.name : null;

                return (
                  <div
                    key={item.id}
                    className="px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[14px] font-medium text-[var(--text-primary)]">
                          {item.transferAccountId
                            ? `Transfer → ${accountMap.get(item.transferAccountId)?.name ?? 'Account'}`
                            : toDisplayTitleCase(item.payee)}
                        </span>
                        <span className="inline-flex items-center leading-none px-2 py-1 rounded-full text-[11px] font-medium tabular-nums bg-[var(--warning-bg)] text-[var(--warning)]">
                          Due
                          {' '}
                          {formatCompactDate(item.nextDate)}
                        </span>
                      </div>
                      <div className="text-[12px] text-[var(--text-tertiary)] mt-1">
                        {accName}
                        {catName ? ` · ${catName}` : ''}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <div className="relative">
                        <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[12px] text-[var(--text-secondary)] font-mono-num">
                          $
                        </span>
                        <input
                          type="text"
                          inputMode="decimal"
                          aria-label={`Confirm amount for ${toDisplayTitleCase(item.payee)}`}
                          value={draftVal}
                          onChange={(e) => setPendingAmountDrafts((prev) => ({
                            ...prev,
                            [item.id]: e.target.value,
                          }))}
                          className="w-24 pl-6 pr-2 py-1.5 rounded-lg bg-[var(--surface-nested)] border border-[var(--border)] font-mono-num tabular-nums text-[13px] text-right text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                        />
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          const parsedAbs = evaluateCurrencyExpression(draftVal);
                          let finalCents = item.amount;
                          if (parsedAbs && parsedAbs > 0) {
                            finalCents = isIncome ? parsedAbs : -parsedAbs;
                          }
                          confirmScheduledOccurrence(item.id, finalCents);
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-[12.5px] font-semibold text-white bg-[var(--positive)] hover:opacity-90 apple-transition"
                      >
                        <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                        <span>{isIncome ? 'Mark Received' : 'Mark Paid'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => skipScheduledOccurrence(item.id)}
                        className="p-2 sm:p-1.5 rounded-full text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--control-bg)] apple-transition"
                        title="Skip this occurrence"
                        aria-label={`Skip ${toDisplayTitleCase(item.payee)}`}
                      >
                        <SkipForward className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Day-by-Day Cash Flow Timeline */}
        {projection && (
          <section
            className="rounded-[20px] bg-[var(--surface)] border border-[var(--border-subtle)] overflow-hidden"
            style={{ boxShadow: 'var(--shadow-card)' }}
          >
            <div className="px-4 sm:px-6 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
              <h2 className="font-display font-semibold text-[15px] text-[var(--text-primary)]">
                Projected Timeline ·
                {' '}
                {selectedAccount?.name}
              </h2>
              <span className="text-[12.5px] text-[var(--text-tertiary)] whitespace-nowrap">
                Starts at
                {' '}
                <strong className="font-mono-num tabular-nums text-[var(--text-secondary)]">
                  {formatCents(projection.startingBalance)}
                </strong>
              </span>
            </div>

            {projection.events.length === 0 ? (
              <div className="py-12 px-5 text-center space-y-3">
                <p className="text-[14px] font-medium text-[var(--text-primary)] tabular-nums">
                  No scheduled bills or paydays on
                  {' '}
                  {selectedAccount?.name}
                  {' '}
                  in the next
                  {' '}
                  {horizonDays}
                  {' '}
                  days
                </p>
                <p className="text-[13px] text-[var(--text-tertiary)] max-w-md mx-auto">
                  Add your paydays, rent, utilities, and subscriptions once to track daily headroom.
                </p>
                <button
                  type="button"
                  onClick={openNewDialog}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-[13px] font-semibold text-[var(--accent)] bg-[var(--accent-soft)] hover:opacity-85 apple-transition"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Your First Recurring Item</span>
                </button>
              </div>
            ) : (
              <div>
                <div className="hidden sm:grid sm:grid-cols-[116px_1fr_120px_136px] items-center gap-3 px-6 py-2.5 border-b border-[var(--border-subtle)] text-[12px] font-medium text-[var(--text-tertiary)]">
                  <div>Date</div>
                  <div>Event</div>
                  <div className="text-right">Amount</div>
                  <div className="text-right">Projected Balance</div>
                </div>

                <div className="divide-y divide-[var(--border-subtle)]">
                  {projection.events.map((ev) => {
                    const isInflow = ev.amount > 0;
                    const displayPayee = toDisplayTitleCase(ev.payee);
                    const catName = ev.categoryId ? categoryMap.get(ev.categoryId)?.name : null;

                    let balClass = 'text-[var(--text-primary)]';
                    if (ev.isOverdraft) balClass = 'text-[var(--danger)]';
                    else if (ev.isBelowCushion) balClass = 'text-[var(--warning)]';

                    return (
                      <div
                        key={`${ev.scheduleId}_${ev.date}_${ev.accountId}`}
                        className="grid grid-cols-[62px_1fr_auto] sm:grid-cols-[116px_1fr_120px_136px] items-center gap-2.5 sm:gap-3 px-4 sm:px-6 py-3.5"
                      >
                        <div className="font-mono-num tabular-nums text-[12.5px] text-[var(--text-tertiary)] whitespace-nowrap">
                          <span className="sm:hidden">{formatCompactDate(ev.date)}</span>
                          <span className="hidden sm:inline">{formatShortDate(ev.date)}</span>
                        </div>

                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className={`w-8 h-8 rounded-[10px] flex items-center justify-center shrink-0 ${
                              isInflow
                                ? 'bg-[var(--positive-bg)] text-[var(--positive)]'
                                : 'bg-[var(--surface-nested)] text-[var(--text-secondary)]'
                            }`}
                            aria-hidden="true"
                          >
                            {isInflow ? (
                              <ArrowDownLeft className="w-4 h-4 stroke-[2.1]" />
                            ) : (
                              <ArrowUpRight className="w-4 h-4 stroke-[2]" />
                            )}
                          </span>
                          <div className="min-w-0">
                            <div className="text-[13.5px] font-medium text-[var(--text-primary)] truncate">
                              {displayPayee}
                            </div>
                            {(!catName || catName.toLowerCase() !== ev.payee.toLowerCase()) && (
                              <div className="text-[11.5px] text-[var(--text-tertiary)] truncate">
                                {catName ?? (ev.transferAccountId ? 'Account transfer' : 'Payday')}
                              </div>
                            )}
                          </div>
                        </div>

                        <div
                          className={`text-right font-mono-num tabular-nums text-[13.5px] font-semibold whitespace-nowrap ${
                            isInflow ? 'text-[var(--positive)]' : 'text-[var(--text-primary)]'
                          }`}
                        >
                          {formatCents(ev.amount, { showSign: isInflow })}
                        </div>

                        <div className="hidden sm:block text-right">
                          <span className={`font-mono-num tabular-nums text-[13.5px] font-semibold ${balClass}`}>
                            {formatCents(ev.runningBalance)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>
        )}

        {/* Recurring Bills & Paydays Manager */}
        <section
          className="rounded-[20px] bg-[var(--surface)] border border-[var(--border-subtle)] overflow-hidden"
          style={{ boxShadow: 'var(--shadow-card)' }}
        >
          <div className="px-4 sm:px-6 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
            <h2 className="font-display font-semibold text-[15px] text-[var(--text-primary)] tabular-nums">
              Recurring Bills &amp; Paydays (
              {schedules.length}
              )
            </h2>
            <button
              type="button"
              onClick={openNewDialog}
              className="text-[12.5px] font-semibold text-[var(--accent)] hover:opacity-80 whitespace-nowrap apple-transition"
            >
              + Add Recurring
            </button>
          </div>

          {schedules.length === 0 ? (
            <div className="p-6 text-center text-[13px] text-[var(--text-tertiary)]">
              No recurring bills or paydays added yet.
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)]">
              {schedules.map((sc) => {
                const isInflow = sc.amount > 0;
                const accName = accountMap.get(sc.accountId)?.name ?? '';
                const destName = sc.transferAccountId ? accountMap.get(sc.transferAccountId)?.name : null;
                const catName = sc.categoryId ? categoryMap.get(sc.categoryId)?.name : null;
                const title = destName ? `${accName} → ${destName}` : toDisplayTitleCase(sc.payee);

                return (
                  <div
                    key={sc.id}
                    className={`group/rule px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 ${
                      sc.paused ? 'opacity-55' : ''
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[14px] font-medium text-[var(--text-primary)]">
                          {title}
                        </span>
                        <span className="inline-flex items-center leading-none px-2 py-1 rounded-full text-[11px] font-medium tabular-nums bg-[var(--surface-nested)] text-[var(--text-secondary)]">
                          {FREQ_LABELS[sc.frequency]}
                        </span>
                        {sc.autoPost && (
                          <span className="inline-flex items-center leading-none px-2 py-1 rounded-full text-[11px] font-medium bg-[var(--accent-soft)] text-[var(--accent)]">
                            Auto-post
                          </span>
                        )}
                        {sc.paused && (
                          <span className="inline-flex items-center leading-none px-2 py-1 rounded-full text-[11px] font-medium bg-[var(--control-bg)] text-[var(--text-tertiary)]">
                            Paused
                          </span>
                        )}
                      </div>
                      <div className="text-[12px] text-[var(--text-tertiary)] tabular-nums mt-1">
                        {accName}
                        {catName ? ` · ${catName}` : ''}
                        {' · Next: '}
                        {formatShortDate(sc.nextDate)}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <span
                        className={`font-mono-num tabular-nums text-[14px] font-semibold mr-1 ${
                          isInflow ? 'text-[var(--positive)]' : 'text-[var(--text-primary)]'
                        }`}
                      >
                        {formatCents(sc.amount, { showSign: isInflow })}
                      </span>

                      <div className="flex items-center gap-1.5 sm:gap-1 sm:opacity-0 sm:group-hover/rule:opacity-100 sm:focus-within:opacity-100 apple-transition">
                        <button
                          type="button"
                          onClick={() => toggleScheduledPaused(sc.id)}
                          className="p-2 sm:p-1.5 rounded-full text-[var(--text-secondary)] hover:bg-[var(--control-bg)] apple-transition"
                          title={sc.paused ? 'Resume' : 'Pause'}
                          aria-label={sc.paused ? `Resume ${title}` : `Pause ${title}`}
                        >
                          {sc.paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditDialog(sc)}
                          className="p-2 sm:p-1.5 rounded-full text-[var(--text-secondary)] hover:bg-[var(--control-bg)] apple-transition"
                          title="Edit"
                          aria-label={`Edit ${title}`}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const confirmed = await confirmAction({
                              title: `Remove "${title}"?`,
                              description: 'Past transactions stay in your account; only future reminders are removed.',
                              confirmLabel: 'Remove',
                              destructive: true,
                            });
                            if (confirmed) {
                              deleteScheduledTransaction(sc.id);
                            }
                          }}
                          className="p-2 sm:p-1.5 rounded-full text-[var(--text-tertiary)] hover:text-[var(--danger)] hover:bg-[var(--danger-bg)] apple-transition"
                          title="Remove"
                          aria-label={`Remove ${title}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <ScheduledItemDialog
        open={dialogOpen}
        editingItem={editingSchedule}
        defaultAccountId={effectiveAccountId}
        onClose={() => setDialogOpen(false)}
      />
      <PaydayRitualDialog open={paydayOpen} onClose={() => setPaydayOpen(false)} />
    </div>
  );
};
