import React, { useState } from 'react';
import {
  Check, ChevronDown, ChevronUp, Lock, Plus,
} from 'lucide-react';
import { useBudget } from '../../store/BudgetContext';
import type { Category, CategoryGroup } from '../../types/budget';
import {
  computeIncomeGroupSummary,
  computeIncomeMetrics,
  type IncomeItem,
} from '../../engine/realCash';
import {
  bpsToCssPercent,
  evaluateCurrencyExpression,
  formatCents,
  formatCentsPlain,
} from '../../utils/format';
import { getCategoryVisual } from '../../utils/categoryVisuals';

function sanitizePositiveDecimalInput(raw: string): string {
  const stripped = raw.replace(/[^0-9.]/g, '');
  const parts = stripped.split('.');
  if (parts.length <= 1) return stripped;
  return `${parts[0]}.${parts.slice(1).join('').slice(0, 2)}`;
}

function parseInputCents(val: string): number {
  const evaluated = evaluateCurrencyExpression(val);
  return evaluated !== null && evaluated > 0 ? evaluated : 0;
}

interface IncomeRowProps {
  item: IncomeItem;
  progressBps: number;
  isSelected: boolean;
  onSelect: () => void;
  onChangePlanned: (cents: number) => void;
  onChangeReceived: (cents: number) => void;
}

const IncomeRow: React.FC<IncomeRowProps> = ({
  item,
  progressBps,
  isSelected,
  onSelect,
  onChangePlanned,
  onChangeReceived,
}) => {
  const [editingField, setEditingField] = useState<'planned' | 'received' | null>(null);
  const [draft, setDraft] = useState<string>('');

  const livePlanned = editingField === 'planned' ? parseInputCents(draft) : item.planned;
  const liveReceived = editingField === 'received' ? parseInputCents(draft) : item.received;
  const metrics = computeIncomeMetrics(livePlanned, liveReceived);
  const visual = getCategoryVisual(item.name, 'Income');

  const startEdit = (field: 'planned' | 'received') => {
    const val = field === 'planned' ? item.planned : item.received;
    setEditingField(field);
    setDraft(val === 0 ? '' : formatCentsPlain(val));
  };

  const commitEdit = () => {
    if (!editingField) return;
    const parsed = parseInputCents(draft);
    if (editingField === 'planned') onChangePlanned(parsed);
    else onChangeReceived(parsed);
    setEditingField(null);
  };

  const renderRemaining = () => {
    if (metrics.status === 'over_plan') {
      return (
        <span className="font-mono-num text-[13px] sm:text-[13.5px] font-semibold text-[var(--positive)]">
          +
          {formatCents(metrics.overPlanAmount)}
        </span>
      );
    }
    if (metrics.status === 'met') {
      return (
        <span className="inline-flex items-center justify-end gap-1 font-mono-num text-[13px] sm:text-[13.5px] font-semibold text-[var(--positive)]">
          <Check className="w-3.5 h-3.5 stroke-[2.4]" />
          <span>{formatCents(0)}</span>
        </span>
      );
    }
    return (
      <span
        className={`font-mono-num text-[13px] sm:text-[13.5px] font-semibold ${
          metrics.remaining > 0 ? 'text-[var(--text-primary)]' : 'text-[var(--text-tertiary)]'
        }`}
      >
        {formatCents(metrics.remaining)}
      </span>
    );
  };

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect();
        }
      }}
      className={`grid grid-cols-[1fr_76px_80px] sm:grid-cols-[1fr_124px_112px_124px] items-center px-3.5 sm:px-5 py-3 cursor-pointer apple-transition ${
        isSelected ? 'bg-[var(--row-selected)]' : 'hover:bg-[var(--row-hover)]'
      }`}
    >
      {/* 1. Income Name + Received Micro-Progress */}
      <div className="flex items-center gap-2.5 min-w-0 pr-2 sm:pr-3">
        <span className="w-7 h-7 rounded-[4px] bg-[var(--surface-nested)] text-[var(--text-secondary)] flex items-center justify-center shrink-0">
          {visual.icon}
        </span>
        <div className="min-w-0">
          <span className="block text-[14px] font-medium text-[var(--text-primary)] truncate">
            {item.name}
          </span>
          {livePlanned > 0 && (
            <div className="mt-1.5 h-[2.5px] w-24 sm:w-28 rounded-full bg-[var(--control-bg)] overflow-hidden">
              <div
                className="h-full rounded-full bg-[var(--positive)]/75 apple-transition"
                style={{
                  width: bpsToCssPercent(progressBps),
                }}
              />
            </div>
          )}
        </div>
      </div>

      {/* 2. Planned */}
      <div className="text-right">
        {editingField === 'planned' ? (
          <input
            type="text"
            inputMode="decimal"
            aria-label={`${item.name} Planned`}
            value={draft}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => {
              const cleaned = sanitizePositiveDecimalInput(e.target.value);
              setDraft(cleaned);
              onChangePlanned(parseInputCents(cleaned));
            }}
            onBlur={commitEdit}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Enter') commitEdit();
              else if (e.key === 'Escape') setEditingField(null);
            }}
            placeholder="0.00"
            className="w-full max-w-[106px] ml-auto px-2 py-1 text-right rounded-[6px] bg-[var(--surface-nested)] border border-[var(--accent)] font-mono-num text-[13.5px] font-medium text-[var(--text-primary)] focus:outline-none"
          />
        ) : (
          <button
            type="button"
            aria-label={`${item.name} Planned`}
            onClick={(e) => {
              e.stopPropagation();
              onSelect();
              startEdit('planned');
            }}
            className="px-2 py-1 -mr-2 rounded-[6px] font-mono-num text-[13.5px] sm:text-[14px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-nested)] apple-transition"
          >
            {formatCents(item.planned)}
          </button>
        )}
      </div>

      {/* 3. Received */}
      <div className="hidden sm:block text-right">
        {editingField === 'received' ? (
          <input
            type="text"
            inputMode="decimal"
            aria-label={`${item.name} Received`}
            value={draft}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => {
              const cleaned = sanitizePositiveDecimalInput(e.target.value);
              setDraft(cleaned);
              onChangeReceived(parseInputCents(cleaned));
            }}
            onBlur={commitEdit}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Enter') commitEdit();
              else if (e.key === 'Escape') setEditingField(null);
            }}
            placeholder="0.00"
            className="w-full max-w-[102px] ml-auto px-2 py-1 text-right rounded-[6px] bg-[var(--surface-nested)] border border-[var(--positive)] font-mono-num text-[13.5px] font-medium text-[var(--text-primary)] focus:outline-none"
          />
        ) : (
          <button
            type="button"
            aria-label={`${item.name} Received`}
            onClick={(e) => {
              e.stopPropagation();
              onSelect();
              startEdit('received');
            }}
            className="px-2 py-1 -mr-2 rounded-[6px] font-mono-num text-[13.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--row-hover)] apple-transition"
          >
            {formatCents(item.received)}
          </button>
        )}
      </div>

      {/* 4. Remaining */}
      <div className="text-right">{renderRemaining()}</div>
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
    return {
      id: cat.id,
      name: cat.name,
      planned: Math.max(0, comp?.assigned ?? 0),
      received: Math.max(0, comp?.activity ?? 0),
    };
  });

  const {
    totalPlannedCents,
    totalReceivedCents,
    totalRemainingCents,
    itemProgressBps,
  } = computeIncomeGroupSummary(items);

  return (
    <section
      id={`budget-group-${group.id}`}
      className={`rounded-[6px] surface-card overflow-hidden apple-transition ${
        isHighlighted ? 'ring-2 ring-[var(--accent)] border-[var(--accent)]' : ''
      }`}
    >
      {/* Card Header */}
      <div className="grid grid-cols-[1fr_76px_80px] sm:grid-cols-[1fr_124px_112px_124px] items-center px-3.5 sm:px-5 py-3.5 border-b border-[var(--border-subtle)]">
        <div className="flex items-center gap-2 min-w-0 pr-2">
          <span
            className="text-[var(--text-tertiary)]/60 -ml-1 p-0.5 shrink-0"
            title="Income is pinned to the top"
          >
            <Lock className="w-3.5 h-3.5" />
          </span>
          <button
            type="button"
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

        <div className="text-right text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-tertiary)]">
          Planned
        </div>
        <div className="hidden sm:block text-right text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-tertiary)]">
          Received
        </div>
        <div className="text-right text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-tertiary)]">
          Left
        </div>
      </div>

      {/* Income Source Rows */}
      {!group.collapsed && (
        <div className="divide-y divide-[var(--border-subtle)]">
          {items.map((item) => (
            <IncomeRow
              key={item.id}
              item={item}
              progressBps={itemProgressBps[item.id] ?? 0}
              isSelected={selectedCategoryId === item.id}
              onSelect={() => setSelectedCategoryId(item.id)}
              onChangePlanned={(cents) => setAssigned(selectedMonth, item.id, cents)}
              onChangeReceived={(cents) => setIncomeReceived(selectedMonth, item.id, cents)}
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
                placeholder="Income source..."
                value={newIncomeName}
                onChange={(e) => setNewIncomeName(e.target.value)}
                onKeyDown={(e) => e.key === 'Escape' && setAddingIncome(false)}
                className="flex-1 max-w-xs px-3 py-1.5 rounded-[6px] bg-[var(--surface)] border border-[var(--accent)] text-[13px] text-[var(--text-primary)] focus:outline-none"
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
      <div className="grid grid-cols-[1fr_76px_80px] sm:grid-cols-[1fr_124px_112px_124px] items-center px-3.5 sm:px-5 py-3 border-t border-[var(--border-subtle)] bg-[var(--surface-nested)]/45">
        <div className="min-w-0 pr-2">
          <button
            type="button"
            onClick={() => {
              setAddingIncome(true);
              setNewIncomeName('');
            }}
            className="inline-flex items-center gap-1 text-[13px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] apple-transition"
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
