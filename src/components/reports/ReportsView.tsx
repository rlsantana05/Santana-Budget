import React, { useMemo, useState } from 'react';
import { BarChart3, PieChart, TrendingUp } from 'lucide-react';
import { useBudget } from '../../store/BudgetContext';
import {
  computeIncomeVsExpense,
  computeNetWorthHistory,
  computeSpendingBreakdown,
  getBudgetMonthRange,
} from '../../engine/budgetEngine';
import { addMonths, formatCents, formatMonthLabel, getCurrentMonthKey } from '../../utils/format';

type ReportTab = 'spending' | 'networth' | 'income_expense';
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
  const [tab, setTab] = useState<ReportTab>('spending');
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

  const netWorthData = useMemo(
    () => computeNetWorthHistory(state, months, selectedAccountIds),
    [state, months, selectedAccountIds]
  );

  const incomeExpenseData = useMemo(
    () => computeIncomeVsExpense(state, months, selectedAccountIds),
    [state, months, selectedAccountIds]
  );

  const toggleAccount = (id: string) => {
    setExcludedAccountIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else if (state.accounts.length - next.size > 1) next.add(id);
      return next;
    });
  };

  const reportTabs: { id: ReportTab; label: string; icon: React.ReactNode }[] = [
    { id: 'spending', label: 'Spending', icon: <PieChart className="w-3.5 h-3.5" /> },
    { id: 'networth', label: 'Net Worth', icon: <TrendingUp className="w-3.5 h-3.5" /> },
    { id: 'income_expense', label: 'Cash Flow', icon: <BarChart3 className="w-3.5 h-3.5" /> },
  ];

  const timeframeOptions: { id: Timeframe; label: string }[] = [
    { id: 'this_month', label: '1M' },
    { id: 'last_3', label: '3M' },
    { id: 'last_6', label: '6M' },
    { id: 'all', label: 'All' },
  ];

  return (
    <div className="flex-1 overflow-y-auto bg-[var(--canvas)] px-3.5 sm:px-4 lg:px-8 pt-4 sm:pt-6 pb-24 lg:pb-6">
      <div className="max-w-5xl mx-auto space-y-5">
        {/* Controls Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="inline-flex items-center p-[3px] rounded-[11px] bg-[var(--control-bg)] self-start">
            {reportTabs.map((t) => (
              <button
                key={t.id}
                onClick={() => {
                  setTab(t.id);
                  setHoveredMonthIdx(null);
                  setHoveredSpendingId(null);
                }}
                className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-[8.5px] text-[12.5px] font-medium apple-transition ${
                  tab === t.id
                    ? 'apple-pill-active text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
              </button>
            ))}
          </div>

          <div className="inline-flex items-center p-[3px] rounded-[11px] bg-[var(--control-bg)] self-start">
            {timeframeOptions.map((tf) => (
              <button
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
        </div>

        {/* Account Toggles */}
        {state.accounts.length > 0 && (
          <div className="flex items-center gap-2 flex-wrap text-[13px]">
            <span className="text-[var(--text-secondary)] font-medium mr-1">
              Accounts
            </span>
            {state.accounts.map((acc) => {
              const active = !excludedAccountIds.has(acc.id);
              return (
                <button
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

        {/* TAB 1: SPENDING BREAKDOWN */}
        {tab === 'spending' && (
          <div className="rounded-[22px] apple-card p-6 lg:p-7">
            {spendingData.items.length === 0 ? (
              <div className="py-16 text-center text-[var(--text-secondary)] text-[14px]">
                No categorized spending recorded in this period.
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-8 items-center">
                {/* Apple Card-Inspired Ring Chart */}
                <div className="flex flex-col items-center">
                  <SpendingRingChart
                    items={spendingData.items}
                    total={spendingData.total}
                    hoveredId={hoveredSpendingId}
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
                            <span className="text-[11.5px] text-[var(--text-tertiary)] hidden sm:inline truncate">
                              {item.groupName}
                            </span>
                          </div>
                          <div className="flex items-center gap-2.5 shrink-0">
                            <span className="font-mono-num text-[13.5px] font-semibold text-[var(--text-primary)]">
                              {formatCents(item.amount)}
                            </span>
                            <span className="font-mono-num text-[12px] text-[var(--text-tertiary)] w-11 text-right">
                              {item.percentage.toFixed(1)}%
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
                    <span className="w-2.5 h-2.5 rounded-full bg-[var(--positive)]/80" /> Assets
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-[var(--danger)]/80" /> Debts
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-[2.5px] rounded-full bg-[var(--accent)]" /> Net Worth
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
                    accent={savingsRate >= 20 ? 'positive' : savingsRate >= 0 ? 'neutral' : 'danger'}
                  />
                </div>
              );
            })()}

            <div className="rounded-[22px] apple-card p-6">
              <div className="flex items-center justify-between mb-5 flex-wrap gap-2">
                <h3 className="font-display font-semibold text-[15.5px] text-[var(--text-primary)]">
                  Monthly Cash Flow
                </h3>
                <div className="flex items-center gap-4 text-[12px] text-[var(--text-secondary)]">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-[var(--positive)]" /> Income
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-[var(--accent)]" /> Expense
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
              <table className="w-full text-left border-collapse">
                <thead className="border-b border-[var(--border-subtle)] bg-[var(--surface-nested)]/45 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-tertiary)]">
                  <tr>
                    <th className="py-3 px-5">Month</th>
                    <th className="py-3 px-5 text-right">Income</th>
                    <th className="py-3 px-5 text-right">Expenses</th>
                    <th className="py-3 px-5 text-right">Net Cash Flow</th>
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

const MetricCard: React.FC<{
  label: string;
  value: string;
  accent?: 'positive' | 'danger' | 'warning' | 'neutral';
}> = ({ label, value, accent = 'neutral' }) => {
  const color =
    accent === 'positive'
      ? 'text-[var(--positive)]'
      : accent === 'danger'
      ? 'text-[var(--danger)]'
      : accent === 'warning'
      ? 'text-[var(--warning)]'
      : 'text-[var(--text-primary)]';
  return (
    <div className="p-4.5 rounded-[18px] apple-card">
      <div className="text-[13px] font-medium text-[var(--text-secondary)]">
        {label}
      </div>
      <div className={`font-mono-num text-[22px] font-bold mt-1.5 tracking-[-0.025em] ${color}`}>
        {value}
      </div>
    </div>
  );
};

const SpendingRingChart: React.FC<{
  items: { categoryId: string; categoryName: string; amount: number; percentage: number; color: string }[];
  total: number;
  hoveredId: string | null;
  onHover: (id: string | null) => void;
}> = ({ items, total, hoveredId, onHover }) => {
  const size = 236;
  const strokeWidth = 24;
  const radius = (size - strokeWidth - 6) / 2;
  const circumference = 2 * Math.PI * radius;

  const hoveredItem = hoveredId ? items.find((i) => i.categoryId === hoveredId) : null;

  let cumulativePercent = 0;

  return (
    <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--control-bg)"
          strokeWidth={strokeWidth}
        />
        {items.map((item) => {
          const fraction = item.percentage / 100;
          const dash = Math.max(0, fraction * circumference - 3);
          const offset = -cumulativePercent * circumference;
          cumulativePercent += fraction;
          const isHovered = hoveredId === item.categoryId;
          return (
            <circle
              key={item.categoryId}
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke={item.color}
              strokeWidth={isHovered ? strokeWidth + 5 : strokeWidth}
              strokeDasharray={`${dash} ${circumference}`}
              strokeDashoffset={offset}
              strokeLinecap="butt"
              className="cursor-pointer transition-[stroke-width,opacity] duration-200"
              opacity={hoveredId && !isHovered ? 0.32 : 1}
              onMouseEnter={() => onHover(item.categoryId)}
              onMouseLeave={() => onHover(null)}
            />
          );
        })}
      </svg>

      <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-9 pointer-events-none">
        <span className="text-[13px] font-medium text-[var(--text-secondary)] truncate max-w-full">
          {hoveredItem ? hoveredItem.categoryName : 'Total spent'}
        </span>
        <span className="font-mono-num text-[22px] font-bold tracking-[-0.025em] text-[var(--text-primary)] mt-0.5">
          {formatCents(hoveredItem ? hoveredItem.amount : total)}
        </span>
        {hoveredItem && (
          <span className="text-[12px] font-mono-num font-medium text-[var(--text-secondary)] mt-0.5">
            {hoveredItem.percentage.toFixed(1)}%
          </span>
        )}
      </div>
    </div>
  );
};

const NetWorthChart: React.FC<{
  points: { month: string; assets: number; debts: number; netWorth: number }[];
  hoveredIdx: number | null;
  onHover: (idx: number | null) => void;
}> = ({ points, hoveredIdx, onHover }) => {
  if (points.length === 0) return null;

  const width = 760;
  const height = 260;
  const pad = { top: 20, right: 20, bottom: 34, left: 64 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;

  const maxVal = Math.max(
    10000,
    ...points.map((p) => Math.max(p.assets, p.debts, p.netWorth))
  );
  const yScale = (val: number) => pad.top + innerH - (Math.max(0, val) / maxVal) * innerH;
  const stepX = innerW / points.length;
  const barW = Math.min(28, stepX * 0.28);

  const linePath = points
    .map((p, i) => {
      const cx = pad.left + i * stepX + stepX / 2;
      const cy = yScale(p.netWorth);
      return `${i === 0 ? 'M' : 'L'} ${cx} ${cy}`;
    })
    .join(' ');

  const hovered = hoveredIdx !== null ? points[hoveredIdx] : null;

  return (
    <div className="relative">
      {hovered && (
        <div className="mb-3 px-4 py-2 rounded-full bg-[var(--surface-nested)] inline-flex flex-wrap items-center gap-4 text-[12.5px]">
          <span className="font-semibold text-[var(--text-primary)]">
            {formatMonthLabel(hovered.month, 'long')}
          </span>
          <span className="text-[var(--text-secondary)]">
            Assets <strong className="font-mono-num text-[var(--positive)]">{formatCents(hovered.assets)}</strong>
          </span>
          <span className="text-[var(--text-secondary)]">
            Debts <strong className="font-mono-num text-[var(--danger)]">{formatCents(hovered.debts)}</strong>
          </span>
          <span className="text-[var(--text-secondary)]">
            Net Worth <strong className="font-mono-num text-[var(--accent)]">{formatCents(hovered.netWorth)}</strong>
          </span>
        </div>
      )}

      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto overflow-visible">
        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const y = pad.top + innerH * (1 - t);
          return (
            <g key={t}>
              <line
                x1={pad.left}
                x2={width - pad.right}
                y1={y}
                y2={y}
                stroke="var(--border)"
                strokeDasharray={t === 0 ? undefined : '3 3'}
              />
              <text
                x={pad.left - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-[var(--text-tertiary)] text-[10.5px] font-mono-num"
              >
                {formatCents(Math.round(maxVal * t), { compact: true })}
              </text>
            </g>
          );
        })}

        {points.map((p, i) => {
          const cx = pad.left + i * stepX + stepX / 2;
          const assetsY = yScale(p.assets);
          const debtsY = yScale(p.debts);
          const base = pad.top + innerH;
          const isHov = hoveredIdx === i;

          return (
            <g
              key={p.month}
              className="cursor-pointer"
              onMouseEnter={() => onHover(i)}
              onMouseLeave={() => onHover(null)}
            >
              <rect
                x={pad.left + i * stepX}
                y={pad.top}
                width={stepX}
                height={innerH}
                fill={isHov ? 'var(--row-hover)' : 'transparent'}
                rx={8}
              />
              <rect
                x={cx - barW - 2}
                y={assetsY}
                width={barW}
                height={Math.max(0, base - assetsY)}
                rx={5}
                fill="var(--positive)"
                opacity={isHov ? 0.95 : 0.72}
              />
              <rect
                x={cx + 2}
                y={debtsY}
                width={barW}
                height={Math.max(0, base - debtsY)}
                rx={5}
                fill="var(--danger)"
                opacity={isHov ? 0.95 : 0.72}
              />
              <text
                x={cx}
                y={height - 10}
                textAnchor="middle"
                className="fill-[var(--text-secondary)] text-[11px] font-medium"
              >
                {formatMonthLabel(p.month, 'short').split(' ')[0]}
              </text>
            </g>
          );
        })}

        <path
          d={linePath}
          fill="none"
          stroke="var(--accent)"
          strokeWidth={2.5}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        {points.map((p, i) => {
          const cx = pad.left + i * stepX + stepX / 2;
          const cy = yScale(p.netWorth);
          return (
            <circle
              key={`dot_${p.month}`}
              cx={cx}
              cy={cy}
              r={hoveredIdx === i ? 5.5 : 3.5}
              fill="var(--surface)"
              stroke="var(--accent)"
              strokeWidth={2.5}
              className="pointer-events-none"
            />
          );
        })}
      </svg>
    </div>
  );
};

const IncomeExpenseChart: React.FC<{
  points: { month: string; income: number; expense: number; net: number }[];
  hoveredIdx: number | null;
  onHover: (idx: number | null) => void;
}> = ({ points, hoveredIdx, onHover }) => {
  if (points.length === 0) return null;

  const width = 760;
  const height = 250;
  const pad = { top: 20, right: 20, bottom: 34, left: 64 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;

  const maxVal = Math.max(10000, ...points.map((p) => Math.max(p.income, p.expense)));
  const yScale = (val: number) => pad.top + innerH - (Math.max(0, val) / maxVal) * innerH;
  const stepX = innerW / points.length;
  const barW = Math.min(32, stepX * 0.3);

  const hovered = hoveredIdx !== null ? points[hoveredIdx] : null;

  return (
    <div>
      {hovered && (
        <div className="mb-3 px-4 py-2 rounded-full bg-[var(--surface-nested)] inline-flex flex-wrap items-center gap-4 text-[12.5px]">
          <span className="font-semibold text-[var(--text-primary)]">
            {formatMonthLabel(hovered.month, 'long')}
          </span>
          <span className="text-[var(--text-secondary)]">
            Income <strong className="font-mono-num text-[var(--positive)]">{formatCents(hovered.income)}</strong>
          </span>
          <span className="text-[var(--text-secondary)]">
            Expense <strong className="font-mono-num text-[var(--accent)]">{formatCents(hovered.expense)}</strong>
          </span>
          <span className="text-[var(--text-secondary)]">
            Net{' '}
            <strong
              className={`font-mono-num ${
                hovered.net >= 0 ? 'text-[var(--positive)]' : 'text-[var(--danger)]'
              }`}
            >
              {formatCents(hovered.net, { showSign: true })}
            </strong>
          </span>
        </div>
      )}

      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto overflow-visible">
        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const y = pad.top + innerH * (1 - t);
          return (
            <g key={t}>
              <line
                x1={pad.left}
                x2={width - pad.right}
                y1={y}
                y2={y}
                stroke="var(--border)"
                strokeDasharray={t === 0 ? undefined : '3 3'}
              />
              <text
                x={pad.left - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-[var(--text-tertiary)] text-[10.5px] font-mono-num"
              >
                {formatCents(Math.round(maxVal * t), { compact: true })}
              </text>
            </g>
          );
        })}

        {points.map((p, i) => {
          const cx = pad.left + i * stepX + stepX / 2;
          const incY = yScale(p.income);
          const expY = yScale(p.expense);
          const base = pad.top + innerH;
          const isHov = hoveredIdx === i;

          return (
            <g
              key={p.month}
              className="cursor-pointer"
              onMouseEnter={() => onHover(i)}
              onMouseLeave={() => onHover(null)}
            >
              <rect
                x={pad.left + i * stepX}
                y={pad.top}
                width={stepX}
                height={innerH}
                fill={isHov ? 'var(--row-hover)' : 'transparent'}
                rx={8}
              />
              <rect
                x={cx - barW - 3}
                y={incY}
                width={barW}
                height={Math.max(0, base - incY)}
                rx={6}
                fill="var(--positive)"
                opacity={isHov ? 1 : 0.85}
              />
              <rect
                x={cx + 3}
                y={expY}
                width={barW}
                height={Math.max(0, base - expY)}
                rx={6}
                fill="var(--accent)"
                opacity={isHov ? 1 : 0.85}
              />
              <text
                x={cx}
                y={height - 10}
                textAnchor="middle"
                className="fill-[var(--text-secondary)] text-[11px] font-medium"
              >
                {formatMonthLabel(p.month, 'short').split(' ')[0]}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};
