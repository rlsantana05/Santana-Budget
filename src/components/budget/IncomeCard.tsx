import React, { useState } from 'react';
import { Check, ChevronDown, ChevronUp, Lock, Plus } from 'lucide-react';
import { useBudget } from '../../store/BudgetContext';
import type { Category, CategoryGroup } from '../../types/budget';
import { formatCents } from '../../utils/format';
import { getCategoryVisual } from '../../utils/categoryVisuals';

export interface IncomeItem {
  id: string;
  name: string;
  planned: number; // dollars (>= 0)
  received: number; // dollars (>= 0)
  currencySymbol?: string;
}

export type IncomeStatus = 'empty' | 'partial' | 'met' | 'over_plan';

export interface IncomeMetrics {
  remaining: number;
  overPlanAmount: number;
  status: IncomeStatus;
}

export function computeIncomeMetrics(planned: number, received: number): IncomeMetrics {
  const safePlanned = Math.max(0, Number.isFinite(planned) ? planned : 0);
  const safeReceived = Math.max(0, Number.isFinite(received) ? received : 0);
  const remaining = Math.max(0, safePlanned - safeReceived);
  const overPlanAmount = Math.max(0, safeReceived - safePlanned);

  let status: IncomeStatus = 'empty';
  if (safePlanned === 0 && safeReceived === 0) status = 'empty';
  else if (safeReceived > safePlanned) status = 'over_plan';
  else if (safeReceived === safePlanned && safePlanned > 0) status = 'met';
  else status = 'partial';

  return { remaining, overPlanAmount, status };
}

function sanitizePositiveDecimalInput(raw: string): string {
  const stripped = raw.replace(/[^0-9.]/g, '');
  const parts = stripped.split('.');
  if (parts.length <= 1) return stripped;
  return `${parts[0]}.${parts.slice(1).join('').slice(0, 2)}`;
}

function parseInputDollars(val: string): number {
  const num = Number.parseFloat(val);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 100) / 100;
}

function formatDollars(amount: number, symbol = '$'): string {
  const safe = Math.max(0, Number.isFinite(amount) ? amount : 0);
  return `${symbol}${safe.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

interface IncomeRowProps {
  item: IncomeItem;
  isSelected: boolean;
  onSelect: () => void;
  onChangePlanned: (dollars: number) => void;
  onChangeReceived: (dollars: number) => void;
}

const IncomeRow: React.FC<IncomeRowProps> = ({
  item,
  isSelected,
  onSelect,
  onChangePlanned,
  onChangeReceived,
}) => {
  const symbol = item.currencySymbol ?? '$';
  const [editingField, setEditingField] = useState<'planned' | 'received' | null>(null);
  const [draft, setDraft] = useState<string>('');

  const livePlanned = editingField === 'planned' ? parseInputDollars(draft) : item.planned;
  const liveReceived = editingField === 'received' ? parseInputDollars(draft) : item.received;
  const metrics = computeIncomeMetrics(livePlanned, liveReceived);
  const visual = getCategoryVisual(item.name, 'Income');

  const startEdit = (field: 'planned' | 'received') => {
    const val = field === 'planned' ? item.planned : item.received;
    setEditingField(field);
    setDraft(val === 0 ? '' : val.toFixed(2));
  };

  const commitEdit = () => {
    if (!editingField) return;
    const parsed = parseInputDollars(draft);
    if (editingField === 'planned') onChangePlanned(parsed);
    else onChangeReceived(parsed);
    setEditingField(null);
  };

  return (
    <div
      onClick={onSelect}
      className={`grid grid-cols-[1fr_84px_94px] sm:grid-cols-[1fr_124px_112px_124px] items-center px-4 sm:px-5 py-3.5 cursor-pointer apple-transition ${
        isSelected ? 'bg-[var(--row-selected)]' : 'hover:bg-[var(--row-hover)]'
      }`}
    >
      {/* 1. Income Name */}
      <div className="flex items-center gap-2 min-w-0 pr-2 sm:pr-3">
        <span className="shrink-0 flex items-center" style={{ color: visual.color }}>
          {visual.icon}
        </span>
        <span className="text-[14px] font-medium text-[var(--text-primary)] truncate">
          {item.name}
        </span>
      </div>

      {/* 2. Planned (Click-to-edit inline, clean text at rest) */}
      <div
        className="text-right"
        onClick={(e) => {
          e.stopPropagation();
          onSelect();
          if (editingField !== 'planned') startEdit('planned');
        }}
      >
        {editingField === 'planned' ? (
          <input
            type="text"
            inputMode="decimal"
            autoFocus
            aria-label={`${item.name} Planned`}
            value={draft}
            onChange={(e) => {
              const cleaned = sanitizePositiveDecimalInput(e.target.value);
              setDraft(cleaned);
              onChangePlanned(parseInputDollars(cleaned));
            }}
            onBlur={commitEdit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitEdit();
              else if (e.key === 'Escape') setEditingField(null);
            }}
            placeholder="0.00"
            className="w-full max-w-[106px] ml-auto px-2 py-1 text-right rounded-lg bg-[var(--surface-nested)] border border-[var(--accent)] font-mono-num text-[13.5px] font-medium text-[var(--text-primary)] focus:outline-none"
          />
        ) : (
          <button
            type="button"
            aria-label={`${item.name} Planned`}
            className="px-2 py-1 -mr-2 rounded-lg font-mono-num text-[13.5px] sm:text-[14px] font-medium text-[var(--accent)] hover:bg-[var(--accent-soft)] apple-transition"
          >
            {formatDollars(item.planned, symbol)}
          </button>
        )}
      </div>

      {/* 3. Received (Click-to-edit inline, clean text at rest) */}
      <div
        className="hidden sm:block text-right"
        onClick={(e) => {
          e.stopPropagation();
          onSelect();
          if (editingField !== 'received') startEdit('received');
        }}
      >
        {editingField === 'received' ? (
          <input
            type="text"
            inputMode="decimal"
            autoFocus
            aria-label={`${item.name} Received`}
            value={draft}
            onChange={(e) => {
              const cleaned = sanitizePositiveDecimalInput(e.target.value);
              setDraft(cleaned);
              onChangeReceived(parseInputDollars(cleaned));
            }}
            onBlur={commitEdit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitEdit();
              else if (e.key === 'Escape') setEditingField(null);
            }}
            placeholder="0.00"
            className="w-full max-w-[102px] ml-auto px-2 py-1 text-right rounded-lg bg-[var(--surface-nested)] border border-[var(--positive)] font-mono-num text-[13.5px] font-medium text-[var(--text-primary)] focus:outline-none"
          />
        ) : (
          <button
            type="button"
            aria-label={`${item.name} Received`}
            className="px-2 py-1 -mr-2 rounded-lg font-mono-num text-[13.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--row-hover)] apple-transition"
          >
            {formatDollars(item.received, symbol)}
          </button>
        )}
      </div>

      {/* 4. Remaining (Read-only, clamped >= $0.00) */}
      <div className="text-right">
        {metrics.status === 'over_plan' ? (
          <span className="font-mono-num text-[13px] sm:text-[13.5px] font-semibold text-[var(--positive)]">
            +{formatDollars(metrics.overPlanAmount, symbol)}
          </span>
        ) : metrics.status === 'met' ? (
          <span className="inline-flex items-center justify-end gap-1 font-mono-num text-[13px] sm:text-[13.5px] font-semibold text-[var(--positive)]">
            <Check className="w-3.5 h-3.5 stroke-[2.4]" />
            <span>{formatDollars(0, symbol)}</span>
          </span>
        ) : (
          <span
            className={`font-mono-num text-[13px] sm:text-[13.5px] font-semibold ${
              metrics.remaining > 0 ? 'text-[var(--text-primary)]' : 'text-[var(--text-tertiary)]'
            }`}
          >
            {formatDollars(metrics.remaining, symbol)}
          </span>
        )}
      </div>
    </div>
  );
};

interface IncomeCardProps {
  group: CategoryGroup;
  categories: Category[];
  isHighlighted: boolean;
}

export const IncomeCard: React.FC<IncomeCardProps> = ({ group, categories, isHighlighted }) => {
  const {
    currentMonthData,
    selectedMonth,
    selectedCategoryId,
    setSelectedCategoryId,
    setAssigned,
    setIncomeReceived,
    toggleGroupCollapse,
    addCategory,
  } = useBudget();

  const [addingIncome, setAddingIncome] = useState(false);
  const [newIncomeName, setNewIncomeName] = useState('');

  const items: IncomeItem[] = categories.map((cat) => {
    const comp = currentMonthData.categories[cat.id];
    const plannedCents = Math.max(0, comp?.assigned ?? 0);
    const receivedCents = Math.max(0, comp?.activity ?? 0);
    return {
      id: cat.id,
      name: cat.name,
      planned: plannedCents / 100,
      received: receivedCents / 100,
      currencySymbol: '$',
    };
  });

  const totalPlannedCents = items.reduce((s, it) => s + Math.round(it.planned * 100), 0);
  const totalReceivedCents = items.reduce((s, it) => s + Math.round(it.received * 100), 0);
  const totalRemainingCents = items.reduce(
    (s, it) => s + Math.round(Math.max(0, it.planned - it.received) * 100),
    0
  );

  return (
    <section
      id={`budget-group-${group.id}`}
      className={`rounded-[20px] apple-card overflow-hidden apple-transition ${
        isHighlighted ? 'ring-2 ring-[var(--accent)] border-[var(--accent)]' : ''
      }`}
    >
      {/* Card Header — Identical column grid to all other cards */}
      <div className="grid grid-cols-[1fr_84px_94px] sm:grid-cols-[1fr_124px_112px_124px] items-center px-4 sm:px-5 py-3.5 border-b border-[var(--border-subtle)]">
        <div className="flex items-center gap-2 min-w-0 pr-2">
          <span
            className="text-[var(--text-tertiary)]/60 -ml-1 p-0.5 shrink-0"
            title="Income is pinned to the top"
          >
            <Lock className="w-3.5 h-3.5" />
          </span>
          <button
            onClick={() => toggleGroupCollapse(group.id)}
            className="flex items-center gap-1.5 font-display font-semibold text-[15.5px] text-[var(--text-primary)] hover:text-[var(--accent)] truncate apple-transition"
          >
            <span className="truncate">{group.name}</span>
            {group.collapsed ? (
              <ChevronDown className="w-4 h-4 text-[var(--text-tertiary)] shrink-0" />
            ) : (
              <ChevronUp className="w-4 h-4 text-[var(--text-tertiary)] shrink-0" />
            )}
          </button>
        </div>

        <div className="text-right text-[13px] font-medium text-[var(--text-tertiary)]">
          Planned
        </div>
        <div className="hidden sm:block text-right text-[13px] font-medium text-[var(--text-tertiary)]">
          Received
        </div>
        <div className="text-right text-[13px] font-medium text-[var(--text-tertiary)]">
          Remaining
        </div>
      </div>

      {/* Income Source Rows */}
      {!group.collapsed && (
        <div className="divide-y divide-[var(--border-subtle)]">
          {items.map((item) => (
            <IncomeRow
              key={item.id}
              item={item}
              isSelected={selectedCategoryId === item.id}
              onSelect={() => setSelectedCategoryId(item.id)}
              onChangePlanned={(dollars) =>
                setAssigned(selectedMonth, item.id, Math.round(dollars * 100))
              }
              onChangeReceived={(dollars) =>
                setIncomeReceived(selectedMonth, item.id, Math.round(dollars * 100))
              }
            />
          ))}

          {addingIncome && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (newIncomeName.trim()) {
                  addCategory(group.id, newIncomeName);
                  setNewIncomeName('');
                  setAddingIncome(false);
                }
              }}
              className="flex items-center gap-2 px-4 sm:px-5 py-3 bg-[var(--surface-nested)]/60"
            >
              <input
                type="text"
                autoFocus
                placeholder="Income source..."
                value={newIncomeName}
                onChange={(e) => setNewIncomeName(e.target.value)}
                onKeyDown={(e) => e.key === 'Escape' && setAddingIncome(false)}
                className="flex-1 max-w-xs px-3 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--accent)] text-[13px] text-[var(--text-primary)] focus:outline-none"
              />
              <button
                type="submit"
                className="px-3.5 py-1.5 rounded-full bg-[var(--accent)] text-white text-[13px] font-semibold hover:bg-[var(--accent-hover)] apple-transition"
              >
                Add
              </button>
              <button
                type="button"
                onClick={() => setAddingIncome(false)}
                className="px-2.5 py-1.5 rounded-full text-[13px] font-medium text-[var(--text-secondary)] hover:bg-[var(--control-bg)] apple-transition"
              >
                Cancel
              </button>
            </form>
          )}
        </div>
      )}

      {/* Card Footer */}
      <div className="grid grid-cols-[1fr_84px_94px] sm:grid-cols-[1fr_124px_112px_124px] items-center px-4 sm:px-5 py-3 border-t border-[var(--border-subtle)] bg-[var(--surface-nested)]/45">
        <div className="min-w-0 pr-2">
          <button
            onClick={() => {
              setAddingIncome(true);
              setNewIncomeName('');
            }}
            className="inline-flex items-center gap-1 text-[13px] font-semibold text-[var(--accent)] hover:opacity-80 apple-transition"
          >
            <Plus className="w-3.5 h-3.5 stroke-[2.4]" />
            <span>Add Income</span>
          </button>
        </div>

        <div className="text-right font-mono-num text-[13.5px] font-semibold text-[var(--text-primary)]">
          {formatCents(totalPlannedCents)}
        </div>
        <div className="hidden sm:block text-right font-mono-num text-[13.5px] font-medium text-[var(--text-secondary)]">
          {formatCents(totalReceivedCents)}
        </div>
        <div className="text-right font-mono-num text-[13.5px] font-semibold text-[var(--text-primary)]">
          {formatCents(totalRemainingCents)}
        </div>
      </div>
    </section>
  );
};
