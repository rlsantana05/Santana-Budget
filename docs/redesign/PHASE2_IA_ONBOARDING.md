# Phase 2: Information Architecture, Navigation & 60-Second Onboarding Specification

> **Status:** Phase 2 IA & Onboarding Architecture (Canonical Spec)  
> **Prerequisites:** [DESIGN.md](../../DESIGN.md), [COMPONENT_REGISTRY_SPEC.md](../../COMPONENT_REGISTRY_SPEC.md), [PHASE1_AUDIT.md](./PHASE1_AUDIT.md)  
> **Primitive Library:** `@ui-sdk/react` (`v0.1.0-beta.17`) per-component entries (`drawer`, `popover`, `select`, `tabs`, `slider`, `field`, `checkbox`, `date-picker`)

---

## 1. Navigation & View Hierarchy

### 1.1 Extended `ActiveView` Route Model

Extend `ActiveView` in `src/types/budget.ts` and change the default landing state in `src/store/BudgetContext.tsx` from `'budget'` to `'workspace'`:

```ts
export type ActiveView =
  | 'workspace'
  | 'budget'
  | 'account'
  | 'cash'
  | 'reports'
  | 'bot';
```

| `ActiveView` | Display Label | Primary Decision Answered | Month Switcher in `TopBar` | Default Landing |
| :--- | :--- | :--- | :--- | :--- |
| `'workspace'` | **Workspace** | *"Am I safe until payday, what needs triage, and what if I adjust?"* | Visible (`< Month >`) | **Yes (default)** |
| `'budget'` | **Budget** | *"How is every dollar assigned across envelopes and targets?"* | Visible (`< Month >`) | — |
| `'account'` | **Accounts** | *"What cleared, what is unreviewed, and does my ledger match the bank?"* | Hidden (ledger is cross-month; filterable) | — |
| `'cash'` | **Paycheck** | *"When do paychecks hit versus bills across this month's calendar?"* | Visible (`< Month >`) | — |
| `'reports'` | **Reports** | *"How are net worth, spending mix, and savings rate trending?"* | Hidden (uses Reports timeframe range) | — |
| `'bot'` | **Assistant** | *"Ask natural-language CFO questions and preview deterministic scenarios."* | Visible (`< Month >`) | — |

### 1.2 Desktop Shell (`>= 1024px`)

#### Persistent `Sidebar` (`232px`)
Refactor `src/components/Sidebar.tsx` from `w-[266px]` to **`w-[232px]`** (`--sidebar` surface, `1px solid var(--border-subtle)` right hairline, zero inline `boxShadow` on the brand mark).

1. **Primary Navigation (`6` items, `aria-label="Primary navigation"`):**
   - `Workspace` (`LayoutDashboard` or `Compass` icon, `activeView === 'workspace'`)
   - `Budget` (`Layers`, `activeView === 'budget'`)
   - `Accounts` (`Landmark`, `activeView === 'account' && activeAccountId === 'all'`, displays unreviewed badge count from deterministic `accountSummary.unreviewedCount`)
   - `Paycheck` (`CalendarClock`, `activeView === 'cash'`, preserves `paycheckHighRisk` `6px` `--danger` dot when `paycheckTimeline.riskLevel === 'HIGH'`)
   - `Reports` (`BarChart3`, `activeView === 'reports'`)
   - `Assistant` (`Sparkles`, `activeView === 'bot'`)
2. **Accounts Tree (Zero Client `.reduce()`):**
   - Replace inline `.reduce()` calculations (`Sidebar.tsx:62–64`) with a pre-computed `WorkspaceAccountSummary` returned by `computeWorkspaceAccountSummary(state, accountBalances)` in `src/engine/budgetEngine.ts`:
     - `allAccountsNetCents` (`All Accounts` header total)
     - `budgetTotalCents` (`Budget` group total)
     - `trackingTotalCents` (`Off-Budget` group total)
     - `unreviewedCount` (total unreviewed count across active accounts)
     - `accounts`: pre-sorted array of `{ id, name, type, includeInBudget, closed, workingBalanceCents, unreviewedCount }`
   - Every numeric figure uses `.font-mono-num` (`tabular-nums`) and `formatCents(...)`.
   - Active nav / account row uses flat `--surface` + `1px solid var(--border)` (or `--shadow-pill`) with `rounded-[6px]` (`--radius-card`) instead of arbitrary `rounded-[8px]`/`rounded-[9px]`/`rounded-[10px]`.
3. **Footer Utility Row:** `Settings` trigger + 3-state theme cycle (`Auto` / `Light` / `Dark`).

#### Single Global `TopBar` (`src/components/TopBar.tsx`)
All six views share one `56px`–`58px` `TopBar` (`grid-cols-[1fr_auto_1fr]`). Sub-views **must not** render duplicate page titles or secondary month switchers:

- **BotModeView Deduplication:** Remove the redundant header block (`BotModeView.tsx:369–394`) and secondary empty-state prompt list (`BotModeView.tsx:486–509`). `BotModeView` keeps only its `New session` reset pill and quick-action prompt strip inside the workspace frame, relying on `TopBar` for `"Assistant"` and `< Month >`.
- **Left Zone (Contextual Title & Status):**
  - Mobile/Tablet (`< 1024px`): Hamburger `Menu` button opening the navigation `@ui-sdk/react/drawer` (`side="left"`).
  - Contextual `<h1>` (`Workspace`, `Budget`, `All Accounts` / `{activeAccount.name}`, `Paycheck Plan`, `Reports`, `Assistant`).
  - `Today` pill when `selectedMonth !== currentMonthKey` on month-scoped views (`workspace`, `budget`, `cash`, `bot`).
  - **Compact `"Demo"` Pill:** Rendered next to the title *only* when `state.isSampleData === true && isSampleBarDismissed === true`. Clicking `"Demo"` restores `SampleModeBar` (or opens `QuickSwapDrawer`).
- **Center Zone (Capsule Month Switcher):**
  - Shown when `activeView` is `'workspace' | 'budget' | 'cash' | 'bot'`.
  - Capsule pill (`rounded-full`, `--surface`, `1px solid var(--border)`) with `<` (`Previous month`), `formatMonthLabel(selectedMonth, 'long')`, and `>` (`Next month`).
- **Right Zone (Global Utility & Primary Actions):**
  - `Assistant` toggle (`Sparkles`, `< 1024px` only): toggles between `'bot'` and the previously active non-bot view (defaulting to `'workspace'`).
  - **`?` Shortcut Legend (`@ui-sdk/react/popover`):** `Popover` (`PopoverTrigger` -> `PopoverContent side="bottom" align="end" sideOffset={8}` with `--radius-drawer` `8px`, `--shadow-popover`). Lists all triage and global shortcuts (`J`/`K`, `X`, `R`, `C`, `S`, `Enter`, `Esc`, `/`, `⌘K`, `?`). Pressing `?` globally (outside text inputs) toggles this popover.
  - **`⌘K` Quick Add pill:** Opens `QuickAddDialog` when `state.accounts.length > 0`.
  - **Primary `+` CTA pill (`--ink-cta`, `--radius-pill`):** `"+ Transaction"` when `state.accounts.length > 0`, or `"+ Add Account"` when `state.accounts.length === 0`. On `< 1024px`, `MobileTabBar` hosts the centered/trailing `Add` slot, while `TopBar` keeps the compact icon triggers.
  - **Budget Inspector Toggle (`PanelRight`):** Shown on `activeView === 'budget'` below `xl` (`< 1280px`) to toggle the `BudgetInspector` drawer.

### 1.3 Tablet (`640px–1023px`) & Mobile (`< 640px`) Navigation

#### Left Navigation Drawer (`@ui-sdk/react/drawer`)
Replace the hand-rolled `Sidebar.tsx:414–424` overlay with `@ui-sdk/react/drawer`:

```tsx
<Drawer
  open={mobileOpen}
  onOpenChange={(open) => !open && onCloseMobile()}
  side="left"
  preventEdgeSwipe
>
  <DrawerBackdrop className="fixed inset-0 z-50 bg-black/35 dark:bg-black/60 backdrop-blur-sm" />
  <DrawerContent className="fixed inset-y-0 left-0 z-50 w-[264px] max-w-[85vw] bg-[var(--sidebar)] border-r border-[var(--border)] outline-none flex flex-col">
    <DrawerTitle className="sr-only">Workspace navigation</DrawerTitle>
    <DrawerDescription className="sr-only">Switch views, accounts, and settings</DrawerDescription>
    {/* Shared Sidebar nav + accounts + footer */}
  </DrawerContent>
</Drawer>
```

- Provides automatic focus trapping, `Escape` dismissal, swipe-left-to-close gesture, `finalFocus` restoration to the `TopBar` hamburger button, and `DrawerClose` on item selection.
- Exposes **Reports** and the full per-account tree on `< 640px` where `MobileTabBar` shows the 5 highest-frequency destinations.

#### 5-Slot `MobileTabBar` (`< 640px`, also available `< 1024px` as compact bottom bar)
Update `src/components/MobileTabBar.tsx` slots to match the Workspace-first IA:

| Slot | View / Action | Icon | Indicator & Accessibility |
| :--- | :--- | :--- | :--- |
| 1 | **Workspace** (`'workspace'`) | `LayoutDashboard` / `Compass` | Active ink highlight (`--text-primary`), `min-h-[44px]` |
| 2 | **Budget** (`'budget'`) | `Layers` | Active ink highlight |
| 3 | **Accounts** (`openAccountView(activeAccountId \|\| 'all')`) | `Landmark` | **`6px` unreviewed indicator dot** (`--triage-unreviewed`) at top-right of icon when `accountSummary.unreviewedCount > 0`, paired with `aria-label="Accounts, N unreviewed"` |
| 4 | **Paycheck** (`'cash'`) | `CalendarClock` | `6px` `--danger` dot if `paycheckTimeline.riskLevel === 'HIGH'` |
| 5 | **Add** (`handleAdd`) | `Plus` inside `cta-primary` circle (`28px` visual inside `44px` hit target) | Opens `TransactionModal` (or `AddAccountModal` when `accounts.length === 0`) |

- **Assistant & Reports Access on Mobile:**
  - `Assistant` is one tap away via the `Sparkles` pill in `TopBar` (always visible `< 1024px`).
  - `Reports` and individual accounts are accessible from the `TopBar` hamburger button (`@ui-sdk/react/drawer` `side="left"`).

---

## 2. 60-Second "Aha Moment" Onboarding & Sample-Mode State Machine

### 2.1 Fixing the First-Load Supabase Auto-Seed Bug

In the current codebase (`src/store/BudgetContext.tsx:227–240` and `300–347`), `loadInitialState()` falls back to `createSeedBudgetState()` when `localStorage` is empty, and lines `322–333` immediately execute `PUT /api/budget` with that demo data if Supabase returns `{ empty: true }`. This pollutes an empty user database with sample transactions before the user decides whether to start fresh, import a CSV, or swap in their real numbers.

#### First-Load Hydration Matrix

Add `isSampleData?: boolean` to `BudgetState` (`src/types/budget.ts`) and enforce the following deterministic startup matrix:

| `localStorage` (`santana_budget_state_v1`) | Supabase `GET /api/budget` | Resulting Client `state` | `state.isSampleData` | `PUT /api/budget` on Hydration? | UI Surface Shown |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Empty / missing | `{ empty: true }` or offline / `4xx`/`5xx` | `createSeedBudgetState()` | **`true`** | **NEVER** (stays in memory + `localStorage` cache only) | Workspace + `SampleModeBar` |
| Empty / missing | Non-empty `{ state }` | Authoritative Supabase `payload.state` | **`false`** (coerce `payload.state.isSampleData ?? false`) | No (writes `localStorage` cache) | Workspace (Live Household) |
| Present (`parsed.isSampleData === true`) | `{ empty: true }` or offline | `parsed` (demo edits kept locally) | **`true`** | **NEVER** while `isSampleData === true` | Workspace + `SampleModeBar` (or `"Demo"` pill if dismissed) |
| Present (`parsed.isSampleData === true`) | Non-empty `{ state }` (user signed in or another device initialized) | Authoritative Supabase `payload.state` | **`false`** | No | Workspace (Live Household) |
| Present (`parsed.isSampleData === false` or `undefined` legacy real state) | `{ empty: true }` | `parsed` (explicit real user state) | **`false`** | Allowed only if `parsed` has real non-sample accounts/mutations (`isSampleData === false`) | Workspace (Live Household) |
| Present (any) | Non-empty `{ state }` | Authoritative Supabase `payload.state` (server wins) | **`false`** | No | Workspace (Live Household) |

**Persistence Guard Invariant (`BudgetContext.tsx:400–430`):**
- While `state.isSampleData === true`, the debounced `useEffect` sync **MUST NOT** `PUT /api/budget` to Supabase (only `localStorage` is updated so demo exploration survives refresh).
- The moment the user exits Sample Mode via `QuickSwapDrawer`, `CsvImportDialog`, `startFreshBlank()`, `importBudgetJson()`, or explicit `"Save / Add Account"`, `isSampleData` flips to `false`, unlocking Supabase `PUT /api/budget` persistence.
- `autoPostedOnceRef` (`BudgetContext.tsx:350–398`) also checks `if (state.accounts.length === 0 && !state.isSampleData)` before opening setup dialogs—never blocking first-time sample visitors with a modal wall.

### 2.2 Sample Workspace Instant Value (`< 5s` to First Insight)

`createSeedBudgetState()` (`src/data/seedData.ts`) is upgraded so first-time visitors immediately see all 6 registry blocks populated with calm, actionable numbers:
1. **4 Realistic Unreviewed Transactions (`reviewed: false`):** Placed in the current month (`m0`) across `acc_apple_card`, `acc_sapphire`, and `acc_checking` (e.g., `Trader Joe's`, `Blue Bottle Coffee`, `Con Edison` utility drift, and `Netflix` subscription bump) while prior months (`m1`–`m3`) and older posted rows carry `reviewed: true`.
2. **Active Priority Action Cards (`buildActionFeedCards`):** Driven deterministically by `m0` data—showing `rebalance_overspent` (e.g. Dining Out overage covered from Shopping/Flex), `subscription_creep` / `upcoming_bill`, and `unreviewed_batch` (`4 items ready to review`).
3. **Populated 4-Bucket Cash-Flow Map (`computeCashFlowMap`):** `Income` inflows routing cleanly into `Needs`, `Bills`, `Savings`, and `Discretionary` with real utilization bars.
4. **Live What-If Simulator (`simulateWhatIfScenario`):** Pre-loaded against `Chase Checking` (`acc_checking`), ready to scrub immediately with `@ui-sdk/react/slider`.

### 2.3 Non-Blocking `SampleModeBar` & `QuickSwapDrawer`

#### `SampleModeBar` (`40px` height)
Rendered directly above the main Workspace header (inside the content column, never blocking `TopBar` or scroll) whenever `state.isSampleData === true && !isSampleBarDismissed`:

- **Layout:** `min-h-[40px]` bar (`--surface-nested`, `1px solid var(--border)`, `rounded-[6px]` or full-bleed top strip with `border-b border-[var(--border)]`), padding `px-4 py-1.5`.
- **Left Content:** Sparkles/Beaker `14px` icon (`--accent`) + `"Sample Workspace · Exploring demo household"` (`12.5px`, `--text-secondary` / `--text-primary`).
- **Right Controls (`--radius-pill`):**
  1. `[Import CSV]` — secondary pill (`--surface`, `1px solid var(--border)`), opens `CsvImportDialog`. When `state.isSampleData === true`, `CsvImportDialog` targets a clean new `Primary Checking` live account (never the 5 demo accounts) and calls `buildCsvLiveBudgetState(...)` on commit so demo transactions are atomically replaced rather than merged into live history.
  2. `[Switch to My Numbers]` — primary pill (`--ink-cta`, `--ink-cta-text`), opens `QuickSwapDrawer`.
  3. `[×]` (`aria-label="Dismiss sample workspace banner"`) — collapses `SampleModeBar` into the subtle `"Demo"` pill inside `TopBar` (persisted in session/local preference `santana_sample_bar_dismissed`).

#### 1-Step 3-Field `QuickSwapDrawer` (`@ui-sdk/react/drawer`)
Replaces the 4-step `GuidedSetupDialog` friction (`GuidedSetupDialog.tsx`) with a focused single-step sheet built on `@ui-sdk/react/drawer` (`side="right"` `w-[500px] max-w-[92vw]` on desktop, `side="bottom"` `snapPoints={[0.92]}` on mobile):

1. **Field 1 — Starting Cash Balances:**
   - **Checking Balance (`$`)** (default `"3200"`, parsed via `evaluateCurrencyExpression` into integer cents, optional safety cushion toggle defaulting to `$250.00`).
   - **Savings Balance (`$`)** (default `"5000"`, optional `$0` to omit savings account).
2. **Field 2 — Net Paycheck & Cadence:**
   - **Net Paycheck Amount (`$`)** (integer cents).
   - **Frequency (`@ui-sdk/react/select`):** Explicitly binds `ScheduleFrequency` options `'weekly'` (`Weekly`), `'biweekly'` (`Every 2 weeks`), `'semimonthly'` (`Twice a month`), `'monthly'` (`Monthly`) — fixing the missing frequency picker in `GuidedSetupDialog`.
   - **Next Payday (`DatePickerField`):** Uses `src/components/ui/DatePickerField.tsx` (`@ui-sdk/react/date-picker`).
3. **Field 3 — Fixed Monthly Essentials (Editable Checklist):**
   - Pre-seeded checklist (`Rent / Mortgage`, `Electric & Gas`, `Internet & Phone`, `Insurance`, `Subscriptions`) + `"+ Add essential"` inline row.
   - Each row supports: toggle checkbox (`@ui-sdk/react/checkbox`), Name, Monthly Amount (`$`), and **Due Day (`1..31`)** (`min={1} max={31}`, replacing `GuidedSetupDialog.tsx:52,673,678`'s `max=28` cap).
   - **UTC Month-End Clamping:** `nextDateFromDueDayUTC(todayISO, dueDay)` mirrors `addMonthsClampedUTC` (`src/engine/cashFlowEngine.ts:75–82`) so `dueDay = 31` resolves to `28`/`29` in February and `30` in April/June/September/November without UTC rollover drift.
   - Footer link: `"Or import a bank CSV instead →"` (switches to `CsvImportDialog`).

#### Deterministic `buildQuickStartBudgetState(...)` (`src/engine/`)
Submitting `QuickSwapDrawer` calls a pure engine function `buildQuickStartBudgetState(input, asOfDate)` in `src/engine/`:
1. Creates `Checking` (and `Savings` if `> 0`) accounts + `Starting Balance` transactions (`reviewed: true`, `cleared: 'cleared'`).
2. Creates scheduled paycheck + fixed bill rules (`ScheduledTransaction[]`) and matching categories (`tier: 'bill'`, `dueDay: 1..31`) plus core `Needs`/`Wants`/`Savings` groups.
3. **Non-Zero Initial Envelope Assignments (Zero `$0` Empty Budget):**
   - Allocates `checkingCents` (real liquid cash) across enabled fixed bills due before/within the current month first, then allocates remaining checking cash across `Groceries`, `Transport`, and `Flex / Dining`, and routes `savingsCents` to `Emergency Fund`—guaranteeing envelopes are immediately populated and `readyToAssign >= 0`.
4. Sets `isSampleData: false`, switches `activeView` to `'workspace'`, closes `QuickSwapDrawer`, and triggers `PUT /api/budget` to persist the live household to Supabase.

### 2.4 Sample-Mode State Machine

```mermaid
stateDiagram-v2
    [*] --> Hydrating: App Mount
    Hydrating --> LiveHousehold: "Supabase non-empty OR localStorage.isSampleData === false"
    Hydrating --> SampleActive: "Empty/offline Supabase & empty localStorage (never PUTs to DB)"
    Hydrating --> SampleDismissed: "localStorage.isSampleData === true & bar dismissed"

    state SampleActive {
        [*] --> BannerVisible
    }

    SampleActive --> SampleDismissed: "Click × on SampleModeBar (shows TopBar 'Demo' pill)"
    SampleDismissed --> SampleActive: "Click TopBar 'Demo' pill"

    SampleActive --> QuickSwapOpen: "Click [Switch to My Numbers]"
    SampleDismissed --> QuickSwapOpen: "Click [Use My Numbers] from Demo menu"
    QuickSwapOpen --> SampleActive: "Cancel / Esc / Outside press"
    QuickSwapOpen --> LiveHousehold: "Submit 3-field form -> buildQuickStartBudgetState() + PUT /api/budget"

    SampleActive --> CsvImportOpen: "Click [Import CSV]"
    CsvImportOpen --> SampleActive: "Cancel import"
    CsvImportOpen --> LiveHousehold: "Commit CSV rows -> buildCsvLiveBudgetState() (replaces demo cleanly) + PUT /api/budget"

    SampleActive --> LiveHousehold: "Click Start Fresh Blank -> createBlankBudgetState(isSampleData:false) + PUT"
    SampleActive --> LiveHousehold: "Import JSON Backup -> isSampleData:false + PUT"

    LiveHousehold --> SampleActive: "Settings -> Restore Sample Data (explicit user action, local or explicit reset)"
```

```text
+-------------------+   empty DB & local   +-------------------+   dismiss ×   +--------------------+
|   App Hydrating   | -------------------> |   Sample Active   | ------------> |  Sample Dismissed  |
+-------------------+   (NO DB PUT!)       | (SampleModeBar +  | <------------ | (TopBar "Demo"     |
         |                                 |  isSampleData:T)  |   click pill  |  pill)             |
         | DB has real state               +-------------------+               +--------------------+
         v                                    |      |       |                             |
+-------------------+                         |      |       |                             |
|  Live Household   | <-----------------------+------+-------+-----------------------------+
| (isSampleData:F,  |   QuickSwapDrawer submit (buildQuickStartBudgetState)
|  PUT /api/budget) |   OR CsvImport commit (buildCsvLiveBudgetState)
+-------------------+   OR BlankReset / JSON Import
```

---

## 3. Core Daily User Journeys & Shared Interaction Controllers

### 3.1 30-Second Daily Triage Journey

**Goal:** A returning household member opens the app, clears 4–8 new transactions, and knows their exact Safe-to-Spend in under 30 seconds without touching a mouse if desired.

1. **Entry (`workspace` Metric Strip):**
   - The second `metric_block` (`Unreviewed Triage`) displays `unreviewedCount` (e.g., `4 items`) with the `6px` `--triage-unreviewed` dot.
   - Clicking the `metric_block` either scrolls/focuses the Workspace `TransactionTriageTable` on the `Unreviewed` tab or opens the `DrillDownDrawer` (`scope: 'unreviewed_transactions'`) depending on user context (on Workspace, clicking `"Review now →"` focuses the first unreviewed row in `TransactionTriageTable` and sets `activeCursorId`; from any other view or header badge, it opens `DrillDownDrawer` or navigates to `Accounts`).
2. **Triage Toolbar (`@ui-sdk/react/tabs` + `@ui-sdk/react/select`):**
   - Tabs: `Unreviewed (N)` (default when `N > 0`), `All`, `Uncategorized`.
   - Status filter (`@ui-sdk/react/select`): `All Statuses`, `Uncleared`, `Cleared`, `Reconciled`.
   - Search input (`/` focuses input; `Esc` blurs back to table).
3. **Keyboard Triage Loop (`J`/`K`, `X`, `R`, `C`, `S`, `Enter`, `Esc`):**
   - Active whenever focus is not inside `input`, `textarea`, `select`, `[contenteditable="true"]`, or an open modal/drawer:
   - `J` / `↓` & `K` / `↑`: Move `activeCursorId` across visible rows, updating `aria-activedescendant` and scrolling the row into view (`block: 'nearest'`).
   - `X`: Toggle row checkbox (`@ui-sdk/react/checkbox`) in `selectedIds`; when `selectedIds.size > 0`, displays a sticky `--radius-pill` bulk action bar (`Mark Reviewed (N)`, `Recategorize`, `Clear`).
   - `R`: Marks focused row (or all `selectedIds`) `reviewed: true` (or toggles if single already reviewed), decrements `unreviewedCount` immediately, announces `"Marked N transaction(s) reviewed"` in a polite `aria-live="polite"` region, and pushes an **Undo toast** (`5.2s`, restores prior `reviewed` snapshot on click).
   - `C`: Opens the inline `@ui-sdk/react/select` category picker anchored to the focused row's Category cell (or bulk recategorize popover when `selectedIds.size > 0`).
   - `S`: Opens `DrillDownDrawer` directly in **Split Editor** mode (`sum(splits.amount) === tx.amount`) for the focused transaction.
   - `Enter`: Opens `DrillDownDrawer` (`scope: 'unreviewed_transactions'` or transaction detail inspector) for the focused row.
   - `Esc`: Closes any open category popover/drawer first; if none open, clears `selectedIds`; on second `Esc`, clears `activeCursorId`.
4. **Reconciled Guardrail:** Rows with `cleared === 'reconciled'` show the `12px` `Lock` icon and require explicit confirmation (`ConfirmDialog`) before bulk recategorization or amount mutation.

### 3.2 Universal Drill-Down Journey (`DrillDownDrawer` Controller)

Every clickable analytical surface in the app shares **one** `DrillDownDrawer` controller mounted in `AppShell` (`src/App.tsx`), using `@ui-sdk/react/drawer` (`createDrawerController<DrillDownRef, void>()` or lifted `drillDownRef` state in `BudgetContext`):

- **Unified Entry Points (`onDrillDown(ref: DrillDownRef)`):**
  1. `metric_block` (`Safe-to-Spend`, `Unreviewed Triage`, `Cash Runway`, `Payday Cushion`)
  2. `cash_flow_map` bucket nodes (`Needs`, `Bills`, `Savings`, `Discretionary`)
  3. `action_card` (`Inspect` secondary pill)
  4. `BudgetView` category rows / group headers
  5. `BotModeView` SDUI cards (`envelope_bar`, `tx_slice`, `rebalance_action`, `kpi_delta`)
- **Engine Payload Resolution:** Opening the drawer calls `buildDrillDownDrawerPayload(state, ref, { maxItems: 25, asOfDate })` (`src/engine/`), returning a `DrillDownDrawerProps` object where `itemsSumCents === parentTotalCents` and `mathVerified === true` (tail lines collapsed into `Other / Remaining`).
- **Drawer Surface & Responsive Presentation:**
  - **Desktop (`>= 640px`):** `side="right"`, `w-[500px] max-w-[92vw] h-full`, `rounded-l-[8px]` (`--radius-drawer`), `--shadow-sheet`, `modal={true}`.
  - **Mobile (`< 640px`):** `side="bottom"`, `h-[92dvh] max-h-[92dvh]`, `snapPoints={[0.55, 0.92]}`, `defaultSnapPoint={0.55}`, `DrawerHandle`, `rounded-t-[12px]` (`--radius-sheet-mobile`).
  - Scrollable body uses `min-h-0 flex-1 overflow-y-auto` with `data-drawer-no-drag` on interactive controls/sliders so downward drags don't accidentally dismiss while scrubbing.
- **Scroll & Focus Preservation:**
  - `@ui-sdk/react/drawer` locks background scroll without resetting scroll offset when `modal={true}`.
  - Closing via `Esc`, backdrop press, swipe, or `DrawerClose` automatically restores focus (`finalFocus`) to the exact triggering `metric_block`, `cash_flow_map` node, table row, or `Inspect` button.
  - While dirty in inline Split/Edit mode, `dismissible={false}` + `onDismissAttempt` prompts `"Discard changes?"` before closing.

### 3.3 What-If Modeling Journey (`what_if_simulator`)

Users can test spending or income changes in real time without mutating any committed envelope assignments (`state.assignments`) or account balances:

1. **Mode Switching (`@ui-sdk/react/tabs`):**
   - `Cut Category %` (`category_pct_cut`): Displays target category `@ui-sdk/react/select` (`availableCategories`) + slider `0%`–`50%` (`unit: 'percent_bps'`, step `500` = `5%`) + preset pills (`10%`, `15%`, `25%`, `50%`).
   - `Income` (`income_delta`): Displays slider `-$1,000` to `+$2,000` (`unit: 'currency_cents'`, step `5000` = `$50`) + preset pills (`+$250`, `+$500`, `+$1,000`, `-$250`).
   - `One-Time Spend` (`one_time_spend`): Displays slider `$0` to `max(liquidCashCents, 200000)` (`unit: 'currency_cents'`, step `2500` = `$25`) + preset pills (`$50`, `$150`, `$500`, `Max Safe` = `baseline.maxSafeSpendCents`).
2. **Real-Time Scrubbing (`@ui-sdk/react/slider` inside `@ui-sdk/react/field`):**
   - `onValueChange` synchronously invokes `simulateWhatIfScenario(state, nextInput)` in `src/engine/` (`< 1ms` pure integer math), updating `projected.prePaydayCashCents`, `projected.postPaydayCashCents`, `projected.cushionDeltaCents`, `projected.runwayDays`, `projected.runwayDeltaDays`, `projected.runwayStatus` (`'safe' | 'below_cushion' | 'overdraft'`), and bar positions (`bpsToCssPercent(projected.runwayBarFillBps)` and `bpsToCssPercent(projected.cushionMarkerBps)`).
   - `format={(v) => slider.unit === 'currency_cents' ? formatCents(v) : formatBps(v)}` ensures screen readers receive exact formatted currency/percentage strings via `aria-valuetext`.
3. **Bot -> Workspace Continuity & Optional Apply:**
   - When an `action_card` or `BotModeView` response emits `UnifiedProposalAction` `{ type: 'open_simulator', presetMode, amountCents, categoryId }`, the Workspace simulator (or inline Bot `what_if_simulator`) pre-hydrates that exact mode and value.
   - Committed budgets remain untouched until the user clicks an explicit action (e.g., `"Create Category Cut Plan"` or `"Log Transaction"`) which dispatches a standard `BudgetContext` mutation with an Undo toast.
