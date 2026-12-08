import { z } from 'zod';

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
  | { type: 'ui'; component: 'what_if_sim'; version: 1; props: WhatIfSimProps };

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
