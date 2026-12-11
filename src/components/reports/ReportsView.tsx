import React, { useMemo, useState } from 'react';
import {
  Activity, BarChart3, PieChart, TrendingUp,
} from 'lucide-react';
import { Tabs, TabsList, TabsTab } from '@ui-sdk/react/tabs';
import { useBudget } from '../../store/BudgetContext';
import {
  computeReportsSummary,
  getBudgetMonthRange,
} from '../../engine/budgetEngine';
import {
  addMonths,
  bpsToCssPercent,
  formatBps,
  formatCents,
  formatMonthLabel,
  getCurrentMonthKey,
} from '../../utils/format';
import {
  IncomeExpenseChart,
  MetricCard,
  NetWorthChart,
  SpendingRingChart,
} from './ReportCharts';
import { FinancialVitalsPanel } from './FinancialVitalsPanel';

type ReportTab = 'vitals' | 'spending' | 'networth' | 'income_expense';
type Timeframe = 'this_month' | 'last_3' | 'last_6' | 'all';

const CHART_SERIES_COLORS = [
  'var(--chart-1)',
  'var(--chart-2)',
  'var(--chart-3)',
  'var(--chart-4)',
  'var(--chart-5)',
  'var(--chart-6)',
] as const;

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

  const summary = useMemo(
    () => computeReportsSummary(state, months, selectedAccountIds),
    [state, months, selectedAccountIds],
  );

  const coloredSpendingItems = useMemo(
    () => summary.spendingItems.map((item, idx) => ({
      ...item,
      color: CHART_SERIES_COLORS[idx % CHART_SERIES_COLORS.length],
    })),
    [summary.spendingItems],
  );

  const coloredDonutItems = useMemo(
    () => summary.donutItems.map((item, idx) => ({
      ...item,
      amountCents: item.amount,
      color: item.categoryId === '__other__'
        ? 'var(--chart-6)'
        : CHART_SERIES_COLORS[idx % CHART_SERIES_COLORS.length],
    })),
    [summary.donutItems],
  );

  let ringHoveredId: string | null = null;
  if (hoveredSpendingId) {
    if (coloredDonutItems.some((item) => item.categoryId === hoveredSpendingId)) {
      ringHoveredId = hoveredSpendingId;
    } else if (coloredDonutItems.some((item) => item.categoryId === '__other__')) {
      ringHoveredId = '__other__';
    }
  }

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
      icon: <Activity className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
    },
    {
      id: 'spending',
      label: 'Spending',
      shortLabel: 'Spending',
      icon: <PieChart className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
    },
    {
      id: 'networth',
      label: 'Net Worth',
      shortLabel: 'Net Worth',
      icon: <TrendingUp className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
    },
    {
      id: 'income_expense',
      label: 'Income vs. Spending',
      shortLabel: 'In vs. Out',
      icon: <BarChart3 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
    },
  ];

  const timeframeOptions: { id: Timeframe; label: string }[] = [
    { id: 'this_month', label: '1M' },
    { id: 'last_3', label: '3M' },
    { id: 'last_6', label: '6M' },
    { id: 'all', label: 'All' },
  ];

  const latestNetWorth = summary.netWorthPoints[summary.netWorthPoints.length - 1];
  let savingsAccent: 'positive' | 'neutral' | 'danger' = 'danger';
  if (summary.savingsRateBps >= 2000) savingsAccent = 'positive';
  else if (summary.savingsRateBps >= 0) savingsAccent = 'neutral';

  return (
    <div className="flex-1 overflow-y-auto bg-[var(--canvas)] px-3.5 sm:px-4 lg:px-8 pt-4 sm:pt-6 pb-24 lg:pb-10">
      <div className="max-w-7xl mx-auto space-y-5">
        {/* Controls Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <Tabs
            value={tab}
            onValueChange={(next) => {
              if (
                next === 'vitals'
                || next === 'spending'
                || next === 'networth'
                || next === 'income_expense'
              ) {
                setTab(next);
                setHoveredMonthIdx(null);
                setHoveredSpendingId(null);
              }
            }}
          >
            <TabsList
              aria-label="Report views"
              className="max-w-full overflow-x-auto inline-flex items-center p-1 rounded-full bg-[var(--control-bg)] self-start"
            >
              {reportTabs.map((t) => (
                <TabsTab
                  key={t.id}
                  value={t.id}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[30px] px-3 sm:px-3.5 py-1.5 rounded-full text-[12.5px] font-medium leading-none whitespace-nowrap shrink-0 text-[var(--text-secondary)] data-selected:bg-[var(--surface-elevated)] data-selected:text-[var(--text-primary)] data-selected:font-semibold data-selected:shadow-[var(--shadow-pill)] apple-transition"
                >
                  {t.icon}
                  <span className="sm:hidden">{t.shortLabel}</span>
                  <span className="hidden sm:inline">{t.label}</span>
                </TabsTab>
              ))}
            </TabsList>
          </Tabs>

          {tab !== 'vitals' && (
            <Tabs
              value={timeframe}
              onValueChange={(next) => {
                if (
                  next === 'this_month'
                  || next === 'last_3'
                  || next === 'last_6'
                  || next === 'all'
                ) {
                  setTimeframe(next);
                }
              }}
            >
              <TabsList
                aria-label="Report timeframe"
                className="inline-flex items-center p-1 rounded-full bg-[var(--control-bg)] self-start"
              >
                {timeframeOptions.map((tf) => (
                  <TabsTab
                    key={tf.id}
                    value={tf.id}
                    className="inline-flex items-center justify-center min-h-[28px] px-3 py-1 rounded-full text-[12px] font-semibold leading-none text-[var(--text-secondary)] data-selected:bg-[var(--surface-elevated)] data-selected:text-[var(--text-primary)] data-selected:shadow-[var(--shadow-pill)] apple-transition"
                  >
                    {tf.label}
                  </TabsTab>
                ))}
              </TabsList>
            </Tabs>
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
                      ? 'bg-[var(--surface)] border-[var(--border)] text-[var(--text-primary)]'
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
          <div className="rounded-[6px] surface-card p-5 lg:p-6">
            {coloredSpendingItems.length === 0 ? (
              <div className="py-16 text-center text-[var(--text-secondary)] text-[14px]">
                No categorized spending recorded in this period.
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-8 items-start">
                <div className="flex flex-col items-center lg:sticky lg:top-4">
                  <SpendingRingChart
                    items={coloredDonutItems}
                    totalCents={summary.totalSpendingCents}
                    hoveredId={ringHoveredId}
                    onHover={setHoveredSpendingId}
                  />
                  <div className="mt-4 text-[13px] font-medium text-[var(--text-tertiary)]">
                    {months.length === 1
                      ? formatMonthLabel(months[0], 'long')
                      : `${formatMonthLabel(months[0], 'short')} to ${formatMonthLabel(months[months.length - 1], 'short')}`}
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between pb-2.5 mb-1 border-b border-[var(--border-subtle)] text-[11.5px] font-semibold uppercase tracking-[0.04em] text-[var(--text-tertiary)]">
                    <span>Category</span>
                    <span>Spent and share</span>
                  </div>
                  {coloredSpendingItems.map((item) => {
                    const isHovered = hoveredSpendingId === item.categoryId;
                    return (
                      <div
                        key={item.categoryId}
                        onMouseEnter={() => setHoveredSpendingId(item.categoryId)}
                        onMouseLeave={() => setHoveredSpendingId(null)}
                        className={`p-2.5 rounded-[4px] apple-transition cursor-default ${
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
                            <span className="font-mono-num text-[12px] text-[var(--text-tertiary)] w-12 text-right">
                              {formatBps(item.shareBps)}
                            </span>
                          </div>
                        </div>
                        <div className="mt-1.5 h-[5px] w-full rounded-full bg-[var(--control-bg)] overflow-hidden">
                          <div
                            className="h-full rounded-full apple-transition"
                            style={{
                              width: bpsToCssPercent(item.shareBps),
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
            {latestNetWorth && (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                <MetricCard
                  label="Current Net Worth"
                  value={formatCents(latestNetWorth.netWorth)}
                  accent={latestNetWorth.netWorth >= 0 ? 'positive' : 'danger'}
                />
                <MetricCard label="Total Assets" value={formatCents(latestNetWorth.assets)} />
                <MetricCard
                  label="Total Debts"
                  value={formatCents(latestNetWorth.debts)}
                  accent={latestNetWorth.debts > 0 ? 'warning' : 'neutral'}
                />
                <MetricCard
                  label="Period Change"
                  value={formatCents(summary.netWorthDeltaCents, { showSign: true })}
                  accent={summary.netWorthDeltaCents >= 0 ? 'positive' : 'danger'}
                />
              </div>
            )}

            <div className="rounded-[6px] surface-card p-5 sm:p-6">
              <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
                <h3 className="font-display font-semibold text-[15.5px] text-[var(--text-primary)]">
                  Assets, Debts &amp; Net Worth
                </h3>
                <div className="flex items-center gap-4 text-[12px] text-[var(--text-secondary)]">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-[var(--positive)]/80" />
                    {' Assets'}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-[var(--danger)]/80" />
                    {' Debts'}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-[2.5px] rounded-full bg-[var(--accent)]" />
                    {' Net Worth'}
                  </span>
                </div>
              </div>

              <NetWorthChart
                points={summary.netWorthPoints}
                hoveredIdx={hoveredMonthIdx}
                onHover={setHoveredMonthIdx}
              />
            </div>
          </div>
        )}

        {/* TAB 3: INCOME VS EXPENSE */}
        {tab === 'income_expense' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
              <MetricCard label="Total Income" value={formatCents(summary.totalIncomeCents)} accent="positive" />
              <MetricCard label="Total Expenses" value={formatCents(summary.totalExpenseCents)} />
              <MetricCard
                label="Net Cash Flow"
                value={formatCents(summary.netCashFlowCents, { showSign: true })}
                accent={summary.netCashFlowCents >= 0 ? 'positive' : 'danger'}
              />
              <MetricCard
                label="Savings Rate"
                value={formatBps(summary.savingsRateBps)}
                accent={savingsAccent}
              />
            </div>

            <div className="rounded-[6px] surface-card p-5 sm:p-6">
              <div className="flex items-center justify-between mb-5 flex-wrap gap-2">
                <h3 className="font-display font-semibold text-[15.5px] text-[var(--text-primary)]">
                  Monthly Income vs. Spending
                </h3>
                <div className="flex items-center gap-4 text-[12px] text-[var(--text-secondary)]">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-[var(--positive)]" />
                    {' Income'}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-[var(--danger)]/80" />
                    {' Expense'}
                  </span>
                </div>
              </div>

              <IncomeExpenseChart
                points={summary.incomeExpensePoints}
                hoveredIdx={hoveredMonthIdx}
                onHover={setHoveredMonthIdx}
              />
            </div>

            {/* Clean Tabular Breakdown */}
            <div className="rounded-[4px] surface-card overflow-hidden">
              <div className="sm:hidden divide-y divide-[var(--border-subtle)]">
                {summary.incomeExpensePoints.map((pt) => (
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
                <thead className="border-b border-[var(--border-subtle)] bg-[var(--surface-nested)]/45 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-tertiary)]">
                  <tr>
                    <th className="py-3 px-5">Month</th>
                    <th className="py-3 px-5 text-right">Income</th>
                    <th className="py-3 px-5 text-right">Expenses</th>
                    <th className="py-3 px-5 text-right">Net</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)] text-[13.5px]">
                  {summary.incomeExpensePoints.map((pt) => (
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
