# Phase 2: Deterministic Data Contract & Integration Blueprint

> **Status:** Phase 2 Canonical Architecture & Integration Contract  
> **Schema Version:** `version: 1`  
> **Inputs:** `DESIGN.md`, `COMPONENT_REGISTRY_SPEC.md`, `docs/redesign/PHASE1_AUDIT.md`, `src/types/budget.ts`, `src/engine/sduiContract.ts`, `src/engine/sduiTools.ts`, `server/botOrchestrator.mjs`, `server/db.mjs`, `src/store/BudgetContext.tsx`  
> **Rule:** Zero client-side financial math, zero LLM math, explicit `.ts` relative imports across pure `src/engine/`, `src/utils/`, and `src/types/` modules.

---

## 1. End-to-End Deterministic Data Flow & `BudgetContext` Contract

### 1.1 Data Flow Topology

```text
  [Supabase Postgres] <──(/api/budget GET/PUT)──> [server/db.mjs]
         │                                                │
         │ (MCP Edge Function)                            │
         ▼                                                ▼
  [finance-mcp]                                  [BudgetProvider (src/store/BudgetContext.tsx)]
                                                          │
                       ┌──────────────────────────────────┼──────────────────────────────────┐
                       ▼                                  ▼                                  ▼
             [Memoized Selectors]                 [Write Mutations]               [AI / Bot Orchestration]
         • workspaceSnapshot                   • applySaveTransaction             • server/botOrchestrator.mjs
         • accountSummary                      • applySetTransactionsReviewed     • src/engine/sduiTools.ts
         • triageTable                         • applyQuickRecategorize           • validateAndSanitizeBlock
         • activeDrillDownPayload              • applySaveTransactionSplits
                                               • buildQuickStartBudgetState
                                                          │
                                                          ▼
                                            [Presentational UI Components]
                                  (formatCents, formatBps, bpsToCssPercent only)
```

### 1.2 Shared Type Additions (`src/types/budget.ts`)

1. **Extend `ActiveView`:**
   ```ts
   export type ActiveView = 'workspace' | 'budget' | 'reports' | 'account' | 'cash' | 'bot';
   ```
   `BudgetProvider` initializes `activeView` to `'workspace'` as the default landing route.
2. **Extend `Transaction`:**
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
   Backward-compatibility inference helper in `src/engine/transactionMutations.ts`:
   ```ts
   export function isTransactionReviewed(tx: Pick<Transaction, 'reviewed' | 'cleared'>): boolean {
     if (tx.reviewed !== undefined) return tx.reviewed;
     return tx.cleared !== 'uncleared';
   }
   ```
3. **Extend `BudgetState`:**
   ```ts
   export interface BudgetState {
     schemaVersion: number;
     budgetName: string;
     isSampleData?: boolean;
     accounts: Account[];
     categoryGroups: CategoryGroup[];
     categories: Category[];
     assignments: MonthlyAssignments;
     transactions: Transaction[];
     scheduledTransactions?: ScheduledTransaction[];
     realCash?: RealCashState;
     paycheckPlans?: Record<string, PaycheckPlanMonth>;
     householdMemory?: HouseholdMemory;
   }
   ```

### 1.3 `BudgetContextValue` Read Selectors & Memoized Engine Outputs

All new read properties on `BudgetContextValue` (`src/store/BudgetContext.tsx`) are memoized with `useMemo` over `state`, `allMonths`, `currentMonthData`, `accountBalances`, `selectedMonth`, and `asOfDate = getTodayISO()` — zero arithmetic occurs inside React JSX:

| Property | Type | Pure Engine Source & Memoization Rule |
| :--- | :--- | :--- |
| `workspaceSnapshot` | `WorkspaceSnapshot` | `useMemo(() => computeWorkspaceSnapshot(state, selectedMonth, asOfDate), [state, selectedMonth, asOfDate])` — provides `readyToAssignCents`, `budgetCashCents`, `trackingCashCents`, `netAccountsCents`, `totalSpentCents`, `totalAssignedCents`, `totalUnderfundedCents`, `totalOverspentCashCents`, `totalOverspentCreditCents`, `unreviewedCount`, `uncategorizedCount`, `cashFlowMap`, `actionCards`, and `vitalsMetrics`. |
| `accountSummary` | `WorkspaceAccountSummary` | `useMemo(() => computeWorkspaceAccountSummary(state, accountBalances), [state, accountBalances])` — provides `budgetTotalCents`, `trackingTotalCents`, `netAccountsCents`, `allAccountsClearedCents`, `allAccountsUnclearedCents`, `allAccountsWorkingCents`, and `byAccountId` totals. |
| `triageTable` | `TransactionTriageTableProps` | `useMemo(() => buildTransactionTriageTable(state, { status: 'all', sortField: 'date', sortDirection: 'desc' }), [state])` — default workspace triage view; register views invoke `buildTransactionTriageTable(state, filterOptions)` directly in `useMemo`. |
| `activeDrillDownRef` | `DrillDownRef \| null` | Controlled React state (`useState<DrillDownRef | null>(null)`). |
| `activeDrillDownPayload` | `DrillDownDrawerProps \| null` | `useMemo(() => (activeDrillDownRef ? buildDrillDownDrawerPayload(state, activeDrillDownRef, { asOfDate }) : null), [state, activeDrillDownRef, asOfDate])`. |
| `isSampleMode` | `boolean` | `Boolean(state.isSampleData)`. |
| `isSampleBarDismissed` | `boolean` | Persisted preference (`localStorage` key `'santana_sample_bar_dismissed'`), resets to `false` on `resetToSampleData()`. |
| `isQuickSwapOpen` | `boolean` | Controlled React state (`useState(false)`) for `QuickSwapDrawer`. |
| `dismissSampleBanner` | `() => void` | Sets `isSampleBarDismissed` to `true` and persists `'santana_sample_bar_dismissed'`. |
| `restoreSampleBanner` | `() => void` | Sets `isSampleBarDismissed` to `false` and clears `'santana_sample_bar_dismissed'` (invoked by `TopBar` `"Demo"` pill). |
| `setIsQuickSwapOpen` | `(open: boolean) => void` | Opens or closes `QuickSwapDrawer` (`@ui-sdk/react/drawer`). |

### 1.4 `BudgetContextValue` Write Actions & Mutation Contracts

| Action | Signature | Deterministic Behavior & Pure Helper |
| :--- | :--- | :--- |
| `openDrillDown` | `(ref: DrillDownRef) => void` | Validates `DrillDownRefSchema.safeParse(ref)` and sets `activeDrillDownRef`. |
| `closeDrillDown` | `() => void` | Sets `activeDrillDownRef` to `null`. |
| `setTransactionsReviewed` | `(txIds: string[], reviewed: boolean) => void` | Calls `applySetTransactionsReviewed(prev.transactions, txIds, reviewed)` (`src/engine/transactionMutations.ts`). Preserves all fields including MCP metadata and mirrored transfer legs (marks paired `transferTransactionId` with the same `reviewed` value when present). Pushes undo toast restoring prior snapshot. |
| `quickRecategorizeTransactions` | `(txIds: string[], categoryId: string \| null) => void` | Calls `applyQuickRecategorizeTransactions(prev.transactions, txIds, categoryId)`. Guards against mutating transfer rows (`transferAccountId`) or split rows without explicit confirmation, clears `splits` only when moving a non-split row, sets `reviewed: true` on recategorized rows, and preserves MCP metadata (`idempotencyKey`, `occurredAt`, `linkedBillId`, `cashSweptCents`). |
| `saveTransactionSplits` | `(txId: string, splits: TransactionSplit[]) => void` | Calls `applySaveTransactionSplits(prev.transactions, prev.accounts, txId, splits)` which routes through `applySaveTransaction` after verifying `sum(splits.amount) === target.amount` (integer cents) and stamping `reviewed: true`. Preserves MCP metadata. |
| `executeUnifiedAction` | `(action: UnifiedProposalAction, signature?: string) => void` | Executes `UnifiedProposalAction` (`move_money` -> `moveMoney`, `assign_rta` -> assigns RTA, `create_schedule` -> `saveScheduledTransaction`, `navigate_triage` -> navigates to `'workspace'` or `'account'` triage filter, `open_simulator` -> sets simulator preset / navigates, `acknowledge` -> marks signature dismissed in `householdMemory`). Increments `householdMemory.approvedProposalCount` for non-navigation mutations. |
| `applyQuickSwap` | `(input: QuickStartInput) => void` | Calls `buildQuickStartBudgetState(input)` (`src/engine/onboardingEngine.ts`), replaces `state` (`isSampleData: false`), clears `activeDrillDownRef`, resets `selectedMonth` to `input.asOfDate.slice(0, 7)`, sets `activeView` to `'workspace'`, and triggers normal persistence to `localStorage` + `PUT /api/budget`. |
| `exitSampleMode` | `() => void` | Atomically converts active `state` via `buildBlankOrCurrentNonSampleState`: if invoked from `"Start Blank"`, loads `createBlankBudgetState()` (`isSampleData: false`); if invoked to keep current structure without demo transactions (`exitSampleMode`), opens `QuickSwapDrawer` (`setIsQuickSwapOpen(true)`) or strips `isSampleData` only when explicitly confirmed. Specifically, `exitSampleMode()` clears `isSampleData: false` on a user-confirmed workspace or transitions cleanly via `startFreshBlank()`, `applyQuickSwap()`, or `buildCsvLiveBudgetState()` — never leaving `isSampleData: true` once real data is entered. |

### 1.5 Strict MCP Metadata & `reviewed` Preservation Rules

All transaction creation and editing MUST route through `src/engine/transactionMutations.ts`:
1. **`applySaveTransaction(prevTransactions, accounts, input, existingId?, createId?)`:**
   - Extend `SaveTransactionInput` with `reviewed?: boolean`.
   - `pickMcpMetadata(tx)` preserves `idempotencyKey`, `occurredAt`, `linkedBillId`, and `cashSweptCents` on both primary transactions and paired transfer mirrors (`oldPair`).
   - Resolve `reviewed` deterministically:
     - Single transaction: `const resolvedReviewed = input.reviewed ?? oldTx?.reviewed ?? true;`
     - Paired transfer: `primaryTx.reviewed = resolvedReviewed;` and `pairedTx.reviewed = input.reviewed ?? oldPair?.reviewed ?? resolvedReviewed;`.
2. **`importTransactionsBatch(txs)` (`BudgetContext.tsx`):**
   - Stamps `reviewed: tx.reviewed ?? false` on every CSV-imported transaction so newly imported items enter the Unreviewed Triage queue (`reviewed: false`).
   - **Sample-Mode Isolation Guard:** When `state.isSampleData === true`, `importTransactionsBatch` MUST NOT append imported rows onto the 5 demo accounts/transactions. Instead, it invokes `buildCsvLiveBudgetState(txs, getTodayISO(), state.budgetName)` (`src/engine/onboardingEngine.ts`), atomically replacing the demo workspace with a clean live `Primary Checking` account, core category groups, and only the imported CSV transactions (`reviewed: false`, `isSampleData: false`) before persisting to Supabase.
3. **`reconcileAccount(accountId, bankBalanceCents, createAdjustment)` (`BudgetContext.tsx`):**
   - Sets `cleared: 'reconciled'` and `reviewed: true` on all cleared transactions for `accountId`, and creates any adjustment entry with `cleared: 'reconciled'` and `reviewed: true`.
4. **`buildTransactionsFromSchedule(sched, accounts, date, amount)` (`BudgetContext.tsx`):**
   - Auto-posted background schedules stamp `reviewed: false` (needs user attention in Triage); manually confirmed occurrences (`confirmScheduledOccurrence`) stamp `reviewed: true`.

### 1.6 `BudgetState.isSampleData?: boolean` Persistence Rules (`localStorage` & `/api/budget`)

| Lifecycle Event | `localStorage` (`santana_budget_state_v1`) | `/api/budget` (`server/api.mjs` + `server/db.mjs`) |
| :--- | :--- | :--- |
| **First visit (empty localStorage, empty Supabase DB `{ empty: true }`)** | Stores `createSeedBudgetState()` with `isSampleData: true`. | **NEVER auto-PUT `isSampleData: true` into an empty Supabase DB.** When `GET /api/budget` returns `{ empty: true }` and `state.isSampleData === true`, `BudgetContext` skips the initial `PUT /api/budget`, sets `dbHydratedRef.current = true`, and keeps `lastSyncedUpdatedAtRef.current = null`. |
| **User explores Sample Workspace (`state.isSampleData === true`)** | Saves local edits to `localStorage` so refresh preserves demo exploration. | Debounced autosave `useEffect` MUST check `if (state.isSampleData) return undefined;` — zero `PUT /api/budget` requests are sent while `state.isSampleData === true`. |
| **Non-empty Supabase DB on mount (`GET /api/budget` returns `empty: false`)** | Overwrites `localStorage` with authoritative server state (`isSampleData: Boolean(payload.state.isSampleData)` — always `false` for real persisted households). | Authoritative source of truth. `lastSyncedUpdatedAtRef.current` updated from `payload.updatedAt`. |
| **User submits `applyQuickSwap`, `applyGuidedSetup`, `startFreshBlank`, or `importBudgetJson`** | Stores new state with `isSampleData: false`. | Debounced autosave (or immediate save) issues `PUT /api/budget` with `isSampleData: false` (and `X-Budget-Updated-At` when `lastSyncedUpdatedAtRef.current` exists), initializing Supabase with the user's real budget. |
| **User clicks `resetToSampleData()`** | Stores `createSeedBudgetState()` with `isSampleData: true`. | Does **not** overwrite an empty DB; if user had prior DB data and explicitly resets to sample, sample state remains local-only (`isSampleData: true` skips autosave) until user commits real numbers. |

**HTTP & DB Schema Verification (`server/api.mjs` & `server/db.mjs`):**
- `server/api.mjs` (`GET /api/budget`, `PUT /api/budget`) requires **zero HTTP route or payload envelope changes**: `PUT /api/budget` accepts `{ accounts, transactions, ... }` and returns `{ ok: true, updatedAt, ...stats }`, while `GET /api/budget` returns `{ empty: true, state: null, updatedAt: null }` or `{ empty: false, state, updatedAt }`.
- Because `isSampleData: true` is never persisted to Supabase, `server/db.mjs` can omit `isSampleData` or normalize hydrated DB states with `isSampleData: false` without requiring an extra `budget_settings` column. (If explicit server-side sample-flag persistence is desired later, `is_sample_data boolean NOT NULL DEFAULT false` can be added to `public.budget_settings`; it is **not** required for Phase 2/3 correctness.)
- **Required DB Column Parity:** `public.transactions` MUST add `reviewed boolean` (`ALTER TABLE public.transactions ADD COLUMN IF NOT EXISTS reviewed boolean;`) and `server/db.mjs` MUST read/write `reviewed` in `mapTransactionRow` and `performSaveBudgetState`.

---

## 2. `buildQuickStartBudgetState` Deterministic Onboarding Engine Contract

Module: `src/engine/onboardingEngine.ts` (pure `.ts` module using explicit `.ts` relative imports).

### 2.1 `QuickStartInput` TypeScript Interface & Zod v4 Schema

```ts
import { z } from 'zod';
import { IsoDateSchema, ScheduleFrequencySchema } from './sduiContract.ts';
import type { BudgetState, ScheduleFrequency } from '../types/budget.ts';

export interface QuickStartFixedBillInput {
  name: string;
  amountCents: number; // integer > 0
  dueDay: number; // integer 1..31
}

export interface QuickStartInput {
  budgetName?: string;
  checkingCents: number; // integer >= 0
  savingsCents: number; // integer >= 0
  paycheckAmountCents: number; // integer >= 0
  paycheckFrequency: ScheduleFrequency;
  nextPaydayISO: string; // YYYY-MM-DD
  fixedBills: QuickStartFixedBillInput[];
  asOfDate: string; // YYYY-MM-DD
}

export const QuickStartFixedBillInputSchema = z.object({
  name: z.string().trim().min(1).max(80),
  amountCents: z.number().int().positive(),
  dueDay: z.number().int().min(1).max(31),
});

export const QuickStartInputSchema = z.object({
  budgetName: z.string().trim().min(1).max(80).optional(),
  checkingCents: z.number().int().nonnegative(),
  savingsCents: z.number().int().nonnegative(),
  paycheckAmountCents: z.number().int().nonnegative(),
  paycheckFrequency: ScheduleFrequencySchema,
  nextPaydayISO: IsoDateSchema,
  fixedBills: z.array(QuickStartFixedBillInputSchema).max(24),
  asOfDate: IsoDateSchema,
});
```

### 2.2 UTC Month-End `dueDay` Clamping Helper

Replaces the legacy `max=28` cap in `GuidedSetupDialog.tsx`:

```ts
export function clampDueDayToIsoDate(monthKey: string, dueDay: number): string {
  const [yearStr, monthStr] = monthKey.split('-');
  const year = Number.parseInt(yearStr, 10);
  const monthIndex = Number.parseInt(monthStr, 10) - 1; // 0..11
  const lastDayOfMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const clampedDay = Math.max(1, Math.min(lastDayOfMonth, Math.trunc(dueDay)));
  return `${yearStr}-${monthStr}-${String(clampedDay).padStart(2, '0')}`;
}
```

### 2.3 Deterministic Seeding Algorithm (`buildQuickStartBudgetState`)

```ts
export function buildQuickStartBudgetState(rawInput: QuickStartInput): BudgetState
```

1. **Validate & Normalize:**
   - Parse `rawInput` with `QuickStartInputSchema.parse(rawInput)`.
   - `asOfMonth = input.asOfDate.slice(0, 7)` (`YYYY-MM`).
   - `createdAt = '${input.asOfDate}T00:00:00.000Z'`.
   - `budgetName = input.budgetName?.trim() || 'My Household Budget'`.
   - `safetyCushion = input.checkingCents > 0 ? Math.min(25000, Math.round(input.checkingCents / 10)) : 25000` (deterministic integer cushion; `25000` = `$250.00` floor when checking is `$0` or `>= $2,500`, scaled proportionally for smaller starting balances).
2. **Accounts:**
   - Always create `acc_checking`: `{ id: 'acc_checking', name: 'Primary Checking', type: 'checking', closed: false, includeInBudget: true, safetyCushion, createdAt }`.
   - If `input.savingsCents > 0`, create `acc_savings`: `{ id: 'acc_savings', name: 'Savings', type: 'savings', closed: false, includeInBudget: true, createdAt }`.
3. **Category Groups & Categories (Mapped to All 4 Cash-Flow Buckets):**
   - `grp_income` (`isIncomeGroup: true`): `cat_paycheck` (`"Paycheck"`).
   - `grp_bills` (`"Bills & Fixed"`): one `Category` per entry in `input.fixedBills` (`id: 'cat_bill_${idx + 1}'`, `tier: 'bill'`, `dueDay: bill.dueDay`, `target: { type: 'monthly_spending', amount: bill.amountCents }`).
   - `grp_needs` (`"Everyday Needs"`):
     - `cat_groceries` (`"Groceries"`, `tier: 'flex'`, `target: { type: 'monthly_spending', amount: 50000 }`)
     - `cat_transport` (`"Transit & Fuel"`, `tier: 'flex'`, `target: { type: 'monthly_spending', amount: 15000 }`)
   - `grp_wants` (`"Lifestyle & Wants"`):
     - `cat_dining` (`"Dining & Coffee"`, `tier: 'flex'`, `target: { type: 'monthly_spending', amount: 25000 }`)
     - `cat_flex` (`"Discretionary"`, `tier: 'flex'`, `target: { type: 'monthly_spending', amount: 15000 }`)
   - `grp_savings` (`"Savings & Goals"`):
     - `cat_emergency` (`"Emergency Reserve"`, `tier: 'goal'`, `target: { type: 'monthly_savings', amount: savingsTargetCents }`) where `savingsTargetCents = Math.max(20000, Math.round((input.paycheckAmountCents || input.checkingCents) * 1000 / 10000))` (10% of paycheck rounded to integer cents, min `$200`).
4. **Opening Balance Transactions (`reviewed: true`):**
   - If `input.checkingCents > 0`:
     `{ id: 'tx_open_checking', accountId: 'acc_checking', date: input.asOfDate, payee: 'Starting Balance', categoryId: null, memo: 'Quick-Start opening checking balance', amount: input.checkingCents, cleared: 'reconciled', reviewed: true }`.
   - If `input.savingsCents > 0`:
     `{ id: 'tx_open_savings', accountId: 'acc_savings', date: input.asOfDate, payee: 'Starting Balance', categoryId: null, memo: 'Quick-Start opening savings balance', amount: input.savingsCents, cleared: 'reconciled', reviewed: true }`.
5. **Recurring Schedules (`nextDate` UTC-clamped):**
   - **Paycheck Schedule:** If `input.paycheckAmountCents > 0`, add:
     `{ id: 'sched_paycheck', accountId: 'acc_checking', payee: 'Paycheck', categoryId: 'cat_paycheck', memo: 'Scheduled net paycheck', amount: input.paycheckAmountCents, frequency: input.paycheckFrequency, nextDate: input.nextPaydayISO, autoPost: false, paused: false }`.
   - **Fixed-Bill Schedules:** For each `bill` at index `idx`:
     - Compute `candidateDate = clampDueDayToIsoDate(asOfMonth, bill.dueDay)`.
     - If `candidateDate < input.asOfDate`, advance to `clampDueDayToIsoDate(addMonths(asOfMonth, 1), bill.dueDay)` so every generated bill schedule is upcoming (`>= asOfDate`).
     - Add `{ id: 'sched_bill_${idx + 1}', accountId: 'acc_checking', payee: bill.name, categoryId: 'cat_bill_${idx + 1}', memo: 'Recurring fixed bill', amount: -bill.amountCents, frequency: 'monthly', nextDate, autoPost: false, paused: false }`.
6. **Deterministic Monthly Envelope Assignments (Zero Over-Assignment Guarantee):**
   - Pool for operational envelopes = `let remainingChecking = input.checkingCents` (integer cents).
   - **Pass 1 (Bills first):** Iterate `billCategories` in input order; assign `give = Math.min(bill.amountCents, remainingChecking)` to `assignments[asOfMonth][catId]` and decrement `remainingChecking -= give`.
   - **Pass 2 (Needs / Savings / Discretionary split from remaining `checkingCents`):**
     When `remainingChecking > 0`, distribute `remainingChecking` using deterministic basis points (`4500` Needs [`3500` Groceries, `1000` Transit & Fuel], `2000` Savings [Emergency Reserve], `3500` Discretionary [`2000` Dining & Coffee, `1500` Discretionary]) via `Math.floor((remainingChecking * bps) / 10000)` with any integer remainder added to `cat_groceries`.
   - **Savings Account Reserve:** If `input.savingsCents > 0`, add `input.savingsCents` to `cat_emergency` (`assignments[asOfMonth]['cat_emergency'] = (assignments[asOfMonth]['cat_emergency'] ?? 0) + input.savingsCents`) so `savingsCents` is added to Pass 2's checking allocation rather than overwriting it.
   - **Strict Conservation Invariant:** `sum(assignments[asOfMonth]) === input.checkingCents + input.savingsCents`, guaranteeing `readyToAssign === 0` (never `< 0`, never over-assigned!).

### 2.4 Sample-to-CSV Clean Replacement (`buildCsvLiveBudgetState`)

```ts
export function buildCsvLiveBudgetState(
  importedTxs: readonly Omit<Transaction, 'id'>[],
  asOfDate: string,
  budgetName = 'My Household Budget',
): BudgetState
```

- Invoked whenever `importTransactionsBatch` commits CSV rows while `state.isSampleData === true` (and `CsvImportDialog` hides the 5 demo accounts in Sample Mode, defaulting destination to `'New Primary Checking (CSV)'`).
- Builds a clean `BudgetState` with `isSampleData: false`, one `acc_checking` account (`Primary Checking`), standard `Bills` / `Needs` / `Wants` / `Savings` category groups, and the imported CSV transactions (each assigned a fresh ID and `reviewed: tx.reviewed ?? false`) — guaranteeing zero demo seed transactions leak into the user's Supabase database.
7. **T=60s Non-Zero Workspace Guarantee:**
   - With `checkingCents > 0`, `paycheckAmountCents > 0`, and `fixedBills.length > 0`:
     - `cash_flow_map` renders non-zero `Needs`, `Bills`, `Savings`, and `Discretionary` nodes summing `shareBps === 10000` (with `totalIncomeCents = checkingCents + savingsCents === totalAllocatedCents`, `isShortfall: false`).
     - `metric_block` strip renders non-zero **Safe-to-Spend**, **Unreviewed (`0 — All caught up`)**, **Cash Runway (Days)** (using `bills` targets/monthly need fallback when no historical spending exists yet), and **Payday Cushion** (`nextPaydayISO`).
     - `action_card` surfaces either `upcoming_bill` (if a fixed bill is due before `nextPaydayISO` or within 7 days of `asOfDate`) or `safe_to_spend_delta` / `cash_crunch` (if `checkingCents < totalBills + safetyCushion`), guaranteeing actionable guidance without fabricating fake transactions.
     - `what_if_simulator` renders live pre-payday cash cushion and runway modeling against `acc_checking` and `sched_paycheck`.
   - Sets `isSampleData: false` and `schemaVersion: 1`.

---

## 3. Complete Client-Side Math Elimination Map (All 15 Audit Leaks)

Every client-side calculation identified in `docs/redesign/PHASE1_AUDIT.md` Section 1 MUST be removed from `.tsx` components and replaced by the exact pure engine function and pure display/CSS formatters below:

| # | Legacy File & Lines | Client-Side Math Leak Removed | Target Pure Engine Function (`src/engine/`) | Display / CSS Formatter (`src/utils/format.ts`) |
| :-: | :--- | :--- | :--- | :--- |
| 1 | `src/components/Sidebar.tsx` (62–64) | `budgetTotal`, `trackingTotal`, `netAccountsTotal` `.reduce()` over `accountBalances` | `computeWorkspaceAccountSummary(state: BudgetState, accountBalances?: Record<string, AccountBalances>): WorkspaceAccountSummary` (`budgetEngine.ts`) exposed via `useBudget().accountSummary` | `formatCents(accountSummary.budgetTotalCents)`, `formatCents(accountSummary.trackingTotalCents)`, `formatCents(accountSummary.netAccountsCents)` |
| 2 | `src/components/budget/BudgetView.tsx` (152, 229–257, 557–568, 769–771, 794, 833–841) | `totalOverspent`, `fundedTargetsCount`, `targetsPct`, `totalSpentCents`, `envelopeLeftCents`, allocation ribbon `%`, group `.reduce()` totals, `schedShortfall`, `neededCents`, `barFillPct` | `computeBudgetViewMetrics(state: BudgetState, monthData: MonthComputed, selectedMonth: string): BudgetViewMetrics` (`budgetEngine.ts`) returning pre-computed `totalOverspentCents`, `targetsPctBps`, `totalSpentCents`, `envelopeLeftCents`, `spentRibbonBps`, `envRibbonBps`, `rtaRibbonBps`, `groupTotals[groupId]`, `categoryRows[catId]` (`schedShortfallCents`, `neededCents`, `barFillBps`) | `formatCents(...)`, `formatBps(targetsPctBps)`, `bpsToCssPercent(row.barFillBps)`, `bpsToCssPercent(spentRibbonBps)` |
| 3 | `src/components/budget/BudgetInspector.tsx` (89–99, 243–246, 749) | `prevAssigned`, `prevSpent`, `grpAvail` `.reduce()` loops, `catComputed.assigned + monthlyCents` | `computeBudgetInspectorMetrics(state: BudgetState, allMonths: Record<string, MonthComputed>, selectedMonth: string, selectedCategoryId: string \| null): BudgetInspectorMetrics` (`budgetEngine.ts`) + `addCategoryPaydownAssignment(month, categoryId, monthlyCents)` action in `BudgetContext` | `formatCents(...)` |
| 4 | `src/components/budget/IncomeCard.tsx` (18–22, 118, 241–246) | `Math.round(num * 100)`, income progress `%`, `totalPlannedCents`, `totalReceivedCents`, `totalRemainingCents` `.reduce()` | `evaluateCurrencyExpression` (`format.ts`) for input parsing + `computeIncomeGroupSummary(items: IncomeItem[]): IncomeGroupSummary` (`realCash.ts`) returning `totalPlannedCents`, `totalReceivedCents`, `totalRemainingCents`, and per-item `progressBarFillBps` (`computeBps` clamped `0..10000`) | `formatCents(...)`, `bpsToCssPercent(item.progressBarFillBps)` |
| 5 | `src/components/budget/PaydayRitualDialog.tsx` (106–111, 132–133) | `remaining -= give`, `totalAllocated`, `remainingToPlan` | `buildPaydayDraftPlan(recommendations: PaydayRecommendationItem[], initialRtaCents: number, draftOverridesCents: Record<string, number>): PaydayDraftSummary` (`cashFlowEngine.ts`) returning `initialDraftsCents`, `totalAllocatedCents`, `remainingToPlanCents` | `formatCents(...)`, `formatCentsPlain(...)` |
| 6 | `src/components/accounts/AccountRegisterView.tsx` (51–62) | `summaryBalances` loop summing `cleared`, `uncleared`, `working` across accounts | `computeWorkspaceAccountSummary(state, accountBalances)` (`budgetEngine.ts`), reading `accountSummary.byAccountId[activeAccountId]` or `accountSummary.allAccounts` | `formatCents(...)` |
| 7 | `src/components/accounts/TransactionModal.tsx` (180–181) | `splitsSumCents` and `remainingSplitCents` | `computeTransactionSplitRemainder(parentAmountCents: number, splitAmountsCents: readonly number[]): { splitsSumCents: number; remainingSplitCents: number; isBalanced: boolean }` (`transactionMutations.ts`) | `formatCents(...)` |
| 8 | `src/components/accounts/ReconcileModal.tsx` (25) | `diff = parsedBank - clearedBal` | `computeReconcileDifference(bankBalanceCents: number \| null, clearedBalanceCents: number): { diffCents: number; isMatched: boolean }` (`budgetEngine.ts`) | `formatCents(diffCents, { showSign: true })` |
| 9 | `src/components/paycheck/MonthlyBudgetSubView.tsx` (36–38) | `round2(incomeItems.reduce(...))`, `totalExpenses`, `netPlanned` | `computeMonthlyPlanTotals(items: readonly PlannedBudgetItem[]): { totalIncome: number; totalExpenses: number; netPlanned: number }` (`paycheckPlanEngine.ts`) | `formatDollars(...)` / `formatCents(...)` |
| 10 | `src/components/reports/ReportsView.tsx` (87–88, 333, 393–396) | `otherAmount`, `otherPct`, `delta`, `totalInc`, `totalExp`, `net`, `savingsRate` | `computeReportsSummary(state: BudgetState, months: readonly string[], accountIds?: Set<string>): ReportsSummary` (`budgetEngine.ts`) returning pre-grouped `donutItems` (top 6 + reconciled `Other` with `shareBps`), `netWorthDeltaCents`, `totalIncomeCents`, `totalExpenseCents`, `netCashFlowCents`, `savingsRateBps` | `formatCents(...)`, `formatBps(savingsRateBps)` |
| 11 | `src/components/reports/FinancialVitalsPanel.tsx` (66–71, 80–82, 111) | `trackingCash` `.reduce()`, `* 100` dollar-to-cents conversions, `runwayGaugePct` | `accountSummary.trackingTotalCents` + `simulateWhatIfScenario(state, input)` (`budgetEngine.ts` / `sduiTools.ts`), passing integer-cent slider values (`step: 5000` cents) and reading pre-computed `projected.runwayBarFillBps` | `formatCents(...)`, `bpsToCssPercent(projected.runwayBarFillBps)` |
| 12 | `src/components/bot/components/EnvelopeBarCard.tsx` (14–21) | `rawPct = Math.round((spentCents / limitCents) * 100)` & clamping | `sduiTools.ts` pre-computes optional `fillPctBps?: number` (`0..10000`) on `EnvelopeBarProps` (and `utilizationBarFillBps` on `CashFlowMapNode`) | `bpsToCssPercent(fillPctBps)` |
| 13 | `src/components/bot/components/WhatIfSimCard.tsx` (29–31, 46–58) | `projectedPrePayday`, `cushionDelta`, `postPaydayCash`, `runwayScale`, `projectedBarPct`, `cushionMarkerPct`, `categoryAfterCents` | `SduiBlockRenderer` adapts legacy `what_if_sim` props into `WhatIfSimulatorCard.tsx` (or `WhatIfSimCard.tsx` delegates 100% to `simulateWhatIfScenario(state, input)` in `sduiTools.ts`), removing all inline math from `src/components/bot/components/` and reading `projected.prePaydayCashCents`, `projected.cushionDeltaCents`, `projected.postPaydayCashCents`, `projected.runwayBarFillBps`, `projected.cushionMarkerBps`, `projected.categoryAfterAvailableCents` | `formatCents(...)`, `formatBps(...)`, `bpsToCssPercent(projected.runwayBarFillBps)`, `bpsToCssPercent(projected.cushionMarkerBps)` |
| 14 | `src/components/bot/components/RebalanceActionCard.tsx` (35–38) | `liveFromAfter`, `liveToAfter`, `maxTransfer` | `previewRebalanceTransfer(fromBeforeCents: number, toBeforeCents: number, amountCents: number, defaultAmountCents: number): RebalancePreview & { maxTransferCents: number }` (`sduiTools.ts`) | `formatCents(...)` |
| 15 | `src/components/onboarding/GuidedSetupDialog.tsx` (153, 708) | `checkingCents + savingsCents`, `enabledBills.reduce(...)` | Replaced by 1-step 3-field `QuickSwapDrawer.tsx` (`@ui-sdk/react/drawer`) calling `summarizeQuickStartDraft(input)` & `buildQuickStartBudgetState(input)` (`src/engine/onboardingEngine.ts`) | `formatCents(...)` |

### 3.1 Required Pure Formatters (`src/utils/format.ts`)

Add the following pure display/CSS formatters to `src/utils/format.ts` (zero financial arithmetic — purely formatting integer basis points into display strings or CSS percentage strings):

```ts
/** Format integer basis points (10000 = 100.00%) for human display, e.g. 1525 -> "15.3%". */
export function formatBps(
  bps: number,
  options?: { signed?: boolean; decimals?: number },
): string {
  const decimals = options?.decimals ?? (bps % 100 === 0 ? 0 : 1);
  const pct = (Math.abs(bps) / 100).toFixed(decimals);
  if (bps < 0) return `-${pct}%`;
  if (options?.signed && bps > 0) return `+${pct}%`;
  return `${pct}%`;
}

/** Convert integer basis points (clamped 0..10000) to an unsigned CSS width/left percentage string. */
export function bpsToCssPercent(bps: number): string {
  const clamped = Math.max(0, Math.min(10000, Math.round(bps)));
  return `${(clamped / 100).toFixed(2)}%`;
}
```

---

## 4. AI / Bot Orchestration Intent Routing Contract

### 4.1 Unified + Backward-Compatible SDUI Contract (`src/engine/sduiContract.ts`)

1. **Preserve All 6 Legacy `version: 1` Components** (`kpi_delta`, `envelope_bar` — adding optional `fillPctBps?: number` `0..10000` in `EnvelopeBarPropsSchema` for zero-math progress bars — `mini_trend`, `tx_slice`, `rebalance_action`, `what_if_sim`) in `SDUI_PROP_SCHEMAS` and `ValidatedUiBlock` so `tests/sduiContract.test.ts` and existing `BotModeView` cards continue to pass without regression.
2. **Add the 6 Unified Registry `version: 1` Components** to `SDUI_PROP_SCHEMAS`, `ValidatedUiBlock`, and `ChatBlockSchema` using the exact Zod v4 schemas from `COMPONENT_REGISTRY_SPEC.md` Section 3:
   - `action_card`: `ActionCardPropsSchema`
   - `cash_flow_map`: `CashFlowMapPropsSchema`
   - `metric_block`: `MetricBlockPropsSchema`
   - `transaction_triage_table`: `TransactionTriageTablePropsSchema`
   - `drill_down_drawer`: `DrillDownDrawerPropsSchema` (enforcing `.superRefine()` strict equality `sum(items.amountCents) === itemsSumCents === parentTotalCents` and `mathVerified === true`)
   - `what_if_simulator`: `WhatIfSimulatorPropsSchema`
3. **Fail-Closed `validateAndSanitizeBlock(raw)` Guarantees:**
   - Every block returned by `routePromptDeterministically`, `executeSduiTool`, or `extractJsonBlocks` in `server/botOrchestrator.mjs` MUST pass through `validateAndSanitizeBlock(raw)`.
   - If the LLM hallucinates or alters any numeric prop breaking a Zod constraint (e.g., `shareBps > 10000`, non-integer cents, `itemsSumCents !== parentTotalCents`, `mathVerified === false`), `schema.safeParse(props)` fails closed and downgrades the block to `{ type: 'text', content: summarizeFallback(component, props) }` — never rendering unverified LLM numbers.

### 4.2 `OPENAI_TOOLS` & `executeSduiTool` Contract (`server/botOrchestrator.mjs` + `src/engine/sduiTools.ts`)

Retain all 5 legacy read tools (`get_monthly_summary`, `check_category`, `flag_subscriptions`, `suggest_rebalance`, `get_morning_pulse`), extend `simulate_what_if`, and add the 4 unified workspace tools in `OPENAI_TOOLS` and `executeSduiTool`:

| Tool Name | Input Schema (`OPENAI_TOOLS`) | Emitted `suggestedBlocks` (`version: 1`) | Notes & Parity Rules |
| :--- | :--- | :--- | :--- |
| `get_workspace_snapshot` | `{}` | `metric_block` (up to 4 KPIs: Safe-to-Spend, Unreviewed, Cash Runway, Payday Cushion) + `action_card` (top 1–3 priority actions) | Backed by `computeWorkspaceSnapshot(state, selectedMonth, asOfDate)`. |
| `get_cash_flow_map` | `{}` | `cash_flow_map` | Backed by `computeCashFlowMap(state, selectedMonth)`. `shareBps` sums strictly to `10000` when `totalAllocatedCents > 0`. |
| `triage_transactions` | `{ status?: 'all' \| 'unreviewed' \| 'uncategorized' \| 'uncleared' \| 'cleared' \| 'reconciled', limit?: integer }` | `transaction_triage_table` | Backed by `buildTransactionTriageTable(state, { status, limit })`. Defaults to `status: 'unreviewed'`, `limit: 12`. |
| `drill_down_metric` | `{ scope: DrillDownScope, title?: string, categoryId?: string, bucket?: CashFlowBucketKey, accountId?: string, merchant?: string }` | `drill_down_drawer` | Backed by `buildDrillDownDrawerPayload(state, ref, { asOfDate })`. Enforces `itemsSumCents === parentTotalCents` and `mathVerified === true` (with overflow collapsed into `Other / Remaining`). Also upgrade `buildMonthDrilldownBlocks` to reconcile overflow into `tx_slice` / `drill_down_drawer`. |
| `simulate_what_if` *(extended)* | `{ mode?: 'category_pct_cut' \| 'income_delta' \| 'one_time_spend', cutBps?: integer (0..10000), monthlyIncomeDeltaCents?: integer, oneTimeSpendCents?: integer (>=0), amountCents?: integer (>0), categoryQuery?: string, scenarioLabel?: string }` | `what_if_simulator` **and** legacy `what_if_sim` (when `mode` is omitted or `'one_time_spend'` for backward test compatibility) | When `mode` or `cutBps` or `monthlyIncomeDeltaCents` is supplied, emits `what_if_simulator` computed by `simulateWhatIfScenario(state, input)` (resolving `categoryQuery` to `categoryId`). When called with legacy `{ amountCents }` only, emits `what_if_sim` + `what_if_simulator` (or `what_if_sim` in legacy callers) so `tests/sduiContract.test.ts` continues to pass `what_if_sim` assertions! |
| *(Legacy retained)* `get_monthly_summary`, `check_category`, `flag_subscriptions`, `suggest_rebalance`, `get_morning_pulse` | Existing schemas unchanged | Existing legacy blocks (`kpi_delta`, `envelope_bar`, `mini_trend`, `tx_slice`, `rebalance_action`) | Zero breaking changes to `tests/sduiContract.test.ts`. |

### 4.3 `SYSTEM_PROMPT` Update (`server/botOrchestrator.mjs`)

Update `SYSTEM_PROMPT` to list both legacy and unified allowed `version: 1` UI components (`action_card`, `cash_flow_map`, `metric_block`, `transaction_triage_table`, `drill_down_drawer`, `what_if_simulator`, plus legacy `kpi_delta`, `envelope_bar`, `mini_trend`, `tx_slice`, `rebalance_action`, `what_if_sim`) and explicitly instruct the model: *"Never invent, recalculate, or modify any integer `*Cents`, `*Bps`, or `itemsSumCents`/`parentTotalCents` fields; copy tool `suggestedBlocks` verbatim."*

### 4.4 Deterministic Fallback Intent Patterns (`routePromptDeterministically`)

Extend `routePromptDeterministically(prompt, state, selectedMonth, asOfDate)` in `src/engine/sduiTools.ts` with deterministic regex + parameter extractors **ordered before generic fallbacks** (while keeping existing test prompts routing identically):

1. **Cash-Flow Map Intent:**
   - Pattern: `/(cash[\s-]?flow\s*map|where\s+(does|did)\s+my\s+(money|income)\s+go|allocation\s+map|routing\s+map|needs\s+vs\s+bills)/i`
   - Action: Emits summary text block + `cash_flow_map` (`computeCashFlowMap(state, selectedMonth)`).
2. **Transaction Triage Intent:**
   - Pattern: `/(what\s+needs\s+review|unreviewed|triage|inbox|uncategorized\s+transactions)/i`
   - Action: Emits summary text block + `transaction_triage_table` (`buildTransactionTriageTable(state, { status: /uncategorized/i.test(q) ? 'uncategorized' : 'unreviewed', limit: 12 })`).
3. **Drill-Down Intent:**
   - Pattern: `/(drill[\s-]?down|line\s*items|breakdown\s+for|transactions\s+making\s+up)/i`
   - Action: Resolves `matchedCat` (or `'month_spending'`) and emits reconciled `drill_down_drawer` via `buildDrillDownDrawerPayload(...)`.
4. **Extended What-If Intents:**
   - **Category % Cut** (`"cut dining by 15%"`, `"reduce groceries 20%"`):
     - Pattern: `/(?:cut|reduce|trim|save|lower)\s+(.+?)\s+by\s+(\d{1,3}(?:\.\d+)?)\s*%/i` (or `(\d{1,3})\s*%` alongside a matched category or `what if`).
     - Deterministic extraction: `cutBps = Math.max(0, Math.min(10000, Math.round(Number.parseFloat(pctMatch) * 100)))`, resolves `matchedCat` (defaulting to top flex category if unspecified), invokes `simulateWhatIfScenario(state, { mode: 'category_pct_cut', categoryId, cutBps, selectedMonth, asOfDate })` -> emits `what_if_simulator`.
   - **Income Delta** (`"income goes up $500"`, `"raise of $300"`, `"lose $400 income"`):
     - Pattern: `/(income|paycheck|salary|raise|earn).*(up|increase|add|\+|more|down|drop|lose|cut|-).*?\$\s*([\d,]+(?:\.\d{1,2})?)/i` (or `(up|increase|raise|bonus|lose).*income`).
     - Deterministic extraction: `sign = /(down|drop|lose|cut|less|-)/i.test(q) ? -1 : 1`, `monthlyIncomeDeltaCents = sign * parseAmountCentsFromPrompt(prompt)`, invokes `simulateWhatIfScenario(state, { mode: 'income_delta', monthlyIncomeDeltaCents, selectedMonth, asOfDate })` -> emits `what_if_simulator`.
   - **Legacy One-Time Spend** (`"what if I spend $400"`, `"weekend trip $350"`):
     - Preserves existing `what_if_sim` block emission (so `tests/sduiContract.test.ts` line `what_if_sim` assertions pass) and may optionally include or remain compatible with `what_if_simulator`.
5. **Workspace Snapshot Intent:**
   - Pattern: `/(workspace\s+snapshot|action\s+items|proactive\s+insights)/i`
   - Action: Emits `metric_block` + `action_card` blocks from `computeWorkspaceSnapshot(state, selectedMonth, asOfDate)`.
6. **Existing Legacy Intents Retained Verbatim:** `morning_pulse`, `flag_subscriptions`, `rebalance_plan`, `monthly_summary`, `check_dining` / matched category continue to route identically for all existing prompt suites.

---

## 5. Phase 3 Parallel Build File-Ownership & Integration Contract

### 5.1 Non-Overlapping File-Ownership Table

| Workstream Agent | Exclusive File Ownership (Phase 3) | Prohibited Edits |
| :--- | :--- | :--- |
| **1. Data & Engine Agent** | • `src/types/budget.ts`<br>• `src/utils/format.ts`<br>• `src/data/seedData.ts`<br>• `src/engine/budgetEngine.ts`<br>• `src/engine/cashFlowEngine.ts`<br>• `src/engine/insightsEngine.ts`<br>• `src/engine/realCash.ts`<br>• `src/engine/paycheckPlanEngine.ts`<br>• `src/engine/transactionMutations.ts`<br>• `src/engine/onboardingEngine.ts` *(new)*<br>• `supabase/migrations/20261210_add_transaction_reviewed.sql` *(new)*<br>• `server/db.mjs`<br>• `supabase/functions/finance-mcp/engine.ts`<br>• `supabase/functions/finance-mcp/store.ts`<br>• `supabase/functions/finance-mcp/index.ts`<br>• `tests/engineParity.test.ts`, `tests/onboardingEngine.test.ts`, `tests/workspaceEngine.test.ts` | No `.tsx` components, no `src/index.css`, no `server/botOrchestrator.mjs` |
| **2. AI & Orchestration Agent** | • `src/engine/sduiContract.ts`<br>• `src/engine/sduiTools.ts`<br>• `server/botOrchestrator.mjs`<br>• `tests/sduiContract.test.ts` | No `src/components/**`, no `src/store/BudgetContext.tsx`, no `server/db.mjs`, no `supabase/` |
| **3. UI & Frontend Agent** | • `src/index.css`<br>• `src/components/ui/**` (`AppDialog.tsx`, `DatePickerField.tsx`, `ConfirmDialog.tsx`, etc.)<br>• `src/components/workspace/**` *(new: `WorkspaceView.tsx`, `ActionFeedSection.tsx`, `CashFlowMapCard.tsx`, `MetricBlockCard.tsx`, `TransactionTriageTable.tsx`, `DrillDownDrawer.tsx`, `WhatIfSimulatorCard.tsx`, `SampleModeBar.tsx`)*<br>• `src/components/onboarding/QuickSwapDrawer.tsx` *(replaces `GuidedSetupDialog.tsx`)*<br>• `src/components/Sidebar.tsx`, `src/components/TopBar.tsx`, `src/components/MobileTabBar.tsx`<br>• `src/components/budget/**`, `src/components/accounts/**`, `src/components/paycheck/**`, `src/components/reports/**`, `src/components/bot/**` | No arithmetic in `.tsx`; must not modify `src/engine/*.ts` or `server/**` |
| **4. Integration Lead (Sequential Lock Step)** | • `src/store/BudgetContext.tsx`<br>• `src/App.tsx`<br>• `tests/repoGuards.test.ts` | Runs only after Streams 1–3 contracts compile cleanly |

### 5.2 Ordered Phase 3 Integration Sequence

1. **Step 1 — Shared Contracts Lock (Data/Engine + AI Agents):**
   - Data/Engine Agent lands `src/types/budget.ts` (`ActiveView`, `Transaction.reviewed`, `BudgetState.isSampleData`), `src/utils/format.ts` (`formatBps`, `bpsToCssPercent`), and `src/engine/transactionMutations.ts` (`isTransactionReviewed`, `applySetTransactionsReviewed`, `applyQuickRecategorizeTransactions`, `applySaveTransactionSplits`, `computeTransactionSplitRemainder`).
   - AI Agent lands `src/engine/sduiContract.ts` (adds the 6 unified `version: 1` schemas alongside the 6 legacy schemas).
2. **Step 2 — Parallel Module Implementation:**
   - **Data/Engine Agent** builds `onboardingEngine.ts` (`buildQuickStartBudgetState`, `buildCsvLiveBudgetState`, `clampDueDayToIsoDate`), new pure summary functions in `budgetEngine.ts` / `cashFlowEngine.ts` / `realCash.ts` / `paycheckPlanEngine.ts`, `seedData.ts` (`isSampleData: true`, realistic `reviewed` mix), DB migration, `server/db.mjs`, and `supabase/functions/finance-mcp/*` parity + unit tests.
   - **AI/Orchestration Agent** implements `computeWorkspaceSnapshot`, `computeCashFlowMap`, `buildActionFeedCards`, `buildTransactionTriageTable`, `buildDrillDownDrawerPayload`, `simulateWhatIfScenario` in `sduiTools.ts` (importing pure primitives from `budgetEngine.ts`/`cashFlowEngine.ts`/`insightsEngine.ts`), updates `server/botOrchestrator.mjs`, and expands `tests/sduiContract.test.ts`.
   - **UI/Frontend Agent** implements `src/index.css` tokens (`@layer ui-sdk;`), the 6 registry block components using `@ui-sdk/react/*` primitives (`drawer`, `slider`, `select`, `switch`, `tabs`, `checkbox`, `popover`), `QuickSwapDrawer.tsx`, `MobileTabBar.tsx`, and removes all 15 math leaks across existing views.
3. **Step 3 — `BudgetContext.tsx` & `App.tsx` Wiring:**
   - Wire memoized selectors (`workspaceSnapshot`, `accountSummary`, `triageTable`, `activeDrillDownPayload`, `isSampleMode`, `isSampleBarDismissed`, `isQuickSwapOpen`), write actions (`openDrillDown`, `closeDrillDown`, `setTransactionsReviewed`, `quickRecategorizeTransactions`, `saveTransactionSplits`, `executeUnifiedAction`, `applyQuickSwap`, `exitSampleMode`, `dismissSampleBanner`, `restoreSampleBanner`, `setIsQuickSwapOpen`), and the `isSampleData` persistence guard (`BudgetContext.tsx`).
   - Wire `'workspace'` default route, `SampleModeBar`, `DrillDownDrawer`, and `QuickSwapDrawer` in `src/App.tsx`.
4. **Step 4 — Verification Gate (`npm run check`):**
   - Run `npm run check` (`npm run lint && npm run test && npm run build`) verifying zero ESLint `no-restricted-syntax` / `import/extensions` violations, 100% pass on `node --test tests/*.test.ts` (including `tests/engineParity.test.ts`, `tests/sduiContract.test.ts`, `tests/repoGuards.test.ts`), and clean production Vite build before Phase 4 QA audit.

### 5.3 Supabase & MCP Parity Checklist

| Layer | File | Required Phase 3 Change | Verification Check |
| :--- | :--- | :--- | :--- |
| **Postgres Migration** | `supabase/migrations/20261210_add_transaction_reviewed.sql` | `ALTER TABLE public.transactions ADD COLUMN IF NOT EXISTS reviewed boolean;` | Legacy rows retain `NULL` (inferred via `cleared !== 'uncleared'`); explicit `true`/`false` persisted cleanly. |
| **Node DB Adapter** | `server/db.mjs` | • `mapTransactionRow(row)`: map `if (row.reviewed !== null && row.reviewed !== undefined) tx.reviewed = Boolean(row.reviewed);`<br>• `saveBudgetState` (`performSaveBudgetState`): write `reviewed: t.reviewed ?? null` in `transactionRows`. | Round-trip `saveBudgetState` -> `getBudgetState` preserves `reviewed: true`, `reviewed: false`, and `undefined` alongside `idempotency_key`, `occurred_at`, `linked_bill_id`, `cash_swept_cents`. |
| **MCP Engine** | `supabase/functions/finance-mcp/engine.ts` | • Add `reviewed?: boolean \| null` to `StoreTransaction`, `TransactionRecord`, `PersistedTransactionRow`.<br>• Map `reviewed` in `mapStoreTransactionToRecord`.<br>• Set `reviewed: false` on agent-logged transactions and `:mirror` transfer rows in `prepareLogTransaction` (`txToInsert`, `mirrorRow`, `record`). | `tests/engineParity.test.ts` asserts `prepareLogTransaction` sets `reviewed: false` and preserves `idempotencyKey`, `occurredAt`, `linkedBillId`, `cashSweptCents`. |
| **MCP Store** | `supabase/functions/finance-mcp/store.ts` | • Map `reviewed: row.reviewed !== null && row.reviewed !== undefined ? Boolean(row.reviewed) : undefined` in `mapDbTransaction`. | `loadBudgetSnapshot` surfaces `reviewed` consistently with `server/db.mjs`. |
| **MCP Edge Tool Schema** | `supabase/functions/finance-mcp/index.ts` | • Add `reviewed: z.boolean().optional()` to `TransactionRecordShape`. | MCP `log_transaction` output conforms to Zod schema with `reviewed: false`. |
| **Parity Test Suite** | `tests/engineParity.test.ts` | • Add assertions for `applySaveTransaction`, `applySetTransactionsReviewed`, `applyQuickRecategorizeTransactions`, `applySaveTransactionSplits` preserving `idempotencyKey`, `occurredAt`, `linkedBillId`, `cashSweptCents`, and `reviewed`.<br>• Add `clampDueDayToIsoDate` & `advanceScheduleDate` parity checks. | `npm run check` passes with zero skipped assertions. |
