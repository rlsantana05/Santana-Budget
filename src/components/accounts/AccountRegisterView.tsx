import React, { useMemo, useState } from 'react';
import {
  CalendarClock, Check, FileSpreadsheet, Lock, Pencil, Plus, Search, ShieldCheck,
} from 'lucide-react';
import { Tabs, TabsList, TabsTab } from '@ui-sdk/react/tabs';
import { useBudget } from '../../store/BudgetContext';
import type { ClearedStatus, Transaction } from '../../types/budget';
import { addDaysISO, expandOccurrences } from '../../engine/cashFlowEngine';
import { isTransactionReviewed } from '../../engine/transactionMutations';
import { formatCents, formatShortDate, getTodayISO } from '../../utils/format';
import { getTransactionVisual } from '../../utils/categoryVisuals';

type StatusFilter = 'all' | 'unreviewed' | ClearedStatus;

export const AccountRegisterView: React.FC = () => {
  const {
    state,
    accountBalances,
    accountSummary,
    activeAccountId,
    openAddTransaction,
    openEditTransaction,
    toggleCleared,
    setTransactionsReviewed,
    toggleAccountInBudget,
    setReconcileAccountId,
    setIsAddAccountOpen,
    setEditingAccountId,
    openCsvImport,
    confirmScheduledOccurrence,
    setActiveView,
  } = useBudget();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  const isAll = activeAccountId === 'all';
  const activeAccount = !isAll
    ? state.accounts.find((a) => a.id === activeAccountId) ?? null
    : null;

  const accountMap = useMemo(() => new Map(state.accounts.map((a) => [a.id, a])), [state.accounts]);
  const categoryMap = useMemo(() => new Map(state.categories.map((c) => [c.id, c])), [state.categories]);
  const groupMap = useMemo(() => new Map(state.categoryGroups.map((g) => [g.id, g])), [state.categoryGroups]);

  const summaryBalances = useMemo(() => {
    if (!isAll && activeAccount) {
      const b = accountBalances[activeAccount.id];
      return {
        cleared: b?.clearedBalance ?? 0,
        uncleared: b?.unclearedBalance ?? 0,
        working: b?.workingBalance ?? 0,
      };
    }
    return {
      cleared: accountSummary.allAccountsClearedCents,
      uncleared: accountSummary.allAccountsUnclearedCents,
      working: accountSummary.allAccountsWorkingCents,
    };
  }, [isAll, activeAccount, accountBalances, accountSummary]);

  const filteredTxs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...state.transactions]
      .filter((tx) => {
        if (!isAll && tx.accountId !== activeAccountId) return false;
        if (statusFilter === 'unreviewed') {
          if (isTransactionReviewed(tx)) return false;
        } else if (statusFilter !== 'all' && tx.cleared !== statusFilter) {
          return false;
        }
        if (!q) return true;
        const accName = accountMap.get(tx.accountId)?.name.toLowerCase() ?? '';
        const catName = tx.categoryId ? categoryMap.get(tx.categoryId)?.name.toLowerCase() ?? '' : '';
        const splitCats = (tx.splits ?? [])
          .map((s) => (s.categoryId ? categoryMap.get(s.categoryId)?.name.toLowerCase() ?? '' : ''))
          .join(' ');
        const amtStr = formatCents(Math.abs(tx.amount)).toLowerCase();
        return (
          tx.payee.toLowerCase().includes(q)
          || tx.memo.toLowerCase().includes(q)
          || accName.includes(q)
          || catName.includes(q)
          || splitCats.includes(q)
          || amtStr.includes(q)
        );
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  }, [state.transactions, isAll, activeAccountId, statusFilter, search, accountMap, categoryMap]);

  const getCategoryLabel = (tx: Transaction): string => {
    if (tx.transferAccountId) return 'Transfer';
    if (tx.splits && tx.splits.length > 0) return `Split (${tx.splits.length})`;
    if (tx.categoryId === null) return 'Cash to Plan';
    return categoryMap.get(tx.categoryId)?.name ?? 'Uncategorized';
  };

  const todayISO = getTodayISO();
  const upcomingWindowEnd = addDaysISO(todayISO, 14);
  const accountNameMap = useMemo(
    () => new Map(state.accounts.map((a) => [a.id, a.name])),
    [state.accounts],
  );
  const upcomingItems = useMemo(() => {
    const schedules = state.scheduledTransactions ?? [];
    const dueAndFuture = expandOccurrences(
      schedules,
      '1970-01-01',
      upcomingWindowEnd,
      isAll ? undefined : activeAccountId,
      accountNameMap,
    );
    return dueAndFuture.slice(0, 4);
  }, [state.scheduledTransactions, upcomingWindowEnd, isAll, activeAccountId, accountNameMap]);

  if (state.accounts.length === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 bg-[var(--canvas)] text-center">
        <div className="w-12 h-12 rounded-[6px] bg-[var(--control-bg)] flex items-center justify-center text-[var(--text-secondary)] mb-4">
          <Plus className="w-6 h-6" aria-hidden="true" />
        </div>
        <h2 className="font-display font-semibold text-[18px] text-[var(--text-primary)]">
          No Accounts Yet
        </h2>
        <p className="text-[14px] text-[var(--text-secondary)] max-w-sm mt-1.5 mb-5">
          Add your checking, savings, cash, or credit card accounts to start tracking transactions and planning your budget.
        </p>
        <button
          type="button"
          onClick={() => setIsAddAccountOpen(true)}
          className="cta-primary px-4 py-2 rounded-full text-[13px] font-semibold apple-transition"
        >
          + Add Your First Account
        </button>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto bg-[var(--canvas)] px-3.5 sm:px-4 lg:px-8 pt-4 sm:pt-6 pb-24 lg:pb-10">
      <div className="max-w-7xl mx-auto space-y-5">
        {/* Balance Summary Card */}
        <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 rounded-[6px] surface-card">
          <div className="flex flex-wrap items-center gap-6 sm:gap-8">
            <div>
              <div className="text-[12.5px] font-medium text-[var(--text-secondary)]">
                Current Balance
              </div>
              <div
                className={`font-mono-num text-[26px] font-semibold mt-0.5 leading-tight tracking-[-0.02em] ${
                  summaryBalances.working < 0 ? 'text-[var(--danger)]' : 'text-[var(--text-primary)]'
                }`}
              >
                {formatCents(summaryBalances.working)}
              </div>
            </div>

            <div className="hidden sm:block h-9 w-[1px] bg-[var(--border-subtle)]" />

            <div className="flex items-center gap-6">
              <div>
                <div className="text-[12px] font-medium text-[var(--text-tertiary)]">
                  Posted
                </div>
                <div className="font-mono-num text-[15px] font-semibold text-[var(--text-primary)] mt-0.5">
                  {formatCents(summaryBalances.cleared)}
                </div>
              </div>
              <div>
                <div className="text-[12px] font-medium text-[var(--text-tertiary)]">
                  Pending
                </div>
                <div
                  className={`font-mono-num text-[15px] font-semibold mt-0.5 ${
                    summaryBalances.uncleared !== 0
                      ? 'text-[var(--warning)]'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  {formatCents(summaryBalances.uncleared)}
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[13px]">
            <button
              type="button"
              onClick={() => openCsvImport(activeAccount?.id)}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[13px] font-medium whitespace-nowrap bg-[var(--surface-nested)] border border-[var(--border)] text-[var(--text-primary)] hover:border-[var(--border-strong)] apple-transition"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" aria-hidden="true" />
              <span>Import CSV</span>
            </button>
            {activeAccount && (
              <>
                <button
                  type="button"
                  onClick={() => toggleAccountInBudget(activeAccount.id)}
                  className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[13px] font-medium whitespace-nowrap apple-transition ${
                    activeAccount.includeInBudget !== false
                      ? 'bg-[var(--positive-bg)] text-[var(--positive)] hover:opacity-85'
                      : 'bg-[var(--surface-nested)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--control-bg)]'
                  }`}
                  title="Toggle whether this account is included in your monthly budget"
                >
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      activeAccount.includeInBudget !== false
                        ? 'bg-[var(--positive)]'
                        : 'bg-[var(--text-tertiary)]'
                    }`}
                  />
                  <span>{activeAccount.includeInBudget !== false ? 'In Budget' : 'Off Budget'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setReconcileAccountId(activeAccount.id)}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[13px] font-medium whitespace-nowrap bg-[var(--surface-nested)] border border-[var(--border)] text-[var(--text-primary)] hover:border-[var(--border-strong)] apple-transition"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-[var(--positive)] shrink-0" aria-hidden="true" />
                  <span>Match Bank</span>
                </button>
                <button
                  type="button"
                  onClick={() => setEditingAccountId(activeAccount.id)}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[13px] font-medium whitespace-nowrap bg-[var(--surface-nested)] border border-[var(--border)] text-[var(--text-primary)] hover:border-[var(--border-strong)] apple-transition"
                  title="Edit account name, type, or safety buffer"
                >
                  <Pencil className="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" aria-hidden="true" />
                  <span>Edit</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Search & Status Segmented Filter */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-[var(--text-tertiary)] absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="text"
              placeholder="Search payee, category, or amount..."
              aria-label="Search transactions"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-2 rounded-[6px] bg-[var(--surface)] border border-[var(--border)] text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none focus:border-[var(--accent)] apple-transition"
            />
          </div>

          <div className="flex items-center gap-3 overflow-x-auto">
            <span className="text-[12.5px] font-medium text-[var(--text-tertiary)] hidden md:inline">
              {filteredTxs.length}
              {' '}
              {filteredTxs.length === 1 ? 'item' : 'items'}
            </span>
            <Tabs
              value={statusFilter}
              onValueChange={(next) => {
                if (
                  next === 'all'
                  || next === 'unreviewed'
                  || next === 'uncleared'
                  || next === 'cleared'
                  || next === 'reconciled'
                ) {
                  setStatusFilter(next);
                }
              }}
            >
              <TabsList
                aria-label="Filter register by status"
                className="inline-flex items-center p-1 rounded-full bg-[var(--control-bg)]"
              >
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'unreviewed', label: 'Unreviewed' },
                    { id: 'uncleared', label: 'Pending' },
                    { id: 'cleared', label: 'Posted' },
                    { id: 'reconciled', label: 'Verified' },
                  ] as const
                ).map((st) => (
                  <TabsTab
                    key={st.id}
                    value={st.id}
                    className="inline-flex items-center justify-center min-h-[28px] px-3 py-1 rounded-full text-[12.5px] font-medium leading-none text-center text-[var(--text-secondary)] data-selected:bg-[var(--surface-elevated)] data-selected:text-[var(--text-primary)] data-selected:font-semibold data-selected:shadow-[var(--shadow-pill)] whitespace-nowrap apple-transition"
                  >
                    {st.label}
                  </TabsTab>
                ))}
              </TabsList>
            </Tabs>
          </div>
        </div>

        {/* Upcoming & Due Scheduled Strip */}
        {upcomingItems.length > 0 && (
          <div className="rounded-[10px] surface-card p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--text-primary)]">
                <CalendarClock className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
                <span>Upcoming &amp; Due (Next 14 Days)</span>
              </span>
              <button
                type="button"
                onClick={() => setActiveView('cash')}
                className="text-[12px] font-semibold text-[var(--accent)] hover:opacity-80"
              >
                Open Paycheck Plan →
              </button>
            </div>
            <div className="divide-y divide-[var(--border-subtle)]">
              {upcomingItems.map((occ) => {
                const isDue = occ.date <= todayISO;
                const isInflow = occ.amount > 0;
                return (
                  <div
                    key={`${occ.scheduleId}_${occ.date}_${occ.accountId}`}
                    className="py-2 flex flex-wrap items-center justify-between gap-2 text-[13px]"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`font-mono-num text-[12px] ${
                          isDue ? 'font-semibold text-[var(--warning)]' : 'text-[var(--text-tertiary)]'
                        }`}
                      >
                        {formatShortDate(occ.date)}
                      </span>
                      <span className="font-medium text-[var(--text-primary)] truncate">
                        {occ.payee}
                      </span>
                      {isDue && (
                        <span className="px-2 py-0.5 rounded-[4px] text-[11px] font-medium bg-[var(--warning-bg)] text-[var(--warning)]">
                          Due
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`font-mono-num font-semibold ${
                          isInflow ? 'text-[var(--positive)]' : 'text-[var(--text-primary)]'
                        }`}
                      >
                        {formatCents(occ.amount, { showSign: isInflow })}
                      </span>
                      <button
                        type="button"
                        onClick={() => confirmScheduledOccurrence(occ.scheduleId)}
                        className="px-2.5 py-1 rounded-full text-[11.5px] font-semibold bg-[var(--accent-soft)] text-[var(--accent)] hover:opacity-85 apple-transition"
                      >
                        {isInflow ? 'Mark Received' : 'Mark Paid'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Transaction Ledger Table */}
        <div className="rounded-[4px] surface-card overflow-hidden">
          <div
            className={`hidden sm:grid items-center px-5 py-3 border-b border-[var(--border)] bg-[var(--surface-nested)]/50 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-tertiary)] ${
              isAll
                ? 'grid-cols-[90px_1fr_136px_156px_116px_84px]'
                : 'grid-cols-[92px_1fr_180px_122px_84px]'
            }`}
          >
            <div>Date</div>
            <div className="pr-3">Payee</div>
            {isAll && <div className="pr-3">Account</div>}
            <div className="pr-3">Category</div>
            <div className="text-right pr-2">Amount</div>
            <div className="text-right">Status</div>
          </div>

          <div className="divide-y divide-[var(--border-subtle)]">
            {filteredTxs.map((tx) => {
              const isInflow = tx.amount > 0;
              const accName = accountMap.get(tx.accountId)?.name ?? '';
              const catObj = tx.categoryId ? categoryMap.get(tx.categoryId) : undefined;
              const grpObj = catObj ? groupMap.get(catObj.groupId) : undefined;
              const visual = getTransactionVisual(tx, catObj?.name ?? '', grpObj?.name ?? '');
              const reviewed = isTransactionReviewed(tx);

              return (
                <React.Fragment key={tx.id}>
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => openEditTransaction(tx)}
                    onKeyDown={(e) => {
                      if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                        e.preventDefault();
                        openEditTransaction(tx);
                      }
                    }}
                    className={`grid items-center px-4 sm:px-5 py-3 hover:bg-[var(--row-hover)] cursor-pointer apple-transition ${
                      isAll
                        ? 'grid-cols-[1fr_auto_auto] sm:grid-cols-[90px_1fr_136px_156px_116px_84px]'
                        : 'grid-cols-[1fr_auto_auto] sm:grid-cols-[92px_1fr_180px_122px_84px]'
                    }`}
                  >
                    <div className="hidden sm:block font-mono-num text-[12.5px] text-[var(--text-tertiary)] whitespace-nowrap">
                      {formatShortDate(tx.date)}
                    </div>

                    <div className="flex items-center gap-2.5 min-w-0 pr-3">
                      {!reviewed && (
                        <span
                          className="w-1.5 h-1.5 rounded-full bg-[var(--triage-unreviewed)] shrink-0"
                          aria-label="Unreviewed"
                          title="Unreviewed"
                        />
                      )}
                      <div className="w-7 h-7 rounded-[4px] bg-[var(--surface-nested)] text-[var(--text-secondary)] flex items-center justify-center shrink-0">
                        {visual.icon}
                      </div>
                      <div className="min-w-0">
                        <div className={`text-[13.5px] text-[var(--text-primary)] truncate ${!reviewed ? 'font-medium' : 'font-normal'}`}>
                          {tx.payee}
                        </div>
                        <div className="flex items-center gap-1.5 text-[12px] text-[var(--text-tertiary)] truncate mt-0.5 sm:mt-0">
                          <span className="sm:hidden truncate">
                            {getCategoryLabel(tx)}
                            {' · '}
                            {formatShortDate(tx.date)}
                          </span>
                          {tx.memo && (
                            <span
                              title={tx.memo}
                              className="hidden sm:inline max-w-[300px] text-[12px] text-[var(--text-tertiary)] truncate"
                            >
                              {tx.memo}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {isAll && (
                      <div className="hidden sm:block pr-3 text-[12.5px] text-[var(--text-secondary)] truncate">
                        {accName}
                      </div>
                    )}

                    <div className="hidden sm:flex items-center min-w-0 pr-3 text-[12.5px]">
                      <span className="text-[var(--text-secondary)] truncate">
                        {getCategoryLabel(tx)}
                      </span>
                    </div>

                    <div
                      className={`text-right pr-2 font-mono-num text-[13.5px] font-semibold whitespace-nowrap ${
                        isInflow ? 'text-[var(--positive)]' : 'text-[var(--text-primary)]'
                      }`}
                    >
                      {formatCents(tx.amount, { showSign: isInflow })}
                    </div>

                    <div className="flex items-center justify-end gap-1">
                      {!reviewed && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setTransactionsReviewed([tx.id], true);
                          }}
                          title="Mark reviewed"
                          className="px-2 py-0.5 rounded-[4px] text-[11px] font-semibold bg-[var(--triage-unreviewed-bg)] text-[var(--triage-unreviewed)] hover:opacity-85"
                        >
                          Review
                        </button>
                      )}
                      {tx.cleared === 'reconciled' ? (
                        <span
                          className="inline-flex items-center justify-center w-6 h-6 rounded-full text-[var(--positive)] bg-[var(--positive-bg)]"
                          title="Verified with bank (Locked)"
                        >
                          <Lock className="w-3 h-3" aria-hidden="true" />
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleCleared(tx.id);
                          }}
                          className="inline-flex items-center justify-center w-8 h-8 rounded-full apple-transition"
                          title={
                            tx.cleared === 'cleared'
                              ? 'Posted (click to mark pending)'
                              : 'Pending (click to mark posted)'
                          }
                          aria-label={tx.cleared === 'cleared' ? 'Posted' : 'Pending'}
                        >
                          <span
                            className={`inline-flex items-center justify-center w-6 h-6 rounded-full apple-transition ${
                              tx.cleared === 'cleared'
                                ? 'bg-[var(--control-bg)] text-[var(--text-secondary)] hover:bg-[var(--positive-bg)] hover:text-[var(--positive)]'
                                : 'border border-[var(--border-strong)] text-transparent hover:border-[var(--positive)]'
                            }`}
                          >
                            <Check className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden="true" />
                          </span>
                        </button>
                      )}
                    </div>
                  </div>

                  {tx.splits
                    && tx.splits.length > 0
                    && tx.splits.map((sp) => (
                      <div
                        key={sp.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => openEditTransaction(tx)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            openEditTransaction(tx);
                          }
                        }}
                        className={`grid items-center px-5 py-2 bg-[var(--surface-nested)]/45 text-[12.5px] text-[var(--text-secondary)] cursor-pointer hover:bg-[var(--row-hover)] ${
                          isAll
                            ? 'grid-cols-[84px_1fr_108px_40px] sm:grid-cols-[90px_1fr_136px_156px_116px_84px]'
                            : 'grid-cols-[84px_1fr_108px_40px] sm:grid-cols-[92px_1fr_180px_122px_84px]'
                        }`}
                      >
                        <div />
                        <div className="pl-9 text-[var(--text-tertiary)] truncate">
                          ↳
                          {' '}
                          {sp.memo || 'Split item'}
                        </div>
                        {isAll && <div className="hidden sm:block" />}
                        <div className="hidden sm:block pr-3 font-medium text-[var(--text-secondary)] truncate">
                          {sp.categoryId === null
                            ? 'Cash to Plan'
                            : categoryMap.get(sp.categoryId)?.name ?? 'Uncategorized'}
                        </div>
                        <div
                          className={`text-right pr-2 font-mono-num whitespace-nowrap ${
                            sp.amount > 0 ? 'text-[var(--positive)]' : 'text-[var(--text-secondary)]'
                          }`}
                        >
                          {formatCents(sp.amount, { showSign: sp.amount > 0 })}
                        </div>
                        <div />
                      </div>
                    ))}
                </React.Fragment>
              );
            })}

            {filteredTxs.length === 0 && (
              <div className="py-16 px-4 text-center">
                <p className="text-[15px] font-semibold text-[var(--text-primary)]">
                  {search || statusFilter !== 'all'
                    ? 'No matching transactions'
                    : 'No transactions in this account yet'}
                </p>
                <p className="text-[13px] text-[var(--text-secondary)] mt-1">
                  {search || statusFilter !== 'all'
                    ? 'Try adjusting your search query or filter.'
                    : 'Record your first inflow, expense, split, or transfer.'}
                </p>
                {!search && statusFilter === 'all' && (
                  <button
                    type="button"
                    onClick={() => openAddTransaction(isAll ? undefined : activeAccountId)}
                    className="cta-primary mt-4 px-4 py-2 rounded-full text-[13px] font-semibold apple-transition"
                  >
                    + New Transaction
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
