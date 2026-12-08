import React from 'react';
import {
  type ChatBlock,
  type EnvelopeBarProps,
  EnvelopeBarPropsSchema,
  type KpiDeltaProps,
  KpiDeltaPropsSchema,
  type MiniTrendProps,
  MiniTrendPropsSchema,
  type RebalanceActionProps,
  RebalanceActionPropsSchema,
  type TxSliceProps,
  TxSlicePropsSchema,
  type WhatIfSimProps,
  WhatIfSimPropsSchema,
  validateAndSanitizeBlock,
} from '../../engine/sduiContract';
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
}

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
  }

  return (
    <p className="text-[13px] text-[var(--text-secondary)]">
      Unable to render card payload.
    </p>
  );
};
