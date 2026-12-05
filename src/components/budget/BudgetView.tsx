import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CreditCard,
  FolderPlus,
  GripVertical,
  Lock,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useBudget } from '../../store/BudgetContext';
import type {
  BudgetFilter, Category, CategoryGroup, ScheduledTransaction,
} from '../../types/budget';
import { computeCreditCardHealth, inferCategoryTier } from '../../engine/budgetEngine';
import {
  addDaysISO,
  computeAccountCashFlow,
  computeFlexPacing,
  getPendingDueSchedules,
  getPrimaryCheckingAccount,
} from '../../engine/cashFlowEngine';
import {
  evaluateCurrencyExpression,
  formatCents,
  formatCentsPlain,
  formatShortDate,
  getTodayISO,
} from '../../utils/format';
import { getCategoryVisual } from '../../utils/categoryVisuals';
import { BudgetInspector } from './BudgetInspector';
import { HouseholdPulseCard } from './HouseholdPulseCard';
import { IncomeCard } from './IncomeCard';
import { MoveMoneyModal } from './MoveMoneyModal';
import { PaydayRitualDialog } from './PaydayRitualDialog';
import { confirmAction } from '../ConfirmDialog';

function formatOrdinalDay(day: number): string {
  const mod100 = day % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${day}th`;
  if (day % 10 === 1) return `${day}st`;
  if (day % 10 === 2) return `${day}nd`;
  if (day % 10 === 3) return `${day}rd`;
  return `${day}th`;
}

function formatMonthDay(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

interface BudgetViewProps {
  inspectorOpen: boolean;
  onCloseInspector: () => void;
}

export const BudgetView: React.FC<BudgetViewProps> = ({ inspectorOpen, onCloseInspector }) => {
  const {
    state,
    currentMonthData,
    selectedMonth,
    selectedCategoryId,
    setSelectedCategoryId,
    budgetFilter,
    setBudgetFilter,
    setAssigned,
    autoAssignUnderfunded,
    addCategoryGroup,
    renameCategoryGroup,
    toggleGroupCollapse,
    deleteCategoryGroup,
    moveCategoryGroupTo,
    addCategory,
    moveCategoryTo,
    setActiveView,
  } = useBudget();

  // Drag-and-drop state for groups and categories
  const [draggedGroupId, setDraggedGroupId] = useState<string | null>(null);
  const [dragOverGroup, setDragOverGroup] = useState<{ id: string; pos: 'before' | 'after' } | null>(null);
  const [draggedCatId, setDraggedCatId] = useState<string | null>(null);
  const [dragOverCatId, setDragOverCatId] = useState<string | null>(null);
  const [dragOverGroupDropId, setDragOverGroupDropId] = useState<string | null>(null);

  // Inline Assigned cell editor
  const [editingAssignedCatId, setEditingAssignedCatId] = useState<string | null>(null);
  const [assignedDraft, setAssignedDraft] = useState<string>('');

  // Add Category / Group inline states
  const [addingGroup, setAddingGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [addingCatGroupId, setAddingCatGroupId] = useState<string | null>(null);
  const [newCatName, setNewCatName] = useState('');
  const [renamingGroupId, setRenamingGroupId] = useState<string | null>(null);
  const [renameGroupDraft, setRenameGroupDraft] = useState('');
  const [highlightedGroupId, setHighlightedGroupId] = useState<string | null>(null);

  // Move Money & Payday Ritual modal state
  const [moveMoneyState, setMoveMoneyState] = useState<{
    fromId: string;
    toId?: string;
    amountCents?: number;
  } | null>(null);
  const [paydayOpen, setPaydayOpen] = useState(false);

  const scheduledBillByCatId = useMemo(() => {
    const map = new Map<string, ScheduledTransaction>();
    for (const sc of state.scheduledTransactions ?? []) {
      if (sc.paused || sc.amount >= 0 || !sc.categoryId) continue;
      const existing = map.get(sc.categoryId);
      if (!existing || sc.nextDate < existing.nextDate) {
        map.set(sc.categoryId, sc);
      }
    }
    return map;
  }, [state.scheduledTransactions]);

  const rta = currentMonthData.readyToAssign;
  let rtaStatus: 'positive' | 'zero' | 'negative' = 'positive';
  if (rta < 0) rtaStatus = 'negative';
  else if (rta === 0) rtaStatus = 'zero';

  const rtaPresentation: Record<'positive' | 'zero' | 'negative', { color: string; label: string }> = {
    negative: { color: 'text-[var(--danger)]', label: 'planned more than cash on hand' },
    zero: { color: 'text-[var(--text-primary)]', label: 'every dollar planned' },
    positive: { color: 'text-[var(--positive)]', label: 'cash to plan' },
  };

  const startEditingAssigned = (cat: Category, currentCents: number) => {
    setEditingAssignedCatId(cat.id);
    setAssignedDraft(currentCents === 0 ? '' : formatCentsPlain(currentCents));
  };

  const commitAssigned = (catId: string, currentCents: number) => {
    const parsed = evaluateCurrencyExpression(assignedDraft, currentCents);
    if (parsed !== null) {
      setAssigned(selectedMonth, catId, parsed);
    }
    setEditingAssignedCatId(null);
  };

  const sortedGroups = [...state.categoryGroups].sort(
    (a, b) => (a.isIncomeGroup ? -1 : 0) - (b.isIncomeGroup ? -1 : 0) || a.sortOrder - b.sortOrder,
  );

  const getCurrentMonthSchedShortfall = (catId: string, available: number): number => {
    const sched = scheduledBillByCatId.get(catId);
    if (!sched || sched.nextDate.slice(0, 7) > selectedMonth) return 0;
    return Math.max(0, Math.abs(sched.amount) - Math.max(0, available));
  };

  const filterCategory = (cat: Category, group?: CategoryGroup): boolean => {
    if (budgetFilter === 'all') return true;
    if (group?.isIncomeGroup) return false;
    const comp = currentMonthData.categories[cat.id];
    if (!comp) return true;
    const schedShortfall = getCurrentMonthSchedShortfall(cat.id, comp.available);
    if (budgetFilter === 'underfunded') return comp.targetUnderfunded > 0 || schedShortfall > 0;
    if (budgetFilter === 'overspent') return comp.overspendingType !== 'none' || comp.available < 0;
    if (budgetFilter === 'available') {
      return comp.available > 0 && comp.targetUnderfunded === 0 && schedShortfall === 0;
    }
    return true;
  };

  const handleJumpToGroup = (groupId: string) => {
    setHighlightedGroupId(groupId);
    const el = document.getElementById(`budget-group-${groupId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    setTimeout(() => setHighlightedGroupId((curr) => (curr === groupId ? null : curr)), 1800);
  };

  const filterTabs: { id: BudgetFilter; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'underfunded', label: 'Needs Cash' },
    { id: 'overspent', label: 'Overdrawn' },
    { id: 'available', label: 'Funded' },
  ];

  const todayISO = getTodayISO();
  const primaryChecking = getPrimaryCheckingAccount(state.accounts);
  const schedules = state.scheduledTransactions ?? [];
  const pendingDue = getPendingDueSchedules(schedules, todayISO);
  const cashFlow14 = primaryChecking
    ? computeAccountCashFlow(state, primaryChecking.id, todayISO, 14, currentMonthData)
    : null;

  const cashFlowStrip = (() => {
    if (cashFlow14?.firstOverdraftDate) {
      return {
        tone: 'bg-[var(--danger-bg)] text-[var(--danger)] border border-[var(--danger)]/20',
        text: `Overdraft risk on ${formatShortDate(cashFlow14.firstOverdraftDate)} · Projected low ${formatCents(cashFlow14.lowestBalance)}`,
        cta: 'Review Cash Flow',
      };
    }
    if (pendingDue.length > 0) {
      return {
        tone: 'bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent)]/20',
        text: `${pendingDue.length} scheduled ${pendingDue.length === 1 ? 'item' : 'items'} waiting to confirm`,
        cta: 'Review Cash Flow',
      };
    }
    if (cashFlow14 && cashFlow14.totalBillsBeforePaycheck > 0) {
      const untilLabel = cashFlow14.nextPaycheck
        ? `before ${formatShortDate(cashFlow14.nextPaycheck.date)}`
        : `by ${formatShortDate(addDaysISO(todayISO, 14))}`;
      const fundedStatus = cashFlow14.unfundedBillsBeforePaycheck > 0
        ? `${formatCents(cashFlow14.unfundedBillsBeforePaycheck)} still to plan`
        : 'All funded ✓';
      return {
        tone: 'bg-[var(--surface)] text-[var(--text-secondary)] border border-[var(--border)] hover:border-[var(--border-strong)]',
        text: `${formatCents(cashFlow14.totalBillsBeforePaycheck)} in bills due ${untilLabel} · ${fundedStatus}`,
        cta: 'Cash Flow',
      };
    }
    if (schedules.length === 0 && primaryChecking) {
      return {
        tone: 'bg-[var(--surface)] text-[var(--text-tertiary)] border border-[var(--border)] hover:border-[var(--border-strong)]',
        text: 'Add recurring bills & paydays to turn on Overdraft Radar',
        cta: 'Set Up',
      };
    }
    return null;
  })();

  const totalOverspent = currentMonthData.totalOverspentCash + currentMonthData.totalOverspentCredit;

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden bg-[var(--canvas)]">
      {/* Main Scrollable Two-Column Card Workspace */}
      <div className="flex-1 overflow-y-auto px-3.5 sm:px-4 lg:px-8 pt-4 sm:pt-6 pb-24 lg:pb-10">
        <div className="max-w-[1160px] mx-auto flex flex-col xl:flex-row items-start gap-6">
          {/* Left Main Column: Apple Wallet Hero Banner + Stacked Category Group Cards */}
          <div className="flex-1 w-full min-w-0 space-y-5">
            {/* Hero "Ready to Assign" Banner */}
            <div className="relative rounded-[22px] apple-card px-6 py-5 sm:py-6 flex flex-col sm:flex-row items-center justify-between gap-4">
              {(() => {
                const formatted = formatCents(Math.abs(rta));
                const [wholePart, centsPart = '00'] = formatted.replace(/^\$/, '').split('.');
                return (
                  <div className="flex flex-col items-center sm:items-start text-center sm:text-left">
                    <div className="flex items-baseline gap-3.5 flex-wrap justify-center sm:justify-start">
                      <span
                        className={`font-hero-num inline-flex items-baseline leading-none select-none ${rtaPresentation[rtaStatus].color}`}
                      >
                        <span className="text-[22px] sm:text-[24px] font-medium opacity-60 self-start mt-1 mr-0.5">
                          {rtaStatus === 'negative' ? '−$' : '$'}
                        </span>
                        <span className="text-[42px] sm:text-[48px] font-semibold tracking-[-0.04em]">
                          {wholePart}
                        </span>
                        <span className="text-[23px] sm:text-[26px] font-medium opacity-50 tracking-[-0.02em]">
                          .
                          {centsPart}
                        </span>
                      </span>
                      <span className="font-display text-[15px] font-medium text-[var(--text-secondary)] tracking-[-0.01em]">
                        {rtaPresentation[rtaStatus].label}
                      </span>
                    </div>
                    {currentMonthData.futureOverassigned > 0 && (
                      <div className="mt-2 inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[var(--warning)]">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          You planned
                          {' '}
                          {formatCents(currentMonthData.futureOverassigned)}
                          {' '}
                          more in future months than cash on hand.
                        </span>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Contextual Quick Action Pill */}
              {(totalOverspent > 0 || rta > 0) && (
                <div className="relative flex items-center gap-2 flex-wrap shrink-0">
                  {totalOverspent > 0 && (
                    <button
                      type="button"
                      onClick={() => setBudgetFilter('overspent')}
                      className="flex items-center gap-1.5 px-4 py-2 rounded-full text-[13px] font-semibold bg-[var(--danger-bg)] text-[var(--danger)] hover:opacity-85 active:scale-[0.98] apple-transition"
                    >
                      <AlertCircle className="w-3.5 h-3.5" />
                      <span>
                        Cover
                        {' '}
                        {formatCents(totalOverspent)}
                      </span>
                    </button>
                  )}
                  {rta > 0 && (
                    <button
                      type="button"
                      onClick={() => setPaydayOpen(true)}
                      className="flex items-center gap-1.5 px-4 py-2 rounded-full text-[13px] font-semibold text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] active:scale-[0.98] apple-transition"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Plan This Cash</span>
                    </button>
                  )}
                  {rta > 0 && currentMonthData.totalUnderfunded > 0 && (
                    <button
                      type="button"
                      onClick={() => autoAssignUnderfunded(selectedMonth)}
                      className="apple-glass-btn flex items-center gap-1.5 px-3.5 py-2 rounded-full text-[12.5px] font-medium apple-transition"
                    >
                      <span>
                        Quick-Fund
                        {' '}
                        {formatCents(currentMonthData.totalUnderfunded)}
                      </span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Slim 14-Day Cash Flow Strip */}
            {cashFlowStrip && (
              <button
                type="button"
                onClick={() => setActiveView('cash')}
                className={`w-full flex items-center justify-between gap-3 px-4 py-2.5 rounded-[14px] text-[13px] apple-transition ${cashFlowStrip.tone}`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <CalendarClock className="w-4 h-4 shrink-0" />
                  <span className="truncate font-medium">{cashFlowStrip.text}</span>
                </span>
                <span className="inline-flex items-center gap-1 font-semibold shrink-0">
                  <span>{cashFlowStrip.cta}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </button>
            )}

            {/* Household Pulse visible directly on < xl screens (desktop xl shows it in BudgetInspector) */}
            <div className="xl:hidden">
              <HouseholdPulseCard />
            </div>

            {/* Apple Segmented Filter Bar + Add Group */}
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div
                className="max-w-full overflow-x-auto inline-flex items-center py-[5px] px-[4px] rounded-[12px] bg-[var(--control-bg)]"
                role="tablist"
              >
                {filterTabs.map((tab) => {
                  const active = budgetFilter === tab.id;
                  return (
                    <button
                      type="button"
                      key={tab.id}
                      onClick={() => setBudgetFilter(tab.id)}
                      className={`px-3 sm:px-3.5 py-2 sm:py-1.5 rounded-[8.5px] text-[13px] font-medium whitespace-nowrap shrink-0 apple-transition ${
                        active
                          ? 'apple-pill-active text-[var(--text-primary)]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {addingGroup ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (newGroupName.trim()) {
                      addCategoryGroup(newGroupName);
                      setNewGroupName('');
                      setAddingGroup(false);
                    }
                  }}
                  className="flex items-center gap-1.5"
                >
                  <input
                    type="text"
                    autoFocus
                    placeholder="Group name..."
                    value={newGroupName}
                    onChange={(e) => setNewGroupName(e.target.value)}
                    onKeyDown={(e) => e.key === 'Escape' && setAddingGroup(false)}
                    className="px-3 py-1.5 rounded-full bg-[var(--surface)] border border-[var(--accent)] text-[12.5px] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25 w-44"
                  />
                  <button
                    type="submit"
                    className="p-1.5 rounded-full bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)] apple-transition"
                    aria-label="Save group"
                  >
                    <Check className="w-4 h-4" />
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => setAddingGroup(true)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12.5px] font-medium text-[var(--accent)] hover:bg-[var(--accent-soft)] apple-transition"
                >
                  <FolderPlus className="w-3.5 h-3.5" />
                  <span>Add Group</span>
                </button>
              )}
            </div>

            {/* Stacked Category Group Cards */}
            <div className="space-y-4">
              {sortedGroups.map((group) => {
                const allGroupCats = state.categories
                  .filter((c) => c.groupId === group.id)
                  .sort((a, b) => a.sortOrder - b.sortOrder);

                const visibleCats = allGroupCats.filter((c) => filterCategory(c, group));
                if (budgetFilter !== 'all' && visibleCats.length === 0) return null;

                if (group.isIncomeGroup) {
                  return (
                    <IncomeCard
                      key={group.id}
                      group={group}
                      categories={visibleCats}
                      isHighlighted={highlightedGroupId === group.id}
                    />
                  );
                }

                const groupAssigned = allGroupCats.reduce(
                  (s, c) => s + (currentMonthData.categories[c.id]?.assigned ?? 0),
                  0,
                );
                const groupActivity = allGroupCats.reduce(
                  (s, c) => s + (currentMonthData.categories[c.id]?.activity ?? 0),
                  0,
                );
                const groupAvailable = allGroupCats.reduce(
                  (s, c) => s + (currentMonthData.categories[c.id]?.available ?? 0),
                  0,
                );

                const isPinnedIncome = !!group.isIncomeGroup;
                const isHighlighted = highlightedGroupId === group.id;
                const isGroupDragging = draggedGroupId === group.id;
                const isGroupDropBefore = !isPinnedIncome
                  && dragOverGroup?.id === group.id
                  && dragOverGroup.pos === 'before'
                  && draggedGroupId !== group.id;
                const isGroupDropAfter = dragOverGroup?.id === group.id
                  && dragOverGroup.pos === 'after'
                  && draggedGroupId !== group.id;
                const isCatGroupDropTarget = dragOverGroupDropId === group.id;

                return (
                  <div key={group.id} className="relative">
                    {isGroupDropBefore && (
                      <div className="h-[3px] rounded-full bg-[var(--accent)] mb-2 mx-2 apple-transition" />
                    )}
                    <section
                      id={`budget-group-${group.id}`}
                      draggable={!isPinnedIncome && renamingGroupId !== group.id}
                      onDragStart={(e) => {
                        if (isPinnedIncome || draggedCatId) return;
                        setDraggedGroupId(group.id);
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', `group:${group.id}`);
                      }}
                      onDragEnd={() => {
                        setDraggedGroupId(null);
                        setDragOverGroup(null);
                        setDraggedCatId(null);
                        setDragOverCatId(null);
                        setDragOverGroupDropId(null);
                      }}
                      onDragOver={(e) => {
                        if (draggedGroupId && draggedGroupId !== group.id) {
                          e.preventDefault();
                          e.dataTransfer.dropEffect = 'move';
                          if (isPinnedIncome) {
                            setDragOverGroup({ id: group.id, pos: 'after' });
                          } else {
                            const rect = e.currentTarget.getBoundingClientRect();
                            const pos: 'before' | 'after' = e.clientY > rect.top + rect.height / 2 ? 'after' : 'before';
                            setDragOverGroup({ id: group.id, pos });
                          }
                        } else if (draggedCatId && !group.isCreditCardGroup && !isPinnedIncome) {
                          const draggedCat = state.categories.find((c) => c.id === draggedCatId);
                          const srcGrp = draggedCat
                            ? state.categoryGroups.find((g) => g.id === draggedCat.groupId)
                            : null;
                          if (draggedCat && !draggedCat.isCreditCardPayment && !srcGrp?.isIncomeGroup) {
                            e.preventDefault();
                            e.dataTransfer.dropEffect = 'move';
                            setDragOverGroupDropId(group.id);
                          }
                        }
                      }}
                      onDragLeave={(e) => {
                        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                          if (dragOverGroup?.id === group.id) setDragOverGroup(null);
                          if (dragOverGroupDropId === group.id) setDragOverGroupDropId(null);
                        }
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (draggedGroupId && draggedGroupId !== group.id) {
                          if (isPinnedIncome) {
                            moveCategoryGroupTo(draggedGroupId, group.id, 'after');
                          } else {
                            const rect = e.currentTarget.getBoundingClientRect();
                            const pos: 'before' | 'after' = e.clientY > rect.top + rect.height / 2 ? 'after' : 'before';
                            moveCategoryGroupTo(draggedGroupId, group.id, pos);
                          }
                        } else if (draggedCatId && !dragOverCatId && !group.isCreditCardGroup && !isPinnedIncome) {
                          moveCategoryTo(draggedCatId, group.id);
                        }
                        setDraggedGroupId(null);
                        setDragOverGroup(null);
                        setDraggedCatId(null);
                        setDragOverCatId(null);
                        setDragOverGroupDropId(null);
                      }}
                      className={`rounded-[20px] apple-card overflow-hidden apple-transition ${
                        isGroupDragging ? 'opacity-50 scale-[0.99]' : ''
                      } ${
                        isHighlighted || isCatGroupDropTarget
                          ? 'ring-2 ring-[var(--accent)] border-[var(--accent)]'
                          : ''
                      }`}
                    >
                      {/* Card Header Row */}
                      <div className="group/grp grid grid-cols-[1fr_76px_80px] sm:grid-cols-[1fr_124px_112px_124px] items-center px-3.5 sm:px-5 py-3.5 border-b border-[var(--border-subtle)]">
                        <div className="flex items-center gap-2 min-w-0 pr-2">
                          {isPinnedIncome ? (
                            <span
                              className="text-[var(--text-tertiary)]/60 -ml-1 p-0.5 shrink-0"
                              title="Income is pinned to the top"
                            >
                              <Lock className="w-3.5 h-3.5" />
                            </span>
                          ) : (
                            <span
                              className="opacity-0 group-hover/grp:opacity-100 cursor-grab active:cursor-grabbing text-[var(--text-tertiary)] hover:text-[var(--text-secondary)] -ml-1 p-0.5 rounded apple-transition shrink-0"
                              title="Drag to reorder group"
                            >
                              <GripVertical className="w-3.5 h-3.5" />
                            </span>
                          )}
                          {renamingGroupId === group.id ? (
                            <form
                              onSubmit={(e) => {
                                e.preventDefault();
                                renameCategoryGroup(group.id, renameGroupDraft);
                                setRenamingGroupId(null);
                              }}
                            >
                              <input
                                type="text"
                                autoFocus
                                value={renameGroupDraft}
                                onChange={(e) => setRenameGroupDraft(e.target.value)}
                                onBlur={() => {
                                  renameCategoryGroup(group.id, renameGroupDraft);
                                  setRenamingGroupId(null);
                                }}
                                className="px-2.5 py-0.5 rounded-lg bg-[var(--surface-nested)] border border-[var(--accent)] font-display font-semibold text-[15px] text-[var(--text-primary)] focus:outline-none"
                              />
                            </form>
                          ) : (
                            <button
                              type="button"
                              onClick={() => toggleGroupCollapse(group.id)}
                              onDoubleClick={(e) => {
                                e.stopPropagation();
                                if (!group.isCreditCardGroup) {
                                  setRenamingGroupId(group.id);
                                  setRenameGroupDraft(group.name);
                                }
                              }}
                              className="flex items-center gap-1.5 font-display font-semibold text-[15.5px] text-[var(--text-primary)] hover:text-[var(--accent)] truncate apple-transition"
                            >
                              <span className="truncate">{group.name}</span>
                              {group.collapsed ? (
                                <ChevronDown className="w-4 h-4 text-[var(--text-tertiary)] shrink-0" />
                              ) : (
                                <ChevronUp className="w-4 h-4 text-[var(--text-tertiary)] shrink-0" />
                              )}
                            </button>
                          )}

                          {!group.isCreditCardGroup && !isPinnedIncome && (
                          <button
                            type="button"
                            onClick={async () => {
                              const confirmed = await confirmAction({
                                title: `Delete "${group.name}"?`,
                                description: `This will remove the group and its ${allGroupCats.length} categories.`,
                                confirmLabel: 'Delete Group',
                                destructive: true,
                              });
                              if (confirmed) {
                                deleteCategoryGroup(group.id);
                              }
                            }}
                            className="opacity-60 lg:opacity-0 lg:group-hover/grp:opacity-100 focus:opacity-100 p-1.5 lg:p-1 rounded-full hover:bg-[var(--danger-bg)] text-[var(--text-tertiary)] hover:text-[var(--danger)] apple-transition"
                            title="Delete group"
                            aria-label={`Delete ${group.name} group`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                          )}
                        </div>

                        <div className="text-right text-[13px] font-medium text-[var(--text-tertiary)]">
                          Planned
                        </div>
                        <div className="hidden sm:block text-right text-[13px] font-medium text-[var(--text-tertiary)]">
                          {isPinnedIncome ? 'Received' : 'Spent'}
                        </div>
                        <div className="text-right text-[13px] font-medium text-[var(--text-tertiary)]">
                          Left
                        </div>
                      </div>

                      {/* Category Rows */}
                      {!group.collapsed && (
                      <div className="divide-y divide-[var(--border-subtle)]">
                        {visibleCats.map((cat) => {
                          const comp = currentMonthData.categories[cat.id];
                          if (!comp) return null;
                          const isSelected = selectedCategoryId === cat.id;
                          const isEditingAssigned = editingAssignedCatId === cat.id;
                          const isCatDragging = draggedCatId === cat.id;
                          const isCatDropTarget = dragOverCatId === cat.id && draggedCatId !== cat.id;
                          const tier = inferCategoryTier(cat, group);
                          const linkedSched = scheduledBillByCatId.get(cat.id);
                          const schedInViewedMonth = Boolean(
                            linkedSched && linkedSched.nextDate.slice(0, 7) <= selectedMonth,
                          );
                          const schedAmount = linkedSched ? Math.abs(linkedSched.amount) : 0;
                          const schedShortfall = schedInViewedMonth
                            ? Math.max(0, schedAmount - Math.max(0, comp.available))
                            : 0;
                          const ccHealth = cat.isCreditCardPayment
                            ? computeCreditCardHealth(comp.creditCardBalance ?? 0, comp.available)
                            : null;
                          const flexPacing = tier === 'flex' && !cat.isCreditCardPayment
                            ? computeFlexPacing(
                              comp.carryover,
                              comp.assigned,
                              comp.activity,
                              selectedMonth,
                              todayISO,
                            )
                            : null;

                          let dueLabel: string | null = null;
                          if (linkedSched && schedInViewedMonth) {
                            dueLabel = `Due ${formatMonthDay(linkedSched.nextDate)}`;
                          } else if (linkedSched) {
                            dueLabel = `Next ${formatMonthDay(linkedSched.nextDate)}`;
                          } else if (tier === 'bill' && cat.dueDay !== undefined) {
                            dueLabel = `Due ${formatOrdinalDay(cat.dueDay)}`;
                          }

                          const billIsFunded = !cat.isCreditCardPayment
                            && tier === 'bill'
                            && comp.overspendingType === 'none'
                            && (schedInViewedMonth
                              ? schedShortfall === 0
                              : Boolean(cat.target) && comp.targetUnderfunded === 0);

                          const neededCents = Math.max(comp.targetUnderfunded, schedShortfall);

                          let flexPaceColor = 'text-[var(--text-tertiary)]';
                          if (flexPacing?.paceStatus === 'over') {
                            flexPaceColor = 'text-[var(--danger)]';
                          } else if (flexPacing?.paceStatus === 'fast') {
                            flexPaceColor = 'text-[var(--warning)]';
                          }

                          let availPillClass = 'text-[var(--text-tertiary)]';
                          if (comp.overspendingType === 'cash') {
                            availPillClass = 'text-[var(--danger)] bg-[var(--danger-bg)]';
                          } else if (comp.overspendingType === 'credit') {
                            availPillClass = 'text-[var(--warning)] bg-[var(--warning-bg)]';
                          } else if (comp.available > 0) {
                            availPillClass = 'text-[var(--positive)] bg-[var(--positive-bg)]';
                          }

                          return (
                            <div
                              key={cat.id}
                              role="button"
                              tabIndex={0}
                              draggable={!isEditingAssigned}
                              onDragStart={(e) => {
                                e.stopPropagation();
                                setDraggedCatId(cat.id);
                                e.dataTransfer.effectAllowed = 'move';
                                e.dataTransfer.setData('text/plain', `cat:${cat.id}`);
                              }}
                              onDragEnd={(e) => {
                                e.stopPropagation();
                                setDraggedCatId(null);
                                setDragOverCatId(null);
                                setDragOverGroupDropId(null);
                              }}
                              onDragOver={(e) => {
                                if (!draggedCatId || draggedCatId === cat.id) return;
                                const draggedCat = state.categories.find((c) => c.id === draggedCatId);
                                if (!draggedCat) return;
                                if (!!draggedCat.isCreditCardPayment !== !!cat.isCreditCardPayment) return;
                                e.preventDefault();
                                e.stopPropagation();
                                e.dataTransfer.dropEffect = 'move';
                                setDragOverCatId(cat.id);
                                setDragOverGroupDropId(null);
                              }}
                              onDragLeave={() => {
                                if (dragOverCatId === cat.id) setDragOverCatId(null);
                              }}
                              onDrop={(e) => {
                                if (!draggedCatId || draggedCatId === cat.id) return;
                                e.preventDefault();
                                e.stopPropagation();
                                moveCategoryTo(draggedCatId, group.id, cat.id);
                                setDraggedCatId(null);
                                setDragOverCatId(null);
                                setDragOverGroupDropId(null);
                              }}
                              onClick={() => setSelectedCategoryId(cat.id)}
                              onKeyDown={(e) => {
                                if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                                  e.preventDefault();
                                  setSelectedCategoryId(cat.id);
                                }
                              }}
                              className={`group/row grid grid-cols-[1fr_76px_80px] sm:grid-cols-[1fr_124px_112px_124px] items-center px-3.5 sm:px-5 py-3.5 cursor-pointer apple-transition ${
                                isCatDragging ? 'opacity-40' : ''
                              } ${
                                isCatDropTarget
                                  ? 'border-t-2 border-t-[var(--accent)] bg-[var(--row-selected)]/60'
                                  : ''
                              } ${
                                isSelected ? 'bg-[var(--row-selected)]' : 'hover:bg-[var(--row-hover)]'
                              }`}
                            >
                              {/* Category Label + Studio Outlined Icon + Target Bar */}
                              <div className="min-w-0 pr-2 sm:pr-3">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span
                                    className="cursor-grab active:cursor-grabbing text-[var(--text-tertiary)]/0 group-hover/row:text-[var(--text-tertiary)]/70 hover:!text-[var(--text-secondary)] -ml-1 p-0.5 rounded apple-transition shrink-0 hidden sm:inline-flex"
                                    title="Drag to reorder or move to another group"
                                  >
                                    <GripVertical className="w-3.5 h-3.5" />
                                  </span>
                                  {cat.isCreditCardPayment ? (
                                    <CreditCard className="w-[17px] h-[17px] stroke-[1.75] text-[#A970FF] shrink-0" />
                                  ) : (
                                    (() => {
                                      const v = getCategoryVisual(cat.name, group.name);
                                      return (
                                        <span className="shrink-0 flex items-center" style={{ color: v.color }}>
                                          {v.icon}
                                        </span>
                                      );
                                    })()
                                  )}
                                  <span className="text-[14px] font-medium text-[var(--text-primary)] truncate">
                                    {cat.name}
                                  </span>
                                  {dueLabel && (
                                    <span className="hidden md:inline px-2 py-0.5 rounded-full text-[11px] font-medium bg-[var(--surface-nested)] text-[var(--text-tertiary)] shrink-0">
                                      {dueLabel}
                                    </span>
                                  )}
                                  {billIsFunded && (
                                    <span className="hidden md:inline text-[12px] font-medium text-[var(--positive)] shrink-0">
                                      Funded ✓
                                    </span>
                                  )}
                                  {!cat.isCreditCardPayment && neededCents > 0 && (
                                    <span className="hidden md:inline text-[12.5px] font-medium text-[var(--warning)] shrink-0">
                                      {formatCents(neededCents)}
                                      {' '}
                                      needed
                                    </span>
                                  )}
                                  {ccHealth && ccHealth.status === 'cash_backed' && (
                                    <span className="hidden md:inline text-[11.5px] font-medium text-[var(--positive)] shrink-0">
                                      Cash-backed ✓
                                    </span>
                                  )}
                                  {ccHealth && ccHealth.status === 'carrying_debt' && (
                                    <span className="hidden md:inline text-[11.5px] font-medium text-[var(--warning)] shrink-0">
                                      {formatCents(ccHealth.uncoveredDebt)}
                                      {' '}
                                      uncovered
                                    </span>
                                  )}
                                  {flexPacing && (flexPacing.paceStatus === 'over' || flexPacing.dailySafeRate > 0) && (
                                    <span
                                      className={`hidden md:inline text-[11.5px] font-mono-num shrink-0 ${flexPaceColor}`}
                                    >
                                      {flexPacing.paceStatus === 'over'
                                        ? 'Over plan'
                                        : `${formatCents(flexPacing.dailySafeRate)}/day left`}
                                    </span>
                                  )}
                                </div>
                              </div>

                              {/* Editable Assigned Amount in Apple System Blue */}
                              <div className="text-right">
                                {isEditingAssigned ? (
                                  <input
                                    type="text"
                                    autoFocus
                                    value={assignedDraft}
                                    onClick={(e) => e.stopPropagation()}
                                    onChange={(e) => setAssignedDraft(e.target.value)}
                                    onBlur={() => commitAssigned(cat.id, comp.assigned)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') commitAssigned(cat.id, comp.assigned);
                                      else if (e.key === 'Escape') setEditingAssignedCatId(null);
                                    }}
                                    placeholder="0.00"
                                    className="w-full max-w-[110px] ml-auto px-2.5 py-1 text-right rounded-lg bg-[var(--surface-nested)] border border-[var(--accent)] font-mono-num text-[13.5px] font-medium text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25"
                                  />
                                ) : (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSelectedCategoryId(cat.id);
                                      startEditingAssigned(cat, comp.assigned);
                                    }}
                                    className="px-2 py-1 -mr-2 rounded-lg font-mono-num text-[13.5px] sm:text-[14px] font-medium text-[var(--accent)] hover:bg-[var(--accent-soft)] apple-transition"
                                    title="Click to edit (supports +50, -20, 400/2)"
                                  >
                                    {formatCents(comp.assigned)}
                                  </button>
                                )}
                              </div>

                              {/* Activity (hidden on narrow mobile) */}
                              <div className="hidden sm:block text-right font-mono-num text-[13.5px] text-[var(--text-secondary)]">
                                {formatCents(comp.activity)}
                              </div>

                              {/* Available Pill (Click to Move Money) */}
                              <div className="text-right">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSelectedCategoryId(cat.id);
                                    if (comp.available < 0) {
                                      setMoveMoneyState({
                                        fromId: 'rta',
                                        toId: cat.id,
                                        amountCents: Math.abs(comp.available),
                                      });
                                    } else {
                                      setMoveMoneyState({ fromId: cat.id });
                                    }
                                  }}
                                  className={`inline-flex items-center justify-end gap-1 px-2 sm:px-2.5 py-0.5 rounded-full font-mono-num text-[13px] sm:text-[13.5px] font-semibold apple-transition hover:opacity-85 ${availPillClass}`}
                                  title="Click to move money"
                                >
                                  {comp.overspendingType === 'cash' && (
                                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                                  )}
                                  {comp.overspendingType === 'credit' && (
                                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                                  )}
                                  <span>{formatCents(comp.available)}</span>
                                </button>
                              </div>
                            </div>
                          );
                        })}

                        {/* Inline Add Category Form */}
                        {addingCatGroupId === group.id && (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              if (newCatName.trim()) {
                                addCategory(group.id, newCatName);
                                setNewCatName('');
                                setAddingCatGroupId(null);
                              }
                            }}
                            className="flex items-center gap-2 px-4 sm:px-5 py-3 bg-[var(--surface-nested)]/60"
                          >
                            <input
                              type="text"
                              autoFocus
                              placeholder="New category name..."
                              value={newCatName}
                              onChange={(e) => setNewCatName(e.target.value)}
                              onKeyDown={(e) => e.key === 'Escape' && setAddingCatGroupId(null)}
                              className="flex-1 max-w-xs px-3 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--accent)] text-[13px] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25"
                            />
                            <button
                              type="submit"
                              className="px-3.5 py-1.5 rounded-full bg-[var(--accent)] text-white text-[13px] font-semibold hover:bg-[var(--accent-hover)] apple-transition"
                            >
                              Add
                            </button>
                            <button
                              type="button"
                              onClick={() => setAddingCatGroupId(null)}
                              className="px-2.5 py-1.5 rounded-full text-[13px] font-medium text-[var(--text-secondary)] hover:bg-[var(--control-bg)] apple-transition"
                            >
                              Cancel
                            </button>
                          </form>
                        )}
                      </div>
                      )}

                      {/* Card Footer: "+ Add Category" + Subtotals */}
                      <div className="grid grid-cols-[1fr_76px_80px] sm:grid-cols-[1fr_124px_112px_124px] items-center px-3.5 sm:px-5 py-3 border-t border-[var(--border-subtle)] bg-[var(--surface-nested)]/45">
                        <div className="min-w-0 pr-2">
                          {!group.isCreditCardGroup ? (
                            <button
                              type="button"
                              onClick={() => {
                                setAddingCatGroupId(group.id);
                                setNewCatName('');
                              }}
                              className="inline-flex items-center gap-1 text-[13px] font-semibold text-[var(--accent)] hover:opacity-80 apple-transition"
                            >
                              <Plus className="w-3.5 h-3.5 stroke-[2.4]" />
                              <span>Add Category</span>
                            </button>
                          ) : (
                            <span className="block truncate text-[13px] text-[var(--text-tertiary)]">
                              <span className="sm:hidden">Auto-tracked</span>
                              <span className="hidden sm:inline">Auto-tracked from funded spending</span>
                            </span>
                          )}
                        </div>
                        <div className="text-right font-mono-num text-[13.5px] font-semibold text-[var(--text-primary)]">
                          {formatCents(groupAssigned)}
                        </div>
                        <div className="hidden sm:block text-right font-mono-num text-[13.5px] font-medium text-[var(--text-secondary)]">
                          {formatCents(groupActivity)}
                        </div>
                        <div className="text-right font-mono-num text-[13.5px] font-semibold text-[var(--text-primary)]">
                          {formatCents(groupAvailable)}
                        </div>
                      </div>
                    </section>
                    {isGroupDropAfter && (
                    <div className="h-[3px] rounded-full bg-[var(--accent)] mt-2 mx-2 apple-transition" />
                    )}
                  </div>
                );
              })}

              {/* Dedicated Bottom Drop Zone so dragging any group to the very end is effortless */}
              {draggedGroupId && sortedGroups.length > 0 && (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    const lastId = sortedGroups[sortedGroups.length - 1].id;
                    if (lastId !== draggedGroupId) {
                      setDragOverGroup({ id: lastId, pos: 'after' });
                    }
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const lastId = sortedGroups[sortedGroups.length - 1].id;
                    if (draggedGroupId && lastId !== draggedGroupId) {
                      moveCategoryGroupTo(draggedGroupId, lastId, 'after');
                    }
                    setDraggedGroupId(null);
                    setDragOverGroup(null);
                  }}
                  className="h-14 rounded-[16px] border-2 border-dashed border-[var(--accent)]/45 bg-[var(--accent-soft)]/40 flex items-center justify-center text-[13px] font-medium text-[var(--accent)] apple-transition"
                >
                  Drop here to move to bottom
                </div>
              )}

              {/* Empty Filter State */}
              {budgetFilter !== 'all'
                && sortedGroups.every(
                  (g) => state.categories.filter((c) => c.groupId === g.id && filterCategory(c, g))
                    .length === 0,
                ) && (
                  <div className="rounded-[20px] apple-card py-14 px-4 text-center">
                    <CheckCircle2 className="w-8 h-8 text-[var(--positive)] mx-auto mb-2 opacity-90" />
                    <p className="text-[14.5px] font-semibold text-[var(--text-primary)]">
                      No categories match &ldquo;
                      {filterTabs.find((t) => t.id === budgetFilter)?.label}
                      &rdquo;
                    </p>
                    <button
                      type="button"
                      onClick={() => setBudgetFilter('all')}
                      className="mt-2.5 px-3.5 py-1 rounded-full text-[12.5px] font-semibold text-[var(--accent)] bg-[var(--accent-soft)] hover:opacity-85 apple-transition"
                    >
                      Show all categories
                    </button>
                  </div>
              )}
            </div>
          </div>

          {/* Right Column: Monthly Summary + Categories Jump Card */}
          <div className="hidden xl:block sticky top-0">
            <BudgetInspector
              onOpenMoveMoney={(fromId, toId, amountCents) => setMoveMoneyState({ fromId, toId, amountCents })}
              onJumpToGroup={handleJumpToGroup}
              onOpenPaydayRitual={() => setPaydayOpen(true)}
              activeGroupId={highlightedGroupId}
            />
          </div>
        </div>
      </div>

      {/* Mobile / Narrow Viewport Inspector Drawer */}
      {inspectorOpen && (
        <div className="fixed inset-0 z-40 xl:hidden flex justify-end">
          <button
            type="button"
            aria-label="Close inspector"
            className="fixed inset-0 bg-black/35 dark:bg-black/60 backdrop-blur-sm cursor-default"
            onClick={onCloseInspector}
          />
          <div className="relative z-10 w-full max-w-[364px] h-full overflow-y-auto bg-[var(--canvas)] p-4 shadow-2xl">
            <BudgetInspector
              onOpenMoveMoney={(fromId, toId, amountCents) => setMoveMoneyState({ fromId, toId, amountCents })}
              onJumpToGroup={(id) => {
                onCloseInspector();
                handleJumpToGroup(id);
              }}
              onOpenPaydayRitual={() => {
                onCloseInspector();
                setPaydayOpen(true);
              }}
              activeGroupId={highlightedGroupId}
              onClose={onCloseInspector}
            />
          </div>
        </div>
      )}

      {/* Move Money Modal */}
      {moveMoneyState && (
        <MoveMoneyModal
          initialFromId={moveMoneyState.fromId}
          initialToId={moveMoneyState.toId}
          initialAmountCents={moveMoneyState.amountCents}
          onClose={() => setMoveMoneyState(null)}
        />
      )}

      {/* 30-Second Payday Ritual */}
      <PaydayRitualDialog open={paydayOpen} onClose={() => setPaydayOpen(false)} />
    </div>
  );
};
