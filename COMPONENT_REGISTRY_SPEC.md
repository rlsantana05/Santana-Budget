# Santana Budget — Unified Component Registry Specification

> **Status:** Phase 1 Design & Data Contract Specification (Canonical)  
> **Schema Version:** `version: 1`  
> **Design Tokens Reference:** [DESIGN.md](./DESIGN.md)  
> **Dependencies:** `zod` (`^4.6.7`), JSON Schema `draft/2020-12`, `@ui-sdk/react` (`v0.1.0-beta.17`), pure `src/engine/` modules (explicit `.ts` relative imports).

---

## 1. Architectural Invariants & Global Component Rules

1. **Zero Client-Side / Zero LLM Financial Math:**
   - React components (`src/components/**`) and LLM orchestrators (`server/botOrchestrator.mjs`) **never** compute sums, averages, percentages, ratios, projections, bar fill widths, or deltas.
   - All monetary values arrive in **integer cents** (`*Cents`), and all percentages/shares/deltas/gauge positions arrive in **integer basis points** (`*Bps`, where `10000` = `100.00%`, `1` = `0.01%`), rendered via pure display/CSS formatters in `src/utils/format.ts` (`formatCents`, `formatBps`, `bpsToCssPercent`, `formatShortDate` — where `formatBps(bps, { signed?: boolean })` formats human-readable `%` and `bpsToCssPercent(bps)` outputs an unsigned CSS percentage string e.g. `"42.5%"` for bar widths/markers).
   - Safe integer range check: `amountCents * 10000` stays within IEEE-754 `Number.MAX_SAFE_INTEGER` (`9,007,199,254,740,991`), supporting balances up to `~$900B` with zero floating-point rounding drift.
2. **Strict Registry Composition & Visual Consistency:**
   - Every view (`Workspace`, `Budget`, `Accounts`, `Paycheck/Cash`, `Reports`, `Bot`) composes strictly from the 6 registered blocks below—never ad-hoc one-off cards.
   - Surfaces use `background: var(--surface)`, `border: 1px solid var(--border)`, `border-radius: var(--radius-card)` (`6px`) or `var(--radius-table)` (`4px`), and `box-shadow: var(--shadow-card)` (`none`).
   - Every numeric figure uses `tabular-nums`; table/comparison amounts align `text-right`.
3. **Unified Click-to-Drill-Down:**
   - `action_card`, `cash_flow_map` nodes, `metric_block`, and `transaction_triage_table` rows invoke `onDrillDown(ref: DrillDownRef)` to open `drill_down_drawer` (`@ui-sdk/react/drawer`) with guaranteed reconciliation (`itemsSumCents === parentTotalCents`) and focus restoration on close.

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

### 2.1 TypeScript & Zod v4 Primitives

```ts
import { z } from 'zod';
import type { ClearedStatus, ScheduleFrequency, TransactionSplit } from '../types/budget.ts';

export const IsoMonthSchema = z.string().regex(/^\d{4}-\d{2}$/);
export const IsoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export type CashFlowBucketKey = 'needs' | 'bills' | 'savings' | 'discretionary';
export const CashFlowBucketKeySchema = z.enum(['needs', 'bills', 'savings', 'discretionary']);

export type DrillDownScope =
  | 'category'
  | 'tier_bucket'
  | 'month_spending'
  | 'upcoming_bills'
  | 'unreviewed_transactions'
  | 'recurring_merchant'
  | 'cash_runway'
  | 'credit_cards';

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

- **User Decision Answered:** *"What needs my attention right now, and can I fix it in one click?"*
- **Supported Deterministic Kinds:** `cash_crunch`, `subscription_creep`, `safe_to_spend_delta`, `rebalance_overspent`, `upcoming_bill`, `unreviewed_batch`.

#### TypeScript & Zod v4 Contract

```ts
export type ActionCardKind =
  | 'cash_crunch'
  | 'subscription_creep'
  | 'safe_to_spend_delta'
  | 'rebalance_overspent'
  | 'upcoming_bill'
  | 'unreviewed_batch';

export type ActionCardSeverity = 'urgent' | 'suggestion' | 'insight';

export interface RebalancePreview {
  fromName: string;
  toName: string;
  fromBeforeCents: number;
  fromAfterCents: number;
  toBeforeCents: number;
  toAfterCents: number;
}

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
  rebalancePreview?: RebalancePreview;
  metadata?: {
    count?: number;
    dueDate?: string; // YYYY-MM-DD
    categoryId?: string;
    accountId?: string;
    merchant?: string;
  };
}

export const ActionCardKindSchema = z.enum([
  'cash_crunch',
  'subscription_creep',
  'safe_to_spend_delta',
  'rebalance_overspent',
  'upcoming_bill',
  'unreviewed_batch',
]);

export const ActionCardSeveritySchema = z.enum(['urgent', 'suggestion', 'insight']);

export const RebalancePreviewSchema = z.object({
  fromName: z.string().min(1),
  toName: z.string().min(1),
  fromBeforeCents: z.number().int(),
  fromAfterCents: z.number().int(),
  toBeforeCents: z.number().int(),
  toAfterCents: z.number().int(),
});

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
    "rebalancePreview": {
      "type": "object",
      "additionalProperties": false,
      "required": ["fromName", "toName", "fromBeforeCents", "fromAfterCents", "toBeforeCents", "toAfterCents"],
      "properties": {
        "fromName": { "type": "string", "minLength": 1 },
        "toName": { "type": "string", "minLength": 1 },
        "fromBeforeCents": { "type": "integer" },
        "fromAfterCents": { "type": "integer" },
        "toBeforeCents": { "type": "integer" },
        "toAfterCents": { "type": "integer" }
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

#### Math Invariants, Visual Anatomy & States (`action_card`)
- **Math:** `headlineMetricCents`, `deltaCents`, and `rebalancePreview.*Cents` are exact integer cents from `src/engine/`; `deltaBps === computeBps(deltaCents, baselineCents)`. `move_money.amountCents` never exceeds the donor's safe available balance.
- **Anatomy:** `p-4`, `rounded-[6px]`, `--surface`, `1px solid var(--border)`. Header shows leading `24px` (`rounded-[4px]`) status badge (`--warning-bg`/`--danger-bg`/`--accent-soft`), `11px` uppercase kind label, and signed tag. Body shows `14px–15px` title, max-2-line rationale, and optional `--surface-nested` (`rounded-[4px]`) before/after diff strip sourced strictly from `rebalancePreview`. Footer shows `--radius-pill` primary CTA (`--ink-cta`, `32px` desktop / `44px` mobile), secondary `Inspect` pill (`drillDownRef`), and `Dismiss`.
- **States:**
  - `default`: Neutral `--surface`; severity expressed solely via badge + signed delta text (never card-wide gradients).
  - `applied`: Replaces action buttons with calm `--positive-bg` confirmation (`Check` + `Applied · Undo`) while retaining before/after figures.
  - `loading`: `min-height: 152px` shell with `96px × 12px` eyebrow, `75% × 16px` title, `90% × 12px` rationale, and two `88px × 32px` pill skeletons (`--control-bg`).
  - `empty`: Single-row `min-height: 72px` calm confirmation card (`--positive` check, `"All envelopes on pace — no urgent actions"`, `"Ask CFO Bot"` secondary pill).
  - `error`: `border-color: var(--danger)`, `--danger-bg` icon, `"Could not load action recommendations"`, `"Retry"` pill.
- **Accessibility & Mobile:** `<article aria-labelledby="...">`; `< 640px` stacks footer pills to full-width `min-h-[44px]`.

---

### 3.2 `cash_flow_map` — Sequence-Inspired Spatial Allocation

- **User Decision Answered:** *"Where does every dollar of income route (Needs -> Bills -> Savings -> Discretionary), and how much breathing room remains?"*
- **Deterministic Category Mapping:**
  1. Exclude `isIncomeGroup` and `isCreditCardPayment` categories (preventing double-counting funded card spending).
  2. Classify via `inferCategoryTier(cat, group)` (`src/engine/budgetEngine.ts`):
     - `tier === 'bill'` $\rightarrow$ **`bills`**
     - `tier === 'goal'` $\rightarrow$ **`savings`**
     - `tier === 'flex'` $\rightarrow$ match `/grocer|food|fuel|gas|transit|health|medical|child|daycare|pharma/i` on `${group?.name ?? ''} ${cat.name}`: match $\rightarrow$ **`needs`**, else **`discretionary`**.

#### TypeScript & Zod v4 Contract

```ts
export interface CashFlowMapNode {
  key: CashFlowBucketKey;
  label: string; // 'Needs' | 'Bills' | 'Savings' | 'Discretionary'
  allocatedCents: number; // integer >= 0 (sum of max(0, assigned) in month)
  spentCents: number; // integer >= 0 (sum of max(0, -activity) in month)
  remainingCents: number; // integer (sum of available in month; may be < 0)
  utilizationBps: number; // integer >= 0 (computeBps(spentCents, allocatedCents))
  utilizationBarFillBps: number; // integer 0..10000 (min(10000, utilizationBps))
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
          "utilizationBarFillBps",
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
          "utilizationBarFillBps": { "type": "integer", "minimum": 0, "maximum": 10000 },
          "shareBps": { "type": "integer", "minimum": 0, "maximum": 10000 },
          "categoryCount": { "type": "integer", "minimum": 0 },
          "drillDownRef": { "$ref": "santana-budget/components/action_card.v1.json#/properties/drillDownRef" }
        }
      }
    }
  }
}
```

#### Math Invariants, Visual Anatomy & States (`cash_flow_map`)
- **Math:**
  - `nodes` order is strictly `[needs, bills, savings, discretionary]`.
  - `totalAllocatedCents`, `totalSpentCents`, and `totalRemainingCents` equal the exact sum of the 4 nodes.
  - When `totalAllocatedCents > 0`, `shareBps` uses `distributeShareBps(..., 10000)` so $\sum_{i=0}^{3} \text{shareBps}_i === 10000$; otherwise all `shareBps === 0`.
  - Conservation: `totalIncomeCents - totalAllocatedCents === unallocatedCents - shortfallCents` with `unallocatedCents >= 0`, `shortfallCents >= 0`, and at most one $> 0$.
- **Anatomy:** `p-5` desktop / `p-4` mobile, `--surface`, `rounded-[6px]`, `1px solid var(--border)`. Header shows period title + right-aligned `--radius-pill` routing summary (`Unassigned: $X` or `Shortfall: -$X` in `--warning` / `--danger`, or `100% routed`). Desktop layout renders an Income source node (`totalIncomeCents`) connected via `1.5px` SVG Bézier paths (`--border-strong`, highlighted `--accent` on node hover/focus) to the 4 bucket nodes (`Needs`, `Bills`, `Savings`, `Discretionary`). Each bucket node is a clickable `<button>` (`rounded-[6px]`, `--surface-nested`) displaying `label`, `formatBps(shareBps)`, `allocatedCents`, `spentCents`, `remainingCents`, and a `4px` utilization bar whose CSS width is strictly `bpsToCssPercent(node.utilizationBarFillBps)` (zero client `Math.min` or `/ 100`). Clicking opens `drill_down_drawer` for `node.drillDownRef`.
- **States:**
  - `default`: Populated 4-bucket flow; nodes with `remainingCents < 0` show a `6px` `--danger` dot + negative remaining value.
  - `loading`: Card shell (`min-height: 196px`) with source skeleton + 4 equal bucket node skeletons (`height: 112px`, `rounded-[6px]`, `--control-bg`).
  - `empty`: Shown when `totalIncomeCents === 0 && totalAllocatedCents === 0 && totalSpentCents === 0`: centered `--surface-nested` well (`min-height: 140px`) with `"No cash-flow activity recorded for this month"` + `"Add Paycheck"` and `"Import CSV"` pills.
  - `error`: Inline `--danger-bg` notice (`"Cash-flow routing unavailable"`) + `"Reload"` pill.
- **Accessibility & Mobile:** `role="region" aria-label="Monthly cash-flow routing map"`, `aria-hidden="true"` on SVG connectors, descriptive `aria-label` on each node `<button>`. Tablet (`640–1023px`) renders Income header -> 2×2 node grid; Mobile (`< 640px`) collapses into a vertical connected stack (`Income` -> `Needs` -> `Bills` -> `Savings` -> `Discretionary`) with centered `14px` down arrows.

---

### 3.3 `metric_block` — Composable KPI Block

- **User Decision Answered:** Instant 2-second scan for **Safe-to-Spend**, **Unreviewed Count**, **Cash Runway (Days)**, and **Next Payday Cushion**.

#### TypeScript & Zod v4 Contract

```ts
export type MetricUnit = 'currency_cents' | 'days' | 'percent_bps' | 'count';
export type MetricTone = 'positive' | 'negative' | 'neutral';

export interface MetricSparklinePoint {
  periodKey: string;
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

#### Math Invariants, Visual Anatomy & States (`metric_block`)
- **Math:** `value`, `deltaValue`, and `points[*].value` are integers in `unit`; `deltaBps === computeBps(deltaValue, Math.abs(prevValue))` when baseline `prevValue !== 0`; `points.length <= 6`.
- **Anatomy:** Interactive `<button type="button">` (`p-4`, `rounded-[6px]`, `--surface`, `1px solid var(--border)`). Row 1: label (`12px`, `--text-secondary`) + `ChevronRight` (`14px`) or `6px` `--triage-unreviewed` dot. Row 2: `.font-hero-num` (`24px–32px`) or `.font-mono-num` (`20px–24px`), `tabular-nums`. Row 3: delta pill (`--positive-bg`/`--danger-bg`) + `comparisonLabel`.
- **States:** `default` (flat surface, no radial glow), `active` (`--accent` border + `--accent-soft` tint while its `drill_down_drawer` is open), `loading` (`104px` height with 3 skeleton bars), `empty` (`0` unreviewed shows `--positive` `"All caught up"`; missing payday shows `"—"` + `"Set payday →"`), `error` (`"Unavailable"` + `"Retry"` pill preserving `104px` height).
- **Accessibility & Mobile:** `aria-expanded` + `aria-controls` when linked to drawer; `< 640px` collapses 4-column strip into `grid-cols-2 gap-3` (`min-h-[96px]`).

---

### 3.4 `transaction_triage_table` — Copilot-Style Triage Register

- **User Decision Answered:** *"What hit my accounts since yesterday, is each category right, and have I reviewed it?"*

#### TypeScript & Zod v4 Contract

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
  totalCount: number;
  unreviewedCount: number;
  uncategorizedCount: number;
  inflowCents: number;
  outflowCents: number;
  netCents: number;
}

export interface TransactionTriageRow {
  id: string;
  accountId: string;
  accountName: string;
  date: string; // YYYY-MM-DD
  payee: string;
  memo: string;
  amountCents: number;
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

#### Math Invariants, Visual Anatomy & States (`transaction_triage_table`)
- **Math:** `summary` totals (`totalCount`, `unreviewedCount`, `uncategorizedCount`, `inflowCents`, `outflowCents`, `netCents = inflowCents - outflowCents`) are computed strictly by `src/engine/` over the full filtered dataset (even if `rows` is capped by `limit`). Split rows guarantee `sum(splits.amount) === amountCents`.
- **Anatomy:** `rounded-[4px]` (`--radius-table`) table frame inside `--surface`. Toolbar uses `@ui-sdk/react/tabs` (`All`, `Unreviewed (N)`, `Uncategorized`) + status `@ui-sdk/react/select` (`Uncleared`, `Cleared`, `Reconciled`) + search (`/` shortcut) + `?` shortcut legend `@ui-sdk/react/popover`. Desktop 7-column layout (`Select/Dot`, `Date`, `Payee/Memo`, `Category` inline `@ui-sdk/react/select`, `Account`, `Status`, right-aligned `Amount`). Sticky `--radius-pill` bulk action bar appears when `selectedIds.size > 0`.
- **States:** `default`, `hover`, `keyboard-focused` (`J`/`K`, `1.5px solid var(--row-focused)` + `2px` `--accent` left bar), `selected` (`X`, `--row-selected`), `editing-category` (`C`), `loading` (6×`44px` row skeletons), `empty` (`"Inbox zero — all transactions reviewed"` in `Unreviewed` tab), `error` (`--danger-bg` strip + `"Retry"`).
- **Accessibility & Mobile:** `aria-activedescendant` + `aria-live="polite"` triage announcements. `< 640px` stacks into 2-line ledger cards (`min-h-[60px]`) keeping **Payee, Category, and Amount always visible** + `44px` tap-friendly `"Review"` pill.

---

### 3.5 `drill_down_drawer` — Reconciled Fly-In Drawer

- **User Decision Answered:** *"Exactly which transactions, bills, or splits make up this number, and what can I adjust right here?"*

#### TypeScript & Zod v4 Contract

```ts
export interface DrillDownLineItem {
  id: string;
  label: string;
  sublabel?: string;
  date?: string; // YYYY-MM-DD
  categoryId?: string | null;
  categoryName?: string;
  transactionId?: string;
  amountCents: number;
  shareBps?: number; // 0..10000
  isOverflow?: boolean;
}

export interface DrillDownOverflowSummary {
  id: string; // 'overflow_remaining'
  label: string; // 'Other / Remaining'
  omittedCount: number; // > 0
  amountCents: number;
}

export interface DrillDownDrawerProps {
  id: string;
  title: string;
  subtitle: string;
  scope: DrillDownScope;
  parentTotalCents: number;
  itemsSumCents: number;
  mathVerified: boolean;
  totalLineCount: number;
  items: DrillDownLineItem[];
  overflowRow?: DrillDownOverflowSummary;
}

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

#### Math Invariants, Visual Anatomy & States (`drill_down_drawer`)
- **Math:**
  - **Strict Reconciliation Invariant:** `sum(items.amountCents) === itemsSumCents === parentTotalCents` and `mathVerified === true`.
  - **Scope Sign Convention (Zero Sign Mismatch):**
    - *Outflow-magnitude scopes* (`category`, `tier_bucket`, `month_spending`, `upcoming_bills`, `recurring_merchant`, `credit_cards`): `parentTotalCents` represents net spend/outflow magnitude (`-activity` for category/tier spend, positive for net outflow) and every line item uses outflow-positive cents (`outflow = Math.abs(line.amount)`, refund/credit `= -line.amount` negative). Including refund lines in `underlyingLines` guarantees `sum(items.amountCents) === parentTotalCents` and ensures overflow residuals keep the exact same sign convention.
    - *Signed-ledger scopes* (`unreviewed_transactions`, `cash_runway`): `parentTotalCents` and `items[*].amountCents` both use signed ledger cents (inflows `> 0`, outflows `< 0`).
  - When `underlyingLines.length > maxItems` (default `25`), the top `maxItems - 1` lines (sorted by `Math.abs(amountCents)` desc, `date` desc, `id` asc) are kept, and remaining items fold into `{ id: 'overflow_remaining', label: 'Other / Remaining', omittedCount, amountCents: parentTotalCents - sum(topItems) }` appended as the final `items` entry (`isOverflow: true`) and mirrored in `overflowRow` (UI never adds `overflowRow` twice).
  - Split transactions expand per split leg (`${tx.id}_${splitIdx}`) without double-counting the parent `tx.amount`.
- **Anatomy:** Built strictly on `@ui-sdk/react/drawer` (`Drawer`, `DrawerBackdrop`, `DrawerContent`, `DrawerTitle`, `DrawerDescription`, `DrawerClose`, `DrawerHandle`). Desktop: `side="right"`, `w-[500px] max-w-[92vw] h-full`, `rounded-l-[8px]`, `--shadow-sheet`. Mobile (`< 640px`): `side="bottom"`, `h-[92dvh] max-h-[92dvh]`, `snapPoints={[0.55, 0.92]}`, `DrawerHandle`, `rounded-t-[12px]`. Three-zone shell: sticky header, scrollable body (`min-h-0 flex-1 overflow-y-auto`, `data-drawer-no-drag` on sliders/charts), sticky footer with verified subtotal (`itemsSumCents`) and pill CTAs.
- **States:** `default`, `loading` (`56px` summary skeleton + 5×`42px` row skeletons), `empty` (`"No line items for this selection"` + `"Close"` pill), `error` (`--danger-bg` banner + `"Retry"`), `unsaved-dirty` (`dismissible={false}` with `"Discard"`/`"Save"` confirmation).
- **Accessibility:** Automatic focus trap (`modal={true}`), `Esc` close, focus restoration to triggering element, keyboard `DrawerHandle` snap navigation on mobile.

---

### 3.6 `what_if_simulator` — Unified ProjectionLab + Cash Runway Simulator

- **User Decision Answered:** *"What happens to my pre-payday cushion, monthly surplus, and cash runway if I cut a category by X%, change income, or make a purchase today?"*

#### TypeScript & Zod v4 Contract

```ts
export type WhatIfMode = 'category_pct_cut' | 'income_delta' | 'one_time_spend';

export interface WhatIfSimulatorInput {
  mode: WhatIfMode;
  selectedMonth: string; // YYYY-MM
  asOfDate: string; // YYYY-MM-DD
  categoryId?: string; // required when mode === 'category_pct_cut'
  cutBps?: number; // 0..10000 (e.g. 1500 = 15.00% cut)
  monthlyIncomeDeltaCents?: number; // signed integer cents
  oneTimeSpendCents?: number; // >= 0 integer cents
  scenarioLabel?: string;
}

export interface WhatIfCategoryOption {
  categoryId: string;
  name: string;
  baselineMonthlySpendCents: number;
  availableCents: number;
}

export interface WhatIfBaselineMetrics {
  liquidCashCents: number;
  monthlyIncomeCents: number;
  monthlyExpenseCents: number;
  monthlyEssentialSpendCents: number;
  monthlyNetCents: number;
  runwayDays: number;
  billsBeforePaydayCents: number;
  safetyCushionCents: number;
  prePaydayCashCents: number;
  maxSafeSpendCents: number; // integer >= 0: max(0, prePaydayCashCents - safetyCushionCents)
  nextPaydayDate: string | null;
  nextPaydayAmountCents: number;
}

export interface WhatIfProjectedMetrics {
  liquidCashCents: number;
  monthlyIncomeCents: number;
  monthlyExpenseCents: number;
  monthlyEssentialSpendCents: number;
  monthlyNetCents: number;
  runwayDays: number;
  runwayDeltaDays: number;
  annualImpactCents: number;
  prePaydayCashCents: number;
  postPaydayCashCents: number;
  cushionDeltaCents: number;
  runwayStatus: 'safe' | 'below_cushion' | 'overdraft';
  categorySavingsCents?: number;
  categoryAfterAvailableCents?: number;
  runwayBarFillBps: number; // 0..10000
  cushionMarkerBps: number; // 0..10000
}

export interface WhatIfSimulatorProps {
  id: string;
  mode: WhatIfMode;
  scenarioLabel: string;
  selectedMonth: string;
  asOfDate: string;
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
  maxSafeSpendCents: z.number().int().nonnegative(),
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
        "maxSafeSpendCents",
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
        "maxSafeSpendCents": { "type": "integer", "minimum": 0 },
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

#### Math Invariants, Visual Anatomy & States (`what_if_simulator`)
- **Math:** Every slider change (`onValueChange`) invokes `simulateWhatIfScenario(state, nextInput)` in `src/engine/`:
  1. `category_pct_cut`: `categorySavingsCents = Math.round((selectedCat.baselineMonthlySpendCents * cutBps) / 10000)`, reduces `monthlyExpenseCents` (and `monthlyEssentialSpendCents` if category is `bills` or `needs`), `annualImpactCents = categorySavingsCents * 12`, `categoryAfterAvailableCents = selectedCat.availableCents + categorySavingsCents`.
  2. `income_delta`: shifts `monthlyIncomeCents`, `monthlyNetCents`, `annualImpactCents = monthlyIncomeDeltaCents * 12`, and `postPaydayCashCents` deterministically.
  3. `one_time_spend`: subtracts `spend` from `liquidCashCents`, `prePaydayCashCents`, `postPaydayCashCents`, `cushionDeltaCents`, and optional `categoryAfterAvailableCents`.
  - Computes `runwayDays`, `runwayDeltaDays`, `runwayStatus` (`'safe' | 'below_cushion' | 'overdraft'`), `runwayBarFillBps`, and `cushionMarkerBps` strictly in integer arithmetic.
- **Anatomy:** `p-5` desktop / `p-4` mobile, `--surface`, `rounded-[6px]`, `1px solid var(--border)`. Mode switcher uses `@ui-sdk/react/tabs` (`Cut Category %` / `Income` / `One-Time Spend`); `category_pct_cut` adds `@ui-sdk/react/select` for target category. Slider uses `@ui-sdk/react/field` + `@ui-sdk/react/slider` (`data-drawer-no-drag`) with function `format={(v) => slider.unit === 'currency_cents' ? formatCents(v) : formatBps(v)}` (never `Intl.NumberFormatOptions` against integer cents/bps). Nested `--surface-nested` impact well displays `projected` figures + runway gauge positioned strictly via `bpsToCssPercent(projected.runwayBarFillBps)` and `bpsToCssPercent(projected.cushionMarkerBps)`. Quick-preset pills (`--radius-pill`):
  - `category_pct_cut`: `10%`, `15%`, `25%`, `50%`
  - `income_delta`: `+$250`, `+$500`, `+$1,000`, `-$250`
  - `one_time_spend`: `$50`, `$150`, `$500`, `Max Safe` (`baseline.maxSafeSpendCents`)
- **States:** `default`, `dragging` (`data-dragging`, `1.12x` thumb + `--accent-soft` halo), `focus-visible` (`:has(:focus-visible)` `2px solid var(--accent)`), `warning`/`danger` threshold styling on `SliderIndicator` + status pill, `disabled` (`data-disabled`, `opacity: 0.45`), `loading` (`min-height: 236px` skeletons), `empty` (`"Connect or enter a checking balance to model What-If spending"` + `"Enter Balance"` pill), `error` (`--danger-bg` + `"Reset Simulator"`).
- **Accessibility & Mobile:** Hidden native `<input type="range">` inside `SliderThumb` exposes full `aria-valuemin`/`max`/`now`/`valuetext` and keyboard arrows/`PageUp`/`Home`/`End`. `< 640px` increases `SliderControl` height to `44px` and thumb to `22px`.

---

## 4. Backward Compatibility & Existing SDUI Registry Mapping

Existing `src/engine/sduiContract.ts`, `tests/sduiContract.test.ts`, and `server/botOrchestrator.mjs` rely on 6 existing `version: 1` SDUI component keys (`kpi_delta`, `envelope_bar`, `mini_trend`, `tx_slice`, `rebalance_action`, `what_if_sim`).

1. **Non-Breaking Dual Registry:** Retain all 6 legacy keys in `SDUI_PROP_SCHEMAS` (`src/engine/sduiContract.ts`) so `BotModeView`, `server/botOrchestrator.mjs`, and `tests/sduiContract.test.ts` remain valid while Phase 2/3 activates unified registry blocks under the same `validateAndSanitizeBlock(...)` fail-closed boundary.
2. **Adapter Mapping:**

| Legacy Block (`sduiContract.ts`) | Unified Component (`version: 1`) | Deterministic Adapter Mapping |
| :--- | :--- | :--- |
| `kpi_delta` | `metric_block` | `unit: 'currency_cents'`, `value: valueCents`, `deltaBps: Math.round(deltaPct * 100)`, `comparisonLabel`, `tone`, `subtitle`. |
| `mini_trend` | `metric_block` | `unit: 'currency_cents'`, `value: points[last].amountCents`, `points` mapped with `periodKey: month`, `tone: 'neutral'`. |
| `envelope_bar` | `cash_flow_map` node + `metric_block` | Category progress feeds `cash_flow_map` bucket totals or single-category `metric_block` (`value: availableCents`). |
| `tx_slice` | `transaction_triage_table` or `drill_down_drawer` | `rows` map to `TransactionTriageRow[]` or `DrillDownLineItem[]` with reconciled `overflowRow`. |
| `rebalance_action` | `action_card` (`kind: 'rebalance_overspent'`) | Maps to `action: { type: 'move_money', ... }` + `rebalancePreview` + `drillDownRef`. |
| `what_if_sim` | `what_if_simulator` (`mode: 'one_time_spend'`) | Direct superset adding `baseline`, `projected` (`runwayBarFillBps`, `cushionMarkerBps`), `mode`, and `slider`. |

---

## 5. `Transaction.reviewed?: boolean` Data Model & MCP Parity Addendum

### 5.1 TypeScript Model (`src/types/budget.ts`) & Legacy Inference

In Phase 2, also extend `ActiveView` in `src/types/budget.ts` to `'workspace' | 'budget' | 'reports' | 'account' | 'cash' | 'bot'` so Workspace is the default landing route.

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

export function isTransactionReviewed(tx: Pick<Transaction, 'reviewed' | 'cleared'>): boolean {
  if (tx.reviewed !== undefined) return tx.reviewed;
  return tx.cleared !== 'uncleared';
}
```

### 5.2 Mutation & Persistence Parity Matrix

- **`applySaveTransaction` (`src/engine/transactionMutations.ts`):** Extend `SaveTransactionInput` with `reviewed?: boolean`. Resolve `input.reviewed ?? oldTx?.reviewed ?? true` for single transactions and `input.reviewed ?? oldPair?.reviewed ?? resolvedReviewed` for paired transfers while preserving `idempotencyKey`, `occurredAt`, `linkedBillId`, `cashSweptCents`.
- **`importTransactionsBatch` (`src/store/BudgetContext.tsx`):** Stamp `reviewed: tx.reviewed ?? false` on every CSV-imported row.
- **`reconcileAccount` (`src/store/BudgetContext.tsx`):** Mark reconciled rows and adjustment transactions `reviewed: true`.
- **Supabase & MCP Parity:**
  - Postgres migration: `ALTER TABLE public.transactions ADD COLUMN IF NOT EXISTS reviewed boolean;`
  - `server/db.mjs`: Read/write `reviewed` (`null` when undefined on legacy rows) in `mapTransactionRow` and `saveBudgetState`.
  - `supabase/functions/finance-mcp/engine.ts` (`StoreTransaction`, `TransactionRecord`, `PersistedTransactionRow`, `mapStoreTransactionToRecord`, `prepareLogTransaction`): preserve and map `reviewed`, and set `reviewed: false` on agent/API-logged transactions and mirror rows.
  - `supabase/functions/finance-mcp/store.ts` (`mapDbTransaction`) & `index.ts` (`TransactionRecordShape`): map and expose `reviewed`.

---

## 6. Deterministic Engine Signatures & Edge-Case Verification Matrix

### 6.1 Engine Function Signatures (`src/engine/`)

```ts
export interface WorkspaceSnapshot {
  month: string;
  asOfDate: string;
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

export function computeWorkspaceSnapshot(state: BudgetState, selectedMonth: string, asOfDate: string): WorkspaceSnapshot;
export function computeCashFlowMap(state: BudgetState, selectedMonth: string, monthData?: MonthComputed): CashFlowMapProps;
export function buildActionFeedCards(state: BudgetState, selectedMonth: string, asOfDate: string, options?: { maxCards?: number; includeDismissed?: boolean }): ActionCardProps[];
export function buildTransactionTriageTable(state: BudgetState, options?: TransactionTriageOptions): TransactionTriageTableProps;
export function buildDrillDownDrawerPayload(state: BudgetState, ref: DrillDownRef, options?: { maxItems?: number; asOfDate?: string }): DrillDownDrawerProps;
export function simulateWhatIfScenario(state: BudgetState, input: WhatIfSimulatorInput): WhatIfSimulatorProps;
```

### 6.2 Mandatory Unit Test Edge-Case Matrix (`tests/*.test.ts`)

| Edge Case | Scenario & Input | Expected Deterministic Behavior |
| :--- | :--- | :--- |
| **`$0` Balances & Zero Income** | Empty/fresh budget with `$0` checking, `$0` income, `$0` assigned, `$0` spent. | Zero `NaN`/`Infinity`; `computeBps(0, 0) === 0`; `cash_flow_map` `shareBps === 0` on all 4 nodes; `runwayDays === 0`; `drill_down_drawer.mathVerified === true`. |
| **`$1,000,000+` Values** | `125_000_000` cents (`$1.25M`), `500_000_000` cents (`$5.00M`), large splits & annual impacts. | Exact integer arithmetic; `shareBps` sums strictly to `10000`; `Number.isSafeInteger(...) === true` on all outputs. |
| **Negative Cash Flow** | Monthly outflows (`650_000`) > inflows (`400_000`); negative `availableCents`; `totalAllocatedCents > totalIncomeCents`. | `cash_flow_map.isShortfall === true`, `shortfallCents === 250_000`, `unallocatedCents === 0`; `what_if_simulator.projected.runwayStatus === 'overdraft'` when pre-payday `< 0`. |
| **Leap Years (`2024-02-29`, `2028-02-29`)** | `2024-01-31` -> `2024-02-29`; yearly `2024-02-29` -> `2025-02-28` vs `2028-02-29`; `getMonthPacePct('2024-02', '2024-02-29')`. | UTC month-end clamping preserved; `getMonthPacePct('2024-02', '2024-02-29') === 100`; `daysBetweenISO` counts 29 days in Feb 2024/2028. |
| **Partial Pay Periods** | `asOfDate` 3 days before next biweekly payday; 0 paychecks remaining in 30d horizon. | `billsBeforePaydayCents` covers `[asOfDate, nextPaydayDate)` only; when `nextPaydayDate === null`, `nextPaydayAmountCents === 0` and `postPaydayCashCents === prePaydayCashCents`. |
| **Split Transactions** | Multi-leg split across `bills`, `needs`, `discretionary`, `categoryId: null`, plus refund leg (`> 0`). | `cash_flow_map` and `drill_down_drawer` attribute per split leg without double-counting parent `tx.amount`; `transaction_triage_table` preserves `splits[]`, `isSplit: true`, and increments `uncategorizedCount` if any leg is `null`. |
| **Uncategorized & Unreviewed** | CSV cleared (`reviewed: false, categoryId: null`), MCP (`cleared: 'uncleared', reviewed: false`), legacy (`cleared: 'reconciled', reviewed: undefined`). | `isTransactionReviewed` returns `false`, `false`, `true`; `unreviewedCount === 2`, `uncategorizedCount === 1`; `buildActionFeedCards` emits `unreviewed_batch`. |
