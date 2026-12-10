import { z } from 'zod';

export const IsoMonthSchema = z.string().regex(/^\d{4}-\d{2}$/);
export const IsoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const CashFlowBucketKeySchema = z.enum(['needs', 'bills', 'savings', 'discretionary']);
export type CashFlowBucketKey = z.infer<typeof CashFlowBucketKeySchema>;

export const DrillDownScopeSchema = z.enum([
  'category',
  'tier_bucket',
  'month_spending',
  'upcoming_bills',
  'unreviewed_transactions',
  'recurring_merchant',
  'cash_runway',
  'credit_cards',
]);
export type DrillDownScope = z.infer<typeof DrillDownScopeSchema>;

export const DrillDownRefSchema = z.object({
  scope: DrillDownScopeSchema,
  title: z.string().min(1),
  month: IsoMonthSchema,
  categoryId: z.string().min(1).optional(),
  bucket: CashFlowBucketKeySchema.optional(),
  accountId: z.string().min(1).optional(),
  merchant: z.string().min(1).optional(),
  txIds: z.array(z.string().min(1)).optional(),
});
export type DrillDownRef = z.infer<typeof DrillDownRefSchema>;

export const ScheduleFrequencySchema = z.enum([
  'weekly',
  'biweekly',
  'semimonthly',
  'monthly',
  'yearly',
  'once',
]);

export const ClearedStatusSchema = z.enum(['uncleared', 'cleared', 'reconciled']);

export const TransactionSplitSchema = z.object({
  id: z.string().min(1),
  categoryId: z.string().min(1).nullable(),
  memo: z.string(),
  amount: z.number().int(),
});

export const UnifiedProposalActionSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('move_money'),
    month: IsoMonthSchema,
    fromId: z.string().min(1),
    toId: z.string().min(1),
    amountCents: z.number().int().positive(),
  }),
  z.object({
    type: z.literal('assign_rta'),
    month: IsoMonthSchema,
    categoryId: z.string().min(1),
    amountCents: z.number().int().positive(),
  }),
  z.object({
    type: z.literal('create_schedule'),
    accountId: z.string().min(1),
    payee: z.string().min(1),
    categoryId: z.string().min(1).nullable(),
    amountCents: z.number().int(),
    frequency: ScheduleFrequencySchema,
    nextDate: IsoDateSchema,
  }),
  z.object({
    type: z.literal('navigate_triage'),
    filterStatus: z.enum(['unreviewed', 'uncategorized']),
    accountId: z.string().min(1).optional(),
  }),
  z.object({
    type: z.literal('open_simulator'),
    presetMode: z.enum(['one_time_spend', 'category_pct_cut', 'income_delta']),
    amountCents: z.number().int().optional(),
    categoryId: z.string().min(1).optional(),
  }),
  z.object({
    type: z.literal('acknowledge'),
  }),
]);
export type UnifiedProposalAction = z.infer<typeof UnifiedProposalActionSchema>;

// ---------------------------------------------------------------------------
// Legacy v1 SDUI Component Schemas (Retained for backward compatibility)
// ---------------------------------------------------------------------------

export const KpiDeltaPropsSchema = z.object({
  label: z.string().min(1),
  valueCents: z.number().int(),
  deltaPct: z.number().finite(),
  comparisonLabel: z.string().min(1),
  tone: z.enum(['positive', 'negative', 'neutral']),
  subtitle: z.string().optional(),
});

export const EnvelopeBarPropsSchema = z.object({
  categoryId: z.string().min(1),
  name: z.string().min(1),
  spentCents: z.number().int().nonnegative(),
  limitCents: z.number().int().nonnegative(),
  availableCents: z.number().int(),
  pacePct: z.number().min(0).max(100),
  fillPctBps: z.number().int().min(0).max(10000)
    .optional(),
  status: z.enum(['on_pace', 'tight', 'overspent']),
});

export const MiniTrendPropsSchema = z.object({
  title: z.string().min(1),
  subtitle: z.string().optional(),
  categoryId: z.string().optional(),
  categoryName: z.string().optional(),
  points: z
    .array(
      z.object({
        month: z.string().min(1),
        label: z.string().min(1),
        amountCents: z.number().int().nonnegative(),
        isCurrent: z.boolean().optional(),
      }),
    )
    .min(1)
    .max(6),
});

export const TxSlicePropsSchema = z.object({
  title: z.string().min(1),
  rows: z
    .array(
      z.object({
        id: z.string().min(1),
        merchant: z.string().min(1),
        date: z.string().min(1),
        amountCents: z.number().int(),
        categoryName: z.string().min(1),
      }),
    )
    .max(8),
});

export const RebalanceActionPropsSchema = z.object({
  id: z.string().min(1),
  month: z.string().min(1),
  fromId: z.string().min(1),
  fromName: z.string().min(1),
  toId: z.string().min(1),
  toName: z.string().min(1),
  amountCents: z.number().int().positive(),
  fromBeforeCents: z.number().int(),
  fromAfterCents: z.number().int(),
  toBeforeCents: z.number().int(),
  toAfterCents: z.number().int(),
  rationale: z.string().min(1),
});

export const WhatIfSimPropsSchema = z.object({
  scenarioLabel: z.string().min(1),
  defaultAmountCents: z.number().int().positive(),
  maxAmountCents: z.number().int().positive(),
  accountName: z.string().min(1),
  currentCashCents: z.number().int(),
  billsBeforePaydayCents: z.number().int().nonnegative(),
  safetyCushionCents: z.number().int().nonnegative(),
  nextPaydayDate: z.string().nullable(),
  nextPaydayAmountCents: z.number().int().nonnegative(),
  categoryId: z.string().optional(),
  categoryName: z.string().optional(),
  categoryAvailableCents: z.number().int().optional(),
});

// ---------------------------------------------------------------------------
// Unified v1 Component Registry Schemas
// ---------------------------------------------------------------------------

export const ActionCardKindSchema = z.enum([
  'cash_crunch',
  'subscription_creep',
  'safe_to_spend_delta',
  'rebalance_overspent',
  'upcoming_bill',
  'unreviewed_batch',
]);
export type ActionCardKind = z.infer<typeof ActionCardKindSchema>;

export const ActionCardSeveritySchema = z.enum(['urgent', 'suggestion', 'insight']);
export type ActionCardSeverity = z.infer<typeof ActionCardSeveritySchema>;

export const RebalancePreviewSchema = z.object({
  fromName: z.string().min(1),
  toName: z.string().min(1),
  fromBeforeCents: z.number().int(),
  fromAfterCents: z.number().int(),
  toBeforeCents: z.number().int(),
  toAfterCents: z.number().int(),
});
export type RebalancePreview = z.infer<typeof RebalancePreviewSchema>;

export const ActionCardPropsSchema = z.object({
  id: z.string().min(1),
  signature: z.string().min(1),
  kind: ActionCardKindSchema,
  severity: ActionCardSeveritySchema,
  title: z.string().min(1),
  rationale: z.string().min(1),
  impactSummary: z.string().min(1),
  headlineMetricCents: z.number().int(),
  headlineMetricLabel: z.string().min(1),
  deltaCents: z.number().int().optional(),
  deltaBps: z.number().int().optional(),
  ctaLabel: z.string().min(1),
  secondaryCtaLabel: z.string().min(1).optional(),
  action: UnifiedProposalActionSchema,
  drillDownRef: DrillDownRefSchema,
  rebalancePreview: RebalancePreviewSchema.optional(),
  metadata: z
    .object({
      count: z.number().int().nonnegative().optional(),
      dueDate: IsoDateSchema.optional(),
      categoryId: z.string().min(1).optional(),
      accountId: z.string().min(1).optional(),
      merchant: z.string().min(1).optional(),
    })
    .optional(),
});
export type ActionCardProps = z.infer<typeof ActionCardPropsSchema>;

export const CashFlowMapNodeSchema = z.object({
  key: CashFlowBucketKeySchema,
  label: z.string().min(1),
  allocatedCents: z.number().int().nonnegative(),
  spentCents: z.number().int().nonnegative(),
  remainingCents: z.number().int(),
  utilizationBps: z.number().int().nonnegative(),
  utilizationBarFillBps: z.number().int().min(0).max(10000),
  shareBps: z.number().int().min(0).max(10000),
  categoryCount: z.number().int().nonnegative(),
  drillDownRef: DrillDownRefSchema,
});
export type CashFlowMapNode = z.infer<typeof CashFlowMapNodeSchema>;

export const CashFlowMapPropsSchema = z.object({
  id: z.string().min(1),
  month: IsoMonthSchema,
  totalIncomeCents: z.number().int().nonnegative(),
  totalAllocatedCents: z.number().int().nonnegative(),
  totalSpentCents: z.number().int().nonnegative(),
  totalRemainingCents: z.number().int(),
  unallocatedCents: z.number().int().nonnegative(),
  shortfallCents: z.number().int().nonnegative(),
  isShortfall: z.boolean(),
  unallocatedShareBps: z.number().int().min(0).max(10000),
  nodes: z.tuple([
    CashFlowMapNodeSchema,
    CashFlowMapNodeSchema,
    CashFlowMapNodeSchema,
    CashFlowMapNodeSchema,
  ]),
});
export type CashFlowMapProps = z.infer<typeof CashFlowMapPropsSchema>;

export const MetricUnitSchema = z.enum(['currency_cents', 'days', 'percent_bps', 'count']);
export type MetricUnit = z.infer<typeof MetricUnitSchema>;

export const MetricToneSchema = z.enum(['positive', 'negative', 'neutral']);
export type MetricTone = z.infer<typeof MetricToneSchema>;

export const MetricSparklinePointSchema = z.object({
  periodKey: z.string().min(1),
  label: z.string().min(1),
  value: z.number().int(),
  isCurrent: z.boolean().optional(),
});
export type MetricSparklinePoint = z.infer<typeof MetricSparklinePointSchema>;

export const MetricBlockPropsSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  unit: MetricUnitSchema,
  value: z.number().int(),
  deltaValue: z.number().int().optional(),
  deltaBps: z.number().int().optional(),
  comparisonLabel: z.string().min(1).optional(),
  tone: MetricToneSchema,
  subtitle: z.string().optional(),
  points: z.array(MetricSparklinePointSchema).min(1).max(6).optional(),
  drillDownRef: DrillDownRefSchema.optional(),
});
export type MetricBlockProps = z.infer<typeof MetricBlockPropsSchema>;

export const TriageFilterStatusSchema = z.enum([
  'all',
  'unreviewed',
  'uncategorized',
  'uncleared',
  'cleared',
  'reconciled',
]);
export type TriageFilterStatus = z.infer<typeof TriageFilterStatusSchema>;

export const TriageSortFieldSchema = z.enum(['date', 'amount', 'payee', 'reviewed']);
export type TriageSortField = z.infer<typeof TriageSortFieldSchema>;

export const SortDirectionSchema = z.enum(['asc', 'desc']);
export type SortDirection = z.infer<typeof SortDirectionSchema>;

export const TransactionTriageSummarySchema = z.object({
  totalCount: z.number().int().nonnegative(),
  unreviewedCount: z.number().int().nonnegative(),
  uncategorizedCount: z.number().int().nonnegative(),
  inflowCents: z.number().int().nonnegative(),
  outflowCents: z.number().int().nonnegative(),
  netCents: z.number().int(),
});
export type TransactionTriageSummary = z.infer<typeof TransactionTriageSummarySchema>;

export const TransactionTriageRowSchema = z.object({
  id: z.string().min(1),
  accountId: z.string().min(1),
  accountName: z.string().min(1),
  date: IsoDateSchema,
  payee: z.string().min(1),
  memo: z.string(),
  amountCents: z.number().int(),
  reviewed: z.boolean(),
  cleared: ClearedStatusSchema,
  categoryId: z.string().min(1).nullable(),
  categoryName: z.string().min(1),
  suggestedCategoryId: z.string().min(1).nullable().optional(),
  suggestedCategoryName: z.string().min(1).optional(),
  splits: z.array(TransactionSplitSchema).optional(),
  isSplit: z.boolean(),
  isTransfer: z.boolean(),
  transferAccountId: z.string().min(1).optional(),
  linkedBillId: z.string().min(1).nullable().optional(),
  idempotencyKey: z.string().min(1).nullable().optional(),
});
export type TransactionTriageRow = z.infer<typeof TransactionTriageRowSchema>;

export const TransactionTriageTablePropsSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  summary: TransactionTriageSummarySchema,
  filter: z.object({
    status: TriageFilterStatusSchema,
    accountId: z.string().min(1).optional(),
    categoryId: z.string().min(1).optional(),
    searchQuery: z.string().optional(),
  }),
  sort: z.object({
    field: TriageSortFieldSchema,
    direction: SortDirectionSchema,
  }),
  activeCursorId: z.string().min(1).nullable().optional(),
  rows: z.array(TransactionTriageRowSchema),
});
export type TransactionTriageTableProps = z.infer<typeof TransactionTriageTablePropsSchema>;

export const DrillDownLineItemSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  sublabel: z.string().optional(),
  date: IsoDateSchema.optional(),
  categoryId: z.string().min(1).nullable().optional(),
  categoryName: z.string().min(1).optional(),
  transactionId: z.string().min(1).optional(),
  amountCents: z.number().int(),
  shareBps: z.number().int().min(0).max(10000)
    .optional(),
  isOverflow: z.boolean().optional(),
});
export type DrillDownLineItem = z.infer<typeof DrillDownLineItemSchema>;

export const DrillDownOverflowSummarySchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  omittedCount: z.number().int().positive(),
  amountCents: z.number().int(),
});
export type DrillDownOverflowSummary = z.infer<typeof DrillDownOverflowSummarySchema>;

export const DrillDownDrawerPropsSchema = z
  .object({
    id: z.string().min(1),
    title: z.string().min(1),
    subtitle: z.string(),
    scope: DrillDownScopeSchema,
    parentTotalCents: z.number().int(),
    itemsSumCents: z.number().int(),
    mathVerified: z.boolean(),
    totalLineCount: z.number().int().nonnegative(),
    items: z.array(DrillDownLineItemSchema),
    overflowRow: DrillDownOverflowSummarySchema.optional(),
  })
  .superRefine((val, ctx) => {
    const sum = val.items.reduce((acc, item) => acc + item.amountCents, 0);
    if (sum !== val.itemsSumCents) {
      ctx.addIssue({
        code: 'custom',
        message: `itemsSumCents (${val.itemsSumCents}) must equal sum(items.amountCents) (${sum})`,
        path: ['itemsSumCents'],
      });
    }
    if (val.itemsSumCents !== val.parentTotalCents) {
      ctx.addIssue({
        code: 'custom',
        message: `itemsSumCents (${val.itemsSumCents}) must equal parentTotalCents (${val.parentTotalCents})`,
        path: ['itemsSumCents'],
      });
    }
    if (val.mathVerified !== (val.itemsSumCents === val.parentTotalCents)) {
      ctx.addIssue({
        code: 'custom',
        message: 'mathVerified must strictly match itemsSumCents === parentTotalCents',
        path: ['mathVerified'],
      });
    }
  });
export type DrillDownDrawerProps = z.infer<typeof DrillDownDrawerPropsSchema>;

export const WhatIfModeSchema = z.enum(['category_pct_cut', 'income_delta', 'one_time_spend']);
export type WhatIfMode = z.infer<typeof WhatIfModeSchema>;

export const WhatIfSimulatorInputSchema = z.object({
  mode: WhatIfModeSchema,
  selectedMonth: IsoMonthSchema,
  asOfDate: IsoDateSchema,
  categoryId: z.string().min(1).optional(),
  cutBps: z.number().int().min(0).max(10000)
    .optional(),
  monthlyIncomeDeltaCents: z.number().int().optional(),
  oneTimeSpendCents: z.number().int().nonnegative().optional(),
  scenarioLabel: z.string().min(1).optional(),
});
export type WhatIfSimulatorInput = z.infer<typeof WhatIfSimulatorInputSchema>;

export const WhatIfCategoryOptionSchema = z.object({
  categoryId: z.string().min(1),
  name: z.string().min(1),
  baselineMonthlySpendCents: z.number().int().nonnegative(),
  availableCents: z.number().int(),
});
export type WhatIfCategoryOption = z.infer<typeof WhatIfCategoryOptionSchema>;

export const WhatIfBaselineMetricsSchema = z.object({
  liquidCashCents: z.number().int().nonnegative(),
  monthlyIncomeCents: z.number().int().nonnegative(),
  monthlyExpenseCents: z.number().int().nonnegative(),
  monthlyEssentialSpendCents: z.number().int().nonnegative(),
  monthlyNetCents: z.number().int(),
  runwayDays: z.number().int().nonnegative(),
  billsBeforePaydayCents: z.number().int().nonnegative(),
  safetyCushionCents: z.number().int().nonnegative(),
  prePaydayCashCents: z.number().int(),
  maxSafeSpendCents: z.number().int().nonnegative(),
  nextPaydayDate: IsoDateSchema.nullable(),
  nextPaydayAmountCents: z.number().int().nonnegative(),
});
export type WhatIfBaselineMetrics = z.infer<typeof WhatIfBaselineMetricsSchema>;

export const WhatIfProjectedMetricsSchema = z.object({
  liquidCashCents: z.number().int().nonnegative(),
  monthlyIncomeCents: z.number().int().nonnegative(),
  monthlyExpenseCents: z.number().int().nonnegative(),
  monthlyEssentialSpendCents: z.number().int().nonnegative(),
  monthlyNetCents: z.number().int(),
  runwayDays: z.number().int().nonnegative(),
  runwayDeltaDays: z.number().int(),
  annualImpactCents: z.number().int(),
  prePaydayCashCents: z.number().int(),
  postPaydayCashCents: z.number().int(),
  cushionDeltaCents: z.number().int(),
  runwayStatus: z.enum(['safe', 'below_cushion', 'overdraft']),
  categorySavingsCents: z.number().int().nonnegative().optional(),
  categoryAfterAvailableCents: z.number().int().optional(),
  runwayBarFillBps: z.number().int().min(0).max(10000),
  cushionMarkerBps: z.number().int().min(0).max(10000),
});
export type WhatIfProjectedMetrics = z.infer<typeof WhatIfProjectedMetricsSchema>;

export const WhatIfSimulatorPropsSchema = z.object({
  id: z.string().min(1),
  mode: WhatIfModeSchema,
  scenarioLabel: z.string().min(1),
  selectedMonth: IsoMonthSchema,
  asOfDate: IsoDateSchema,
  accountName: z.string().min(1),
  slider: z.object({
    min: z.number().int(),
    max: z.number().int(),
    step: z.number().int().positive(),
    value: z.number().int(),
    unit: z.enum(['percent_bps', 'currency_cents']),
  }),
  selectedCategoryId: z.string().min(1).optional(),
  availableCategories: z.array(WhatIfCategoryOptionSchema),
  baseline: WhatIfBaselineMetricsSchema,
  projected: WhatIfProjectedMetricsSchema,
  statusSummary: z.string().min(1),
});
export type WhatIfSimulatorProps = z.infer<typeof WhatIfSimulatorPropsSchema>;

export const FollowUpChipSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  prompt: z.string().min(1),
  scriptId: z
    .enum([
      'morning_pulse',
      'monthly_summary',
      'check_dining',
      'flag_subscriptions',
      'rebalance_plan',
      'what_if_sim',
      'cash_flow_map',
      'triage_transactions',
      'workspace_snapshot',
    ])
    .optional(),
});

export type KpiDeltaProps = z.infer<typeof KpiDeltaPropsSchema>;
export type EnvelopeBarProps = z.infer<typeof EnvelopeBarPropsSchema>;
export type MiniTrendProps = z.infer<typeof MiniTrendPropsSchema>;
export type TxSliceProps = z.infer<typeof TxSlicePropsSchema>;
export type RebalanceActionProps = z.infer<typeof RebalanceActionPropsSchema>;
export type WhatIfSimProps = z.infer<typeof WhatIfSimPropsSchema>;
export type FollowUpChip = z.infer<typeof FollowUpChipSchema>;

export const SDUI_PROP_SCHEMAS = {
  kpi_delta: KpiDeltaPropsSchema,
  envelope_bar: EnvelopeBarPropsSchema,
  mini_trend: MiniTrendPropsSchema,
  tx_slice: TxSlicePropsSchema,
  rebalance_action: RebalanceActionPropsSchema,
  what_if_sim: WhatIfSimPropsSchema,
  action_card: ActionCardPropsSchema,
  cash_flow_map: CashFlowMapPropsSchema,
  metric_block: MetricBlockPropsSchema,
  transaction_triage_table: TransactionTriageTablePropsSchema,
  drill_down_drawer: DrillDownDrawerPropsSchema,
  what_if_simulator: WhatIfSimulatorPropsSchema,
} as const;

export type SduiComponentName = keyof typeof SDUI_PROP_SCHEMAS;

export const TextBlockSchema = z.object({
  type: z.literal('text'),
  content: z.string().min(1),
});

export const UiBlockSchema = z.object({
  type: z.literal('ui'),
  component: z.string().min(1),
  version: z.literal(1),
  props: z.record(z.string(), z.unknown()),
});

export type TextBlock = z.infer<typeof TextBlockSchema>;

export type ValidatedUiBlock =
  | { type: 'ui'; component: 'kpi_delta'; version: 1; props: KpiDeltaProps }
  | { type: 'ui'; component: 'envelope_bar'; version: 1; props: EnvelopeBarProps }
  | { type: 'ui'; component: 'mini_trend'; version: 1; props: MiniTrendProps }
  | { type: 'ui'; component: 'tx_slice'; version: 1; props: TxSliceProps }
  | { type: 'ui'; component: 'rebalance_action'; version: 1; props: RebalanceActionProps }
  | { type: 'ui'; component: 'what_if_sim'; version: 1; props: WhatIfSimProps }
  | { type: 'ui'; component: 'action_card'; version: 1; props: ActionCardProps }
  | { type: 'ui'; component: 'cash_flow_map'; version: 1; props: CashFlowMapProps }
  | { type: 'ui'; component: 'metric_block'; version: 1; props: MetricBlockProps }
  | { type: 'ui'; component: 'transaction_triage_table'; version: 1; props: TransactionTriageTableProps }
  | { type: 'ui'; component: 'drill_down_drawer'; version: 1; props: DrillDownDrawerProps }
  | { type: 'ui'; component: 'what_if_simulator'; version: 1; props: WhatIfSimulatorProps };

export type ChatBlock = TextBlock | ValidatedUiBlock;

export const ChatBlockSchema = z.union([
  TextBlockSchema,
  z.object({
    type: z.literal('ui'),
    component: z.enum([
      'kpi_delta',
      'envelope_bar',
      'mini_trend',
      'tx_slice',
      'rebalance_action',
      'what_if_sim',
      'action_card',
      'cash_flow_map',
      'metric_block',
      'transaction_triage_table',
      'drill_down_drawer',
      'what_if_simulator',
    ]),
    version: z.literal(1),
    props: z.record(z.string(), z.unknown()),
  }),
]);

export interface SduiResponse {
  blocks: ChatBlock[];
  source: 'deterministic' | 'llm';
  latencyMs: number;
  model?: string;
  followUps?: FollowUpChip[];
}

export const SduiResponseSchema = z.object({
  blocks: z.array(ChatBlockSchema),
  source: z.enum(['deterministic', 'llm']),
  latencyMs: z.number().nonnegative(),
  model: z.string().optional(),
  followUps: z.array(FollowUpChipSchema).optional(),
});

function summarizeFallback(component: string, props: Record<string, unknown> | undefined): string {
  if (!props) return `[${component} card unavailable]`;
  let title = '';
  if (typeof props.title === 'string') title = props.title;
  else if (typeof props.name === 'string') title = props.name;
  else if (typeof props.label === 'string') title = props.label;
  else if (typeof props.scenarioLabel === 'string') title = props.scenarioLabel;
  return title
    ? `${title} (could not render ${component} card cleanly — showing text fallback).`
    : `Could not render ${component} card cleanly — showing text fallback.`;
}

export function validateAndSanitizeBlock(raw: unknown): ChatBlock {
  const textParsed = TextBlockSchema.safeParse(raw);
  if (textParsed.success) {
    return textParsed.data;
  }

  const uiEnvelope = UiBlockSchema.safeParse(raw);
  if (!uiEnvelope.success) {
    if (
      raw
      && typeof raw === 'object'
      && 'content' in raw
      && typeof (raw as { content?: unknown }).content === 'string'
      && (raw as { content: string }).content.trim().length > 0
    ) {
      return { type: 'text', content: (raw as { content: string }).content.trim() };
    }
    return { type: 'text', content: 'Received an unrecognized response block.' };
  }

  const { component, props } = uiEnvelope.data;
  if (!(component in SDUI_PROP_SCHEMAS)) {
    return { type: 'text', content: summarizeFallback(component, props) };
  }

  const key = component as SduiComponentName;
  const schema = SDUI_PROP_SCHEMAS[key];
  const parsedProps = schema.safeParse(props);
  if (!parsedProps.success) {
    return { type: 'text', content: summarizeFallback(component, props) };
  }

  return {
    type: 'ui',
    component: key,
    version: 1,
    props: parsedProps.data,
  } as ValidatedUiBlock;
}
