import React, { useEffect, useState } from 'react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectItemIndicator,
  SelectItemText,
  SelectTrigger,
  SelectValue,
} from '@ui-sdk/react/select';
import { Tabs, TabsList, TabsTab } from '@ui-sdk/react/tabs';
import {
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRightLeft,
  ArrowUp,
  Check,
  CheckCircle2,
  ChevronDown,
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
  computeBudgetInspectorMetrics,
  computeCreditCardHealth,
  estimateDebtPayoffMonths,
  inferCategoryTier,
} from '../../engine/budgetEngine';
import type { CategoryTier, TargetType } from '../../types/budget';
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
    addCategoryPaydownAssignment,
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

  const {
    prevAssignedCents: prevAssigned,
    prevSpentCents: prevSpent,
    groupAvailableCents,
  } = computeBudgetInspectorMetrics(state, allMonths, selectedMonth, selectedCategoryId);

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

  const rta = currentMonthData.readyToAssign;

  const sortedGroups = [...state.categoryGroups].sort(
    (a, b) => (a.isIncomeGroup ? -1 : 0) - (b.isIncomeGroup ? -1 : 0) || a.sortOrder - b.sortOrder,
  );

  // Month Overview Mode
  if (!selectedCat || !catComputed) {
    return (
      <aside className="w-full xl:w-[328px] shrink-0 space-y-4">
        <div className="flex items-center justify-between xl:hidden">
          <span className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--text-tertiary)]">
            Budget Brief
          </span>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close brief"
              className="p-1.5 rounded-full text-[var(--text-secondary)] hover:bg-[var(--control-bg)]"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <HouseholdCfoCard />

        {/* Groups & Quick Fill Card */}
        <div className="rounded-[6px] surface-card p-5 space-y-3.5">
          <div className="flex items-center justify-between px-0.5">
            <h3 className="font-display font-semibold text-[15px] text-[var(--text-primary)]">
              Groups
            </h3>
            <span className="text-[11.5px] text-[var(--text-tertiary)]">Drag to reorder</span>
          </div>

          {(currentMonthData.totalUnderfunded > 0 || prevAssigned > 0 || (rta > 0 && onOpenPaydayRitual)) && (
            <div className="flex items-center gap-2">
              {currentMonthData.totalUnderfunded > 0 && (
                <button
                  type="button"
                  onClick={() => autoAssignUnderfunded(selectedMonth)}
                  className="cta-primary flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-semibold active:scale-[0.98] apple-transition"
                >
                  <Sparkles className="w-3 h-3" />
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
                  className="cta-primary flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-semibold active:scale-[0.98] apple-transition"
                >
                  <Sparkles className="w-3 h-3" />
                  <span>
                    Plan
                    {' '}
                    {formatCents(rta)}
                  </span>
                </button>
              )}
              {prevAssigned > 0 && (
                <button
                  type="button"
                  onClick={() => autoAssignLastMonthAssigned(selectedMonth)}
                  className="px-3 py-1.5 rounded-full text-[12px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--surface-nested)] hover:bg-[var(--control-bg)] apple-transition"
                >
                  Match last mo
                </button>
              )}
            </div>
          )}

          <div className="space-y-0.5 pt-1 border-t border-[var(--border-subtle)]">
            {sortedGroups.map((grp, idx) => {
              const grpAvail = groupAvailableCents[grp.id] ?? 0;
              const dotColor = grp.isIncomeGroup
                ? 'var(--positive)'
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
                    className={`group/sum w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-[4px] text-[13px] apple-transition ${
                      isDragging ? 'opacity-40' : ''
                    } ${
                      isActive
                        ? 'bg-[var(--row-selected)] text-[var(--text-primary)] font-semibold'
                        : 'text-[var(--text-primary)]/90 hover:bg-[var(--row-hover)]'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      {isPinned ? (
                        <Lock className="w-3 h-3 text-[var(--text-tertiary)]/60 shrink-0 -ml-0.5" />
                      ) : (
                        <GripVertical className="w-3 h-3 opacity-0 group-hover/sum:opacity-100 text-[var(--text-tertiary)] hover:text-[var(--text-secondary)] cursor-grab active:cursor-grabbing shrink-0 -ml-0.5 apple-transition" />
                      )}
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: dotColor }}
                      />
                      <span className="truncate">{grp.name}</span>
                    </span>
                    <span className="font-mono-num text-[12.5px] text-[var(--text-secondary)] shrink-0">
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
    <aside className="w-full xl:w-[328px] shrink-0 space-y-4">
      <div className="rounded-[6px] surface-card p-5 space-y-5">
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
                className="w-full px-2.5 py-1 rounded-[6px] bg-[var(--surface-nested)] border border-[var(--accent)] font-display font-semibold text-[16px] text-[var(--text-primary)] focus:outline-none"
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
              <Tabs
                value={effectiveTier}
                onValueChange={(nextTier) => {
                  const t = nextTier as CategoryTier;
                  updateCategory(selectedCat.id, {
                    tier: t,
                    ...(t !== 'bill' ? { dueDay: undefined } : {}),
                  });
                }}
              >
                <TabsList className="inline-flex items-center p-1 rounded-full bg-[var(--control-bg)]">
                  {(['bill', 'goal', 'flex'] as CategoryTier[]).map((t) => (
                    <TabsTab
                      key={t}
                      value={t}
                      className="inline-flex items-center justify-center min-h-[24px] px-2.5 py-1 rounded-full text-[11.5px] font-medium leading-none capitalize text-[var(--text-secondary)] hover:text-[var(--text-primary)] data-selected:bg-[var(--surface-elevated)] data-selected:text-[var(--text-primary)] data-selected:font-semibold data-selected:shadow-[var(--shadow-pill)] apple-transition"
                    >
                      {t}
                    </TabsTab>
                  ))}
                </TabsList>
              </Tabs>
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
                    className="w-20 px-2.5 py-1 rounded-[6px] bg-[var(--surface-nested)] border border-[var(--border)] font-mono-num text-[12.5px] text-right text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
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
        <div className="p-3.5 rounded-[6px] bg-[var(--surface-nested)] space-y-2">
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
            <div className="mt-2 p-2.5 rounded-[6px] bg-[var(--danger-bg)] text-[var(--danger)] text-[12px] flex items-start gap-2">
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
            <div className="mt-2 p-2.5 rounded-[6px] bg-[var(--warning-bg)] text-[var(--warning)] text-[12px] flex items-start gap-2">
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
          className="cta-primary w-full flex items-center justify-center gap-2 px-4 py-2 rounded-full text-[13px] font-semibold active:scale-[0.98] apple-transition"
        >
          <ArrowRightLeft className="w-3.5 h-3.5" />
          <span>{catComputed.available < 0 ? 'Cover Overdrawn Category' : 'Move Money'}</span>
        </button>

        {/* Credit Card Debt Coach */}
        {isCC && ccHealth && (
          <div className="p-3.5 rounded-[6px] bg-[var(--surface-nested)] space-y-2.5 text-[12.5px]">
            <div className="flex items-center justify-between gap-2">
              <div className="font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                <CreditCard className="w-3.5 h-3.5 text-[var(--accent)]" />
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
                      className="w-full px-2.5 py-1 rounded-[6px] bg-[var(--surface)] border border-[var(--border)] font-mono-num text-[12.5px]"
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
                      className="w-full px-2.5 py-1 rounded-[6px] bg-[var(--surface)] border border-[var(--border)] font-mono-num text-[12.5px]"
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
                        onClick={() => addCategoryPaydownAssignment(selectedMonth, selectedCat.id, monthlyCents)}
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
                className="w-full py-2.5 px-3 rounded-[6px] bg-[var(--accent-soft)]/70 hover:bg-[var(--accent-soft)] text-[12.5px] font-semibold text-[var(--accent)] apple-transition"
              >
                + Set a Goal
              </button>
            )}

            {!editingTarget && selectedCat.target && (
              <div className="p-3.5 rounded-[6px] bg-[var(--surface-nested)] space-y-2.5">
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
                className="p-3.5 rounded-[6px] bg-[var(--surface-nested)] space-y-3"
              >
                <Select
                  value={targetType}
                  onValueChange={(val) => {
                    if (val) setTargetType(val as TargetType);
                  }}
                >
                  <SelectTrigger
                    aria-label="Goal type"
                    className="w-full flex items-center justify-between px-2.5 py-2 rounded-[6px] bg-[var(--surface)] border border-[var(--border-strong)] text-[12.5px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  >
                    <SelectValue />
                    <ChevronDown className="w-3.5 h-3.5 text-[var(--text-tertiary)] shrink-0" />
                  </SelectTrigger>
                  <SelectContent className="z-50 rounded-[6px] bg-[var(--surface)] border border-[var(--border)] shadow-[var(--shadow-sheet)] p-1 text-[12.5px]">
                    <SelectItem
                      value="monthly_spending"
                      className="flex items-center justify-between px-2.5 py-1.5 rounded-[4px] cursor-pointer text-[var(--text-primary)] data-highlighted:bg-[var(--row-hover)] outline-none"
                    >
                      <SelectItemText>Spend up to each month</SelectItemText>
                      <SelectItemIndicator><Check className="w-3.5 h-3.5 text-[var(--accent)]" /></SelectItemIndicator>
                    </SelectItem>
                    <SelectItem
                      value="monthly_savings"
                      className="flex items-center justify-between px-2.5 py-1.5 rounded-[4px] cursor-pointer text-[var(--text-primary)] data-highlighted:bg-[var(--row-hover)] outline-none"
                    >
                      <SelectItemText>Save a set amount each month</SelectItemText>
                      <SelectItemIndicator><Check className="w-3.5 h-3.5 text-[var(--accent)]" /></SelectItemIndicator>
                    </SelectItem>
                    <SelectItem
                      value="balance_by_date"
                      className="flex items-center justify-between px-2.5 py-1.5 rounded-[4px] cursor-pointer text-[var(--text-primary)] data-highlighted:bg-[var(--row-hover)] outline-none"
                    >
                      <SelectItemText>Save a total by a date</SelectItemText>
                      <SelectItemIndicator><Check className="w-3.5 h-3.5 text-[var(--accent)]" /></SelectItemIndicator>
                    </SelectItem>
                  </SelectContent>
                </Select>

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
                    className="w-full pl-6 pr-3 py-2 rounded-[6px] bg-[var(--surface)] border border-[var(--border-strong)] font-mono-num text-[13px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>

                {targetType === 'balance_by_date' && (
                  <Select
                    value={targetMonth}
                    onValueChange={(val) => {
                      if (val) setTargetMonth(val);
                    }}
                  >
                    <SelectTrigger
                      aria-label="Target month"
                      className="w-full flex items-center justify-between px-2.5 py-2 rounded-[6px] bg-[var(--surface)] border border-[var(--border-strong)] text-[12.5px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                    >
                      <SelectValue>
                        {formatMonthLabel(targetMonth, 'long')}
                      </SelectValue>
                      <ChevronDown className="w-3.5 h-3.5 text-[var(--text-tertiary)] shrink-0" />
                    </SelectTrigger>
                    <SelectContent className="z-50 max-h-56 overflow-y-auto rounded-[6px] bg-[var(--surface)] border border-[var(--border)] shadow-[var(--shadow-sheet)] p-1 text-[12.5px]">
                      {Array.from({ length: 36 }, (_, idx) => addMonths(selectedMonth, idx))
                        .concat(
                          Array.from({ length: 36 }, (_, idx) => addMonths(selectedMonth, idx)).includes(targetMonth)
                            ? []
                            : [targetMonth],
                        )
                        .map((mKey) => (
                          <SelectItem
                            key={mKey}
                            value={mKey}
                            className="flex items-center justify-between px-2.5 py-1.5 rounded-[4px] cursor-pointer text-[var(--text-primary)] data-highlighted:bg-[var(--row-hover)] outline-none"
                          >
                            <SelectItemText>{formatMonthLabel(mKey, 'long')}</SelectItemText>
                            <SelectItemIndicator><Check className="w-3.5 h-3.5 text-[var(--accent)]" /></SelectItemIndicator>
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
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
                      className="cta-primary px-3.5 py-1 rounded-full text-[12px] font-semibold"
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
              className="w-full flex items-center justify-between px-3 py-2 rounded-[4px] text-[12.5px] bg-[var(--surface-nested)] hover:bg-[var(--control-bg)] apple-transition"
            >
              <span className="text-[var(--text-secondary)]">Planned Last Month</span>
              <span className="font-mono-num font-medium text-[var(--text-primary)]">
                {formatCents(prevAssigned)}
              </span>
            </button>
            <button
              type="button"
              onClick={() => autoAssignLastMonthSpent(selectedMonth, selectedCat.id)}
              className="w-full flex items-center justify-between px-3 py-2 rounded-[4px] text-[12.5px] bg-[var(--surface-nested)] hover:bg-[var(--control-bg)] apple-transition"
            >
              <span className="text-[var(--text-secondary)]">Spent Last Month</span>
              <span className="font-mono-num font-medium text-[var(--text-primary)]">
                {formatCents(prevSpent)}
              </span>
            </button>
            <button
              type="button"
              onClick={() => resetAssigned(selectedMonth, selectedCat.id)}
              className="w-full flex items-center justify-between px-3 py-2 rounded-[4px] text-[12.5px] bg-[var(--surface-nested)] text-[var(--text-secondary)] hover:text-[var(--danger)] hover:bg-[var(--danger-bg)] apple-transition"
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
            className="w-full px-3 py-2 rounded-[6px] bg-[var(--surface-nested)] border border-transparent text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none focus:border-[var(--accent)] focus:bg-[var(--surface)] resize-none apple-transition"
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
