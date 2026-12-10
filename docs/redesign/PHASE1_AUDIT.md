# Phase 1 Codebase & UX Friction Audit

> **Status:** Complete (Read-Only Audit)  
> **Scope:** UI components, styles, `@ui-sdk/react` (`v0.1.0-beta.17`) primitives, deterministic engine (`src/engine/`), Bot Orchestrator (`server/botOrchestrator.mjs`), and Supabase MCP parity (`supabase/functions/finance-mcp/`).

---

## 1. Client-Side Financial Math Leaks

Every location where React components compute totals, averages, percentages, ratios, or projections instead of consuming pre-calculated integer-cent / basis-point outputs from `src/engine/`:

| File | Lines | Client-Side Calculation | Target Engine Owner |
| :--- | :--- | :--- | :--- |
| `src/components/Sidebar.tsx` | 62–64 | `budgetTotal`, `trackingTotal`, `netAccountsTotal` via `.reduce()` over `accountBalances` | `budgetEngine.ts` (`computeWorkspaceAccountSummary`) |
| `src/components/budget/BudgetView.tsx` | 152, 229–257, 557–568, 769–771, 794, 833–841 | `totalOverspent`, `fundedTargetsCount`, `targetsPct`, `totalSpentCents`, `envelopeLeftCents`, allocation ribbon percentages, per-group `.reduce()` totals, `schedShortfall`, `barFillPct` | `budgetEngine.ts` + `cashFlowEngine.ts` |
| `src/components/budget/BudgetInspector.tsx` | 89–99, 243–246, 749 | `prevAssigned`, `prevSpent`, `grpAvail` `.reduce()` loops, `catComputed.assigned + monthlyCents` | `budgetEngine.ts` |
| `src/components/budget/IncomeCard.tsx` | 18–22, 118, 241–246 | `Math.round(num * 100)`, income progress `%`, `totalPlannedCents` / `totalReceivedCents` / `totalRemainingCents` `.reduce()` | `realCash.ts` / `budgetEngine.ts` |
| `src/components/budget/PaydayRitualDialog.tsx` | 106–111, 132–133 | `remaining -= give`, `totalAllocated`, `remainingToPlan` | `cashFlowEngine.ts` |
| `src/components/accounts/AccountRegisterView.tsx` | 51–62 | `summaryBalances` loop summing `cleared`, `uncleared`, `working` across accounts | `budgetEngine.ts` (`computeAccountSummary`) |
| `src/components/accounts/TransactionModal.tsx` | 180–181 | `splitsSumCents` and `remainingSplitCents` | `transactionMutations.ts` helper |
| `src/components/accounts/ReconcileModal.tsx` | 25 | `diff = parsedBank - clearedBal` | `budgetEngine.ts` / format helper |
| `src/components/paycheck/MonthlyBudgetSubView.tsx` | 36–38 | `round2(incomeItems.reduce(...))`, `totalExpenses`, `netPlanned` | `paycheckPlanEngine.ts` |
| `src/components/reports/ReportsView.tsx` | 87–88, 333, 393–396 | `otherAmount`, `otherPct`, `delta`, `totalInc`, `totalExp`, `net`, `savingsRate` | `budgetEngine.ts` (`computeReportsSummary`) |
| `src/components/reports/FinancialVitalsPanel.tsx` | 66–71, 80–82, 111 | `trackingCash` `.reduce()`, `* 100` dollar-to-cents conversions, `runwayGaugePct` | `budgetEngine.ts` (`simulateWhatIf`) |
| `src/components/bot/components/EnvelopeBarCard.tsx` | 14–21 | `rawPct = Math.round((spentCents / limitCents) * 100)` & clamping | `sduiTools.ts` (`spentPct` pre-computed) |
| `src/components/bot/components/WhatIfSimCard.tsx` | 29–31, 46–58 | `projectedPrePayday`, `cushionDelta`, `postPaydayCash`, `runwayScale`, `projectedBarPct`, `cushionMarkerPct`, `categoryAfterCents` | `sduiTools.ts` / `whatIfEngine` |
| `src/components/bot/components/RebalanceActionCard.tsx` | 35–38 | `liveFromAfter`, `liveToAfter`, `maxTransfer` | `sduiTools.ts` / deterministic rebalance helper |
| `src/components/onboarding/GuidedSetupDialog.tsx` | 153, 708 | `checkingCents + savingsCents`, `enabledBills.reduce(...)` | Onboarding seed builder in `src/engine/` |

---

## 2. Visual Clutter, Radii & Token Drift

1. **Border-Radius Sprawl (18 distinct arbitrary `rounded-[...]` values):**
   - `rounded-[14px]` (27), `rounded-[22px]` (23), `rounded-[12px]` (22), `rounded-[10px]` (21), `rounded-[20px]` (18), `rounded-[11px]` (15), `rounded-[8px]` (13), `rounded-[16px]` (9), `rounded-[8.5px]` (7), `rounded-[7.5px]` (6), `rounded-[9px]` (5), `rounded-[13px]` (5), `rounded-t-[26px]` (4), `rounded-[6px]` (3), `rounded-[24px]` (3), `rounded-[7px]` (2), `rounded-[18px]` (2), `rounded-br-[5px]` (1).
   - **Target:** Standardize to `4px–6px` for data tables, action cards, metric blocks, and inner surfaces; `24px–32px` / `9999px` pills strictly for primary CTAs, toggles, and filter chips.
2. **Decorative Glows & Card Material (`src/index.css`):**
   - `.hero-glow-positive`, `.hero-glow-negative`, `.hero-glow-neutral` (`src/index.css:179–201`) add decorative radial gradients behind the RTA hero (`BudgetView.tsx:259–277`). Remove per Mercury editorial restraint.
   - `.apple-card` (`src/index.css:173–177`, ~35 usages) couples soft shadow elevation with unstandardized radii.
3. **Hardcoded Colors & Shadows:**
   - `ReportsView.tsx:23–32, 97` (`APPLE_CHART_COLORS` hex palette, `#8E8E93`).
   - `BudgetInspector.tsx:604` (`text-[#AF52DE]`).
   - `MonthlyBudgetSubView.tsx:267` (`boxShadow: '0 2px 8px rgba(0, 122, 255, 0.28)'`).
   - `Sidebar.tsx:89` (inline `boxShadow`), `src/index.css:240, 255, 276, 281` (hardcoded `rgba`).
4. **Duplicate Headers, Stacked KPI Noise & Cramped Responsive Grids:**
   - `BotModeView.tsx:369–410, 486–509` duplicates the `TopBar` title/month switcher and renders two separate prompt lists in empty state.
   - `BudgetView.tsx:277–466` stacks 4 visual layers in the RTA hero while `HouseholdCfoCard.tsx:204–231` duplicates bills/payday/off-budget stats.
   - `BudgetView.tsx:660, 897, 1058` and `IncomeCard.tsx:100, 256, 342` hide `Spent`/`Received` columns on `< sm`.
   - `CsvImportDialog.tsx:358` (`grid-cols-[24px_82px_1fr_130px_86px]`) and `GuidedSetupDialog.tsx:641` (`grid-cols-[auto_1fr_92px_68px]`) lack `< sm` column collapse.

---

## 3. `@ui-sdk/react` Primitive Gaps & Compatibility (`v0.1.0-beta.17`)

- **Raw `<input type="range">` + `.studio-slider` (`src/index.css:222–257`):** Used in `FinancialVitalsPanel.tsx` (3 sliders), `WhatIfSimCard.tsx` (1 slider), and `RebalanceActionCard.tsx` (1 slider). Must migrate to `@ui-sdk/react/slider`.
- **Hand-Rolled Drawers & Bypassed Dialogs:**
  - `Sidebar.tsx:414–424` and `BudgetView.tsx:1161–1185` hand-roll overlay drawers lacking focus trapping, Escape handling, and swipe-to-close.
  - 6 modals (`PaydayRitualDialog`, `EditAccountModal`, `CsvImportDialog`, `GuidedSetupDialog`, `QuickAddDialog`, `ScheduledItemDialog`) duplicate raw `<Dialog>` instead of using `AppDialog` / `@ui-sdk/react/drawer`.
  - `AddAccountModal.tsx:171–187` and `EditAccountModal.tsx:209–222` hand-roll `role="switch"` instead of `@ui-sdk/react/switch`.
  - Multiple views use native `<select>`, `<input type="checkbox">`, `<input type="month">`, and hand-rolled segmented button bars instead of `@ui-sdk/react/select`, `checkbox`, `tabs`, `toggle-group`.
- **API Verification (`drawer.md` & `slider.md`):**
  - `@ui-sdk/react/drawer` natively supports `side="right"` (and `"bottom"` for mobile), `snapPoints`, `modalAbove`, `DrawerHandle`, `open`/`onOpenChange`, and `min-h-0 flex-1 overflow-y-auto` scroll regions.
  - `@ui-sdk/react/slider` natively supports controlled `value`, `onValueChange`, `onValueCommit`, `min`, `max`, `step`, `format`, and Tailwind v4 `@layer ui-sdk` styling via `data-dragging:` and `:has(:focus-visible)`.

---

## 4. 60-Second Onboarding & Transaction Triage Friction

1. **Onboarding (`seedData.ts` + `BudgetContext.tsx` + `GuidedSetupDialog.tsx`):**
   - `loadInitialState` (`BudgetContext.tsx:227–240`) already loads 4 months of demo data via `createSeedBudgetState()`, and `GuidedSetupDialog` never auto-opens because `state.accounts.length > 0`. However, the UI does not clearly signal sample mode or offer a 1-step "Use My Numbers / Import CSV" bar at the top of a Workspace landing view.
   - `GuidedSetupDialog.tsx` has 4 steps, renders no frequency picker even though `PaycheckDraft.frequency` exists, caps `dueDay` at `1..28`, and leaves initial assignments at `$0`.
2. **Transaction Triage (`AccountRegisterView.tsx` + `Transaction` type):**
   - `Transaction` (`src/types/budget.ts:83–99`) has `cleared: 'uncleared' | 'cleared' | 'reconciled'`, but **no `reviewed?: boolean`** state.
   - `AccountRegisterView.tsx` has no unreviewed filter/badge, no `J`/`K` active row cursor, no `X` multi-select, no `R` mark-reviewed, no `C` inline recategorize (currently requires opening `TransactionModal` + native `<select>`), and no `S` quick-split shortcut.

---

## 5. Existing Deterministic Assets & MCP Parity Constraints

- **Strong Reusable Core:** `budgetEngine.ts` (`computeAllMonths`, `computeAccountBalances`, `computeFinancialVitals`, `computeSpendingBreakdown`, `inferCategoryTier`, `simulateWhatIf`), `cashFlowEngine.ts` (`computeAccountCashFlow`, `computeFlexPacing`, `computePaydayRecommendations`), `insightsEngine.ts` (`detectRecurringDrift`, `generateHouseholdIntelligence`, `resolveHouseholdMemory`), `paycheckPlanEngine.ts`, `realCash.ts`, `sduiContract.ts`, `sduiTools.ts`, and `server/botOrchestrator.mjs`.
- **Parity & Persistence Requirements for `reviewed?: boolean`:**
  - `applySaveTransaction` (`src/engine/transactionMutations.ts:41–117`) reconstructs `Transaction` objects rather than spreading `...oldTx`; `reviewed` must be explicitly preserved/passed in `SaveTransactionInput` and paired transfer mirror logic.
  - Must stay in sync across `src/types/budget.ts`, `supabase/functions/finance-mcp/engine.ts`, `supabase/functions/finance-mcp/store.ts`, `supabase/functions/finance-mcp/index.ts`, `server/db.mjs`, and a Postgres migration adding `reviewed boolean` on `public.transactions`.
- **Drill-Down Reconciliation Gap:** `buildMonthDrilldownBlocks` (`sduiTools.ts:968–1083`) currently slices top 5 lines without reconciling against `monthSpent` (`itemsSumCents !== parentTotalCents`). Must aggregate overflow into a deterministic `"Other / Remaining"` row or return full reconciled items so `itemsSumCents === parentTotalCents` always holds.
