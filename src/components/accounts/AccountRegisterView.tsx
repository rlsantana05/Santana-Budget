import React, { useMemo, useState } from 'react';
import { Check, Lock, Plus, Search, ShieldCheck } from 'lucide-react';
import { useBudget } from '../../store/BudgetContext';
import type { ClearedStatus, Transaction } from '../../types/budget';
import { formatCents, formatShortDate } from '../../utils/format';
import { getTransactionVisual } from '../../utils/categoryVisuals';

type StatusFilter = 'all' | ClearedStatus;

export const AccountRegisterView: React.FC = () => {
  const {
    state,
    accountBalances,
    activeAccountId,
    openAddTransaction,
    openEditTransaction,
    toggleCleared,
    toggleAccountInBudget,
    setReconcileAccountId,
    setIsAddAccountOpen,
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
    let cleared = 0;
    let uncleared = 0;
    let working = 0;
    for (const acc of state.accounts) {
      if (acc.closed) continue;
      const b = accountBalances[acc.id];
      if (!b) continue;
      cleared += b.clearedBalance;
      uncleared += b.unclearedBalance;
      working += b.workingBalance;
    }
    return { cleared, uncleared, working };
  }, [isAll, activeAccount, accountBalances, state.accounts]);

  const filteredTxs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...state.transactions]
      .filter((tx) => {
        if (!isAll && tx.accountId !== activeAccountId) return false;
        if (statusFilter !== 'all' && tx.cleared !== statusFilter) return false;
        if (!q) return true;
        const accName = accountMap.get(tx.accountId)?.name.toLowerCase() ?? '';
        const catName = tx.categoryId ? categoryMap.get(tx.categoryId)?.name.toLowerCase() ?? '' : '';
        const splitCats = (tx.splits ?? [])
          .map((s) => (s.categoryId ? categoryMap.get(s.categoryId)?.name.toLowerCase() ?? '' : ''))
          .join(' ');
        const amtStr = formatCents(Math.abs(tx.amount)).toLowerCase();
        return (
          tx.payee.toLowerCase().includes(q) ||
          tx.memo.toLowerCase().includes(q) ||
          accName.includes(q) ||
          catName.includes(q) ||
          splitCats.includes(q) ||
          amtStr.includes(q)
        );
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  }, [state.transactions, isAll, activeAccountId, statusFilter, search, accountMap, categoryMap]);

  const getCategoryLabel = (tx: Transaction): string => {
    if (tx.transferAccountId) return 'Transfer';
    if (tx.splits && tx.splits.length > 0) return `Split (${tx.splits.length})`;
    if (tx.categoryId === null) return 'Ready to Assign';
    return categoryMap.get(tx.categoryId)?.name ?? 'Uncategorized';
  };

  if (state.accounts.length === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 bg-[var(--canvas)] text-center">
        <div className="w-12 h-12 rounded-2xl bg-[var(--control-bg)] flex items-center justify-center text-[var(--text-secondary)] mb-4">
          <Plus className="w-6 h-6" />
        </div>
        <h2 className="font-display font-semibold text-[18px] text-[var(--text-primary)]">
          No Accounts Yet
        </h2>
        <p className="text-[14px] text-[var(--text-secondary)] max-w-sm mt-1.5 mb-5">
          Add your checking, savings, cash, or credit card accounts to start tracking transactions and funding envelopes.
        </p>
        <button
          onClick={() => setIsAddAccountOpen(true)}
          className="px-4 py-2 rounded-full text-[13px] font-semibold text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] apple-transition"
        >
          + Add Your First Account
        </button>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto bg-[var(--canvas)] px-3.5 sm:px-4 lg:px-8 pt-4 sm:pt-6 pb-24 lg:pb-6">
      <div className="max-w-[960px] mx-auto space-y-5">
        {/* Refined Apple Balance Summary Card */}
        <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-5 rounded-[22px] apple-card">
          <div className="flex flex-wrap items-center gap-6 sm:gap-8">
            <div>
              <div className="text-[13px] font-medium text-[var(--text-secondary)]">
                Working balance
              </div>
              <div
                className={`font-mono-num text-[28px] font-bold mt-0.5 leading-tight tracking-[-0.03em] ${
                  summaryBalances.working < 0 ? 'text-[var(--danger)]' : 'text-[var(--text-primary)]'
                }`}
              >
                {formatCents(summaryBalances.working)}
              </div>
            </div>

            <div className="hidden sm:block h-9 w-[1px] bg-[var(--border-subtle)]" />

            <div className="flex items-center gap-6">
              <div>
                <div className="text-[13px] font-medium text-[var(--text-tertiary)]">
                  Cleared
                </div>
                <div className="font-mono-num text-[16px] font-semibold text-[var(--text-primary)] mt-0.5">
                  {formatCents(summaryBalances.cleared)}
                </div>
              </div>
              <div>
                <div className="text-[13px] font-medium text-[var(--text-tertiary)]">
                  Pending
                </div>
                <div
                  className={`font-mono-num text-[16px] font-semibold mt-0.5 ${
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

          {activeAccount && (
            <div className="flex items-center gap-2 text-[13px]">
              <button
                onClick={() => toggleAccountInBudget(activeAccount.id)}
                className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[13px] font-medium apple-transition ${
                  activeAccount.includeInBudget !== false
                    ? 'bg-[var(--positive-bg)] text-[var(--positive)] hover:opacity-85'
                    : 'bg-[var(--surface-nested)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--control-bg)]'
                }`}
                title="Toggle whether this account is included in your monthly budget"
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    activeAccount.includeInBudget !== false
                      ? 'bg-[var(--positive)]'
                      : 'bg-[var(--text-tertiary)]'
                  }`}
                />
                <span>{activeAccount.includeInBudget !== false ? 'In Budget' : 'Off Budget'}</span>
              </button>
              <button
                onClick={() => setReconcileAccountId(activeAccount.id)}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[13px] font-medium bg-[var(--surface-nested)] text-[var(--text-primary)] hover:bg-[var(--control-bg)] apple-transition"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-[var(--positive)]" />
                <span>Reconcile</span>
              </button>
            </div>
          )}
        </div>

        {/* Search & Status Segmented Filter */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-[var(--text-tertiary)] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search payee, category, or amount..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-2 rounded-full bg-[var(--surface)] border border-[var(--border)] text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20 apple-transition"
            />
          </div>

          <div className="flex items-center gap-3">
            <span className="text-[13px] font-medium text-[var(--text-tertiary)] hidden md:inline">
              {filteredTxs.length} {filteredTxs.length === 1 ? 'item' : 'items'}
            </span>
            <div className="inline-flex items-center py-[4px] px-[4px] rounded-[12px] bg-[var(--control-bg)]">
              {(['all', 'uncleared', 'cleared', 'reconciled'] as StatusFilter[]).map((st) => (
                <button
                  key={st}
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1 rounded-[8.5px] text-[13px] font-medium capitalize apple-transition ${
                    statusFilter === st
                      ? 'apple-pill-active text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {st === 'uncleared' ? 'Pending' : st}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Premium Centered Transaction Ledger Card */}
        <div className="rounded-[22px] apple-card overflow-hidden">
          {/* Column Header (Desktop/Tablet) */}
          <div
            className={`hidden sm:grid items-center px-5 py-3.5 border-b border-[var(--border-subtle)] text-[13px] font-medium text-[var(--text-tertiary)] ${
              isAll
                ? 'grid-cols-[90px_1fr_136px_156px_116px_44px]'
                : 'grid-cols-[92px_1fr_180px_122px_44px]'
            }`}
          >
            <div>Date</div>
            <div className="pr-3">Payee</div>
            {isAll && <div className="pr-3">Account</div>}
            <div className="pr-3">Category</div>
            <div className="text-right pr-2">Amount</div>
            <div className="text-center">Clr</div>
          </div>

          {/* Transaction Rows */}
          <div className="divide-y divide-[var(--border-subtle)]">
            {filteredTxs.map((tx) => {
              const isInflow = tx.amount > 0;
              const accName = accountMap.get(tx.accountId)?.name ?? '';
              const catObj = tx.categoryId ? categoryMap.get(tx.categoryId) : undefined;
              const grpObj = catObj ? groupMap.get(catObj.groupId) : undefined;
              const visual = getTransactionVisual(tx, catObj?.name ?? '', grpObj?.name ?? '');

              return (
                <React.Fragment key={tx.id}>
                  <div
                    onClick={() => openEditTransaction(tx)}
                    className={`grid items-center px-4 sm:px-5 py-3.5 sm:py-3 hover:bg-[var(--row-hover)] active:bg-[var(--row-hover)] cursor-pointer apple-transition ${
                      isAll
                        ? 'grid-cols-[1fr_auto_36px] sm:grid-cols-[90px_1fr_136px_156px_116px_44px]'
                        : 'grid-cols-[1fr_auto_36px] sm:grid-cols-[92px_1fr_180px_122px_44px]'
                    }`}
                  >
                    {/* Date (Desktop/Tablet column) */}
                    <div className="hidden sm:block font-mono-num text-[13px] text-[var(--text-tertiary)] whitespace-nowrap">
                      {formatShortDate(tx.date)}
                    </div>

                    {/* Studio Matte Pill + Bare Luminous Pastel Icon + Payee */}
                    <div className="flex items-center gap-3 min-w-0 pr-3">
                      <div
                        className="w-9 h-9 sm:w-8 sm:h-8 rounded-[11px] sm:rounded-[10px] bg-[var(--surface-nested)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0"
                        style={{ color: visual.color }}
                      >
                        {visual.icon}
                      </div>
                      <div className="min-w-0">
                        <div className="text-[14px] font-medium text-[var(--text-primary)] truncate">
                          {tx.payee}
                        </div>
                        <div className="flex items-center gap-1.5 text-[12.5px] sm:text-[13px] text-[var(--text-tertiary)] truncate mt-0.5 sm:mt-0">
                          <span className="sm:hidden truncate">
                            {getCategoryLabel(tx)} · {formatShortDate(tx.date)}
                          </span>
                          {tx.memo && <span className="hidden sm:inline truncate">{tx.memo}</span>}
                        </div>
                      </div>
                    </div>

                    {/* Account (All Accounts mode) */}
                    {isAll && (
                      <div className="hidden sm:block pr-3 text-[13px] text-[var(--text-secondary)] truncate">
                        {accName}
                      </div>
                    )}

                    {/* Category with Matching Color Dot */}
                    <div className="hidden sm:flex items-center gap-2 min-w-0 pr-3 text-[13px]">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: visual.color }}
                      />
                      <span className="text-[var(--text-secondary)] truncate">
                        {getCategoryLabel(tx)}
                      </span>
                    </div>

                    {/* Unified Amount Column */}
                    <div
                      className={`text-right pr-2 font-mono-num text-[14px] font-semibold whitespace-nowrap ${
                        isInflow ? 'text-[var(--positive)]' : 'text-[var(--text-primary)]'
                      }`}
                    >
                      {formatCents(tx.amount, { showSign: isInflow })}
                    </div>

                    {/* Cleared / Pending Status */}
                    <div
                      className="flex justify-center"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleCleared(tx.id);
                      }}
                    >
                      {tx.cleared === 'reconciled' ? (
                        <span
                          className="inline-flex items-center justify-center w-6 h-6 rounded-full text-[var(--positive)] bg-[var(--positive-bg)]"
                          title="Reconciled (Locked)"
                        >
                          <Lock className="w-3 h-3" />
                        </span>
                      ) : (
                        <button
                          type="button"
                          className={`inline-flex items-center justify-center w-6 h-6 rounded-full apple-transition ${
                            tx.cleared === 'cleared'
                              ? 'bg-[var(--positive-bg)] text-[var(--positive)] hover:opacity-80'
                              : 'border border-[var(--border-strong)] text-transparent hover:border-[var(--positive)]'
                          }`}
                          title={
                            tx.cleared === 'cleared'
                              ? 'Cleared (click to mark pending)'
                              : 'Pending (click to mark cleared)'
                          }
                          aria-label={tx.cleared === 'cleared' ? 'Cleared' : 'Pending'}
                        >
                          <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Subtle Split Sub-Rows */}
                  {tx.splits &&
                    tx.splits.length > 0 &&
                    tx.splits.map((sp) => (
                      <div
                        key={sp.id}
                        onClick={() => openEditTransaction(tx)}
                        className={`grid items-center px-5 py-2.5 bg-[var(--surface-nested)]/45 text-[13px] text-[var(--text-secondary)] cursor-pointer hover:bg-[var(--row-hover)] ${
                          isAll
                            ? 'grid-cols-[84px_1fr_108px_40px] sm:grid-cols-[90px_1fr_136px_156px_116px_44px]'
                            : 'grid-cols-[84px_1fr_108px_40px] sm:grid-cols-[92px_1fr_180px_122px_44px]'
                        }`}
                      >
                        <div />
                        <div className="pl-11 text-[var(--text-tertiary)] truncate">
                          ↳ {sp.memo || 'Split item'}
                        </div>
                        {isAll && <div className="hidden sm:block" />}
                        <div className="hidden sm:block pr-3 font-medium text-[var(--text-secondary)] truncate">
                          {sp.categoryId === null
                            ? 'Ready to Assign'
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
                    onClick={() => openAddTransaction(isAll ? undefined : activeAccountId)}
                    className="mt-4 px-4 py-2 rounded-full text-[13px] font-semibold text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] apple-transition"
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
