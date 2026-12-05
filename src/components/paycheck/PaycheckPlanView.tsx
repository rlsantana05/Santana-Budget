import React, {
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { CalendarClock, ListChecks, RotateCcw } from 'lucide-react';
import { useBudget } from '../../store/BudgetContext';
import {
  buildPaycheckTimeline,
  getDaysInMonth,
  resetItemToDayOne,
  round2,
  switchItemSplitMode,
  toggleItemDate,
  updateItemCustomAmount,
  updateItemMonthlyTotal,
  type PlannedBudgetItem,
  type TimelineGroupMode,
} from '../../engine/paycheckPlanEngine';
import { generateId } from '../../utils/format';
import { PaycheckSummaryBar } from './PaycheckSummaryBar';
import { TimelineColumn } from './TimelineColumn';
import { ScheduleEditorPanel } from './ScheduleEditorPanel';
import { MonthlyBudgetSubView } from './MonthlyBudgetSubView';

type SubViewMode = 'plan' | 'budget';

export const PaycheckPlanView: React.FC = () => {
  const {
    selectedMonth,
    getPaycheckPlanMonth,
    updatePaycheckPlanMonth,
    resetPaycheckPlanMonth,
  } = useBudget();

  const [subView, setSubView] = useState<SubViewMode>('plan');
  const [groupMode, setGroupMode] = useState<TimelineGroupMode>('paycheck');
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const editorContainerRef = useRef<HTMLDivElement | null>(null);

  const planMonth = useMemo(
    () => getPaycheckPlanMonth(selectedMonth),
    [getPaycheckPlanMonth, selectedMonth],
  );

  useEffect(() => {
    if (planMonth.items.length === 0) {
      if (selectedItemId !== null) {
        setSelectedItemId(null);
      }
      return;
    }
    const stillExists = planMonth.items.some((item) => item.id === selectedItemId);
    if (!stillExists) {
      setSelectedItemId(planMonth.items[0].id);
    }
  }, [planMonth.items, selectedItemId]);

  const timeline = useMemo(
    () => buildPaycheckTimeline(planMonth.startingBuffer, planMonth.items),
    [planMonth.startingBuffer, planMonth.items],
  );

  const selectedItem = useMemo(
    () => planMonth.items.find((i) => i.id === selectedItemId) ?? planMonth.items[0] ?? null,
    [planMonth.items, selectedItemId],
  );

  const otherScheduledDays = useMemo(() => {
    const days = new Set<number>();
    const activeId = selectedItem?.id;
    for (const item of planMonth.items) {
      if (item.id === activeId) continue;
      for (const day of item.dates) {
        days.add(day);
      }
    }
    return days;
  }, [planMonth.items, selectedItem?.id]);

  const daysInMonth = getDaysInMonth(selectedMonth);

  const mutateItem = (
    itemId: string,
    transform: (item: PlannedBudgetItem) => PlannedBudgetItem,
  ) => {
    updatePaycheckPlanMonth(selectedMonth, (prev) => ({
      ...prev,
      items: prev.items.map((it) => (it.id === itemId ? transform(it) : it)),
    }));
  };

  const handleChangeStartingBuffer = (next: number) => {
    const sanitized = round2(Math.max(0, next));
    updatePaycheckPlanMonth(selectedMonth, (prev) => ({
      ...prev,
      startingBuffer: sanitized,
    }));
  };

  const handleSelectFromTimeline = (itemId: string) => {
    setSelectedItemId(itemId);
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      editorContainerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  };

  const handleDeleteItem = (itemId: string) => {
    updatePaycheckPlanMonth(selectedMonth, (prev) => ({
      ...prev,
      items: prev.items.filter((it) => it.id !== itemId),
    }));
  };

  const handleAddBudgetItem = (input: {
    name: string;
    kind: 'income' | 'expense';
    monthlyTotal: number;
  }) => {
    const newId = generateId('pp_item');
    const newItem: PlannedBudgetItem = {
      id: newId,
      name: input.name,
      kind: input.kind,
      monthlyTotal: round2(input.monthlyTotal),
      dates: [1],
      splitMode: 'even',
      customAmounts: {},
    };
    updatePaycheckPlanMonth(selectedMonth, (prev) => ({
      ...prev,
      items: [...prev.items, newItem],
    }));
    setSelectedItemId(newId);
    setSubView('plan');
  };

  const handleScheduleFromBudget = (itemId: string) => {
    setSelectedItemId(itemId);
    setSubView('plan');
  };

  return (
    <div className="flex-1 overflow-y-auto bg-[var(--canvas)] px-3.5 sm:px-4 lg:px-8 pt-4 sm:pt-6 pb-24 lg:pb-10">
      <div className="max-w-[1160px] mx-auto space-y-5">
        {/* Native Apple Segmented Switcher + Timeline Group Mode + Sync Pill */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Paycheck Planning views"
            className="inline-flex items-center py-[5px] px-[4px] rounded-[12px] bg-[var(--control-bg)]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={subView === 'plan'}
              onClick={() => setSubView('plan')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 sm:py-1.5 rounded-[8.5px] text-[13px] whitespace-nowrap apple-transition ${
                subView === 'plan'
                  ? 'apple-pill-active text-[var(--text-primary)] font-semibold'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] font-medium'
              }`}
            >
              <CalendarClock className="w-3.5 h-3.5" />
              <span>Paycheck Plan</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={subView === 'budget'}
              onClick={() => setSubView('budget')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 sm:py-1.5 rounded-[8.5px] text-[13px] whitespace-nowrap apple-transition ${
                subView === 'budget'
                  ? 'apple-pill-active text-[var(--text-primary)] font-semibold'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] font-medium'
              }`}
            >
              <ListChecks className="w-3.5 h-3.5" />
              <span>Monthly Budget</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {subView === 'plan' && (
              <div
                role="group"
                aria-label="Timeline grouping mode"
                className="inline-flex items-center py-[4px] px-[4px] rounded-[11px] bg-[var(--control-bg)]"
              >
                <button
                  type="button"
                  onClick={() => setGroupMode('paycheck')}
                  className={`px-3 py-1 rounded-[7.5px] text-[12.5px] whitespace-nowrap apple-transition ${
                    groupMode === 'paycheck'
                      ? 'apple-pill-active text-[var(--text-primary)] font-semibold'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] font-medium'
                  }`}
                >
                  By Paycheck
                </button>
                <button
                  type="button"
                  onClick={() => setGroupMode('week')}
                  className={`px-3 py-1 rounded-[7.5px] text-[12.5px] whitespace-nowrap apple-transition ${
                    groupMode === 'week'
                      ? 'apple-pill-active text-[var(--text-primary)] font-semibold'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] font-medium'
                  }`}
                >
                  By Week
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => resetPaycheckPlanMonth(selectedMonth)}
              aria-label="Sync from budget"
              title="Re-sync items and starting buffer from your current Budget & Schedules"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--border-strong)] text-[12.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] apple-transition"
              style={{ boxShadow: 'var(--shadow-pill)' }}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Sync from Budget</span>
            </button>
          </div>
        </div>

        {/* Persistent Risk & Cash Summary Hero Card */}
        <PaycheckSummaryBar
          monthKey={selectedMonth}
          startingBuffer={planMonth.startingBuffer}
          timeline={timeline}
        />

        {/* Synchronized Sub-Views */}
        {subView === 'plan' ? (
          <div className="grid grid-cols-1 lg:grid-cols-[3fr_2fr] gap-6 items-start">
            <TimelineColumn
              monthKey={selectedMonth}
              startingBuffer={planMonth.startingBuffer}
              rows={timeline.rows}
              groupMode={groupMode}
              selectedItemId={selectedItem?.id ?? null}
              onChangeStartingBuffer={handleChangeStartingBuffer}
              onSelectItem={handleSelectFromTimeline}
              onSwitchToBudget={() => setSubView('budget')}
            />

            <div ref={editorContainerRef} className="lg:sticky lg:top-5 self-start">
              <ScheduleEditorPanel
                monthKey={selectedMonth}
                item={selectedItem}
                otherScheduledDays={otherScheduledDays}
                onChangeMonthlyTotal={(id, nextTotal) => {
                  mutateItem(id, (item) => updateItemMonthlyTotal(item, nextTotal));
                }}
                onSwitchSplitMode={(id, nextMode) => {
                  mutateItem(id, (item) => switchItemSplitMode(item, nextMode));
                }}
                onChangeCustomAmount={(id, day, nextAmount) => {
                  mutateItem(id, (item) => updateItemCustomAmount(item, day, nextAmount));
                }}
                onToggleDate={(id, day) => {
                  mutateItem(id, (item) => toggleItemDate(item, day, daysInMonth));
                }}
                onResetToDayOne={(id) => {
                  mutateItem(id, (item) => resetItemToDayOne(item));
                }}
                onDeleteItem={handleDeleteItem}
                onSwitchToBudget={() => setSubView('budget')}
              />
            </div>
          </div>
        ) : (
          <MonthlyBudgetSubView
            monthKey={selectedMonth}
            items={planMonth.items}
            onAddItem={handleAddBudgetItem}
            onScheduleItem={handleScheduleFromBudget}
            onDeleteItem={handleDeleteItem}
          />
        )}
      </div>
    </div>
  );
};
