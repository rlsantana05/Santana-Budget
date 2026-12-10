import React, { useMemo, useRef, useState } from 'react';
import type {
  UnifiedProposalAction,
  WhatIfSimulatorInput,
} from '../../engine/sduiContract';
import { simulateWhatIfScenario } from '../../engine/sduiTools';
import { useBudget } from '../../store/BudgetContext';
import { getTodayISO } from '../../utils/format';
import { ActionCard, ActionFeedEmpty } from './ActionCard';
import { CashFlowMapCard } from './CashFlowMapCard';
import { DRILL_DOWN_DRAWER_ID } from './DrillDownDrawer';
import { MetricBlockCard } from './MetricBlockCard';
import { TransactionTriageTable } from './TransactionTriageTable';
import { WhatIfSimulatorCard } from './WhatIfSimulatorCard';

export const WorkspaceView: React.FC = () => {
  const {
    state,
    selectedMonth,
    workspaceSnapshot,
    triageTable,
    activeDrillDownRef,
    openDrillDown,
    executeUnifiedAction,
    dismissProposal,
    openAddTransaction,
    openCsvImport,
    setActiveView,
    setIsQuickSwapOpen,
  } = useBudget();

  const asOfDate = getTodayISO();
  const [appliedSignatures, setAppliedSignatures] = useState<Set<string>>(() => new Set());
  const [triageFocusNonce, setTriageFocusNonce] = useState(0);
  const [simulatorPreset, setSimulatorPreset] = useState<WhatIfSimulatorInput | null>(null);

  const triageSectionRef = useRef<HTMLDivElement>(null);
  const simulatorSectionRef = useRef<HTMLDivElement>(null);

  const simulatorProps = useMemo(() => {
    const input: WhatIfSimulatorInput = simulatorPreset ?? {
      mode: 'one_time_spend',
      selectedMonth,
      asOfDate,
      oneTimeSpendCents: 15000,
    };
    return simulateWhatIfScenario(state, input);
  }, [simulatorPreset, selectedMonth, asOfDate, state]);

  const handleActionExecute = (action: UnifiedProposalAction, signature: string) => {
    if (action.type === 'open_simulator') {
      setSimulatorPreset({
        mode: action.presetMode,
        selectedMonth,
        asOfDate,
        oneTimeSpendCents: action.presetMode === 'one_time_spend' ? (action.amountCents ?? 15000) : undefined,
        monthlyIncomeDeltaCents: action.presetMode === 'income_delta' ? (action.amountCents ?? 50000) : undefined,
        categoryId: action.categoryId,
      });
      simulatorSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      return;
    }

    if (action.type === 'navigate_triage') {
      setTriageFocusNonce((n) => n + 1);
      triageSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }

    executeUnifiedAction(action, signature);
    setAppliedSignatures((prev) => {
      const next = new Set(prev);
      next.add(signature);
      return next;
    });
  };

  const visibleActions = workspaceSnapshot.actionCards.slice(0, 3);
  const activeBucketKey = activeDrillDownRef?.scope === 'tier_bucket'
    ? activeDrillDownRef.bucket ?? null
    : null;

  return (
    <main className="flex-1 overflow-y-auto bg-[var(--canvas)] px-4 lg:px-7 pt-4 sm:pt-6 pb-24 lg:pb-10">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* 1. Decision Metric Strip */}
        <section aria-label="Workspace key decisions" className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {workspaceSnapshot.vitalsMetrics.map((metric) => {
            const isUnreviewed = metric.id.includes('unreviewed');
            const isActive = Boolean(
              activeDrillDownRef
              && metric.drillDownRef
              && activeDrillDownRef.scope === metric.drillDownRef.scope
              && activeDrillDownRef.title === metric.drillDownRef.title,
            );
            return (
              <MetricBlockCard
                key={metric.id}
                data={metric}
                active={isActive}
                drawerId={DRILL_DOWN_DRAWER_ID}
                onSelect={
                  isUnreviewed
                    ? () => {
                      setTriageFocusNonce((n) => n + 1);
                      triageSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }
                    : undefined
                }
                onDrillDown={openDrillDown}
              />
            );
          })}
        </section>

        {/* 2. Cash-Flow Routing Map */}
        <CashFlowMapCard
          data={workspaceSnapshot.cashFlowMap}
          activeNodeKey={activeBucketKey}
          onDrillDown={openDrillDown}
          onAddPaycheck={() => openAddTransaction()}
          onImportCsv={() => openCsvImport()}
        />

        {/* 3. Priority Action Cards (max 3 visible) */}
        <section aria-label="Priority actions" className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-[15px] font-semibold text-[var(--text-primary)]">
              Priority Actions
            </h2>
            <span className="text-[12px] text-[var(--text-tertiary)]">
              One-click decisions &amp; reconciled inspections
            </span>
          </div>

          {visibleActions.length === 0 ? (
            <ActionFeedEmpty onAskAssistant={() => setActiveView('bot')} />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {visibleActions.map((card) => (
                <ActionCard
                  key={card.id}
                  data={card}
                  applied={appliedSignatures.has(card.signature)}
                  onExecute={handleActionExecute}
                  onDrillDown={openDrillDown}
                  onDismiss={(sig) => dismissProposal(sig, card.title)}
                />
              ))}
            </div>
          )}
        </section>

        {/* 4. Split Workspace: Triage Table (7 cols) + What-If Simulator (5 cols) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div ref={triageSectionRef} className="lg:col-span-7 min-w-0">
            <TransactionTriageTable
              data={triageTable}
              enableGlobalShortcuts
              focusTriggerNonce={triageFocusNonce}
              onDrillDown={openDrillDown}
            />
          </div>

          <div ref={simulatorSectionRef} className="lg:col-span-5 min-w-0">
            <WhatIfSimulatorCard
              data={simulatorProps}
              onEnterBalance={() => setIsQuickSwapOpen(true)}
            />
          </div>
        </div>
      </div>
    </main>
  );
};
