import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRightLeft,
  ArrowUp,
  CheckCircle2,
  CreditCard,
  GripVertical,
  Lock,
  RotateCcw,
  Sparkles,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import { useBudget } from '../../store/BudgetContext';
import type { TargetType } from '../../types/budget';
import {
  addMonths,
  evaluateCurrencyExpression,
  formatCents,
  formatCentsPlain,
  formatMonthLabel,
} from '../../utils/format';

import { STUDIO_GROUP_COLORS } from '../../utils/categoryVisuals';

// Studio Luminous Pastel Palette
export const GROUP_DOT_COLORS = STUDIO_GROUP_COLORS;

interface BudgetInspectorProps {
  onOpenMoveMoney: (fromId: string, toId?: string, amountCents?: number) => void;
  onJumpToGroup?: (groupId: string) => void;
  activeGroupId?: string | null;
  onClose?: () => void;
}

export const BudgetInspector: React.FC<BudgetInspectorProps> = ({
  onOpenMoveMoney,
  onJumpToGroup,
  activeGroupId,
  onClose,
}) => {
  const {
    state,
    allMonths,
    currentMonthData,
    selectedMonth,
    selectedCategoryId,
    setSelectedCategoryId,
    autoAssignUnderfunded,
    autoAssignLastMonthAssigned,
    autoAssignLastMonthSpent,
    resetAssigned,
    updateCategory,
    deleteCategory,
    reorderCategory,
    moveCategoryGroupTo,
  } = useBudget();

  const [draggedSummaryGroupId, setDraggedSummaryGroupId] = useState<string | null>(null);
  const [dragOverSummaryGroup, setDragOverSummaryGroup] = useState<{
    id: string;
    pos: 'before' | 'after';
  } | null>(null);

  const selectedCat = selectedCategoryId
    ? state.categories.find((c) => c.id === selectedCategoryId) ?? null
    : null;
  const catComputed = selectedCat ? currentMonthData.categories[selectedCat.id] : null;

  const prevMonthKey = addMonths(selectedMonth, -1);
  const prevMonthData = allMonths[prevMonthKey];
  const prevAssigned = selectedCat
    ? state.assignments[prevMonthKey]?.[selectedCat.id] ?? 0
    : Object.values(state.assignments[prevMonthKey] ?? {}).reduce((s, v) => s + v, 0);
  const prevSpent = selectedCat
    ? Math.max(0, -(prevMonthData?.categories[selectedCat.id]?.activity ?? 0))
    : Object.values(prevMonthData?.categories ?? {})
        .filter((c) => {
          const catObj = state.categories.find((x) => x.id === c.categoryId);
          return catObj && !catObj.isCreditCardPayment;
        })
        .reduce((s, c) => s + Math.max(0, -c.activity), 0);

  // Target editor local state
  const [editingTarget, setEditingTarget] = useState(false);
  const [targetType, setTargetType] = useState<TargetType>('monthly_spending');
  const [targetAmount, setTargetAmount] = useState('');
  const [targetMonth, setTargetMonth] = useState(addMonths(selectedMonth, 6));

  // Inline category rename state
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');

  useEffect(() => {
    setEditingTarget(false);
    setEditingName(false);
    if (selectedCat) {
      setNameDraft(selectedCat.name);
      if (selectedCat.target) {
        setTargetType(selectedCat.target.type);
        setTargetAmount(formatCentsPlain(selectedCat.target.amount));
        setTargetMonth(selectedCat.target.targetMonth ?? addMonths(selectedMonth, 6));
      } else {
        setTargetType('monthly_spending');
        setTargetAmount('');
        setTargetMonth(addMonths(selectedMonth, 6));
      }
    }
  }, [selectedCat?.id, selectedMonth]);

  const handleSaveTarget = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCat) return;
    const cents = evaluateCurrencyExpression(targetAmount);
    if (cents === null || cents <= 0) return;
    updateCategory(selectedCat.id, {
      target: {
        type: targetType,
        amount: cents,
        ...(targetType === 'balance_by_date' ? { targetMonth } : {}),
      },
    });
    setEditingTarget(false);
  };

  // Summary Metrics
  const rta = currentMonthData.readyToAssign;
  const totalPool = Math.max(0, currentMonthData.totalAssigned + Math.max(0, rta));
  const allocatedPct =
    totalPool > 0 ? Math.min(100, Math.round((currentMonthData.totalAssigned / totalPool) * 100)) : 0;

  const regularCatsWithTargets = state.categories.filter((c) => !c.isCreditCardPayment && c.target);
  const fundedTargetsCount = regularCatsWithTargets.filter(
    (c) => (currentMonthData.categories[c.id]?.targetUnderfunded ?? 0) === 0
  ).length;
  const targetsPct =
    regularCatsWithTargets.length > 0
      ? Math.round((fundedTargetsCount / regularCatsWithTargets.length) * 100)
      : 100;

  const totalSpentCents = Object.values(currentMonthData.categories)
    .filter((c) => {
      const cat = state.categories.find((x) => x.id === c.categoryId);
      return cat && !cat.isCreditCardPayment && c.activity < 0;
    })
    .reduce((s, c) => s + Math.abs(c.activity), 0);

  const sortedGroups = [...state.categoryGroups].sort(
    (a, b) => (a.isIncomeGroup ? -1 : 0) - (b.isIncomeGroup ? -1 : 0) || a.sortOrder - b.sortOrder
  );

  // Month Overview Mode
  if (!selectedCat || !catComputed) {
    const statusText =
      rta < 0
        ? { label: 'Over-assigned', cls: 'text-[var(--danger)]' }
        : rta === 0
        ? { label: 'Balanced', cls: 'text-[var(--positive)]' }
        : { label: 'On track', cls: 'text-[var(--positive)]' };

    return (
      <aside className="w-full xl:w-[336px] shrink-0 space-y-4">
        {/* Card 1: Monthly Summary — Clean whitespace + 1px dividers, no nested card cages */}
        <div className="rounded-[20px] apple-card p-5 space-y-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display font-semibold text-[16px] text-[var(--text-primary)]">
              Monthly Summary
            </h2>
            <div className="flex items-center gap-2">
              <span className={`text-[13px] font-semibold ${statusText.cls}`}>
                {statusText.label}
              </span>
              {onClose && (
                <button
                  onClick={onClose}
                  className="xl:hidden p-1 rounded-full text-[var(--text-secondary)] hover:bg-[var(--control-bg)]"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* 2 Clean Stat Columns separated by vertical hairline */}
          <div className="grid grid-cols-2 gap-4 py-3.5 border-y border-[var(--border-subtle)]">
            <div>
              <div className="text-[13px] text-[var(--text-secondary)]">Total assigned</div>
              <div className="font-mono-num font-bold text-[22px] text-[var(--text-primary)] mt-1 tracking-[-0.025em]">
                {formatCents(currentMonthData.totalAssigned)}
              </div>
            </div>
            <div className="pl-4 border-l border-[var(--border-subtle)]">
              <div className="text-[13px] text-[var(--text-secondary)]">Total spent</div>
              <div className="font-mono-num font-bold text-[22px] text-[var(--text-primary)] mt-1 tracking-[-0.025em]">
                {formatCents(totalSpentCents)}
              </div>
            </div>
          </div>

          {/* Progress Bars */}
          <div className="space-y-3.5">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[13px]">
                <span className="font-medium text-[var(--text-secondary)]">Budget allocated</span>
                <span className="font-mono-num font-semibold text-[var(--text-primary)]">
                  {allocatedPct}%
                </span>
              </div>
              <div className="h-[6px] w-full rounded-full bg-[var(--control-bg)] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[var(--accent)] apple-transition"
                  style={{ width: `${Math.max(4, allocatedPct)}%` }}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[13px]">
                <span className="font-medium text-[var(--text-secondary)]">Targets funded</span>
                <span className="font-mono-num font-semibold text-[var(--text-primary)]">
                  {targetsPct}%
                </span>
              </div>
              <div className="h-[6px] w-full rounded-full bg-[var(--control-bg)] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[var(--positive)] apple-transition"
                  style={{ width: `${Math.max(4, targetsPct)}%` }}
                />
              </div>
            </div>
          </div>

          {/* Zero-Based Insight separated by hairline (no nested box) */}
          <div className="pt-4 border-t border-[var(--border-subtle)] space-y-3">
            <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed">
              {rta > 0 ? (
                <>
                  Assign your remaining{' '}
                  <strong className="font-mono-num font-semibold text-[var(--positive)]">
                    {formatCents(rta)}
                  </strong>{' '}
                  to Bills, Needs, or Savings so every dollar has a job.
                </>
              ) : rta < 0 ? (
                <>
                  You&apos;ve over-assigned by{' '}
                  <strong className="font-mono-num font-semibold text-[var(--danger)]">
                    {formatCents(Math.abs(rta))}
                  </strong>
                  . Trim an envelope so every dollar is backed by cash.
                </>
              ) : (
                <>
                  Every dollar in {formatMonthLabel(selectedMonth, 'long')} has a job. You&apos;re
                  completely balanced.
                </>
              )}
            </p>

            {/* Quick Auto-Assign Actions */}
            <div className="flex items-center gap-2">
              <button
                onClick={() => autoAssignUnderfunded(selectedMonth)}
                disabled={currentMonthData.totalUnderfunded <= 0}
                className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-full text-[13px] font-semibold bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)] disabled:opacity-35 disabled:pointer-events-none apple-transition"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Fund {formatCents(currentMonthData.totalUnderfunded)}</span>
              </button>
              <button
                onClick={() => autoAssignLastMonthAssigned(selectedMonth)}
                disabled={prevAssigned <= 0}
                className="px-3 py-2 rounded-full text-[13px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--control-bg)] disabled:opacity-35 disabled:pointer-events-none apple-transition"
              >
                Match last mo
              </button>
            </div>
          </div>
        </div>

        {/* Card 2: Categories Quick Jump & Drag-to-Reorder Card */}
        <div className="rounded-[20px] apple-card p-5 space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <h3 className="text-[14px] font-semibold text-[var(--text-primary)]">
              Categories
            </h3>
            <span className="text-[13px] text-[var(--text-tertiary)]">Drag to reorder</span>
          </div>
          <div className="space-y-0.5">
            {sortedGroups.map((grp, idx) => {
              const grpCats = state.categories.filter((c) => c.groupId === grp.id);
              const grpAvail = grpCats.reduce(
                (s, c) => s + (currentMonthData.categories[c.id]?.available ?? 0),
                0
              );
              const dotColor = grp.isIncomeGroup
                ? '#30D158'
                : GROUP_DOT_COLORS[idx % GROUP_DOT_COLORS.length];
              const isPinned = !!grp.isIncomeGroup;
              const isActive = activeGroupId === grp.id;
              const isDragging = draggedSummaryGroupId === grp.id;
              const dropBefore =
                !isPinned &&
                dragOverSummaryGroup?.id === grp.id &&
                dragOverSummaryGroup.pos === 'before' &&
                draggedSummaryGroupId !== grp.id;
              const dropAfter =
                dragOverSummaryGroup?.id === grp.id &&
                dragOverSummaryGroup.pos === 'after' &&
                draggedSummaryGroupId !== grp.id;

              return (
                <div key={grp.id}>
                  {dropBefore && (
                    <div className="h-[2px] rounded-full bg-[var(--accent)] my-0.5 mx-2" />
                  )}
                  <button
                    draggable={!isPinned}
                    onDragStart={(e) => {
                      if (isPinned) return;
                      setDraggedSummaryGroupId(grp.id);
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', `summary-grp:${grp.id}`);
                    }}
                    onDragEnd={() => {
                      setDraggedSummaryGroupId(null);
                      setDragOverSummaryGroup(null);
                    }}
                    onDragOver={(e) => {
                      if (!draggedSummaryGroupId || draggedSummaryGroupId === grp.id) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                      if (isPinned) {
                        setDragOverSummaryGroup({ id: grp.id, pos: 'after' });
                      } else {
                        const rect = e.currentTarget.getBoundingClientRect();
                        const pos: 'before' | 'after' =
                          e.clientY > rect.top + rect.height / 2 ? 'after' : 'before';
                        setDragOverSummaryGroup({ id: grp.id, pos });
                      }
                    }}
                    onDragLeave={() => {
                      if (dragOverSummaryGroup?.id === grp.id) setDragOverSummaryGroup(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (draggedSummaryGroupId && draggedSummaryGroupId !== grp.id) {
                        if (isPinned) {
                          moveCategoryGroupTo(draggedSummaryGroupId, grp.id, 'after');
                        } else {
                          const rect = e.currentTarget.getBoundingClientRect();
                          const pos: 'before' | 'after' =
                            e.clientY > rect.top + rect.height / 2 ? 'after' : 'before';
                          moveCategoryGroupTo(draggedSummaryGroupId, grp.id, pos);
                        }
                      }
                      setDraggedSummaryGroupId(null);
                      setDragOverSummaryGroup(null);
                    }}
                    onClick={() => onJumpToGroup?.(grp.id)}
                    className={`group/sum w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-[10px] text-[13px] apple-transition ${
                      isDragging ? 'opacity-40' : ''
                    } ${
                      isActive
                        ? 'bg-[var(--row-selected)] text-[var(--accent)] font-semibold'
                        : 'text-[var(--text-primary)]/90 hover:bg-[var(--row-hover)]'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      {isPinned ? (
                        <Lock className="w-3.5 h-3.5 text-[var(--text-tertiary)]/55 shrink-0 -ml-1" />
                      ) : (
                        <GripVertical className="w-3.5 h-3.5 opacity-0 group-hover/sum:opacity-100 text-[var(--text-tertiary)] hover:text-[var(--text-secondary)] cursor-grab active:cursor-grabbing shrink-0 -ml-1 apple-transition" />
                      )}
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: dotColor }}
                      />
                      <span className="truncate">{grp.name}</span>
                    </span>
                    <span className="font-mono-num text-[13px] text-[var(--text-secondary)] shrink-0">
                      {formatCents(grpAvail)}
                    </span>
                  </button>
                  {dropAfter && (
                    <div className="h-[2px] rounded-full bg-[var(--accent)] my-0.5 mx-2" />
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </aside>
    );
  }

  // Category Inspector Mode
  const isCC = !!selectedCat.isCreditCardPayment;

  return (
    <aside className="w-full xl:w-[336px] shrink-0 space-y-4">
      <div className="rounded-[20px] apple-card p-5 space-y-5">
        {/* Back to Summary + Category Actions */}
        <div className="flex items-center justify-between">
          <button
            onClick={() => setSelectedCategoryId(null)}
            className="inline-flex items-center gap-1 text-[12.5px] font-medium text-[var(--accent)] hover:opacity-80 apple-transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Summary</span>
          </button>

          <div className="flex items-center gap-0.5">
            {!isCC && (
              <>
                <button
                  onClick={() => reorderCategory(selectedCat.id, 'up')}
                  className="p-1.5 rounded-full text-[var(--text-secondary)] hover:bg-[var(--control-bg)] apple-transition"
                  title="Move up"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => reorderCategory(selectedCat.id, 'down')}
                  className="p-1.5 rounded-full text-[var(--text-secondary)] hover:bg-[var(--control-bg)] apple-transition"
                  title="Move down"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
              </>
            )}
            {onClose && (
              <button
                onClick={onClose}
                className="xl:hidden p-1.5 rounded-full text-[var(--text-secondary)] hover:bg-[var(--control-bg)]"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Category Title */}
        <div>
          {editingName && !isCC ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                updateCategory(selectedCat.id, { name: nameDraft });
                setEditingName(false);
              }}
            >
              <input
                type="text"
                autoFocus
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                onBlur={() => {
                  updateCategory(selectedCat.id, { name: nameDraft });
                  setEditingName(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setNameDraft(selectedCat.name);
                    setEditingName(false);
                  }
                }}
                className="w-full px-2.5 py-1 rounded-lg bg-[var(--surface-nested)] border border-[var(--accent)] font-display font-semibold text-[16px] text-[var(--text-primary)] focus:outline-none"
              />
            </form>
          ) : (
            <button
              onClick={() => !isCC && setEditingName(true)}
              className={`text-left font-display font-semibold text-[18px] text-[var(--text-primary)] truncate block max-w-full ${
                !isCC ? 'hover:text-[var(--accent)] cursor-text' : 'cursor-default'
              }`}
            >
              {selectedCat.name}
            </button>
          )}
          <div className="text-[12px] text-[var(--text-tertiary)] mt-0.5">
            {isCC ? 'Credit Card Payment Envelope' : 'Click title to rename'}
          </div>
        </div>

        {/* Balance Breakdown Inset Box */}
        <div className="p-3.5 rounded-[14px] bg-[var(--surface-nested)] space-y-2">
          <div className="flex items-center justify-between text-[12.5px]">
            <span className="text-[var(--text-secondary)]">Cash Left Over</span>
            <span className="font-mono-num text-[var(--text-primary)]">
              {formatCents(catComputed.carryover)}
            </span>
          </div>
          <div className="flex items-center justify-between text-[12.5px]">
            <span className="text-[var(--text-secondary)]">Assigned This Month</span>
            <span className="font-mono-num text-[var(--accent)] font-semibold">
              {formatCents(catComputed.assigned)}
            </span>
          </div>
          <div className="flex items-center justify-between text-[12.5px]">
            <span className="text-[var(--text-secondary)]">
              {isCC ? 'Funded Spending − Payments' : 'Activity'}
            </span>
            <span className="font-mono-num text-[var(--text-primary)]">
              {formatCents(catComputed.activity, { showSign: isCC })}
            </span>
          </div>
          <div className="pt-2 border-t border-[var(--border)] flex items-center justify-between text-[14px] font-semibold">
            <span className="text-[var(--text-primary)]">Available</span>
            <span
              className={`font-mono-num ${
                catComputed.overspendingType === 'cash'
                  ? 'text-[var(--danger)]'
                  : catComputed.overspendingType === 'credit'
                  ? 'text-[var(--warning)]'
                  : catComputed.available > 0
                  ? 'text-[var(--positive)]'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              {formatCents(catComputed.available)}
            </span>
          </div>

          {catComputed.overspendingType === 'cash' && (
            <div className="mt-2 p-2.5 rounded-xl bg-[var(--danger-bg)] text-[var(--danger)] text-[12px] flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Cash overspent by {formatCents(Math.abs(catComputed.cashOverspending))}.
              </span>
            </div>
          )}
          {catComputed.overspendingType === 'credit' && (
            <div className="mt-2 p-2.5 rounded-xl bg-[var(--warning-bg)] text-[var(--warning)] text-[12px] flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Credit overspent by {formatCents(Math.abs(catComputed.creditOverspending))}.
              </span>
            </div>
          )}
        </div>

        {/* Move Money CTA */}
        <button
          onClick={() =>
            catComputed.available < 0
              ? onOpenMoveMoney('rta', selectedCat.id, Math.abs(catComputed.available))
              : onOpenMoveMoney(selectedCat.id)
          }
          className="w-full flex items-center justify-center gap-2 px-4 py-2 rounded-full text-[13px] font-semibold bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)] active:scale-[0.98] apple-transition"
        >
          <ArrowRightLeft className="w-3.5 h-3.5" />
          <span>{catComputed.available < 0 ? 'Cover Overspending' : 'Move Money'}</span>
        </button>

        {/* Credit Card Auto-Tracking */}
        {isCC && (
          <div className="p-3.5 rounded-[14px] bg-[var(--surface-nested)] space-y-2 text-[12.5px]">
            <div className="font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
              <CreditCard className="w-3.5 h-3.5 text-[#AF52DE]" />
              <span>Auto-Payment Tracking</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)]">Card Balance</span>
              <span className="font-mono-num text-[var(--text-primary)]">
                {formatCents(catComputed.creditCardBalance ?? 0)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)]">Funded Spending</span>
              <span className="font-mono-num text-[var(--positive)]">
                +{formatCents(catComputed.creditCardFundedSpending ?? 0)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)]">Payments Sent</span>
              <span className="font-mono-num text-[var(--text-primary)]">
                -{formatCents(catComputed.creditCardPayments ?? 0)}
              </span>
            </div>
          </div>
        )}

        {/* Target Editor */}
        {!isCC && (
          <div className="space-y-2.5 pt-1">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--text-secondary)]">
                <Target className="w-3.5 h-3.5" />
                <span>Target</span>
              </span>
              {selectedCat.target && !editingTarget && (
                <button
                  onClick={() => setEditingTarget(true)}
                  className="text-[12px] font-medium text-[var(--accent)] hover:opacity-80"
                >
                  Edit
                </button>
              )}
            </div>

            {!editingTarget && !selectedCat.target && (
              <button
                onClick={() => setEditingTarget(true)}
                className="w-full py-2.5 px-3 rounded-[12px] bg-[var(--accent-soft)]/70 hover:bg-[var(--accent-soft)] text-[12.5px] font-semibold text-[var(--accent)] apple-transition"
              >
                + Create Target
              </button>
            )}

            {!editingTarget && selectedCat.target && (
              <div className="p-3.5 rounded-[14px] bg-[var(--surface-nested)] space-y-2.5">
                <div className="flex items-center justify-between text-[12.5px]">
                  <span className="text-[var(--text-secondary)]">
                    {selectedCat.target.type === 'monthly_spending' && 'Monthly Spending'}
                    {selectedCat.target.type === 'monthly_savings' && 'Savings Builder'}
                    {selectedCat.target.type === 'balance_by_date' &&
                      `By ${formatMonthLabel(selectedCat.target.targetMonth || selectedMonth, 'short')}`}
                  </span>
                  <span className="font-mono-num font-semibold text-[var(--text-primary)]">
                    {formatCents(selectedCat.target.amount)}
                  </span>
                </div>

                <div className="h-[6px] w-full rounded-full bg-[var(--control-bg)] overflow-hidden">
                  <div
                    className="h-full rounded-full apple-transition"
                    style={{
                      width: `${Math.round(catComputed.targetProgress * 100)}%`,
                      backgroundColor:
                        catComputed.targetStatus === 'overspent'
                          ? 'var(--danger)'
                          : catComputed.targetStatus === 'underfunded'
                          ? 'var(--warning)'
                          : 'var(--positive)',
                    }}
                  />
                </div>

                <div className="flex items-center justify-between text-[12px]">
                  {catComputed.targetUnderfunded > 0 ? (
                    <>
                      <span className="text-[var(--warning)] font-medium">
                        Need {formatCents(catComputed.targetUnderfunded)} more
                      </span>
                      <button
                        onClick={() => autoAssignUnderfunded(selectedMonth, selectedCat.id)}
                        className="font-semibold text-[var(--accent)] hover:opacity-80"
                      >
                        Fund Now
                      </button>
                    </>
                  ) : (
                    <span className="text-[var(--positive)] font-medium flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Target met
                    </span>
                  )}
                </div>
              </div>
            )}

            {editingTarget && (
              <form
                onSubmit={handleSaveTarget}
                className="p-3.5 rounded-[14px] bg-[var(--surface-nested)] space-y-3"
              >
                <select
                  value={targetType}
                  onChange={(e) => setTargetType(e.target.value as TargetType)}
                  className="w-full px-2.5 py-2 rounded-lg bg-[var(--surface)] border border-[var(--border-strong)] text-[12.5px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                >
                  <option value="monthly_spending">Needed for Spending (Monthly)</option>
                  <option value="monthly_savings">Monthly Savings Builder</option>
                  <option value="balance_by_date">Savings Balance by Date</option>
                </select>

                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-secondary)] font-mono-num text-[13px]">
                    $
                  </span>
                  <input
                    type="text"
                    required
                    placeholder="500.00"
                    value={targetAmount}
                    onChange={(e) => setTargetAmount(e.target.value)}
                    className="w-full pl-6 pr-3 py-2 rounded-lg bg-[var(--surface)] border border-[var(--border-strong)] font-mono-num text-[13px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>

                {targetType === 'balance_by_date' && (
                  <input
                    type="month"
                    value={targetMonth}
                    onChange={(e) => setTargetMonth(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-lg bg-[var(--surface)] border border-[var(--border-strong)] text-[12.5px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  />
                )}

                <div className="flex items-center justify-between pt-1">
                  {selectedCat.target ? (
                    <button
                      type="button"
                      onClick={() => {
                        updateCategory(selectedCat.id, { target: undefined });
                        setEditingTarget(false);
                      }}
                      className="text-[12px] font-medium text-[var(--danger)] hover:opacity-80"
                    >
                      Remove
                    </button>
                  ) : (
                    <span />
                  )}
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setEditingTarget(false)}
                      className="px-3 py-1 rounded-full text-[12px] font-medium text-[var(--text-secondary)] hover:bg-[var(--control-bg)]"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-3.5 py-1 rounded-full text-[12px] font-semibold text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)]"
                    >
                      Save
                    </button>
                  </div>
                </div>
              </form>
            )}
          </div>
        )}

        {/* Quick Assign */}
        {!isCC && (
          <div className="space-y-1.5 pt-1">
            <div className="text-[13px] font-semibold text-[var(--text-secondary)] mb-2">
              Quick assign
            </div>
            <button
              onClick={() => autoAssignLastMonthAssigned(selectedMonth, selectedCat.id)}
              className="w-full flex items-center justify-between px-3 py-2 rounded-[11px] text-[12.5px] bg-[var(--surface-nested)] hover:bg-[var(--control-bg)] apple-transition"
            >
              <span className="text-[var(--text-secondary)]">Assigned Last Month</span>
              <span className="font-mono-num font-medium text-[var(--text-primary)]">
                {formatCents(prevAssigned)}
              </span>
            </button>
            <button
              onClick={() => autoAssignLastMonthSpent(selectedMonth, selectedCat.id)}
              className="w-full flex items-center justify-between px-3 py-2 rounded-[11px] text-[12.5px] bg-[var(--surface-nested)] hover:bg-[var(--control-bg)] apple-transition"
            >
              <span className="text-[var(--text-secondary)]">Spent Last Month</span>
              <span className="font-mono-num font-medium text-[var(--text-primary)]">
                {formatCents(prevSpent)}
              </span>
            </button>
            <button
              onClick={() => resetAssigned(selectedMonth, selectedCat.id)}
              className="w-full flex items-center justify-between px-3 py-2 rounded-[11px] text-[12.5px] text-[var(--text-secondary)] hover:text-[var(--danger)] hover:bg-[var(--danger-bg)] apple-transition"
            >
              <span className="flex items-center gap-1.5">
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Assigned</span>
              </span>
              <span className="font-mono-num">$0.00</span>
            </button>
          </div>
        )}

        {/* Notes */}
        <div className="space-y-1.5">
          <label className="block text-[13px] font-semibold text-[var(--text-secondary)]">
            Notes
          </label>
          <textarea
            rows={2}
            placeholder="Add a note or due date..."
            value={selectedCat.note ?? ''}
            onChange={(e) => updateCategory(selectedCat.id, { note: e.target.value })}
            className="w-full px-3 py-2 rounded-[12px] bg-[var(--surface-nested)] border border-transparent text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none focus:border-[var(--accent)] focus:bg-[var(--surface)] resize-none apple-transition"
          />
        </div>

        {/* Delete Category */}
        {!isCC && (
          <button
            onClick={() => {
              if (window.confirm(`Delete "${selectedCat.name}"?`)) {
                deleteCategory(selectedCat.id);
              }
            }}
            className="flex items-center gap-1.5 text-[12px] font-medium text-[var(--text-tertiary)] hover:text-[var(--danger)] apple-transition"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Delete Category</span>
          </button>
        )}
      </div>
    </aside>
  );
};
