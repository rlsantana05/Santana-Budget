import React from 'react';
import { CheckCircle2, ChevronRight } from 'lucide-react';
import {
  type ActionCardProps,
  ActionCardPropsSchema,
  type CashFlowMapProps,
  CashFlowMapPropsSchema,
  type ChatBlock,
  type DrillDownDrawerProps,
  DrillDownDrawerPropsSchema,
  type DrillDownRef,
  type EnvelopeBarProps,
  EnvelopeBarPropsSchema,
  type KpiDeltaProps,
  KpiDeltaPropsSchema,
  type MetricBlockProps,
  MetricBlockPropsSchema,
  type MiniTrendProps,
  MiniTrendPropsSchema,
  type RebalanceActionProps,
  RebalanceActionPropsSchema,
  type TransactionTriageTableProps,
  TransactionTriageTablePropsSchema,
  type TxSliceProps,
  TxSlicePropsSchema,
  type UnifiedProposalAction,
  type WhatIfSimProps,
  WhatIfSimPropsSchema,
  type WhatIfSimulatorProps,
  WhatIfSimulatorPropsSchema,
  validateAndSanitizeBlock,
} from '../../engine/sduiContract';
import { formatCents } from '../../utils/format';
import { ActionCard } from '../workspace/ActionCard';
import { CashFlowMapCard } from '../workspace/CashFlowMapCard';
import { MetricBlockCard } from '../workspace/MetricBlockCard';
import { TransactionTriageTable } from '../workspace/TransactionTriageTable';
import { WhatIfSimulatorCard } from '../workspace/WhatIfSimulatorCard';
import { KpiDeltaCard } from './components/KpiDeltaCard';
import { EnvelopeBarCard } from './components/EnvelopeBarCard';
import { MiniTrendCard } from './components/MiniTrendCard';
import { TxSliceCard } from './components/TxSliceCard';
import { RebalanceActionCard } from './components/RebalanceActionCard';
import { WhatIfSimCard } from './components/WhatIfSimCard';

export interface SduiRenderContext {
  approvedRebalanceIds: ReadonlySet<string>;
  onApproveRebalance: (action: RebalanceActionProps) => void;
  onSelectMonth?: (month: string, categoryId?: string, categoryName?: string) => void;
  onDrillDown?: (ref: DrillDownRef) => void;
  onExecuteUnifiedAction?: (action: UnifiedProposalAction, signature: string) => void;
  onInspectDrillDownPayload?: (payload: DrillDownDrawerProps) => void;
}

interface DrillDownSummaryCardProps {
  payload: DrillDownDrawerProps;
  onInspect?: (payload: DrillDownDrawerProps) => void;
}

const DrillDownSummaryCard: React.FC<DrillDownSummaryCardProps> = ({ payload, onInspect }) => (
  <div className="rounded-[6px] surface-card p-4 space-y-3">
    <div className="flex items-start justify-between gap-2">
      <div>
        <div className="text-[14px] font-semibold text-[var(--text-primary)]">{payload.title}</div>
        <div className="text-[12px] text-[var(--text-secondary)]">{payload.subtitle}</div>
      </div>
      <div className="font-mono-num text-[16px] font-semibold text-[var(--text-primary)]">
        {formatCents(payload.parentTotalCents)}
      </div>
    </div>

    <div className="divide-y divide-[var(--border-subtle)] rounded-[4px] border border-[var(--border)] overflow-hidden">
      {payload.items.slice(0, 5).map((item) => (
        <div key={item.id} className="px-3 py-2 flex items-center justify-between gap-2 text-[12.5px]">
          <span className="text-[var(--text-primary)] truncate">{item.label}</span>
          <span className="font-mono-num font-medium text-[var(--text-primary)] shrink-0">
            {formatCents(item.amountCents)}
          </span>
        </div>
      ))}
    </div>

    <div className="flex items-center justify-between gap-2">
      <span className="inline-flex items-center gap-1 text-[11.5px] text-[var(--positive)] font-medium">
        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
        <span>
          Reconciled
          {' '}
          {formatCents(payload.itemsSumCents)}
        </span>
      </span>
      {onInspect && (
        <button
          type="button"
          onClick={() => onInspect(payload)}
          className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-[12px] font-medium bg-[var(--surface-nested)] border border-[var(--border)] hover:border-[var(--border-strong)] text-[var(--text-primary)] apple-transition"
        >
          <span>Open Drawer</span>
          <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  </div>
);

export const COMPONENT_REGISTRY = {
  kpi_delta: {
    schema: KpiDeltaPropsSchema,
    Component: KpiDeltaCard,
    render: (props: KpiDeltaProps) => (
      <KpiDeltaCard
        label={props.label}
        valueCents={props.valueCents}
        deltaPct={props.deltaPct}
        comparisonLabel={props.comparisonLabel}
        tone={props.tone}
        subtitle={props.subtitle}
      />
    ),
  },
  envelope_bar: {
    schema: EnvelopeBarPropsSchema,
    Component: EnvelopeBarCard,
    render: (props: EnvelopeBarProps) => (
      <EnvelopeBarCard
        categoryId={props.categoryId}
        name={props.name}
        spentCents={props.spentCents}
        limitCents={props.limitCents}
        availableCents={props.availableCents}
        pacePct={props.pacePct}
        fillPctBps={props.fillPctBps}
        status={props.status}
      />
    ),
  },
  mini_trend: {
    schema: MiniTrendPropsSchema,
    Component: MiniTrendCard,
    render: (props: MiniTrendProps, ctx: SduiRenderContext) => (
      <MiniTrendCard
        title={props.title}
        subtitle={props.subtitle}
        categoryId={props.categoryId}
        categoryName={props.categoryName}
        points={props.points}
        onSelectMonth={ctx.onSelectMonth}
      />
    ),
  },
  tx_slice: {
    schema: TxSlicePropsSchema,
    Component: TxSliceCard,
    render: (props: TxSliceProps) => (
      <TxSliceCard
        title={props.title}
        rows={props.rows}
      />
    ),
  },
  rebalance_action: {
    schema: RebalanceActionPropsSchema,
    Component: RebalanceActionCard,
    render: (props: RebalanceActionProps, ctx: SduiRenderContext) => (
      <RebalanceActionCard
        id={props.id}
        month={props.month}
        fromId={props.fromId}
        fromName={props.fromName}
        toId={props.toId}
        toName={props.toName}
        amountCents={props.amountCents}
        fromBeforeCents={props.fromBeforeCents}
        fromAfterCents={props.fromAfterCents}
        toBeforeCents={props.toBeforeCents}
        toAfterCents={props.toAfterCents}
        rationale={props.rationale}
        approved={ctx.approvedRebalanceIds.has(props.id)}
        onApprove={ctx.onApproveRebalance}
      />
    ),
  },
  what_if_sim: {
    schema: WhatIfSimPropsSchema,
    Component: WhatIfSimCard,
    render: (props: WhatIfSimProps) => (
      <WhatIfSimCard
        scenarioLabel={props.scenarioLabel}
        defaultAmountCents={props.defaultAmountCents}
        maxAmountCents={props.maxAmountCents}
        accountName={props.accountName}
        currentCashCents={props.currentCashCents}
        billsBeforePaydayCents={props.billsBeforePaydayCents}
        safetyCushionCents={props.safetyCushionCents}
        nextPaydayDate={props.nextPaydayDate}
        nextPaydayAmountCents={props.nextPaydayAmountCents}
        categoryId={props.categoryId}
        categoryName={props.categoryName}
        categoryAvailableCents={props.categoryAvailableCents}
      />
    ),
  },
  action_card: {
    schema: ActionCardPropsSchema,
    Component: ActionCard,
    render: (props: ActionCardProps, ctx: SduiRenderContext) => (
      <ActionCard
        data={props}
        applied={ctx.approvedRebalanceIds.has(props.signature)}
        onExecute={ctx.onExecuteUnifiedAction}
        onDrillDown={ctx.onDrillDown}
      />
    ),
  },
  cash_flow_map: {
    schema: CashFlowMapPropsSchema,
    Component: CashFlowMapCard,
    render: (props: CashFlowMapProps, ctx: SduiRenderContext) => (
      <CashFlowMapCard
        data={props}
        onDrillDown={ctx.onDrillDown}
      />
    ),
  },
  metric_block: {
    schema: MetricBlockPropsSchema,
    Component: MetricBlockCard,
    render: (props: MetricBlockProps, ctx: SduiRenderContext) => (
      <MetricBlockCard
        data={props}
        onDrillDown={ctx.onDrillDown}
      />
    ),
  },
  transaction_triage_table: {
    schema: TransactionTriageTablePropsSchema,
    Component: TransactionTriageTable,
    render: (props: TransactionTriageTableProps, ctx: SduiRenderContext) => (
      <TransactionTriageTable
        data={props}
        onDrillDown={ctx.onDrillDown}
      />
    ),
  },
  drill_down_drawer: {
    schema: DrillDownDrawerPropsSchema,
    Component: DrillDownSummaryCard,
    render: (props: DrillDownDrawerProps, ctx: SduiRenderContext) => (
      <DrillDownSummaryCard
        payload={props}
        onInspect={ctx.onInspectDrillDownPayload}
      />
    ),
  },
  what_if_simulator: {
    schema: WhatIfSimulatorPropsSchema,
    Component: WhatIfSimulatorCard,
    render: (props: WhatIfSimulatorProps) => (
      <WhatIfSimulatorCard data={props} />
    ),
  },
} as const;

export const SduiBlockRenderer: React.FC<{
  block: ChatBlock;
  context: SduiRenderContext;
}> = ({ block, context }) => {
  const safeBlock = validateAndSanitizeBlock(block);
  if (safeBlock.type === 'text') {
    return (
      <p className="text-[13.5px] leading-relaxed text-[var(--text-primary)]">
        {safeBlock.content}
      </p>
    );
  }

  if (safeBlock.component === 'kpi_delta') {
    const parsed = COMPONENT_REGISTRY.kpi_delta.schema.safeParse(safeBlock.props);
    if (parsed.success) return COMPONENT_REGISTRY.kpi_delta.render(parsed.data);
  } else if (safeBlock.component === 'envelope_bar') {
    const parsed = COMPONENT_REGISTRY.envelope_bar.schema.safeParse(safeBlock.props);
    if (parsed.success) return COMPONENT_REGISTRY.envelope_bar.render(parsed.data);
  } else if (safeBlock.component === 'mini_trend') {
    const parsed = COMPONENT_REGISTRY.mini_trend.schema.safeParse(safeBlock.props);
    if (parsed.success) return COMPONENT_REGISTRY.mini_trend.render(parsed.data, context);
  } else if (safeBlock.component === 'tx_slice') {
    const parsed = COMPONENT_REGISTRY.tx_slice.schema.safeParse(safeBlock.props);
    if (parsed.success) return COMPONENT_REGISTRY.tx_slice.render(parsed.data);
  } else if (safeBlock.component === 'rebalance_action') {
    const parsed = COMPONENT_REGISTRY.rebalance_action.schema.safeParse(safeBlock.props);
    if (parsed.success) return COMPONENT_REGISTRY.rebalance_action.render(parsed.data, context);
  } else if (safeBlock.component === 'what_if_sim') {
    const parsed = COMPONENT_REGISTRY.what_if_sim.schema.safeParse(safeBlock.props);
    if (parsed.success) return COMPONENT_REGISTRY.what_if_sim.render(parsed.data);
  } else if (safeBlock.component === 'action_card') {
    const parsed = COMPONENT_REGISTRY.action_card.schema.safeParse(safeBlock.props);
    if (parsed.success) return COMPONENT_REGISTRY.action_card.render(parsed.data, context);
  } else if (safeBlock.component === 'cash_flow_map') {
    const parsed = COMPONENT_REGISTRY.cash_flow_map.schema.safeParse(safeBlock.props);
    if (parsed.success) return COMPONENT_REGISTRY.cash_flow_map.render(parsed.data, context);
  } else if (safeBlock.component === 'metric_block') {
    const parsed = COMPONENT_REGISTRY.metric_block.schema.safeParse(safeBlock.props);
    if (parsed.success) return COMPONENT_REGISTRY.metric_block.render(parsed.data, context);
  } else if (safeBlock.component === 'transaction_triage_table') {
    const parsed = COMPONENT_REGISTRY.transaction_triage_table.schema.safeParse(safeBlock.props);
    if (parsed.success) return COMPONENT_REGISTRY.transaction_triage_table.render(parsed.data, context);
  } else if (safeBlock.component === 'drill_down_drawer') {
    const parsed = COMPONENT_REGISTRY.drill_down_drawer.schema.safeParse(safeBlock.props);
    if (parsed.success) return COMPONENT_REGISTRY.drill_down_drawer.render(parsed.data, context);
  } else if (safeBlock.component === 'what_if_simulator') {
    const parsed = COMPONENT_REGISTRY.what_if_simulator.schema.safeParse(safeBlock.props);
    if (parsed.success) return COMPONENT_REGISTRY.what_if_simulator.render(parsed.data);
  }

  return (
    <p className="text-[13px] text-[var(--text-secondary)]">
      Unable to render card payload.
    </p>
  );
};
