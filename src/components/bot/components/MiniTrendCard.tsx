import React from 'react';
import { motion } from 'framer-motion';
import {
  Bar,
  BarChart,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { MiniTrendProps } from '../../../engine/sduiContract';
import { formatCents } from '../../../utils/format';

interface ChartTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: { label: string; amountCents: number } }>;
}

const TrendTooltip: React.FC<ChartTooltipProps> = ({ active, payload }) => {
  const item = payload?.[0]?.payload;
  if (!active || !item) return null;
  return (
    <div
      className="rounded-[10px] bg-[var(--surface)] border border-[var(--border)] px-2.5 py-1.5 text-[12px]"
      style={{ boxShadow: 'var(--shadow-popover)' }}
    >
      <div className="font-medium text-[var(--text-secondary)]">{item.label}</div>
      <div className="font-mono-num font-bold text-[var(--text-primary)]">
        {formatCents(item.amountCents)}
      </div>
    </div>
  );
};

interface MiniTrendCardViewProps extends MiniTrendProps {
  onSelectMonth?: (month: string, categoryId?: string, categoryName?: string) => void;
}

export const MiniTrendCard: React.FC<MiniTrendCardViewProps> = ({
  title,
  subtitle,
  categoryId,
  categoryName,
  points,
  onSelectMonth,
}) => {
  const subLabel = subtitle || (onSelectMonth ? 'Tap bar to inspect' : '');

  return (
    <motion.div
      data-sdui-component="mini_trend"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: 'easeOut' }}
      className="rounded-[20px] apple-card p-5 space-y-2.5"
    >
      <div className="space-y-0.5">
        <div className="text-[13.5px] font-semibold text-[var(--text-primary)]">{title}</div>
        {subLabel && (
          <div className="text-[11.5px] text-[var(--text-tertiary)]">{subLabel}</div>
        )}
      </div>

      <div className="h-[148px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={points}
            margin={{
              top: 6, right: 4, left: 4, bottom: 0,
            }}
          >
            <defs>
              <linearGradient id="mini-trend-active" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.95" />
                <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.58" />
              </linearGradient>
            </defs>
            <XAxis
              dataKey="label"
              axisLine={false}
              tickLine={false}
              tick={{ fontSize: 11.5, fill: 'var(--text-tertiary)' }}
            />
            <YAxis hide domain={[0, 'dataMax']} />
            <Tooltip
              cursor={{ fill: 'var(--control-bg)', opacity: 0.5 }}
              content={<TrendTooltip />}
            />
            <Bar
              dataKey="amountCents"
              radius={[7, 7, 3, 3]}
              maxBarSize={40}
              className={onSelectMonth ? 'cursor-pointer' : undefined}
              onClick={(entry) => {
                if (!onSelectMonth) return;
                const barEntry = entry as { month?: string; payload?: { month?: string } };
                const clickedMonth = barEntry?.payload?.month ?? barEntry?.month;
                if (clickedMonth) {
                  onSelectMonth(clickedMonth, categoryId, categoryName);
                }
              }}
            >
              {points.map((pt) => (
                <Cell
                  key={pt.month}
                  fill={pt.isCurrent ? 'url(#mini-trend-active)' : 'var(--border-strong)'}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </motion.div>
  );
};
