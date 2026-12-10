# Phase 1 Specification: Deterministic Component Contracts & Math Architecture

> **Status:** Draft Specification (Phase 1 — Read-Only Architecture)  
> **Schema Version:** `version: 1`  
> **Dependencies:** `zod` (`^4.6.7`), JSON Schema `draft/2020-12`, pure `src/engine/` modules (explicit `.ts` relative imports).

---

## 1. Architectural Invariants & Zero-Math Policy

1. **Zero Client-Side / Zero LLM Math:**
   - React components (`src/components/**`) and LLM orchestrators (`server/botOrchestrator.mjs`) **never** compute sums, averages, percentages, ratios, projections, bar fill widths, or deltas.
   - All financial outputs are pre-computed deterministically in `src/engine/` and transmitted inside validated `version: 1` component payloads.
2. **Integer Arithmetic Everywhere:**
   - Every monetary field uses **integer cents** (`*Cents`, `z.number().int()`). Positive vs. negative sign conventions are explicit per contract.
   - Every ratio, share, delta percentage, or gauge position uses **integer basis points** (`*Bps`, where `10000` = `100.00%`, `1` = `0.01%`) or pre-computed integer `0..100` `pacePct` (for backward compatibility with `EnvelopeBarProps`).
   - Safe range check: All integer-cent intermediate products (`amountCents * 10000`) remain within IEEE-754 `Number.MAX_SAFE_INTEGER` (`9,007,199,254,740,991`), supporting balances up to `$900,719,925,474.09` (`~$900B`) with zero precision loss.

### Canonical Pure Math Helpers (`src/engine/`)

```ts
/** Integer basis points: 10000 = 100.00%. Returns 0 when denominator is 0. */
export function computeBps(numerator: number, denominator: number): number {
  if (denominator === 0) return 0;
  return Math.round((numerator * 10000) / denominator);
}

/**
 * Largest-remainder (Hamilton) basis-point distribution.
 * Guarantees sum(result) === totalTargetBps whenever sum(amounts) > 0,
 * and all 0s when sum(amounts) <= 0.
 * Ties in remainder are broken deterministically by lowest array index.
 */
export function distributeShareBps(
  amounts: readonly number[],
  totalTargetBps = 10000,
): number[] {
  const safe = amounts.map((n) => (Number.isFinite(n) && n > 0 ? Math.round(n) : 0));
  const total = safe.reduce((acc, n) => acc + n, 0);
  if (total <= 0) return safe.map(() => 0);

  const shares = safe.map((n) => Math.floor((n * totalTargetBps) / total));
  const remainders = safe.map((n, index) => ({
    index,
    rem: (n * totalTargetBps) % total,
  }));

  const deficit = totalTargetBps - shares.reduce((acc, s) => acc + s, 0);
  remainders.sort((a, b) => b.rem - a.rem || a.index - b.index);
  for (let i = 0; i < deficit; i += 1) {
    shares[remainders[i].index] += 1;
  }
  return shares;
}
```

---

## 2. Shared Contract Primitives

### 2.1 TypeScript Interfaces

```ts
import type { ClearedStatus, ScheduleFrequency, TransactionSplit } from '../types/budget.ts';

export type CashFlowBucketKey = 'needs' | 'bills' | 'savings' | 'discretionary';

export type DrillDownScope =
  | 'category'
  | 'tier_bucket'
  | 'month_spending'
  | 'upcoming_bills'
  | 'unreviewed_transactions'
  | 'recurring_merchant'
  | 'cash_runway'
  | 'credit_cards';

export interface DrillDownRef {
  scope: DrillDownScope;
  title: string;
  month: string; // YYYY-MM
  categoryId?: string;
  bucket?: CashFlowBucketKey;
  accountId?: string;
  merchant?: string;
  txIds?: string[];
}

export type UnifiedProposalAction =
  | {
      type: 'move_money';
      month: string;
      fromId: string;
      toId: string;
      amountCents: number;
    }
  | {
      type: 'assign_rta';
      month: string;
      categoryId: string;
      amountCents: number;
    }
  | {
      type: 'create_schedule';
      accountId: string;
      payee: string;
      categoryId: string | null;
      amountCents: number;
      frequency: ScheduleFrequency;
      nextDate: string; // YYYY-MM-DD
    }
  | {
      type: 'navigate_triage';
      filterStatus: 'unreviewed' | 'uncategorized';
      accountId?: string;
    }
  | {
      type: 'open_simulator';
      presetMode: 'one_time_spend' | 'category_pct_cut' | 'income_delta';
      amountCents?: number;
      categoryId?: string;
    }
  | {
      type: 'acknowledge';
    };
```

### 2.2 Zod v4 Schemas

```ts
import { z } from 'zod';

export const IsoMonthSchema = z.string().regex(/^\d{4}-\d{2}$/);
export const IsoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const CashFlowBucketKeySchema = z.enum(['needs', 'bills', 'savings', 'discretionary']);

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
```

---

## 3. Unified Component Registry (`version: 1`)

### 3.1 `action_card` — Proactive Action Feed Card

Supports the 6 deterministic anomaly detectors:
- `cash_crunch`: Checking balance projected below safety cushion or `$0` before next payday.
- `subscription_creep`: Recurring merchant price increase or unscheduled recurring debit detected by `detectRecurringDrift`.
- `safe_to_spend_delta`: Significant change in monthly Ready to Assign / flex headroom vs. prior month or pace.
- `rebalance_overspent`: Cash or credit category overspending paired with a safe unprotected donor envelope.
- `upcoming_bill`: Scheduled bill due within lookahead horizon whose envelope balance is unfunded or partial.
- `unreviewed_batch`: Newly imported or MCP-logged unreviewed transactions awaiting triage.

#### TypeScript Interface

```ts
export type ActionCardKind =
  | 'cash_crunch'
  | 'subscription_creep'
  | 'safe_to_spend_delta'
  | 'rebalance_overspent'
  | 'upcoming_bill'
  | 'unreviewed_batch';

export type ActionCardSeverity = 'urgent' | 'suggestion' | 'insight';

export interface ActionCardProps {
  id: string;
  signature: string;
  kind: ActionCardKind;
  severity: ActionCardSeverity;
  title: string;
  rationale: string;
  impactSummary: string;
  headlineMetricCents: number;
  headlineMetricLabel: string;
  deltaCents?: number;
  deltaBps?: number;
  ctaLabel: string;
  secondaryCtaLabel?: string;
  action: UnifiedProposalAction;
  drillDownRef: DrillDownRef;
  metadata?: {
    count?: number;
    dueDate?: string; // YYYY-MM-DD
    categoryId?: string;
    accountId?: string;
    merchant?: string;
  };
}
```

#### Zod v4 Schema

```ts
export const ActionCardKindSchema = z.enum([
  'cash_crunch',
  'subscription_creep',
  'safe_to_spend_delta',
  'rebalance_overspent',
  'upcoming_bill',
  'unreviewed_batch',
]);

export const ActionCardSeveritySchema = z.enum(['urgent', 'suggestion', 'insight']);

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
```

#### JSON Schema (`draft/2020-12`)

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "santana-budget/components/action_card.v1.json",
  "type": "object",
  "additionalProperties": false,
  "required": [
    "id",
    "signature",
    "kind",
    "severity",
    "title",
    "rationale",
    "impactSummary",
    "headlineMetricCents",
    "headlineMetricLabel",
    "ctaLabel",
    "action",
    "drillDownRef"
  ],
  "properties": {
    "id": { "type": "string", "minLength": 1 },
    "signature": { "type": "string", "minLength": 1 },
    "kind": {
      "type": "string",
      "enum": [
        "cash_crunch",
        "subscription_creep",
        "safe_to_spend_delta",
        "rebalance_overspent",
        "upcoming_bill",
        "unreviewed_batch"
      ]
    },
    "severity": { "type": "string", "enum": ["urgent", "suggestion", "insight"] },
    "title": { "type": "string", "minLength": 1 },
    "rationale": { "type": "string", "minLength": 1 },
    "impactSummary": { "type": "string", "minLength": 1 },
    "headlineMetricCents": { "type": "integer" },
    "headlineMetricLabel": { "type": "string", "minLength": 1 },
    "deltaCents": { "type": "integer" },
    "deltaBps": { "type": "integer" },
    "ctaLabel": { "type": "string", "minLength": 1 },
    "secondaryCtaLabel": { "type": "string", "minLength": 1 },
    "action": {
      "oneOf": [
        {
          "type": "object",
          "additionalProperties": false,
          "required": ["type", "month", "fromId", "toId", "amountCents"],
          "properties": {
            "type": { "const": "move_money" },
            "month": { "type": "string", "pattern": "^\\d{4}-\\d{2}$" },
            "fromId": { "type": "string", "minLength": 1 },
            "toId": { "type": "string", "minLength": 1 },
            "amountCents": { "type": "integer", "minimum": 1 }
          }
        },
        {
          "type": "object",
          "additionalProperties": false,
          "required": ["type", "month", "categoryId", "amountCents"],
          "properties": {
            "type": { "const": "assign_rta" },
            "month": { "type": "string", "pattern": "^\\d{4}-\\d{2}$" },
            "categoryId": { "type": "string", "minLength": 1 },
            "amountCents": { "type": "integer", "minimum": 1 }
          }
        },
        {
          "type": "object",
          "additionalProperties": false,
          "required": ["type", "accountId", "payee", "categoryId", "amountCents", "frequency", "nextDate"],
          "properties": {
            "type": { "const": "create_schedule" },
            "accountId": { "type": "string", "minLength": 1 },
            "payee": { "type": "string", "minLength": 1 },
            "categoryId": { "type": ["string", "null"] },
            "amountCents": { "type": "integer" },
            "frequency": { "type": "string", "enum": ["weekly", "biweekly", "semimonthly", "monthly", "yearly", "once"] },
            "nextDate": { "type": "string", "pattern": "^\\d{4}-\\d{2}-\\d{2}$" }
          }
        },
        {
          "type": "object",
          "additionalProperties": false,
          "required": ["type", "filterStatus"],
          "properties": {
            "type": { "const": "navigate_triage" },
            "filterStatus": { "type": "string", "enum": ["unreviewed", "uncategorized"] },
            "accountId": { "type": "string", "minLength": 1 }
          }
        },
        {
          "type": "object",
          "additionalProperties": false,
          "required": ["type", "presetMode"],
          "properties": {
            "type": { "const": "open_simulator" },
            "presetMode": { "type": "string", "enum": ["one_time_spend", "category_pct_cut", "income_delta"] },
            "amountCents": { "type": "integer" },
            "categoryId": { "type": "string", "minLength": 1 }
          }
        },
        {
          "type": "object",
          "additionalProperties": false,
          "required": ["type"],
          "properties": { "type": { "const": "acknowledge" } }
        }
      ]
    },
    "drillDownRef": {
      "type": "object",
      "additionalProperties": false,
      "required": ["scope", "title", "month"],
      "properties": {
        "scope": {
          "type": "string",
          "enum": [
            "category",
            "tier_bucket",
            "month_spending",
            "upcoming_bills",
            "unreviewed_transactions",
            "recurring_merchant",
            "cash_runway",
            "credit_cards"
          ]
        },
        "title": { "type": "string", "minLength": 1 },
        "month": { "type": "string", "pattern": "^\\d{4}-\\d{2}$" },
        "categoryId": { "type": "string", "minLength": 1 },
        "bucket": { "type": "string", "enum": ["needs", "bills", "savings", "discretionary"] },
        "accountId": { "type": "string", "minLength": 1 },
        "merchant": { "type": "string", "minLength": 1 },
        "txIds": { "type": "array", "items": { "type": "string", "minLength": 1 } }
      }
    },
    "metadata": {
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "count": { "type": "integer", "minimum": 0 },
        "dueDate": { "type": "string", "pattern": "^\\d{4}-\\d{2}-\\d{2}$" },
        "categoryId": { "type": "string", "minLength": 1 },
        "accountId": { "type": "string", "minLength": 1 },
        "merchant": { "type": "string", "minLength": 1 }
      }
    }
  }
}
```

#### Deterministic Math Invariants (`action_card`)
- `headlineMetricCents` and `deltaCents` are exact integer cents from `budgetEngine.ts`, `cashFlowEngine.ts`, or `insightsEngine.ts`.
- `deltaBps` is computed via `computeBps(deltaCents, baselineCents)`.
- `move_money.amountCents` never exceeds the donor category's safe available balance above protected thresholds.

---

### 3.2 `cash_flow_map` — Sequence-Inspired Spatial Allocation

Maps monthly income inflows (`totalIncomeCents`) across the 4 canonical buckets (`needs`, `bills`, `savings`, `discretionary`) plus explicit surplus (`unallocatedCents`) or over-assignment deficit (`shortfallCents` / `isShortfall`).

#### Deterministic Mapping from `CategoryTier` & Group/Keyword Metadata
1. Exclude categories belonging to `isIncomeGroup` and exclude `isCreditCardPayment` categories (preventing double-counting funded card spending).
2. Classify each remaining category via `inferCategoryTier(cat, group)` (`src/engine/budgetEngine.ts`):
   - `tier === 'bill'` $\rightarrow$ **`bills`**
   - `tier === 'goal'` $\rightarrow$ **`savings`**
   - `tier === 'flex'` $\rightarrow$ test essential-needs pattern `/grocer|food|fuel|gas|transit|health|medical|child|daycare|pharma/i` against `${group?.name ?? ''} ${cat.name}` (matching `computeFinancialVitals` in `src/engine/budgetEngine.ts`):
     - match $\rightarrow$ **`needs`**
     - no match $\rightarrow$ **`discretionary`**

#### TypeScript Interface

```ts
export interface CashFlowMapNode {
  key: CashFlowBucketKey;
  label: string; // 'Needs' | 'Bills' | 'Savings' | 'Discretionary'
  allocatedCents: number; // integer >= 0 (sum of max(0, assigned) in month)
  spentCents: number; // integer >= 0 (sum of max(0, -activity) in month)
  remainingCents: number; // integer (sum of available in month; may be < 0)
  utilizationBps: number; // integer >= 0 (computeBps(spentCents, allocatedCents))
  shareBps: number; // integer 0..10000 (share of totalAllocatedCents)
  categoryCount: number; // integer >= 0
  drillDownRef: DrillDownRef;
}

export interface CashFlowMapProps {
  id: string;
  month: string; // YYYY-MM
  totalIncomeCents: number; // integer >= 0 (inflowsToRta for month)
  totalAllocatedCents: number; // integer >= 0 (strict sum of nodes.allocatedCents)
  totalSpentCents: number; // integer >= 0 (strict sum of nodes.spentCents)
  totalRemainingCents: number; // integer (strict sum of nodes.remainingCents)
  unallocatedCents: number; // integer >= 0: max(0, totalIncomeCents - totalAllocatedCents)
  shortfallCents: number; // integer >= 0: max(0, totalAllocatedCents - totalIncomeCents)
  isShortfall: boolean; // totalAllocatedCents > totalIncomeCents
  unallocatedShareBps: number; // integer 0..10000: computeBps(unallocatedCents, totalIncomeCents)
  nodes: [CashFlowMapNode, CashFlowMapNode, CashFlowMapNode, CashFlowMapNode];
}
```

#### Zod v4 Schema

```ts
export const CashFlowMapNodeSchema = z.object({
  key: CashFlowBucketKeySchema,
  label: z.string().min(1),
  allocatedCents: z.number().int().nonnegative(),
  spentCents: z.number().int().nonnegative(),
  remainingCents: z.number().int(),
  utilizationBps: z.number().int().nonnegative(),
  shareBps: z.number().int().min(0).max(10000),
  categoryCount: z.number().int().nonnegative(),
  drillDownRef: DrillDownRefSchema,
});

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
```

#### JSON Schema (`draft/2020-12`)

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "santana-budget/components/cash_flow_map.v1.json",
  "type": "object",
  "additionalProperties": false,
  "required": [
    "id",
    "month",
    "totalIncomeCents",
    "totalAllocatedCents",
    "totalSpentCents",
    "totalRemainingCents",
    "unallocatedCents",
    "shortfallCents",
    "isShortfall",
    "unallocatedShareBps",
    "nodes"
  ],
  "properties": {
    "id": { "type": "string", "minLength": 1 },
    "month": { "type": "string", "pattern": "^\\d{4}-\\d{2}$" },
    "totalIncomeCents": { "type": "integer", "minimum": 0 },
    "totalAllocatedCents": { "type": "integer", "minimum": 0 },
    "totalSpentCents": { "type": "integer", "minimum": 0 },
    "totalRemainingCents": { "type": "integer" },
    "unallocatedCents": { "type": "integer", "minimum": 0 },
    "shortfallCents": { "type": "integer", "minimum": 0 },
    "isShortfall": { "type": "boolean" },
    "unallocatedShareBps": { "type": "integer", "minimum": 0, "maximum": 10000 },
    "nodes": {
      "type": "array",
      "minItems": 4,
      "maxItems": 4,
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "key",
          "label",
          "allocatedCents",
          "spentCents",
          "remainingCents",
          "utilizationBps",
          "shareBps",
          "categoryCount",
          "drillDownRef"
        ],
        "properties": {
          "key": { "type": "string", "enum": ["needs", "bills", "savings", "discretionary"] },
          "label": { "type": "string", "minLength": 1 },
          "allocatedCents": { "type": "integer", "minimum": 0 },
          "spentCents": { "type": "integer", "minimum": 0 },
          "remainingCents": { "type": "integer" },
          "utilizationBps": { "type": "integer", "minimum": 0 },
          "shareBps": { "type": "integer", "minimum": 0, "maximum": 10000 },
          "categoryCount": { "type": "integer", "minimum": 0 },
          "drillDownRef": { "$ref": "santana-budget/components/action_card.v1.json#/properties/drillDownRef" }
        }
      }
    }
  }
}
```

#### Deterministic Math Invariants (`cash_flow_map`)
- Ordered nodes are always `[needs, bills, savings, discretionary]`.
- `totalAllocatedCents === nodes[0].allocatedCents + nodes[1].allocatedCents + nodes[2].allocatedCents + nodes[3].allocatedCents`.
- `totalSpentCents === nodes[0].spentCents + nodes[1].spentCents + nodes[2].spentCents + nodes[3].spentCents`.
- `totalRemainingCents === nodes[0].remainingCents + nodes[1].remainingCents + nodes[2].remainingCents + nodes[3].remainingCents`.
- When `totalAllocatedCents > 0`, `shareBps` is computed via `distributeShareBps(nodes.map(n => n.allocatedCents), 10000)`, guaranteeing:
  $$\sum_{i=0}^{3} \text{nodes}[i].\text{shareBps} === 10000$$
- When `totalAllocatedCents === 0`, every `nodes[i].shareBps === 0`.
- Income-vs-allocation conservation:
  $$\text{totalIncomeCents} - \text{totalAllocatedCents} === \text{unallocatedCents} - \text{shortfallCents}$$
  with $\text{unallocatedCents} \ge 0$, $\text{shortfallCents} \ge 0$, and at most one of them $> 0$.

---

### 3.3 `metric_block` — Composable KPI Block

#### TypeScript Interface

```ts
export type MetricUnit = 'currency_cents' | 'days' | 'percent_bps' | 'count';
export type MetricTone = 'positive' | 'negative' | 'neutral';

export interface MetricSparklinePoint {
  periodKey: string; // e.g. '2026-12' or '2026-12-07'
  label: string;
  value: number; // integer in parent MetricBlockProps.unit
  isCurrent?: boolean;
}

export interface MetricBlockProps {
  id: string;
  label: string;
  unit: MetricUnit;
  value: number; // integer
  deltaValue?: number; // integer in same unit
  deltaBps?: number; // integer basis points (signed)
  comparisonLabel?: string;
  tone: MetricTone;
  subtitle?: string;
  points?: MetricSparklinePoint[]; // max 6
  drillDownRef?: DrillDownRef;
}
```

#### Zod v4 Schema

```ts
export const MetricUnitSchema = z.enum(['currency_cents', 'days', 'percent_bps', 'count']);
export const MetricToneSchema = z.enum(['positive', 'negative', 'neutral']);

export const MetricSparklinePointSchema = z.object({
  periodKey: z.string().min(1),
  label: z.string().min(1),
  value: z.number().int(),
  isCurrent: z.boolean().optional(),
});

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
```

#### JSON Schema (`draft/2020-12`)

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "santana-budget/components/metric_block.v1.json",
  "type": "object",
  "additionalProperties": false,
  "required": ["id", "label", "unit", "value", "tone"],
  "properties": {
    "id": { "type": "string", "minLength": 1 },
    "label": { "type": "string", "minLength": 1 },
    "unit": { "type": "string", "enum": ["currency_cents", "days", "percent_bps", "count"] },
    "value": { "type": "integer" },
    "deltaValue": { "type": "integer" },
    "deltaBps": { "type": "integer" },
    "comparisonLabel": { "type": "string", "minLength": 1 },
    "tone": { "type": "string", "enum": ["positive", "negative", "neutral"] },
    "subtitle": { "type": "string" },
    "points": {
      "type": "array",
      "minItems": 1,
      "maxItems": 6,
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": ["periodKey", "label", "value"],
        "properties": {
          "periodKey": { "type": "string", "minLength": 1 },
          "label": { "type": "string", "minLength": 1 },
          "value": { "type": "integer" },
          "isCurrent": { "type": "boolean" }
        }
      }
    },
    "drillDownRef": { "$ref": "santana-budget/components/action_card.v1.json#/properties/drillDownRef" }
  }
}
```

#### Deterministic Math Invariants (`metric_block`)
- `value`, `deltaValue`, and `points[*].value` are all integers in the declared `unit`.
- When both `deltaValue` and baseline `prevValue !== 0` exist, `deltaBps === computeBps(deltaValue, Math.abs(prevValue))`.
- `points` length is strictly capped at `<= 6` (most recent 6 periods in chronological order).

---

### 3.4 `transaction_triage_table` — Copilot-Style Triage Register

#### TypeScript Interface

```ts
export type TriageFilterStatus =
  | 'all'
  | 'unreviewed'
  | 'uncategorized'
  | 'uncleared'
  | 'cleared'
  | 'reconciled';

export type TriageSortField = 'date' | 'amount' | 'payee' | 'reviewed';
export type SortDirection = 'asc' | 'desc';

export interface TransactionTriageSummary {
  totalCount: number; // integer >= 0
  unreviewedCount: number; // integer >= 0
  uncategorizedCount: number; // integer >= 0
  inflowCents: number; // integer >= 0
  outflowCents: number; // integer >= 0 (magnitude)
  netCents: number; // integer (inflowCents - outflowCents)
}

export interface TransactionTriageRow {
  id: string;
  accountId: string;
  accountName: string;
  date: string; // YYYY-MM-DD
  payee: string;
  memo: string;
  amountCents: number; // signed integer cents
  reviewed: boolean;
  cleared: ClearedStatus;
  categoryId: string | null;
  categoryName: string;
  suggestedCategoryId?: string | null;
  suggestedCategoryName?: string;
  splits?: TransactionSplit[];
  isSplit: boolean;
  isTransfer: boolean;
  transferAccountId?: string;
  linkedBillId?: string | null;
  idempotencyKey?: string | null;
}

export interface TransactionTriageTableProps {
  id: string;
  title: string;
  summary: TransactionTriageSummary;
  filter: {
    status: TriageFilterStatus;
    accountId?: string;
    categoryId?: string;
    searchQuery?: string;
  };
  sort: {
    field: TriageSortField;
    direction: SortDirection;
  };
  activeCursorId?: string | null;
  rows: TransactionTriageRow[];
}
```

#### Zod v4 Schema

```ts
export const TriageFilterStatusSchema = z.enum([
  'all',
  'unreviewed',
  'uncategorized',
  'uncleared',
  'cleared',
  'reconciled',
]);

export const TriageSortFieldSchema = z.enum(['date', 'amount', 'payee', 'reviewed']);
export const SortDirectionSchema = z.enum(['asc', 'desc']);

export const TransactionTriageSummarySchema = z.object({
  totalCount: z.number().int().nonnegative(),
  unreviewedCount: z.number().int().nonnegative(),
  uncategorizedCount: z.number().int().nonnegative(),
  inflowCents: z.number().int().nonnegative(),
  outflowCents: z.number().int().nonnegative(),
  netCents: z.number().int(),
});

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
```

#### JSON Schema (`draft/2020-12`)

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "santana-budget/components/transaction_triage_table.v1.json",
  "type": "object",
  "additionalProperties": false,
  "required": ["id", "title", "summary", "filter", "sort", "rows"],
  "properties": {
    "id": { "type": "string", "minLength": 1 },
    "title": { "type": "string", "minLength": 1 },
    "summary": {
      "type": "object",
      "additionalProperties": false,
      "required": ["totalCount", "unreviewedCount", "uncategorizedCount", "inflowCents", "outflowCents", "netCents"],
      "properties": {
        "totalCount": { "type": "integer", "minimum": 0 },
        "unreviewedCount": { "type": "integer", "minimum": 0 },
        "uncategorizedCount": { "type": "integer", "minimum": 0 },
        "inflowCents": { "type": "integer", "minimum": 0 },
        "outflowCents": { "type": "integer", "minimum": 0 },
        "netCents": { "type": "integer" }
      }
    },
    "filter": {
      "type": "object",
      "additionalProperties": false,
      "required": ["status"],
      "properties": {
        "status": { "type": "string", "enum": ["all", "unreviewed", "uncategorized", "uncleared", "cleared", "reconciled"] },
        "accountId": { "type": "string", "minLength": 1 },
        "categoryId": { "type": "string", "minLength": 1 },
        "searchQuery": { "type": "string" }
      }
    },
    "sort": {
      "type": "object",
      "additionalProperties": false,
      "required": ["field", "direction"],
      "properties": {
        "field": { "type": "string", "enum": ["date", "amount", "payee", "reviewed"] },
        "direction": { "type": "string", "enum": ["asc", "desc"] }
      }
    },
    "activeCursorId": { "type": ["string", "null"] },
    "rows": {
      "type": "array",
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "id",
          "accountId",
          "accountName",
          "date",
          "payee",
          "memo",
          "amountCents",
          "reviewed",
          "cleared",
          "categoryId",
          "categoryName",
          "isSplit",
          "isTransfer"
        ],
        "properties": {
          "id": { "type": "string", "minLength": 1 },
          "accountId": { "type": "string", "minLength": 1 },
          "accountName": { "type": "string", "minLength": 1 },
          "date": { "type": "string", "pattern": "^\\d{4}-\\d{2}-\\d{2}$" },
          "payee": { "type": "string", "minLength": 1 },
          "memo": { "type": "string" },
          "amountCents": { "type": "integer" },
          "reviewed": { "type": "boolean" },
          "cleared": { "type": "string", "enum": ["uncleared", "cleared", "reconciled"] },
          "categoryId": { "type": ["string", "null"] },
          "categoryName": { "type": "string", "minLength": 1 },
          "suggestedCategoryId": { "type": ["string", "null"] },
          "suggestedCategoryName": { "type": "string", "minLength": 1 },
          "splits": {
            "type": "array",
            "items": {
              "type": "object",
              "additionalProperties": false,
              "required": ["id", "categoryId", "memo", "amount"],
              "properties": {
                "id": { "type": "string", "minLength": 1 },
                "categoryId": { "type": ["string", "null"] },
                "memo": { "type": "string" },
                "amount": { "type": "integer" }
              }
            }
          },
          "isSplit": { "type": "boolean" },
          "isTransfer": { "type": "boolean" },
          "transferAccountId": { "type": "string", "minLength": 1 },
          "linkedBillId": { "type": ["string", "null"] },
          "idempotencyKey": { "type": ["string", "null"] }
        }
      }
    }
  }
}
```

#### Deterministic Math Invariants (`transaction_triage_table`)
- `summary` is computed over the **filtered** matching dataset (or full register when `status === 'all'`):
  - `summary.totalCount === rows.length` (when unpaginated; if sliced via `limit`, `summary` retains full filtered totals and `totalCount >= rows.length`).
  - `summary.inflowCents === sum(r.amountCents for r where r.amountCents > 0)`.
  - `summary.outflowCents === sum(Math.abs(r.amountCents) for r where r.amountCents < 0)`.
  - `summary.netCents === summary.inflowCents - summary.outflowCents`.
- For every split row (`isSplit === true`), `sum(splits.map(s => s.amount)) === amountCents`.
- `uncategorizedCount` counts non-transfer rows where `(!isSplit && categoryId === null)` OR `(isSplit && splits.some(s => s.categoryId === null))`.

---

### 3.5 `drill_down_drawer` — Reconciled Fly-In Drawer Payload

Resolves the reconciliation gap identified in `buildMonthDrilldownBlocks` (`src/engine/sduiTools.ts`), where slicing top-5 items left `itemsSumCents !== parentTotalCents`.

#### TypeScript Interface

```ts
export interface DrillDownLineItem {
  id: string;
  label: string;
  sublabel?: string;
  date?: string; // YYYY-MM-DD
  categoryId?: string | null;
  categoryName?: string;
  transactionId?: string;
  amountCents: number; // integer cents
  shareBps?: number; // integer 0..10000
  isOverflow?: boolean;
}

export interface DrillDownOverflowSummary {
  id: string; // 'overflow_remaining'
  label: string; // 'Other / Remaining'
  omittedCount: number; // integer > 0
  amountCents: number; // exact residual: parentTotalCents - sum(nonOverflowItems)
}

export interface DrillDownDrawerProps {
  id: string;
  title: string;
  subtitle: string;
  scope: DrillDownScope;
  parentTotalCents: number; // integer cents
  itemsSumCents: number; // integer cents
  mathVerified: boolean; // strictly itemsSumCents === parentTotalCents
  totalLineCount: number; // integer >= 0 (untruncated underlying count)
  items: DrillDownLineItem[];
  overflowRow?: DrillDownOverflowSummary;
}
```

#### Zod v4 Schema

```ts
export const DrillDownLineItemSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  sublabel: z.string().optional(),
  date: IsoDateSchema.optional(),
  categoryId: z.string().min(1).nullable().optional(),
  categoryName: z.string().min(1).optional(),
  transactionId: z.string().min(1).optional(),
  amountCents: z.number().int(),
  shareBps: z.number().int().min(0).max(10000).optional(),
  isOverflow: z.boolean().optional(),
});

export const DrillDownOverflowSummarySchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  omittedCount: z.number().int().positive(),
  amountCents: z.number().int(),
});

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
```

#### JSON Schema (`draft/2020-12`)

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "santana-budget/components/drill_down_drawer.v1.json",
  "type": "object",
  "additionalProperties": false,
  "required": [
    "id",
    "title",
    "subtitle",
    "scope",
    "parentTotalCents",
    "itemsSumCents",
    "mathVerified",
    "totalLineCount",
    "items"
  ],
  "properties": {
    "id": { "type": "string", "minLength": 1 },
    "title": { "type": "string", "minLength": 1 },
    "subtitle": { "type": "string" },
    "scope": {
      "type": "string",
      "enum": [
        "category",
        "tier_bucket",
        "month_spending",
        "upcoming_bills",
        "unreviewed_transactions",
        "recurring_merchant",
        "cash_runway",
        "credit_cards"
      ]
    },
    "parentTotalCents": { "type": "integer" },
    "itemsSumCents": { "type": "integer" },
    "mathVerified": { "type": "boolean" },
    "totalLineCount": { "type": "integer", "minimum": 0 },
    "items": {
      "type": "array",
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": ["id", "label", "amountCents"],
        "properties": {
          "id": { "type": "string", "minLength": 1 },
          "label": { "type": "string", "minLength": 1 },
          "sublabel": { "type": "string" },
          "date": { "type": "string", "pattern": "^\\d{4}-\\d{2}-\\d{2}$" },
          "categoryId": { "type": ["string", "null"] },
          "categoryName": { "type": "string", "minLength": 1 },
          "transactionId": { "type": "string", "minLength": 1 },
          "amountCents": { "type": "integer" },
          "shareBps": { "type": "integer", "minimum": 0, "maximum": 10000 },
          "isOverflow": { "type": "boolean" }
        }
      }
    },
    "overflowRow": {
      "type": "object",
      "additionalProperties": false,
      "required": ["id", "label", "omittedCount", "amountCents"],
      "properties": {
        "id": { "type": "string", "minLength": 1 },
        "label": { "type": "string", "minLength": 1 },
        "omittedCount": { "type": "integer", "minimum": 1 },
        "amountCents": { "type": "integer" }
      }
    }
  }
}
```

#### Deterministic Math Invariants (`drill_down_drawer`)
1. **Strict Reconciliation Invariant:**
   $$\sum_{i \in \text{items}} i.\text{amountCents} === \text{itemsSumCents} === \text{parentTotalCents}$$
   and `mathVerified === true` for all valid engine-produced payloads.
2. **Deterministic Overflow Aggregation:**
   - When `underlyingLines.length <= maxItems` (default `maxItems = 25`), all lines are emitted in `items` and `overflowRow` is `undefined`.
   - When `underlyingLines.length > maxItems`, the top `maxItems - 1` lines (sorted deterministically by `Math.abs(amountCents)` descending, then `date` descending, then `id` ascending) are kept, and the omitted tail (`omittedCount = underlyingLines.length - (maxItems - 1)`) is summed into a single overflow entry `{ id: 'overflow_remaining', label: 'Other / Remaining', omittedCount, amountCents: parentTotalCents - sum(topItems) }`.
   - That overflow entry is appended as the final element of `items` (with `isOverflow: true`) and mirrored in `overflowRow` (so UI never double-adds `overflowRow` on top of `items`).
3. **Split-Transaction Attribution:**
   - Category and tier drill-downs expand `tx.splits` into individual lines (`id: ${tx.id}_${splitIdx}`) and never double-count the parent `tx.amount`.
   - Refunds / positive inflows inside an expense category use signed cents consistent with `parentTotalCents` (positive expense magnitude for spending drill-downs: outflow `abs(line.amount)` positive, refund `-line.amount` negative, so `sum(items.amountCents)` matches net `spentCents`).

---

### 3.6 `what_if_simulator` — Unified ProjectionLab + Cash Runway Simulator

Unifies `FinancialVitalsPanel` (`src/engine/budgetEngine.ts:simulateWhatIf`) and `WhatIfSimCard` (`src/engine/sduiTools.ts:buildWhatIfSimBlocks`) into a single deterministic contract.

#### TypeScript Interfaces

```ts
export type WhatIfMode = 'category_pct_cut' | 'income_delta' | 'one_time_spend';

export interface WhatIfSimulatorInput {
  mode: WhatIfMode;
  selectedMonth: string; // YYYY-MM
  asOfDate: string; // YYYY-MM-DD
  /** Required when mode === 'category_pct_cut' */
  categoryId?: string;
  /** Integer basis points 0..10000 (e.g. 1500 = 15.00% cut) */
  cutBps?: number;
  /** Signed integer cents when mode === 'income_delta' */
  monthlyIncomeDeltaCents?: number;
  /** Non-negative integer cents when mode === 'one_time_spend' */
  oneTimeSpendCents?: number;
  scenarioLabel?: string;
}

export interface WhatIfCategoryOption {
  categoryId: string;
  name: string;
  baselineMonthlySpendCents: number; // integer >= 0 (3-month active avg or current month)
  availableCents: number; // integer
}

export interface WhatIfBaselineMetrics {
  liquidCashCents: number; // integer >= 0
  monthlyIncomeCents: number; // integer >= 0
  monthlyExpenseCents: number; // integer >= 0
  monthlyEssentialSpendCents: number; // integer >= 0
  monthlyNetCents: number; // integer
  runwayDays: number; // integer >= 0
  billsBeforePaydayCents: number; // integer >= 0
  safetyCushionCents: number; // integer >= 0
  prePaydayCashCents: number; // integer (liquidCashCents - billsBeforePaydayCents)
  nextPaydayDate: string | null; // YYYY-MM-DD | null
  nextPaydayAmountCents: number; // integer >= 0
}

export interface WhatIfProjectedMetrics {
  liquidCashCents: number; // integer >= 0
  monthlyIncomeCents: number; // integer >= 0
  monthlyExpenseCents: number; // integer >= 0
  monthlyEssentialSpendCents: number; // integer >= 0
  monthlyNetCents: number; // integer
  runwayDays: number; // integer >= 0
  runwayDeltaDays: number; // integer (projected.runwayDays - baseline.runwayDays)
  annualImpactCents: number; // integer
  prePaydayCashCents: number; // integer
  postPaydayCashCents: number; // integer
  cushionDeltaCents: number; // integer (projected.prePaydayCashCents - baseline.safetyCushionCents)
  runwayStatus: 'safe' | 'below_cushion' | 'overdraft';
  categorySavingsCents?: number; // integer >= 0 (for category_pct_cut)
  categoryAfterAvailableCents?: number; // integer
  runwayBarFillBps: number; // integer 0..10000
  cushionMarkerBps: number; // integer 0..10000
}

export interface WhatIfSimulatorProps {
  id: string;
  mode: WhatIfMode;
  scenarioLabel: string;
  selectedMonth: string; // YYYY-MM
  asOfDate: string; // YYYY-MM-DD
  accountName: string;
  slider: {
    min: number;
    max: number;
    step: number;
    value: number;
    unit: 'percent_bps' | 'currency_cents';
  };
  selectedCategoryId?: string;
  availableCategories: WhatIfCategoryOption[];
  baseline: WhatIfBaselineMetrics;
  projected: WhatIfProjectedMetrics;
  statusSummary: string;
}
```

#### Zod v4 Schema

```ts
export const WhatIfModeSchema = z.enum(['category_pct_cut', 'income_delta', 'one_time_spend']);

export const WhatIfSimulatorInputSchema = z.object({
  mode: WhatIfModeSchema,
  selectedMonth: IsoMonthSchema,
  asOfDate: IsoDateSchema,
  categoryId: z.string().min(1).optional(),
  cutBps: z.number().int().min(0).max(10000).optional(),
  monthlyIncomeDeltaCents: z.number().int().optional(),
  oneTimeSpendCents: z.number().int().nonnegative().optional(),
  scenarioLabel: z.string().min(1).optional(),
});

export const WhatIfCategoryOptionSchema = z.object({
  categoryId: z.string().min(1),
  name: z.string().min(1),
  baselineMonthlySpendCents: z.number().int().nonnegative(),
  availableCents: z.number().int(),
});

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
  nextPaydayDate: IsoDateSchema.nullable(),
  nextPaydayAmountCents: z.number().int().nonnegative(),
});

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
```

#### JSON Schema (`draft/2020-12`)

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "santana-budget/components/what_if_simulator.v1.json",
  "type": "object",
  "additionalProperties": false,
  "required": [
    "id",
    "mode",
    "scenarioLabel",
    "selectedMonth",
    "asOfDate",
    "accountName",
    "slider",
    "availableCategories",
    "baseline",
    "projected",
    "statusSummary"
  ],
  "properties": {
    "id": { "type": "string", "minLength": 1 },
    "mode": { "type": "string", "enum": ["category_pct_cut", "income_delta", "one_time_spend"] },
    "scenarioLabel": { "type": "string", "minLength": 1 },
    "selectedMonth": { "type": "string", "pattern": "^\\d{4}-\\d{2}$" },
    "asOfDate": { "type": "string", "pattern": "^\\d{4}-\\d{2}-\\d{2}$" },
    "accountName": { "type": "string", "minLength": 1 },
    "slider": {
      "type": "object",
      "additionalProperties": false,
      "required": ["min", "max", "step", "value", "unit"],
      "properties": {
        "min": { "type": "integer" },
        "max": { "type": "integer" },
        "step": { "type": "integer", "minimum": 1 },
        "value": { "type": "integer" },
        "unit": { "type": "string", "enum": ["percent_bps", "currency_cents"] }
      }
    },
    "selectedCategoryId": { "type": "string", "minLength": 1 },
    "availableCategories": {
      "type": "array",
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": ["categoryId", "name", "baselineMonthlySpendCents", "availableCents"],
        "properties": {
          "categoryId": { "type": "string", "minLength": 1 },
          "name": { "type": "string", "minLength": 1 },
          "baselineMonthlySpendCents": { "type": "integer", "minimum": 0 },
          "availableCents": { "type": "integer" }
        }
      }
    },
    "baseline": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "liquidCashCents",
        "monthlyIncomeCents",
        "monthlyExpenseCents",
        "monthlyEssentialSpendCents",
        "monthlyNetCents",
        "runwayDays",
        "billsBeforePaydayCents",
        "safetyCushionCents",
        "prePaydayCashCents",
        "nextPaydayDate",
        "nextPaydayAmountCents"
      ],
      "properties": {
        "liquidCashCents": { "type": "integer", "minimum": 0 },
        "monthlyIncomeCents": { "type": "integer", "minimum": 0 },
        "monthlyExpenseCents": { "type": "integer", "minimum": 0 },
        "monthlyEssentialSpendCents": { "type": "integer", "minimum": 0 },
        "monthlyNetCents": { "type": "integer" },
        "runwayDays": { "type": "integer", "minimum": 0 },
        "billsBeforePaydayCents": { "type": "integer", "minimum": 0 },
        "safetyCushionCents": { "type": "integer", "minimum": 0 },
        "prePaydayCashCents": { "type": "integer" },
        "nextPaydayDate": { "type": ["string", "null"], "pattern": "^\\d{4}-\\d{2}-\\d{2}$" },
        "nextPaydayAmountCents": { "type": "integer", "minimum": 0 }
      }
    },
    "projected": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "liquidCashCents",
        "monthlyIncomeCents",
        "monthlyExpenseCents",
        "monthlyEssentialSpendCents",
        "monthlyNetCents",
        "runwayDays",
        "runwayDeltaDays",
        "annualImpactCents",
        "prePaydayCashCents",
        "postPaydayCashCents",
        "cushionDeltaCents",
        "runwayStatus",
        "runwayBarFillBps",
        "cushionMarkerBps"
      ],
      "properties": {
        "liquidCashCents": { "type": "integer", "minimum": 0 },
        "monthlyIncomeCents": { "type": "integer", "minimum": 0 },
        "monthlyExpenseCents": { "type": "integer", "minimum": 0 },
        "monthlyEssentialSpendCents": { "type": "integer", "minimum": 0 },
        "monthlyNetCents": { "type": "integer" },
        "runwayDays": { "type": "integer", "minimum": 0 },
        "runwayDeltaDays": { "type": "integer" },
        "annualImpactCents": { "type": "integer" },
        "prePaydayCashCents": { "type": "integer" },
        "postPaydayCashCents": { "type": "integer" },
        "cushionDeltaCents": { "type": "integer" },
        "runwayStatus": { "type": "string", "enum": ["safe", "below_cushion", "overdraft"] },
        "categorySavingsCents": { "type": "integer", "minimum": 0 },
        "categoryAfterAvailableCents": { "type": "integer" },
        "runwayBarFillBps": { "type": "integer", "minimum": 0, "maximum": 10000 },
        "cushionMarkerBps": { "type": "integer", "minimum": 0, "maximum": 10000 }
      }
    },
    "statusSummary": { "type": "string", "minLength": 1 }
  }
}
```

#### Deterministic Math Invariants (`what_if_simulator`)
- **Pure Slider Re-evaluation:** On every slider drag (`onValueChange`), React invokes `simulateWhatIfScenario(state, nextInput)` from `src/engine/` instead of performing any inline subtraction/division.
- **Mode Calculations:**
  1. `category_pct_cut`:
     - `categorySavingsCents = Math.round((selectedCat.baselineMonthlySpendCents * cutBps) / 10000)`
     - `projected.monthlyExpenseCents = Math.max(0, baseline.monthlyExpenseCents - categorySavingsCents)`
     - `projected.monthlyEssentialSpendCents` decreases by `categorySavingsCents` only if `selectedCat` belongs to `'bills'` or `'needs'`, clamped at `>= 0`.
     - `projected.annualImpactCents = categorySavingsCents * 12`.
     - `projected.categoryAfterAvailableCents = selectedCat.availableCents + categorySavingsCents`.
  2. `income_delta`:
     - `projected.monthlyIncomeCents = Math.max(0, baseline.monthlyIncomeCents + monthlyIncomeDeltaCents)`
     - `projected.monthlyNetCents = baseline.monthlyNetCents + monthlyIncomeDeltaCents`
     - `projected.annualImpactCents = monthlyIncomeDeltaCents * 12`
     - `projected.postPaydayCashCents = baseline.prePaydayCashCents + Math.max(0, baseline.nextPaydayAmountCents + Math.round(monthlyIncomeDeltaCents / 2))` (or full delta if monthly pay cadence).
  3. `one_time_spend`:
     - `spend = Math.max(0, oneTimeSpendCents)`
     - `projected.liquidCashCents = Math.max(0, baseline.liquidCashCents - spend)`
     - `projected.prePaydayCashCents = baseline.prePaydayCashCents - spend`
     - `projected.postPaydayCashCents = projected.prePaydayCashCents + baseline.nextPaydayAmountCents`
     - `projected.cushionDeltaCents = projected.prePaydayCashCents - baseline.safetyCushionCents`
     - `projected.annualImpactCents = -spend`
     - `projected.categoryAfterAvailableCents` (if `categoryId` selected) `= selectedCat.availableCents - spend`.
- **Runway & Gauge Bps:**
  - `projected.runwayDays = projected.monthlyEssentialSpendCents > 0 ? Math.round((projected.liquidCashCents / projected.monthlyEssentialSpendCents) * 30) : 0`.
  - `projected.runwayDeltaDays = projected.runwayDays - baseline.runwayDays`.
  - `projected.runwayStatus = projected.prePaydayCashCents < 0 ? 'overdraft' : projected.prePaydayCashCents < baseline.safetyCushionCents ? 'below_cushion' : 'safe'`.
  - `runwayScale = Math.max(1, baseline.liquidCashCents, baseline.safetyCushionCents * 2)`:
    - `runwayBarFillBps = Math.max(0, Math.min(10000, computeBps(Math.max(0, projected.prePaydayCashCents), runwayScale)))`
    - `cushionMarkerBps = Math.max(0, Math.min(10000, computeBps(baseline.safetyCushionCents, runwayScale)))`.

---

## 4. Backward Compatibility & Existing SDUI Registry Mapping

Existing `src/engine/sduiContract.ts`, `tests/sduiContract.test.ts`, and `server/botOrchestrator.mjs` rely on 6 existing `version: 1` SDUI component names:
`kpi_delta`, `envelope_bar`, `mini_trend`, `tx_slice`, `rebalance_action`, `what_if_sim`.

### Compatibility Rules
1. **Non-Breaking Dual Registry (`SDUI_PROP_SCHEMAS`):**
   - Retain all 6 legacy component keys in `SDUI_PROP_SCHEMAS` (`src/engine/sduiContract.ts`) so `SduiResponseSchema.safeParse(...)`, `validateAndSanitizeBlock(...)`, `emitDeterministicScript(...)`, `routePromptDeterministically(...)`, `executeSduiTool(...)`, `server/botOrchestrator.mjs`, and `tests/sduiContract.test.ts` continue to pass unchanged.
   - Add the 6 unified component schemas to a unified map `UNIFIED_COMPONENT_SCHEMAS` (and merge into `SDUI_PROP_SCHEMAS` when Phase 2/3 activates unified Bot responses) while keeping `validateAndSanitizeBlock` strictly failing closed to `{ type: 'text', ... }` on invalid payloads.
2. **Legacy $\rightarrow$ Unified Mapping Table:**

| Legacy Block (`sduiContract.ts`) | Unified Component (`version: 1`) | Deterministic Adapter Mapping |
| :--- | :--- | :--- |
| `kpi_delta` | `metric_block` | `unit: 'currency_cents'`, `value: valueCents`, `deltaBps: Math.round(deltaPct * 100)`, `comparisonLabel`, `tone`, `subtitle`. |
| `mini_trend` | `metric_block` | `unit: 'currency_cents'`, `value: points[points.length - 1].amountCents`, `points: points.map(p => ({ periodKey: p.month, label: p.label, value: p.amountCents, isCurrent: p.isCurrent }))`, `tone: 'neutral'`. |
| `envelope_bar` | `cash_flow_map` node + `metric_block` / `drill_down_drawer` | Category progress maps to `cash_flow_map` tier bucket totals (`allocatedCents`, `spentCents`, `remainingCents`, `utilizationBps`) or single-category `metric_block` (`unit: 'currency_cents'`, `value: availableCents`). |
| `tx_slice` | `transaction_triage_table` (or `drill_down_drawer` when scoped to a parent total) | `rows` map to `TransactionTriageRow[]` (with `reviewed`, `cleared`, `categoryId`, `isSplit`, `isTransfer`) or `DrillDownLineItem[]` with reconciled `overflowRow`. |
| `rebalance_action` | `action_card` (`kind: 'rebalance_overspent'`) | `headlineMetricCents: amountCents`, `action: { type: 'move_money', month, fromId, toId, amountCents }`, `drillDownRef: { scope: 'category', categoryId: toId, month }`. |
| `what_if_sim` | `what_if_simulator` (`mode: 'one_time_spend'`) | Direct superset: preserves `currentCashCents`, `billsBeforePaydayCents`, `safetyCushionCents`, `nextPaydayDate`, `nextPaydayAmountCents`, plus adds `baseline`, `projected` (with `runwayBarFillBps`, `cushionMarkerBps`), `mode`, and `slider`. |

3. **`server/botOrchestrator.mjs` Continuity:**
   - Existing `OPENAI_TOOLS` (`get_monthly_summary`, `check_category`, `flag_subscriptions`, `suggest_rebalance`, `get_morning_pulse`, `simulate_what_if`) continue returning `suggestedBlocks` validated by `validateAndSanitizeBlock`.
   - New unified blocks returned by Phase 3 tools remain additive and pass the exact same `validateAndSanitizeBlock` boundary.

---

## 5. `Transaction.reviewed?: boolean` Data Model & MCP Parity Addendum

### 5.1 TypeScript Model (`src/types/budget.ts`)

Add optional `reviewed?: boolean` to `Transaction`:

```ts
export interface Transaction {
  id: string;
  accountId: string;
  date: string; // YYYY-MM-DD
  payee: string;
  categoryId: string | null;
  memo: string;
  amount: number; // integer cents (negative = outflow, positive = inflow)
  cleared: ClearedStatus;
  reviewed?: boolean;
  transferAccountId?: string;
  transferTransactionId?: string;
  splits?: TransactionSplit[];
  idempotencyKey?: string | null;
  occurredAt?: string | null;
  linkedBillId?: string | null;
  cashSweptCents?: number;
}
```

### 5.2 Legacy Inference & Mutation Rules

1. **Legacy Inference Helper (`isTransactionReviewed`):**
   ```ts
   export function isTransactionReviewed(tx: Pick<Transaction, 'reviewed' | 'cleared'>): boolean {
     if (tx.reviewed !== undefined) return tx.reviewed;
     return tx.cleared !== 'uncleared';
   }
   ```
   - Rationale: Existing pre-migration transactions with `cleared: 'cleared' | 'reconciled'` and `reviewed === undefined` do not flood the user's triage inbox, while `'uncleared'` rows surface for review.
2. **`applySaveTransaction` (`src/engine/transactionMutations.ts`):**
   - Extend `SaveTransactionInput` with `reviewed?: boolean`.
   - Preserve existing MCP metadata (`idempotencyKey`, `occurredAt`, `linkedBillId`, `cashSweptCents`).
   - Resolution rule:
     - Single transaction: `const resolvedReviewed = input.reviewed ?? oldTx?.reviewed ?? true;` (explicit UI saves mark `reviewed: true` unless overridden; legacy callers editing an existing row preserve `oldTx.reviewed` when `input.reviewed` is omitted).
     - Paired transfer: `primaryTx.reviewed = resolvedReviewed;` and `pairedTx.reviewed = input.reviewed ?? oldPair?.reviewed ?? resolvedReviewed;`.
3. **`importTransactionsBatch` (`src/store/BudgetContext.tsx`):**
   - Explicitly stamp `reviewed: tx.reviewed ?? false` on every CSV-imported row, even when the CSV bank feed marks `cleared: 'cleared'`.
4. **`reconcileAccount` (`src/store/BudgetContext.tsx`):**
   - When marking `'cleared'` transactions on `accountId` as `'reconciled'`, set `reviewed: true`.
   - When creating an auto-generated `'Reconciliation Balance Adjustment'` transaction, set `reviewed: true`.

### 5.3 Persistence & Supabase MCP Parity Matrix

| Layer | File | Required Change (Phase 2/3) |
| :--- | :--- | :--- |
| **Postgres Migration** | `supabase/migrations/<timestamp>_add_transaction_reviewed.sql` | `ALTER TABLE public.transactions ADD COLUMN IF NOT EXISTS reviewed boolean;` (nullable so legacy rows infer `cleared !== 'uncleared'`; new rows written explicitly). |
| **Web / Server DB** | `server/db.mjs` | `mapTransactionRow`: if `row.reviewed !== null && row.reviewed !== undefined`, set `tx.reviewed = Boolean(row.reviewed)`. `saveBudgetState` upsert: write `reviewed: t.reviewed ?? null`. |
| **MCP Engine Types** | `supabase/functions/finance-mcp/engine.ts` | Add `reviewed?: boolean` to `StoreTransaction` and `reviewed: boolean` to `PersistedTransactionRow`. |
| **MCP Transaction Logging** | `supabase/functions/finance-mcp/engine.ts` (`prepareLogTransaction`) | Set `reviewed: false` on agent/API-logged `newStoreTx`, `mirrorStoreTx`, and `dbRows` so MCP-ingested spends appear in the web unreviewed triage queue. |
| **MCP Store Reader** | `supabase/functions/finance-mcp/store.ts` (`mapDbTransaction`) | Map `reviewed: row.reviewed !== null && row.reviewed !== undefined ? Boolean(row.reviewed) : undefined`. |
| **MCP Tool Schema** | `supabase/functions/finance-mcp/index.ts` | Optionally expose `reviewed: z.boolean()` on `TransactionRecordShape` for `log_transaction` and `generate_daily_finance_brief`. |

---

## 6. Phase 1 $\rightarrow$ Phase 3 Deterministic Engine Function Signatures

All functions below reside in pure `.ts` modules under `src/engine/` with explicit `.ts` relative imports and zero DOM/React dependencies.

```ts
// 1. Unified Workspace Snapshot (replaces scattered component .reduce() calls)
export interface WorkspaceSnapshot {
  month: string; // YYYY-MM
  asOfDate: string; // YYYY-MM-DD
  readyToAssignCents: number;
  budgetCashCents: number;
  trackingCashCents: number;
  netAccountsCents: number;
  totalSpentCents: number;
  totalAssignedCents: number;
  totalUnderfundedCents: number;
  totalOverspentCashCents: number;
  totalOverspentCreditCents: number;
  unreviewedCount: number;
  uncategorizedCount: number;
  cashFlowMap: CashFlowMapProps;
  actionCards: ActionCardProps[];
  vitalsMetrics: MetricBlockProps[];
}

export function computeWorkspaceSnapshot(
  state: BudgetState,
  selectedMonth: string,
  asOfDate: string,
): WorkspaceSnapshot;

// 2. Cash-Flow Router
export function computeCashFlowMap(
  state: BudgetState,
  selectedMonth: string,
  monthData?: MonthComputed,
): CashFlowMapProps;

// 3. Proactive Insight Generator -> Action Cards
export function buildActionFeedCards(
  state: BudgetState,
  selectedMonth: string,
  asOfDate: string,
  options?: { maxCards?: number; includeDismissed?: boolean },
): ActionCardProps[];

// 4. Transaction Triage Table Builder
export interface TransactionTriageOptions {
  status?: TriageFilterStatus;
  accountId?: string;
  categoryId?: string;
  searchQuery?: string;
  sortField?: TriageSortField;
  sortDirection?: SortDirection;
  activeCursorId?: string | null;
  limit?: number;
}

export function buildTransactionTriageTable(
  state: BudgetState,
  options?: TransactionTriageOptions,
): TransactionTriageTableProps;

// 5. Reconciled Drill-Down Drawer Builder
export function buildDrillDownDrawerPayload(
  state: BudgetState,
  ref: DrillDownRef,
  options?: { maxItems?: number; asOfDate?: string },
): DrillDownDrawerProps;

// 6. Unified What-If Simulator
export function simulateWhatIfScenario(
  state: BudgetState,
  input: WhatIfSimulatorInput,
): WhatIfSimulatorProps;
```

---

## 7. Edge-Case Verification Matrix (Mandatory Test Suite Targets)

Every engine function above must be verified in `node --test tests/*.test.ts` against the following edge cases before UI wiring:

| Edge Case | Scenario & Input | Expected Deterministic Behavior |
| :--- | :--- | :--- |
| **`$0` Balances & Zero Income** | Empty/fresh budget with `$0` checking, `$0` income, `$0` assigned, `$0` spent. | No `NaN`, `Infinity`, or divide-by-zero; `computeBps(0, 0) === 0`; `cash_flow_map` has `shareBps === 0` on all 4 nodes; `runwayDays === 0`; `drill_down_drawer.mathVerified === true`. |
| **`$1,000,000+` Values** | High-value balances (`125_000_000` cents = `$1.25M`, `500_000_000` cents = `$5.00M`), large splits & annual projections. | Exact integer arithmetic without float rounding drift; `shareBps` sums strictly to `10000`; `annualImpactCents` stays exact integer; `Number.isSafeInteger(...) === true` on all outputs. |
| **Negative Cash Flow** | Monthly outflows (`650_000` cents) exceed monthly inflows (`400_000` cents); negative `availableCents`; `totalAllocatedCents > totalIncomeCents`. | `cash_flow_map.isShortfall === true`, `shortfallCents === 250_000`, `unallocatedCents === 0`; `what_if_simulator.projected.monthlyNetCents < 0` and `runwayStatus === 'overdraft'` when pre-payday < `0`. |
| **Leap Years (`2024-02-29`, `2028-02-29`)** | Monthly/yearly schedule anchored on `2024-01-31` $\rightarrow$ `2024-02-29`; yearly schedule on `2024-02-29` $\rightarrow$ `2025-02-28` vs. `2028-02-29`; `getMonthPacePct('2024-02', '2024-02-29')`. | `advanceScheduleDate` clamps UTC month-end cleanly (`2024-02-29`, `2028-02-29`, `2025-02-28`); `getMonthPacePct('2024-02', '2024-02-29') === 100`; `daysBetweenISO` counts 29 days in Feb 2024/2028. |
| **Partial Pay Periods** | `asOfDate` mid-cycle (e.g., 3 days before next biweekly paycheck with 2 bills due between `asOfDate` and payday, or 0 paychecks remaining in 30d horizon). | `billsBeforePaydayCents` includes bills in `[asOfDate, nextPaydayDate)` only; when `nextPaydayDate === null`, `nextPaydayAmountCents === 0` and `postPaydayCashCents === prePaydayCashCents`. |
| **Split Transactions** | Multi-leg split spanning `bills` + `needs` + `discretionary` + `categoryId: null` RTA leg, with refunds (`> 0` split leg). | `cash_flow_map` and `drill_down_drawer` attribute each split leg to its own bucket/category without double-counting parent `tx.amount`; `transaction_triage_table` preserves `splits[]`, `isSplit: true`, and flags `uncategorizedCount` if any split has `categoryId === null`. |
| **Uncategorized & Unreviewed Rows** | CSV-imported cleared row (`cleared: 'cleared', reviewed: false, categoryId: null`), MCP row (`cleared: 'uncleared', reviewed: false`), legacy row (`cleared: 'reconciled', reviewed: undefined`). | `isTransactionReviewed` returns `false`, `false`, `true` respectively; `summary.unreviewedCount === 2`, `summary.uncategorizedCount === 1` (assuming MCP row is categorized); `buildActionFeedCards` emits `unreviewed_batch` card with `navigate_triage` action. |
