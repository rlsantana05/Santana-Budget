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
import { confirmAction } from '../ConfirmDialog';
import {
  computeCreditCardHealth,
  estimateDebtPayoffMonths,
  inferCategoryTier,
} from '../../engine/budgetEngine';
import type { CategoryTier, TargetType } from '../../types/budget';
import { HouseholdPulseCard } from './HouseholdPulseCard';
import { HouseholdCfoCard } from './HouseholdCfoCard';
import {
  addMonths,
  evaluateCurrencyExpression,
  formatCents,
  formatCentsPlain,
  formatMonthLabel,
  formatShortDate,
} from '../../utils/format';

import { STUDIO_GROUP_COLORS } from '../../utils/categoryVisuals';

// Studio Luminous Pastel Palette
export const GROUP_DOT_COLORS = STUDIO_GROUP_COLORS;

interface BudgetInspectorProps {
  onOpenMoveMoney: (fromId: string, toId?: string, amountCents?: number) => void;
  onJumpToGroup?: (groupId: string) => void;
  onOpenPaydayRitual?: () => void;
  activeGroupId?: string | null;
  onClose?: () => void;
}

export const BudgetInspector: React.FC<BudgetInspectorProps> = ({
  onOpenMoveMoney,
  onJumpToGroup,
  onOpenPaydayRitual,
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
    setAssigned,
    updateAccountSettings,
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

  // Debt Coach draft state
  const [paydownDraft, setPaydownDraft] = useState('');
  const [aprDraft, setAprDraft] = useState('');

  useEffect(() => {
    setEditingTarget(false);
    setEditingName(false);
    if (selectedCat) {
      setNameDraft(selectedCat.name);
      const linkedAcc = selectedCat.linkedAccountId
        ? state.accounts.find((a) => a.id === selectedCat.linkedAccountId)
        : undefined;
      if (linkedAcc?.cardPaydownTarget) {
        setPaydownDraft(formatCentsPlain(linkedAcc.cardPaydownTarget.monthlyAmount));
        setAprDraft(
          linkedAcc.cardPaydownTarget.apr !== undefined
            ? String(linkedAcc.cardPaydownTarget.apr)
            : '',
        );
      } else {
        setPaydownDraft('');
        setAprDraft('');
      }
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
  }, [selectedCat, selectedMonth, state.accounts]);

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
  const allocatedPct = totalPool > 0 ? Math.min(100, Math.round((currentMonthData.totalAssigned / totalPool) * 100)) : 0;

  const regularCatsWithTargets = state.categories.filter((c) => !c.isCreditCardPayment && c.target);
  const fundedTargetsCount = regularCatsWithTargets.filter(
    (c) => (currentMonthData.categories[c.id]?.targetUnderfunded ?? 0) === 0,
  ).length;
  const targetsPct = regularCatsWithTargets.length > 0
    ? Math.round((fundedTargetsCount / regularCatsWithTargets.length) * 100)
    : 100;

  const totalSpentCents = Object.values(currentMonthData.categories)
    .filter((c) => {
      const cat = state.categories.find((x) => x.id === c.categoryId);
      return cat && !cat.isCreditCardPayment && c.activity < 0;
    })
    .reduce((s, c) => s + Math.abs(c.activity), 0);

  const sortedGroups = [...state.categoryGroups].sort(
    (a, b) => (a.isIncomeGroup ? -1 : 0) - (b.isIncomeGroup ? -1 : 0) || a.sortOrder - b.sortOrder,
  );

  // Month Overview Mode
  if (!selectedCat || !catComputed) {
    let statusText = { label: 'On track', cls: 'text-[var(--positive)]' };
    if (rta < 0) {
      statusText = { label: 'Over-planned', cls: 'text-[var(--danger)]' };
    } else if (rta === 0) {
      statusText = { label: 'Balanced', cls: 'text-[var(--positive)]' };
    }

    let rtaInsight: React.ReactNode = (
      <>
        Every dollar in
        {' '}
        {formatMonthLabel(selectedMonth, 'long')}
        {' '}
        has a job. You&apos;re
        completely balanced.
      </>
    );
    if (rta > 0) {
      rtaInsight = (
        <>
          Plan your remaining
          {' '}
          <strong className="font-mono-num font-semibold text-[var(--positive)]">
            {formatCents(rta)}
          </strong>
          {' '}
          into Bills, Goals, or Flex Spending so every dollar has a job.
        </>
      );
    } else if (rta < 0) {
      rtaInsight = (
        <>
          You&apos;ve planned
          {' '}
          <strong className="font-mono-num font-semibold text-[var(--danger)]">
            {formatCents(Math.abs(rta))}
          </strong>
          {' '}
          more than cash on hand. Trim a category so every dollar is backed by cash.
        </>
      );
    }

    return (
      <aside className="w-full xl:w-[336px] shrink-0 space-y-4">
        <HouseholdPulseCard />
        <HouseholdCfoCard />

        {/* Card 1: Monthly Summary — Clean whitespace + 1px dividers, no progress bars */}
        <div className="rounded-[20px] apple-card p-5 space-y-4">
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
                  type="button"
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
              <div className="text-[13px] text-[var(--text-secondary)]">Total planned</div>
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

          {/* Clean Allocation & Target Summary */}
          <div className="space-y-2 text-[13px]">
            <div className="flex items-center justify-between">
              <span className="font-medium text-[var(--text-secondary)]">Cash planned</span>
              <span className="font-mono-num font-semibold text-[var(--text-primary)]">
                {allocatedPct}
                %
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-medium text-[var(--text-secondary)]">Goals funded</span>
              <span className="font-mono-num font-semibold text-[var(--positive)]">
                {targetsPct}
                %
              </span>
            </div>
          </div>

          {/* Zero-Based Insight separated by hairline (no nested box) */}
          <div className="pt-4 border-t border-[var(--border-subtle)] space-y-3">
            <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed">
              {rtaInsight}
            </p>

            {/* Quick Auto-Assign Actions */}
            <div className="flex items-center gap-2">
              {currentMonthData.totalUnderfunded > 0 && (
                <button
                  type="button"
                  onClick={() => autoAssignUnderfunded(selectedMonth)}
                  className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-full text-[13px] font-semibold bg-[var(--accent-soft)] text-[var(--accent)] hover:opacity-85 apple-transition"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>
                    Fund
                    {' '}
                    {formatCents(currentMonthData.totalUnderfunded)}
                  </span>
                </button>
              )}
              {currentMonthData.totalUnderfunded <= 0 && rta > 0 && onOpenPaydayRitual && (
                <button
                  type="button"
                  onClick={onOpenPaydayRitual}
                  className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-full text-[13px] font-semibold bg-[var(--accent-soft)] text-[var(--accent)] hover:opacity-85 apple-transition"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>
                    Plan
                    {' '}
                    {formatCents(rta)}
                  </span>
                </button>
              )}
              {currentMonthData.totalUnderfunded <= 0 && (rta <= 0 || !onOpenPaydayRitual) && (
                <button
                  type="button"
                  disabled
                  className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-full text-[13px] font-semibold bg-[var(--surface-nested)] text-[var(--text-tertiary)] pointer-events-none"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>All Funded ✓</span>
                </button>
              )}
              <button
                type="button"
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
                0,
              );
              const dotColor = grp.isIncomeGroup
                ? '#30D158'
                : GROUP_DOT_COLORS[idx % GROUP_DOT_COLORS.length];
              const isPinned = !!grp.isIncomeGroup;
              const isActive = activeGroupId === grp.id;
              const isDragging = draggedSummaryGroupId === grp.id;
              const dropBefore = !isPinned
                && dragOverSummaryGroup?.id === grp.id
                && dragOverSummaryGroup.pos === 'before'
                && draggedSummaryGroupId !== grp.id;
              const dropAfter = dragOverSummaryGroup?.id === grp.id
                && dragOverSummaryGroup.pos === 'after'
                && draggedSummaryGroupId !== grp.id;

              return (
                <div key={grp.id}>
                  {dropBefore && (
                    <div className="h-[2px] rounded-full bg-[var(--accent)] my-0.5 mx-2" />
                  )}
                  <button
                    type="button"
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
                        const pos: 'before' | 'after' = e.clientY > rect.top + rect.height / 2 ? 'after' : 'before';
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
                          const pos: 'before' | 'after' = e.clientY > rect.top + rect.height / 2 ? 'after' : 'before';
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
  const selectedGroup = state.categoryGroups.find((g) => g.id === selectedCat.groupId);
  const effectiveTier = inferCategoryTier(selectedCat, selectedGroup);
  const linkedSchedule = (state.scheduledTransactions ?? [])
    .filter((s) => !s.paused && s.amount < 0 && s.categoryId === selectedCat.id)
    .sort((a, b) => a.nextDate.localeCompare(b.nextDate))[0];
  const linkedCardAccount = isCC && selectedCat.linkedAccountId
    ? state.accounts.find((a) => a.id === selectedCat.linkedAccountId)
    : undefined;
  const ccHealth = isCC
    ? computeCreditCardHealth(catComputed.creditCardBalance ?? 0, catComputed.available)
    : null;

  let availableClass = 'text-[var(--text-secondary)]';
  if (catComputed.overspendingType === 'cash') {
    availableClass = 'text-[var(--danger)]';
  } else if (catComputed.overspendingType === 'credit') {
    availableClass = 'text-[var(--warning)]';
  } else if (catComputed.available > 0) {
    availableClass = 'text-[var(--positive)]';
  }

  return (
    <aside className="w-full xl:w-[336px] shrink-0 space-y-4">
      <div className="rounded-[20px] apple-card p-5 space-y-5">
        {/* Back to Summary + Category Actions */}
        <div className="flex items-center justify-between">
          <button
            type="button"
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
                  type="button"
                  onClick={() => reorderCategory(selectedCat.id, 'up')}
                  className="p-1.5 rounded-full text-[var(--text-secondary)] hover:bg-[var(--control-bg)] apple-transition"
                  title="Move up"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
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
                type="button"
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
              type="button"
              onClick={() => !isCC && setEditingName(true)}
              title={!isCC ? 'Click to rename' : undefined}
              className={`text-left font-display font-semibold text-[18px] text-[var(--text-primary)] truncate block max-w-full ${
                !isCC ? 'hover:text-[var(--accent)] cursor-text' : 'cursor-default'
              }`}
            >
              {selectedCat.name}
            </button>
          )}
          {isCC && (
            <div className="text-[12px] text-[var(--text-tertiary)] mt-0.5">
              Set Aside for Card Payment
            </div>
          )}
        </div>

        {/* Category Tier & Due Day */}
        {!isCC && !selectedGroup?.isIncomeGroup && (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12.5px] font-semibold text-[var(--text-secondary)]">
                Category Type
              </span>
              <div className="inline-flex p-[2.5px] rounded-[9px] bg-[var(--control-bg)]">
                {(['bill', 'goal', 'flex'] as CategoryTier[]).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => updateCategory(selectedCat.id, {
                      tier: t,
                      ...(t !== 'bill' ? { dueDay: undefined } : {}),
                    })}
                    className={`px-2.5 py-0.5 rounded-[7px] text-[11.5px] font-medium capitalize apple-transition ${
                      effectiveTier === t
                        ? 'apple-pill-active text-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            {effectiveTier === 'bill' && (
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="inspector-due-day"
                    className="text-[12.5px] text-[var(--text-secondary)]"
                  >
                    Due day of month
                  </label>
                  <input
                    id="inspector-due-day"
                    type="number"
                    min={1}
                    max={31}
                    placeholder="e.g. 1"
                    value={selectedCat.dueDay ?? ''}
                    onChange={(e) => {
                      const val = e.target.value ? Number.parseInt(e.target.value, 10) : undefined;
                      const clamped = val !== undefined && Number.isFinite(val)
                        ? Math.min(31, Math.max(1, val))
                        : undefined;
                      updateCategory(selectedCat.id, { tier: 'bill', dueDay: clamped });
                    }}
                    className="w-20 px-2.5 py-1 rounded-lg bg-[var(--surface-nested)] border border-[var(--border)] font-mono-num text-[12.5px] text-right text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>
                {linkedSchedule && (
                  <div className="text-[11.5px] text-[var(--text-tertiary)]">
                    Synced from Cash Flow:
                    {' '}
                    {linkedSchedule.payee}
                    {' '}
                    · Next due
                    {' '}
                    {formatShortDate(linkedSchedule.nextDate)}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Balance Breakdown Inset Box */}
        <div className="p-3.5 rounded-[14px] bg-[var(--surface-nested)] space-y-2">
          <div className="flex items-center justify-between text-[12.5px]">
            <span className="text-[var(--text-secondary)]">Rolled Over</span>
            <span className="font-mono-num text-[var(--text-primary)]">
              {formatCents(catComputed.carryover)}
            </span>
          </div>
          <div className="flex items-center justify-between text-[12.5px]">
            <span className="text-[var(--text-secondary)]">Planned This Month</span>
            <span className="font-mono-num text-[var(--accent)] font-semibold">
              {formatCents(catComputed.assigned)}
            </span>
          </div>
          <div className="flex items-center justify-between text-[12.5px]">
            <span className="text-[var(--text-secondary)]">
              {isCC ? 'Covered Charges − Payments' : 'Spent'}
            </span>
            <span className="font-mono-num text-[var(--text-primary)]">
              {formatCents(catComputed.activity, { showSign: isCC })}
            </span>
          </div>
          <div className="pt-2 border-t border-[var(--border)] flex items-center justify-between text-[14px] font-semibold">
            <span className="text-[var(--text-primary)]">Left</span>
            <span className={`font-mono-num ${availableClass}`}>
              {formatCents(catComputed.available)}
            </span>
          </div>

          {catComputed.overspendingType === 'cash' && (
            <div className="mt-2 p-2.5 rounded-xl bg-[var(--danger-bg)] text-[var(--danger)] text-[12px] flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Overdrawn by
                {' '}
                {formatCents(Math.abs(catComputed.cashOverspending))}
                {' '}
                — cover from cash.
              </span>
            </div>
          )}
          {catComputed.overspendingType === 'credit' && (
            <div className="mt-2 p-2.5 rounded-xl bg-[var(--warning-bg)] text-[var(--warning)] text-[12px] flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Unfunded card charge of
                {' '}
                {formatCents(Math.abs(catComputed.creditOverspending))}
                {' '}
                — adds to card balance.
              </span>
            </div>
          )}
        </div>

        {/* Move Money CTA */}
        <button
          type="button"
          onClick={() => (catComputed.available < 0
            ? onOpenMoveMoney('rta', selectedCat.id, Math.abs(catComputed.available))
            : onOpenMoveMoney(selectedCat.id))}
          className="w-full flex items-center justify-center gap-2 px-4 py-2 rounded-full text-[13px] font-semibold bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)] active:scale-[0.98] apple-transition"
        >
          <ArrowRightLeft className="w-3.5 h-3.5" />
          <span>{catComputed.available < 0 ? 'Cover Overdrawn Category' : 'Move Money'}</span>
        </button>

        {/* Credit Card Debt Coach */}
        {isCC && ccHealth && (
          <div className="p-3.5 rounded-[14px] bg-[var(--surface-nested)] space-y-2.5 text-[12.5px]">
            <div className="flex items-center justify-between gap-2">
              <div className="font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                <CreditCard className="w-3.5 h-3.5 text-[#AF52DE]" />
                <span>Card Debt Coach</span>
              </div>
              {ccHealth.status === 'paid_in_full' && (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--positive-bg)] text-[var(--positive)]">
                  Paid in Full ✓
                </span>
              )}
              {ccHealth.status === 'cash_backed' && (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--positive-bg)] text-[var(--positive)]">
                  100% Covered by Cash ✓
                </span>
              )}
              {ccHealth.status === 'carrying_debt' && (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--warning-bg)] text-[var(--warning)]">
                  Uncovered Debt
                </span>
              )}
            </div>

            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)]">Card Balance</span>
              <span className="font-mono-num text-[var(--text-primary)]">
                {formatCents(catComputed.creditCardBalance ?? 0)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)]">Covered New Purchases</span>
              <span className="font-mono-num text-[var(--positive)]">
                +
                {formatCents(catComputed.creditCardFundedSpending ?? 0)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)]">Old Balance Uncovered</span>
              <span
                className={`font-mono-num font-semibold ${
                  ccHealth.uncoveredDebt > 0 ? 'text-[var(--warning)]' : 'text-[var(--positive)]'
                }`}
              >
                {formatCents(ccHealth.uncoveredDebt)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)]">Payments Sent</span>
              <span className="font-mono-num text-[var(--text-primary)]">
                -
                {formatCents(catComputed.creditCardPayments ?? 0)}
              </span>
            </div>

            {linkedCardAccount && (ccHealth.uncoveredDebt > 0 || linkedCardAccount.cardPaydownTarget) && (
              <div className="pt-2.5 border-t border-[var(--border)] space-y-2">
                <div className="text-[12px] font-semibold text-[var(--text-primary)]">
                  Debt Paydown Plan
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label
                      htmlFor="cc-paydown-monthly"
                      className="block text-[11px] text-[var(--text-tertiary)] mb-0.5"
                    >
                      Monthly extra ($)
                    </label>
                    <input
                      id="cc-paydown-monthly"
                      type="text"
                      inputMode="decimal"
                      placeholder="250.00"
                      value={paydownDraft}
                      onChange={(e) => setPaydownDraft(e.target.value)}
                      onBlur={() => {
                        const cents = paydownDraft.trim()
                          ? evaluateCurrencyExpression(paydownDraft)
                          : 0;
                        const aprVal = aprDraft.trim() ? Number.parseFloat(aprDraft) : undefined;
                        if (cents !== null && cents > 0) {
                          updateAccountSettings(linkedCardAccount.id, {
                            cardPaydownTarget: {
                              monthlyAmount: cents,
                              ...(aprVal !== undefined && Number.isFinite(aprVal) && aprVal >= 0
                                ? { apr: aprVal }
                                : {}),
                            },
                          });
                        } else {
                          updateAccountSettings(linkedCardAccount.id, { cardPaydownTarget: undefined });
                        }
                      }}
                      className="w-full px-2.5 py-1 rounded-lg bg-[var(--surface)] border border-[var(--border)] font-mono-num text-[12.5px]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="cc-paydown-apr"
                      className="block text-[11px] text-[var(--text-tertiary)] mb-0.5"
                    >
                      APR % (opt)
                    </label>
                    <input
                      id="cc-paydown-apr"
                      type="text"
                      inputMode="decimal"
                      placeholder="22.9"
                      value={aprDraft}
                      onChange={(e) => setAprDraft(e.target.value)}
                      onBlur={() => {
                        const cents = paydownDraft.trim()
                          ? evaluateCurrencyExpression(paydownDraft)
                          : 0;
                        const aprVal = aprDraft.trim() ? Number.parseFloat(aprDraft) : undefined;
                        if (cents !== null && cents > 0) {
                          updateAccountSettings(linkedCardAccount.id, {
                            cardPaydownTarget: {
                              monthlyAmount: cents,
                              ...(aprVal !== undefined && Number.isFinite(aprVal) && aprVal >= 0
                                ? { apr: aprVal }
                                : {}),
                            },
                          });
                        }
                      }}
                      className="w-full px-2.5 py-1 rounded-lg bg-[var(--surface)] border border-[var(--border)] font-mono-num text-[12.5px]"
                    />
                  </div>
                </div>

                {(() => {
                  const monthlyCents = evaluateCurrencyExpression(paydownDraft) ?? 0;
                  const aprNum = aprDraft.trim() ? Number.parseFloat(aprDraft) : 0;
                  const months = estimateDebtPayoffMonths(
                    ccHealth.uncoveredDebt,
                    monthlyCents,
                    Number.isFinite(aprNum) ? aprNum : 0,
                  );
                  if (monthlyCents <= 0 || ccHealth.uncoveredDebt <= 0) return null;
                  return (
                    <div className="space-y-2 pt-1">
                      <div className="text-[11.5px] text-[var(--text-secondary)]">
                        {months === null
                          ? 'Monthly payment is below monthly interest.'
                          : `Debt-free in ${months} ${months === 1 ? 'month' : 'months'} (${formatMonthLabel(addMonths(selectedMonth, months), 'short')})`}
                      </div>
                      <button
                        type="button"
                        onClick={() => setAssigned(selectedMonth, selectedCat.id, catComputed.assigned + monthlyCents)}
                        className="w-full py-1.5 px-3 rounded-full text-[12px] font-semibold bg-[var(--accent-soft)] text-[var(--accent)] hover:opacity-85 apple-transition"
                      >
                        + Add
                        {' '}
                        {formatCents(monthlyCents)}
                        {' '}
                        to Paydown
                      </button>
                    </div>
                  );
                })()}
              </div>
            )}
          </div>
        )}

        {/* Goal Editor */}
        {!isCC && (
          <div className="space-y-2.5 pt-1">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--text-secondary)]">
                <Target className="w-3.5 h-3.5" />
                <span>Goal</span>
              </span>
              {selectedCat.target && !editingTarget && (
                <button
                  type="button"
                  onClick={() => setEditingTarget(true)}
                  className="text-[12px] font-medium text-[var(--accent)] hover:opacity-80"
                >
                  Edit
                </button>
              )}
            </div>

            {!editingTarget && !selectedCat.target && (
              <button
                type="button"
                onClick={() => setEditingTarget(true)}
                className="w-full py-2.5 px-3 rounded-[12px] bg-[var(--accent-soft)]/70 hover:bg-[var(--accent-soft)] text-[12.5px] font-semibold text-[var(--accent)] apple-transition"
              >
                + Set a Goal
              </button>
            )}

            {!editingTarget && selectedCat.target && (
              <div className="p-3.5 rounded-[14px] bg-[var(--surface-nested)] space-y-2.5">
                <div className="flex items-center justify-between text-[12.5px]">
                  <span className="text-[var(--text-secondary)]">
                    {selectedCat.target.type === 'monthly_spending' && 'Monthly spending limit'}
                    {selectedCat.target.type === 'monthly_savings' && 'Monthly savings goal'}
                    {selectedCat.target.type === 'balance_by_date'
                      && `By ${formatMonthLabel(selectedCat.target.targetMonth || selectedMonth, 'short')}`}
                  </span>
                  <span className="font-mono-num font-semibold text-[var(--text-primary)]">
                    {formatCents(selectedCat.target.amount)}
                  </span>
                </div>

                <div className="flex items-center justify-between text-[12px]">
                  {catComputed.targetUnderfunded > 0 ? (
                    <>
                      <span className="text-[var(--warning)] font-medium">
                        Need
                        {' '}
                        {formatCents(catComputed.targetUnderfunded)}
                        {' '}
                        more
                      </span>
                      <button
                        type="button"
                        onClick={() => autoAssignUnderfunded(selectedMonth, selectedCat.id)}
                        className="font-semibold text-[var(--accent)] hover:opacity-80"
                      >
                        Fund Now
                      </button>
                    </>
                  ) : (
                    <span className="text-[var(--positive)] font-medium flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Goal met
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
                  <option value="monthly_spending">Spend up to each month</option>
                  <option value="monthly_savings">Save a set amount each month</option>
                  <option value="balance_by_date">Save a total by a date</option>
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

        {/* Quick Fill */}
        {!isCC && (
          <div className="space-y-1.5 pt-1">
            <div className="text-[13px] font-semibold text-[var(--text-secondary)] mb-2">
              Quick Fill
            </div>
            <button
              type="button"
              onClick={() => autoAssignLastMonthAssigned(selectedMonth, selectedCat.id)}
              className="w-full flex items-center justify-between px-3 py-2 rounded-[11px] text-[12.5px] bg-[var(--surface-nested)] hover:bg-[var(--control-bg)] apple-transition"
            >
              <span className="text-[var(--text-secondary)]">Planned Last Month</span>
              <span className="font-mono-num font-medium text-[var(--text-primary)]">
                {formatCents(prevAssigned)}
              </span>
            </button>
            <button
              type="button"
              onClick={() => autoAssignLastMonthSpent(selectedMonth, selectedCat.id)}
              className="w-full flex items-center justify-between px-3 py-2 rounded-[11px] text-[12.5px] bg-[var(--surface-nested)] hover:bg-[var(--control-bg)] apple-transition"
            >
              <span className="text-[var(--text-secondary)]">Spent Last Month</span>
              <span className="font-mono-num font-medium text-[var(--text-primary)]">
                {formatCents(prevSpent)}
              </span>
            </button>
            <button
              type="button"
              onClick={() => resetAssigned(selectedMonth, selectedCat.id)}
              className="w-full flex items-center justify-between px-3 py-2 rounded-[11px] text-[12.5px] bg-[var(--surface-nested)] text-[var(--text-secondary)] hover:text-[var(--danger)] hover:bg-[var(--danger-bg)] apple-transition"
            >
              <span className="flex items-center gap-1.5">
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Planned</span>
              </span>
              <span className="font-mono-num">$0.00</span>
            </button>
          </div>
        )}

        {/* Notes */}
        <div className="space-y-1.5">
          <label
            htmlFor="inspector-cat-note"
            className="block text-[13px] font-semibold text-[var(--text-secondary)]"
          >
            Notes
          </label>
          <textarea
            id="inspector-cat-note"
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
            type="button"
            onClick={async () => {
              const confirmed = await confirmAction({
                title: `Delete "${selectedCat.name}"?`,
                description: 'This category will be removed from your budget.',
                confirmLabel: 'Delete',
                destructive: true,
              });
              if (confirmed) {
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
