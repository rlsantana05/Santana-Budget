import React, { useMemo, useState } from 'react';
import {
  Activity, BarChart3, PieChart, TrendingUp,
} from 'lucide-react';
import { useBudget } from '../../store/BudgetContext';
import {
  computeIncomeVsExpense,
  computeNetWorthHistory,
  computeSpendingBreakdown,
  getBudgetMonthRange,
} from '../../engine/budgetEngine';
import {
  addMonths, formatCents, formatMonthLabel, getCurrentMonthKey,
} from '../../utils/format';
import {
  IncomeExpenseChart, MetricCard, NetWorthChart, SpendingRingChart,
} from './ReportCharts';
import { FinancialVitalsPanel } from './FinancialVitalsPanel';

type ReportTab = 'vitals' | 'spending' | 'networth' | 'income_expense';
type Timeframe = 'this_month' | 'last_3' | 'last_6' | 'all';

const APPLE_CHART_COLORS = [
  '#7B9CFF', // Periwinkle Blue
  '#4CD98B', // Mint Green
  '#F06292', // Rose Pink
  '#A970FF', // Soft Violet
  '#F5D76E', // Warm Butter Gold
  '#4DD0E1', // Soft Aqua Cyan
  '#FF7A7A', // Soft Coral
  '#9AA0A6', // Calm Neutral
];

export const ReportsView: React.FC = () => {
  const { state } = useBudget();
  const [tab, setTab] = useState<ReportTab>('vitals');
  const [timeframe, setTimeframe] = useState<Timeframe>('last_3');
  const [excludedAccountIds, setExcludedAccountIds] = useState<Set<string>>(new Set());
  const [hoveredSpendingId, setHoveredSpendingId] = useState<string | null>(null);
  const [hoveredMonthIdx, setHoveredMonthIdx] = useState<number | null>(null);

  const currentMonth = getCurrentMonthKey();

  const selectedAccountIds = useMemo(() => {
    const set = new Set<string>();
    for (const acc of state.accounts) {
      if (!excludedAccountIds.has(acc.id)) set.add(acc.id);
    }
    return set;
  }, [state.accounts, excludedAccountIds]);

  const months = useMemo(() => {
    if (timeframe === 'this_month') return [currentMonth];
    if (timeframe === 'last_3') {
      return [addMonths(currentMonth, -2), addMonths(currentMonth, -1), currentMonth];
    }
    if (timeframe === 'last_6') {
      return [
        addMonths(currentMonth, -5),
        addMonths(currentMonth, -4),
        addMonths(currentMonth, -3),
        addMonths(currentMonth, -2),
        addMonths(currentMonth, -1),
        currentMonth,
      ];
    }
    return getBudgetMonthRange(state, currentMonth);
  }, [timeframe, currentMonth, state]);

  const monthsSet = useMemo(() => new Set(months), [months]);

  const spendingData = useMemo(() => {
    const raw = computeSpendingBreakdown(state, monthsSet, selectedAccountIds);
    return {
      ...raw,
      items: raw.items.map((item, idx) => ({
        ...item,
        color: APPLE_CHART_COLORS[idx % APPLE_CHART_COLORS.length],
      })),
    };
  }, [state, monthsSet, selectedAccountIds]);

  const donutItems = useMemo(() => {
    if (spendingData.items.length <= 6) return spendingData.items;
    const top6 = spendingData.items.slice(0, 6);
    const rest = spendingData.items.slice(6);
    const otherAmount = rest.reduce((s, item) => s + item.amount, 0);
    const otherPct = rest.reduce((s, item) => s + item.percentage, 0);
    return [
      ...top6,
      {
        categoryId: '__other__',
        categoryName: `Other (${rest.length})`,
        groupName: '',
        amount: otherAmount,
        percentage: otherPct,
        color: '#8E8E93',
      },
    ];
  }, [spendingData.items]);

  let ringHoveredId: string | null = null;
  if (hoveredSpendingId) {
    if (donutItems.some((item) => item.categoryId === hoveredSpendingId)) {
      ringHoveredId = hoveredSpendingId;
    } else if (donutItems.some((item) => item.categoryId === '__other__')) {
      ringHoveredId = '__other__';
    }
  }

  const netWorthData = useMemo(
    () => computeNetWorthHistory(state, months, selectedAccountIds),
    [state, months, selectedAccountIds],
  );

  const incomeExpenseData = useMemo(
    () => computeIncomeVsExpense(state, months, selectedAccountIds),
    [state, months, selectedAccountIds],
  );

  const toggleAccount = (id: string) => {
    setExcludedAccountIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else if (state.accounts.length - next.size > 1) next.add(id);
      return next;
    });
  };

  const reportTabs: {
    id: ReportTab; label: string; shortLabel: string; icon: React.ReactNode;
  }[] = [
    {
      id: 'vitals',
      label: 'Vitals & What-If',
      shortLabel: 'Vitals',
      icon: <Activity className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'spending',
      label: 'Spending',
      shortLabel: 'Spending',
      icon: <PieChart className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'networth',
      label: 'Net Worth',
      shortLabel: 'Net Worth',
      icon: <TrendingUp className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'income_expense',
      label: 'Income vs. Spending',
      shortLabel: 'In vs. Out',
      icon: <BarChart3 className="w-3.5 h-3.5 shrink-0" />,
    },
  ];

  const timeframeOptions: { id: Timeframe; label: string }[] = [
    { id: 'this_month', label: '1M' },
    { id: 'last_3', label: '3M' },
    { id: 'last_6', label: '6M' },
    { id: 'all', label: 'All' },
  ];

  return (
    <div className="flex-1 overflow-y-auto bg-[var(--canvas)] px-3.5 sm:px-4 lg:px-8 pt-4 sm:pt-6 pb-24 lg:pb-10">
      <div className="max-w-[1160px] mx-auto space-y-5">
        {/* Controls Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="max-w-full overflow-x-auto inline-flex items-center p-[3px] rounded-[11px] bg-[var(--control-bg)] self-start">
            {reportTabs.map((t) => (
              <button
                type="button"
                key={t.id}
                onClick={() => {
                  setTab(t.id);
                  setHoveredMonthIdx(null);
                  setHoveredSpendingId(null);
                }}
                className={`flex items-center gap-1.5 px-3 sm:px-3.5 py-2 sm:py-1.5 rounded-[8.5px] text-[12.5px] font-medium whitespace-nowrap shrink-0 apple-transition ${
                  tab === t.id
                    ? 'apple-pill-active text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {t.icon}
                <span className="sm:hidden">{t.shortLabel}</span>
                <span className="hidden sm:inline">{t.label}</span>
              </button>
            ))}
          </div>

          {tab !== 'vitals' && (
            <div className="inline-flex items-center p-[3px] rounded-[11px] bg-[var(--control-bg)] self-start">
              {timeframeOptions.map((tf) => (
                <button
                  type="button"
                  key={tf.id}
                  onClick={() => setTimeframe(tf.id)}
                  className={`px-3 py-1.5 rounded-[8.5px] text-[12px] font-semibold apple-transition ${
                    timeframe === tf.id
                      ? 'apple-pill-active text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {tf.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Account Toggles */}
        {tab !== 'vitals' && state.accounts.length > 0 && (
          <div className="flex items-center gap-2 flex-wrap text-[13px]">
            <span className="text-[var(--text-secondary)] font-medium mr-1">
              Accounts
            </span>
            {state.accounts.map((acc) => {
              const active = !excludedAccountIds.has(acc.id);
              return (
                <button
                  type="button"
                  key={acc.id}
                  onClick={() => toggleAccount(acc.id)}
                  className={`px-3 py-1 rounded-full border text-[13px] font-medium apple-transition ${
                    active
                      ? 'bg-[var(--surface)] border-[var(--border)] text-[var(--text-primary)] shadow-xs'
                      : 'bg-transparent border-[var(--border-subtle)] text-[var(--text-tertiary)] line-through opacity-65'
                  }`}
                >
                  {acc.name}
                </button>
              );
            })}
          </div>
        )}

        {/* TAB 0: VITALS & WHAT-IF SIMULATOR */}
        {tab === 'vitals' && <FinancialVitalsPanel />}

        {/* TAB 1: SPENDING BREAKDOWN */}
        {tab === 'spending' && (
          <div className="rounded-[22px] apple-card p-6 lg:p-7">
            {spendingData.items.length === 0 ? (
              <div className="py-16 text-center text-[var(--text-secondary)] text-[14px]">
                No categorized spending recorded in this period.
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-8 items-start">
                {/* Apple Card-Inspired Ring Chart */}
                <div className="flex flex-col items-center lg:sticky lg:top-4">
                  <SpendingRingChart
                    items={donutItems}
                    total={spendingData.total}
                    hoveredId={ringHoveredId}
                    onHover={setHoveredSpendingId}
                  />
                  <div className="mt-4 text-[13px] font-medium text-[var(--text-tertiary)]">
                    {months.length === 1
                      ? formatMonthLabel(months[0], 'long')
                      : `${formatMonthLabel(months[0], 'short')} to ${formatMonthLabel(months[months.length - 1], 'short')}`}
                  </div>
                </div>

                {/* Ranked Category Breakdown */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between pb-2.5 mb-1 border-b border-[var(--border-subtle)] text-[13px] font-medium text-[var(--text-tertiary)]">
                    <span>Category</span>
                    <span>Spent and share</span>
                  </div>
                  {spendingData.items.map((item) => {
                    const isHovered = hoveredSpendingId === item.categoryId;
                    return (
                      <div
                        key={item.categoryId}
                        onMouseEnter={() => setHoveredSpendingId(item.categoryId)}
                        onMouseLeave={() => setHoveredSpendingId(null)}
                        className={`p-2.5 rounded-[12px] apple-transition cursor-default ${
                          isHovered ? 'bg-[var(--row-selected)]' : 'hover:bg-[var(--row-hover)]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: item.color }}
                            />
                            <span className="text-[13.5px] font-medium text-[var(--text-primary)] truncate">
                              {item.categoryName}
                            </span>
                            {item.groupName && item.groupName.toLowerCase() !== item.categoryName.toLowerCase() && (
                              <span className="text-[11.5px] text-[var(--text-tertiary)] hidden sm:inline truncate">
                                {item.groupName}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2.5 shrink-0">
                            <span className="font-mono-num text-[13.5px] font-semibold text-[var(--text-primary)]">
                              {formatCents(item.amount)}
                            </span>
                            <span className="font-mono-num text-[12px] text-[var(--text-tertiary)] w-11 text-right">
                              {item.percentage.toFixed(1)}
                              %
                            </span>
                          </div>
                        </div>
                        <div className="mt-1.5 h-[5px] w-full rounded-full bg-[var(--control-bg)] overflow-hidden">
                          <div
                            className="h-full rounded-full apple-transition"
                            style={{
                              width: `${Math.max(2, item.percentage)}%`,
                              backgroundColor: item.color,
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: NET WORTH */}
        {tab === 'networth' && (
          <div className="space-y-4">
            {netWorthData.length > 0 && (() => {
              const latest = netWorthData[netWorthData.length - 1];
              const first = netWorthData[0];
              const delta = latest.netWorth - first.netWorth;
              return (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                  <MetricCard
                    label="Current Net Worth"
                    value={formatCents(latest.netWorth)}
                    accent={latest.netWorth >= 0 ? 'positive' : 'danger'}
                  />
                  <MetricCard label="Total Assets" value={formatCents(latest.assets)} />
                  <MetricCard
                    label="Total Debts"
                    value={formatCents(latest.debts)}
                    accent={latest.debts > 0 ? 'warning' : 'neutral'}
                  />
                  <MetricCard
                    label="Period Change"
                    value={formatCents(delta, { showSign: true })}
                    accent={delta >= 0 ? 'positive' : 'danger'}
                  />
                </div>
              );
            })()}

            <div className="rounded-[22px] apple-card p-6">
              <div className="flex items-center justify-between mb-5 flex-wrap gap-2">
                <div>
                  <h3 className="font-display font-semibold text-[15.5px] text-[var(--text-primary)]">
                    Assets, Debts & Net Worth
                  </h3>
                  <p className="text-[12px] text-[var(--text-tertiary)] mt-0.5">
                    Hover any month to inspect exact balances
                  </p>
                </div>
                <div className="flex items-center gap-4 text-[12px] text-[var(--text-secondary)]">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-[var(--positive)]/80" />
                    {' '}
                    Assets
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-[var(--danger)]/80" />
                    {' '}
                    Debts
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-[2.5px] rounded-full bg-[var(--accent)]" />
                    {' '}
                    Net Worth
                  </span>
                </div>
              </div>

              <NetWorthChart
                points={netWorthData}
                hoveredIdx={hoveredMonthIdx}
                onHover={setHoveredMonthIdx}
              />
            </div>
          </div>
        )}

        {/* TAB 3: INCOME VS EXPENSE */}
        {tab === 'income_expense' && (
          <div className="space-y-4">
            {(() => {
              const totalInc = incomeExpenseData.reduce((s, p) => s + p.income, 0);
              const totalExp = incomeExpenseData.reduce((s, p) => s + p.expense, 0);
              const net = totalInc - totalExp;
              const savingsRate = totalInc > 0 ? (net / totalInc) * 100 : 0;
              let savingsAccent: 'positive' | 'neutral' | 'danger' = 'danger';
              if (savingsRate >= 20) savingsAccent = 'positive';
              else if (savingsRate >= 0) savingsAccent = 'neutral';
              return (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                  <MetricCard label="Total Income" value={formatCents(totalInc)} accent="positive" />
                  <MetricCard label="Total Expenses" value={formatCents(totalExp)} />
                  <MetricCard
                    label="Net Cash Flow"
                    value={formatCents(net, { showSign: true })}
                    accent={net >= 0 ? 'positive' : 'danger'}
                  />
                  <MetricCard
                    label="Savings Rate"
                    value={`${savingsRate.toFixed(1)}%`}
                    accent={savingsAccent}
                  />
                </div>
              );
            })()}

            <div className="rounded-[22px] apple-card p-6">
              <div className="flex items-center justify-between mb-5 flex-wrap gap-2">
                <h3 className="font-display font-semibold text-[15.5px] text-[var(--text-primary)]">
                  Monthly Income vs. Spending
                </h3>
                <div className="flex items-center gap-4 text-[12px] text-[var(--text-secondary)]">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-[var(--positive)]" />
                    {' '}
                    Income
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-[var(--danger)]/80" />
                    {' '}
                    Expense
                  </span>
                </div>
              </div>

              <IncomeExpenseChart
                points={incomeExpenseData}
                hoveredIdx={hoveredMonthIdx}
                onHover={setHoveredMonthIdx}
              />
            </div>

            {/* Clean Tabular Breakdown */}
            <div className="rounded-[20px] apple-card overflow-hidden">
              <div className="sm:hidden divide-y divide-[var(--border-subtle)]">
                {incomeExpenseData.map((pt) => (
                  <div key={pt.month} className="px-4 py-3.5 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[14px] font-medium text-[var(--text-primary)]">
                        {formatMonthLabel(pt.month, 'long')}
                      </span>
                      <span
                        className={`font-mono-num text-[14px] font-semibold ${
                          pt.net >= 0 ? 'text-[var(--positive)]' : 'text-[var(--danger)]'
                        }`}
                      >
                        {formatCents(pt.net, { showSign: true })}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[12.5px] text-[var(--text-tertiary)] font-mono-num">
                      <span>
                        In
                        {' '}
                        <span className="text-[var(--positive)]">{formatCents(pt.income)}</span>
                      </span>
                      <span>
                        Out
                        {' '}
                        <span className="text-[var(--text-secondary)]">{formatCents(pt.expense)}</span>
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              <table className="hidden sm:table w-full text-left border-collapse">
                <thead className="border-b border-[var(--border-subtle)] bg-[var(--surface-nested)]/45 text-[13px] font-medium text-[var(--text-tertiary)]">
                  <tr>
                    <th className="py-3 px-5">Month</th>
                    <th className="py-3 px-5 text-right">Income</th>
                    <th className="py-3 px-5 text-right">Expenses</th>
                    <th className="py-3 px-5 text-right">Net</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)] text-[13.5px]">
                  {incomeExpenseData.map((pt) => (
                    <tr key={pt.month} className="hover:bg-[var(--row-hover)] apple-transition">
                      <td className="py-3 px-5 font-medium text-[var(--text-primary)]">
                        {formatMonthLabel(pt.month, 'long')}
                      </td>
                      <td className="py-3 px-5 text-right font-mono-num text-[var(--positive)] font-medium">
                        {formatCents(pt.income)}
                      </td>
                      <td className="py-3 px-5 text-right font-mono-num text-[var(--text-primary)]">
                        {formatCents(pt.expense)}
                      </td>
                      <td
                        className={`py-3 px-5 text-right font-mono-num font-semibold ${
                          pt.net >= 0 ? 'text-[var(--positive)]' : 'text-[var(--danger)]'
                        }`}
                      >
                        {formatCents(pt.net, { showSign: true })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
