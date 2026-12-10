import React from 'react';
import { formatCents, formatMonthLabel } from '../../utils/format';

function computeNiceMaxCents(rawMaxCents: number): number {
  const safeRaw = Math.max(10000, rawMaxCents);
  const quarter = safeRaw / 4;
  const exp = 10 ** Math.floor(Math.log10(quarter));
  const norm = quarter / exp;
  let niceStep = 10 * exp;
  if (norm <= 1) niceStep = 1 * exp;
  else if (norm <= 2) niceStep = 2 * exp;
  else if (norm <= 2.5) niceStep = 2.5 * exp;
  else if (norm <= 5) niceStep = 5 * exp;
  return Math.ceil(niceStep * 4);
}

function buildSmoothPath(coords: Array<{ x: number; y: number }>): string {
  if (coords.length === 0) return '';
  if (coords.length === 1) return `M ${coords[0].x} ${coords[0].y}`;
  const parts: string[] = [`M ${coords[0].x} ${coords[0].y}`];
  for (let i = 0; i < coords.length - 1; i++) {
    const p0 = coords[Math.max(0, i - 1)];
    const p1 = coords[i];
    const p2 = coords[i + 1];
    const p3 = coords[Math.min(coords.length - 1, i + 2)];
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    parts.push(`C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${p2.x} ${p2.y}`);
  }
  return parts.join(' ');
}

export const MetricCard: React.FC<{
  label: string;
  value: string;
  accent?: 'positive' | 'danger' | 'warning' | 'neutral';
}> = ({ label, value, accent = 'neutral' }) => {
  const accentColorMap = {
    positive: 'text-[var(--positive)]',
    danger: 'text-[var(--danger)]',
    warning: 'text-[var(--warning)]',
    neutral: 'text-[var(--text-primary)]',
  };
  return (
    <div className="p-5 rounded-[20px] apple-card">
      <div className="text-[13px] font-medium text-[var(--text-secondary)]">
        {label}
      </div>
      <div className={`font-hero-num text-[24px] font-semibold mt-1.5 tracking-[-0.03em] ${accentColorMap[accent]}`}>
        {value}
      </div>
    </div>
  );
};

export const SpendingRingChart: React.FC<{
  items: { categoryId: string; categoryName: string; amount: number; percentage: number; color: string }[];
  total: number;
  hoveredId: string | null;
  onHover: (id: string | null) => void;
}> = ({
  items, total, hoveredId, onHover,
}) => {
  const size = 240;
  const strokeWidth = 24;
  const radius = (size - strokeWidth - 10) / 2;
  const circumference = 2 * Math.PI * radius;

  const hoveredItem = hoveredId ? items.find((i) => i.categoryId === hoveredId) : null;

  let cumulativePercent = 0;

  return (
    <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90 overflow-visible">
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
              strokeWidth={isHovered ? strokeWidth + 6 : strokeWidth}
              strokeDasharray={`${dash} ${circumference}`}
              strokeDashoffset={offset}
              strokeLinecap="butt"
              className="cursor-pointer transition-[stroke-width,opacity,filter] duration-200"
              style={isHovered ? { filter: `drop-shadow(0 0 8px ${item.color}66)` } : undefined}
              opacity={hoveredId && !isHovered ? 0.3 : 1}
              onMouseEnter={() => onHover(item.categoryId)}
              onMouseLeave={() => onHover(null)}
            />
          );
        })}
      </svg>

      <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-9 pointer-events-none">
        <span className="text-[12.5px] font-medium text-[var(--text-secondary)] truncate max-w-full">
          {hoveredItem ? hoveredItem.categoryName : 'Total spent'}
        </span>
        <span className="font-hero-num text-[24px] font-semibold tracking-[-0.03em] text-[var(--text-primary)] mt-0.5">
          {formatCents(hoveredItem ? hoveredItem.amount : total)}
        </span>
        {hoveredItem && (
          <span className="text-[12px] font-mono-num font-medium text-[var(--text-secondary)] mt-0.5">
            {hoveredItem.percentage.toFixed(1)}
            %
          </span>
        )}
      </div>
    </div>
  );
};

export const NetWorthChart: React.FC<{
  points: { month: string; assets: number; debts: number; netWorth: number }[];
  hoveredIdx: number | null;
  onHover: (idx: number | null) => void;
}> = ({ points, hoveredIdx, onHover }) => {
  if (points.length === 0) return null;

  const width = 760;
  const height = 260;
  const pad = {
    top: 20, right: 20, bottom: 34, left: 64,
  };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;

  const maxVal = computeNiceMaxCents(
    Math.max(10000, ...points.map((p) => Math.max(p.assets, p.debts, p.netWorth))),
  );
  const yScale = (val: number) => pad.top + innerH - (Math.max(0, val) / maxVal) * innerH;
  const hasDebts = points.some((p) => p.debts > 0);
  const stepX = innerW / points.length;
  const barW = hasDebts ? Math.min(28, stepX * 0.28) : Math.min(36, stepX * 0.34);
  const base = pad.top + innerH;

  const lineCoords = points.map((p, i) => ({
    x: pad.left + i * stepX + stepX / 2,
    y: yScale(p.netWorth),
  }));
  const linePath = buildSmoothPath(lineCoords);
  const areaPath = lineCoords.length >= 2
    ? `${linePath} L ${lineCoords[lineCoords.length - 1].x} ${base} L ${lineCoords[0].x} ${base} Z`
    : '';

  const hovered = hoveredIdx !== null ? points[hoveredIdx] : null;
  const hoveredCoord = hoveredIdx !== null ? lineCoords[hoveredIdx] : null;

  return (
    <div className="relative">
      <div className="min-h-[34px] mb-2 flex items-center">
        {hovered ? (
          <div className="px-3.5 py-1.5 rounded-full bg-[var(--surface-nested)] inline-flex flex-wrap items-center gap-4 text-[12px]">
            <span className="font-semibold text-[var(--text-primary)]">
              {formatMonthLabel(hovered.month, 'long')}
            </span>
            <span className="text-[var(--text-secondary)]">
              Assets
              {' '}
              <strong className="font-mono-num text-[var(--positive)]">{formatCents(hovered.assets)}</strong>
            </span>
            {hasDebts && (
              <span className="text-[var(--text-secondary)]">
                Debts
                {' '}
                <strong className="font-mono-num text-[var(--danger)]">{formatCents(hovered.debts)}</strong>
              </span>
            )}
            <span className="text-[var(--text-secondary)]">
              Net Worth
              {' '}
              <strong className="font-mono-num text-[var(--accent)]">{formatCents(hovered.netWorth)}</strong>
            </span>
          </div>
        ) : (
          <span className="text-[12px] text-[var(--text-tertiary)]">
            Hover any month to inspect exact balances
          </span>
        )}
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto overflow-visible">
        <defs>
          <linearGradient id="nw-asset-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--positive)" stopOpacity="0.88" />
            <stop offset="100%" stopColor="var(--positive)" stopOpacity="0.48" />
          </linearGradient>
          <linearGradient id="nw-debt-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--danger)" stopOpacity="0.85" />
            <stop offset="100%" stopColor="var(--danger)" stopOpacity="0.45" />
          </linearGradient>
          <linearGradient id="nw-area-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.16" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.0" />
          </linearGradient>
        </defs>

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

        {areaPath && <path d={areaPath} fill="url(#nw-area-grad)" className="pointer-events-none" />}

        {hoveredCoord && (
          <line
            x1={hoveredCoord.x}
            x2={hoveredCoord.x}
            y1={pad.top}
            y2={base}
            stroke="var(--border-strong)"
            strokeDasharray="2 3"
            className="pointer-events-none"
          />
        )}

        {points.map((p, i) => {
          const cx = pad.left + i * stepX + stepX / 2;
          const assetsY = yScale(p.assets);
          const debtsY = yScale(p.debts);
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
                rx={10}
              />
              <rect
                x={hasDebts ? cx - barW - 2 : cx - barW / 2}
                y={assetsY}
                width={barW}
                height={Math.max(0, base - assetsY)}
                rx={6}
                fill="url(#nw-asset-grad)"
                opacity={isHov ? 1 : 0.85}
              />
              {hasDebts && (
                <rect
                  x={cx + 2}
                  y={debtsY}
                  width={barW}
                  height={Math.max(0, base - debtsY)}
                  rx={6}
                  fill="url(#nw-debt-grad)"
                  opacity={isHov ? 1 : 0.85}
                />
              )}
              <text
                x={cx}
                y={height - 10}
                textAnchor="middle"
                className={`text-[11px] font-medium ${
                  isHov ? 'fill-[var(--text-primary)] font-semibold' : 'fill-[var(--text-secondary)]'
                }`}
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

export const IncomeExpenseChart: React.FC<{
  points: { month: string; income: number; expense: number; net: number }[];
  hoveredIdx: number | null;
  onHover: (idx: number | null) => void;
}> = ({ points, hoveredIdx, onHover }) => {
  if (points.length === 0) return null;

  const width = 760;
  const height = 250;
  const pad = {
    top: 20, right: 20, bottom: 34, left: 64,
  };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;

  const maxVal = computeNiceMaxCents(
    Math.max(10000, ...points.map((p) => Math.max(p.income, p.expense))),
  );
  const yScale = (val: number) => pad.top + innerH - (Math.max(0, val) / maxVal) * innerH;
  const stepX = innerW / points.length;
  const barW = Math.min(32, stepX * 0.3);
  const base = pad.top + innerH;

  const hovered = hoveredIdx !== null ? points[hoveredIdx] : null;
  const hoveredX = hoveredIdx !== null ? pad.left + hoveredIdx * stepX + stepX / 2 : null;

  return (
    <div>
      <div className="min-h-[34px] mb-2 flex items-center">
        {hovered ? (
          <div className="px-3.5 py-1.5 rounded-full bg-[var(--surface-nested)] inline-flex flex-wrap items-center gap-4 text-[12px]">
            <span className="font-semibold text-[var(--text-primary)]">
              {formatMonthLabel(hovered.month, 'long')}
            </span>
            <span className="text-[var(--text-secondary)]">
              Income
              {' '}
              <strong className="font-mono-num text-[var(--positive)]">{formatCents(hovered.income)}</strong>
            </span>
            <span className="text-[var(--text-secondary)]">
              Expense
              {' '}
              <strong className="font-mono-num text-[var(--danger)]">{formatCents(hovered.expense)}</strong>
            </span>
            <span className="text-[var(--text-secondary)]">
              Net
              {' '}
              <strong
                className={`font-mono-num ${
                  hovered.net >= 0 ? 'text-[var(--positive)]' : 'text-[var(--danger)]'
                }`}
              >
                {formatCents(hovered.net, { showSign: true })}
              </strong>
            </span>
          </div>
        ) : (
          <span className="text-[12px] text-[var(--text-tertiary)]">
            Hover any month to inspect income vs. spending
          </span>
        )}
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto overflow-visible">
        <defs>
          <linearGradient id="ie-inc-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--positive)" stopOpacity="0.92" />
            <stop offset="100%" stopColor="var(--positive)" stopOpacity="0.54" />
          </linearGradient>
          <linearGradient id="ie-exp-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--danger)" stopOpacity="0.88" />
            <stop offset="100%" stopColor="var(--danger)" stopOpacity="0.50" />
          </linearGradient>
        </defs>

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

        {hoveredX !== null && (
          <line
            x1={hoveredX}
            x2={hoveredX}
            y1={pad.top}
            y2={base}
            stroke="var(--border-strong)"
            strokeDasharray="2 3"
            className="pointer-events-none"
          />
        )}

        {points.map((p, i) => {
          const cx = pad.left + i * stepX + stepX / 2;
          const incY = yScale(p.income);
          const expY = yScale(p.expense);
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
                rx={10}
              />
              <rect
                x={cx - barW - 3}
                y={incY}
                width={barW}
                height={Math.max(0, base - incY)}
                rx={7}
                fill="url(#ie-inc-grad)"
                opacity={isHov ? 1 : 0.88}
              />
              <rect
                x={cx + 3}
                y={expY}
                width={barW}
                height={Math.max(0, base - expY)}
                rx={7}
                fill="url(#ie-exp-grad)"
                opacity={isHov ? 1 : 0.84}
              />
              <text
                x={cx}
                y={height - 10}
                textAnchor="middle"
                className={`text-[11px] font-medium ${
                  isHov ? 'fill-[var(--text-primary)] font-semibold' : 'fill-[var(--text-secondary)]'
                }`}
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
