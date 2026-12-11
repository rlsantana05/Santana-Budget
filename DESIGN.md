# Santana Budget — Design System & UX Specification

> **Status:** Phase 1 Design Foundation (Canonical Spec)  
> **Scope:** Unified Workspace Landing View + Aligned Views (`Budget`, `Accounts`, `Paycheck/Cash`, `Reports`, `Bot`), Component Registry, and `@ui-sdk/react` Primitive Standards.

---

## 1. Design Philosophy & 6-Benchmark Synthesis

Santana Budget is a calm, high-trust personal cash-flow and envelope workspace designed to deliver a visual **"Aha Moment" within 60 seconds**. Every visual element must answer a specific financial decision ("How much can I safely spend before payday?", "Which transactions need review?", "What happens if I make this purchase?") rather than displaying decorative walls of charts.

### 1.1 Architectural Direction
- **Unified Workspace + Aligned 5-View Suite:** Introduce a calm **Workspace** landing view that surfaces today's cash-flow status, priority actions, unreviewed transactions, and interactive What-If modeling on one scannable canvas. Align the existing five deep-dive views (`Budget`, `Accounts`, `Paycheck/Cash`, `Reports`, `Bot`) to share the exact same color tokens, typography, spacing grid, Component Registry, and fly-in Drill-Down Drawer.
- **Zero Client-Side Financial Math:** UI components are strictly presentational. All totals, percentages, ratios, runway days, pacing, and What-If projections MUST arrive pre-computed as integer cents or basis points from `src/engine/` (`budgetEngine.ts`, `cashFlowEngine.ts`, `insightsEngine.ts`, `paycheckPlanEngine.ts`, `realCash.ts`, `sduiTools.ts`). Components format and render; they never `.reduce()` or estimate money.
- **Reconciled Drill-Down Guarantee:** Every clickable metric, category bar, or cash-flow node opens the fly-in Drill-Down Drawer showing itemized lines whose sum strictly equals the parent total (`itemsSumCents === parentTotalCents`, collapsing tail items into an explicit `"Other / Remaining"` row when truncated).

### 1.2 Six-Benchmark Synthesis

| Benchmark | Core Principle Adopted | Concrete Application in Santana Budget |
| :--- | :--- | :--- |
| **Mercury** | Editorial restraint & high-trust calm | Generous whitespace, muted Warm Alabaster (light) & Obsidian (dark) surfaces, hairline `1px` borders, `tabular-nums` right-aligned amounts, and saturated accents reserved strictly for status/alerts/CTAs. Zero radial hero glows. |
| **Origin** | 60-second Aha Moment & fast onboarding | Instant pre-populated Sample Workspace on load (`< 5s` to first insight) paired with a non-blocking `"Sample Workspace"` top bar and 1-step 3-field quick-swap drawer. |
| **Fina** | Modular composable blocks | Every view composes 6 standardized registry blocks (`action_card`, `cash_flow_map`, `metric_block`, `transaction_triage_table`, `what_if_simulator`, `drill_down_drawer`) that share one interaction contract. |
| **Sequence** | Visual cash-flow routing map | Left-to-right (desktop) / top-to-bottom (mobile) deterministic flow showing `Income` -> `Needs` -> `Bills` -> `Savings` -> `Discretionary` (plus `Unallocated` / `Shortfall`), with clickable nodes opening the Drill-Down Drawer. |
| **Copilot** | Zero-friction daily transaction triage | Dedicated `Transaction.reviewed?: boolean` state (independent of bank `cleared`/`reconciled`), `6px` unreviewed indicator dot, `J`/`K` cursor navigation, `X` multi-select, `R` mark reviewed, `C` recategorize, `S` split. |
| **ProjectionLab** | Interactive What-If runway simulation | Real-time `@ui-sdk/react/slider` modeling impact on pre-payday cash cushion and runway days without leaving the Workspace or mutating committed envelopes until applied. |

---

## 2. Complete Color Token Specification

All colors are defined as CSS custom properties in `src/index.css`. Hardcoded hex values, raw `rgba(...)` shadows, and ad-hoc chart palettes in `.tsx` files are forbidden.

### 2.1 Light Theme — Warm Alabaster (`:root`)

```css
:root {
  color-scheme: light;

  /* Surfaces */
  --canvas: #F7F6F3;
  --surface: #FFFFFF;
  --surface-elevated: #FFFFFF;
  --surface-nested: #F2F0EB;
  --surface-subtle: rgba(247, 246, 243, 0.88);
  --sidebar: #F2F0EB;

  /* Hairline Borders */
  --border: rgba(20, 20, 19, 0.08);
  --border-strong: rgba(20, 20, 19, 0.16);
  --border-subtle: rgba(20, 20, 19, 0.05);

  /* Ink Hierarchy */
  --text-primary: #141413;
  --text-secondary: #5E5D59;
  --text-tertiary: #8C8A83;

  /* Primary Ink CTA */
  --ink-cta: #141413;
  --ink-cta-hover: #2C2C2A;
  --ink-cta-text: #FAF9F6;

  /* Calibrated Focus, Interactive & Triage Accents */
  --accent: #2563EB;
  --accent-hover: #1D4ED8;
  --accent-soft: rgba(37, 99, 235, 0.085);
  --triage-unreviewed: #2563EB;
  --triage-unreviewed-bg: rgba(37, 99, 235, 0.085);

  /* Semantic Status (Strictly Reserved for Status & Alerts) */
  --positive: #15803D;
  --positive-bg: rgba(21, 128, 61, 0.09);
  --warning: #B45309;
  --warning-bg: rgba(180, 83, 9, 0.09);
  --danger: #BE123C;
  --danger-bg: rgba(190, 18, 60, 0.085);

  /* Interactive Row & Control States */
  --row-hover: rgba(20, 20, 19, 0.024);
  --row-selected: rgba(37, 99, 235, 0.06);
  --row-focused: rgba(37, 99, 235, 0.55);
  --control-bg: rgba(20, 20, 19, 0.055);

  /* Muted Categorical Data Series (Reports & Breakdowns) */
  --chart-1: #141413;
  --chart-2: #2563EB;
  --chart-3: #15803D;
  --chart-4: #B45309;
  --chart-5: #5E5D59;
  --chart-6: #8C8A83;

  /* Flat Cards, Overlay-Only Shadows */
  --shadow-card: none;
  --shadow-pill: 0 1px 2px rgba(20, 20, 19, 0.06), 0 0 0 0.5px rgba(20, 20, 19, 0.04);
  --shadow-sheet: 0 24px 64px rgba(20, 20, 19, 0.16), 0 4px 16px rgba(20, 20, 19, 0.07), 0 0 0 0.5px rgba(20, 20, 19, 0.06);
  --shadow-popover: 0 14px 36px rgba(20, 20, 19, 0.13), 0 2px 8px rgba(20, 20, 19, 0.05), 0 0 0 0.5px rgba(20, 20, 19, 0.06);
  --inner-highlight: inset 0 0.5px 0 rgba(255, 255, 255, 0.9);
}
```

### 2.2 Dark Theme — Obsidian (`.dark`)

```css
.dark {
  color-scheme: dark;

  /* Surfaces */
  --canvas: #0C0C0E;
  --surface: #141417;
  --surface-elevated: #1D1D22;
  --surface-nested: #1A1A1E;
  --surface-subtle: rgba(12, 12, 14, 0.88);
  --sidebar: #101013;

  /* Matte Hairline Borders */
  --border: rgba(255, 255, 255, 0.08);
  --border-strong: rgba(255, 255, 255, 0.16);
  --border-subtle: rgba(255, 255, 255, 0.045);

  /* Soft Warm-White Ink */
  --text-primary: #F4F3EF;
  --text-secondary: #9A9891;
  --text-tertiary: #6C6A64;

  /* Primary Ink CTA */
  --ink-cta: #F4F3EF;
  --ink-cta-hover: #E3E1DA;
  --ink-cta-text: #0C0C0E;

  /* Calibrated Luminous Focus, Interactive & Triage Accents */
  --accent: #60A5FA;
  --accent-hover: #93C5FD;
  --accent-soft: rgba(96, 165, 250, 0.12);
  --triage-unreviewed: #60A5FA;
  --triage-unreviewed-bg: rgba(96, 165, 250, 0.12);

  /* Semantic Status (Strictly Reserved for Status & Alerts) */
  --positive: #34D399;
  --positive-bg: rgba(52, 211, 153, 0.12);
  --warning: #FBBF24;
  --warning-bg: rgba(251, 191, 36, 0.12);
  --danger: #FB7185;
  --danger-bg: rgba(251, 113, 133, 0.12);

  /* Interactive Row & Control States */
  --row-hover: rgba(255, 255, 255, 0.028);
  --row-selected: rgba(96, 165, 250, 0.11);
  --row-focused: rgba(96, 165, 250, 0.65);
  --control-bg: rgba(255, 255, 255, 0.065);

  /* Muted Categorical Data Series */
  --chart-1: #F4F3EF;
  --chart-2: #60A5FA;
  --chart-3: #34D399;
  --chart-4: #FBBF24;
  --chart-5: #9A9891;
  --chart-6: #6C6A64;

  /* Flat Cards, Overlay-Only Shadows */
  --shadow-card: none;
  --shadow-pill: 0 1px 4px rgba(0, 0, 0, 0.35), inset 0 0.5px 0 rgba(255, 255, 255, 0.08);
  --shadow-sheet: 0 28px 72px rgba(0, 0, 0, 0.72), 0 0 0 0.5px rgba(255, 255, 255, 0.10);
  --shadow-popover: 0 18px 44px rgba(0, 0, 0, 0.62), 0 0 0 0.5px rgba(255, 255, 255, 0.10);
  --inner-highlight: inset 0 0.5px 0 rgba(255, 255, 255, 0.05);
}
```

### 2.3 Semantic Status & Contrast Rules
- **Minimum Contrast:** Body and numeric text MUST meet `>= 4.5:1` against its container (`--surface` or `--surface-nested`). Interactive borders, focus rings, slider thumbs, and the `6px` unreviewed dot MUST meet `>= 3:1`.
- **Never Color Alone:** Every status indicator (`--positive`, `--warning`, `--danger`) MUST pair color with a second channel: numeric sign (`+$142.00` / `-$48.50`), status label (`On Pace`, `Tight`, `Overspent`), or a `lucide-react` icon (`Check`, `AlertTriangle`, `AlertCircle`).
- **Accent Discipline:** Neutral balances, category names, and table headers use `--text-primary` / `--text-secondary`. Saturated colors appear ONLY on:
  1. Primary CTA / active focus / slider fill (`--ink-cta` or `--accent`)
  2. Unreviewed transaction indicator (`--triage-unreviewed`)
  3. Status deltas and alerts (`--positive`, `--warning`, `--danger`)

### 2.4 Forbidden Visual Patterns
The following legacy patterns from `src/index.css` and view components are explicitly prohibited and MUST be removed during Phase 2:
- `.hero-glow-positive`, `.hero-glow-negative`, `.hero-glow-neutral` (decorative radial hero gradients)
- `.apple-card` (heavy blurred/elevated card class; replace with flat hairline `.surface-card`)
- `.studio-slider` (raw `<input type="range">` CSS; replace with `@ui-sdk/react/slider`)
- Hardcoded hex colors (`#AF52DE`, `#8E8E93`, `APPLE_CHART_COLORS`) and inline `boxShadow` strings in TSX
- Arbitrary border radii (`rounded-[7px]`, `rounded-[10px]`, `rounded-[14px]`, `rounded-[20px]`, `rounded-[22px]`, `rounded-[26px]`, etc.; `12px` is reserved strictly for `--radius-sheet-mobile` top corners)

---

## 3. Typography Scale

Fonts are preloaded in `index.html`: **Inter** (with `-apple-system, BlinkMacSystemFont, 'SF Pro Text'` fallback) for UI & dense ledger data, **Plus Jakarta Sans** for display KPIs, and **Instrument Serif** reserved optionally for editorial welcome subheads.

### 3.1 Scale & Hierarchy

| Role | Utility / Class | Font Family | Size | Line Height | Weight | Letter Spacing | Usage |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Hero KPI** | `.font-hero-num` | Plus Jakarta Sans | `32px` (`2rem`) | `36px` (`1.125`) | `600` | `-0.035em` | Primary Safe-to-Spend / Ready to Assign figure |
| **Page Title** | `.font-display` | Plus Jakarta Sans | `22px` (`1.375rem`) | `28px` (`1.27`) | `600` | `-0.024em` | View heading (`Workspace`, `Budget`, `Accounts`) |
| **Metric Value** | `.font-mono-num` | Inter / SF Pro | `20px` (`1.25rem`) | `24px` (`1.2`) | `600` | `-0.02em` | Secondary `metric_block` values, drawer headline total |
| **Section Title** | `.font-display` | Plus Jakarta Sans | `15px` (`0.9375rem`) | `20px` (`1.33`) | `600` | `-0.015em` | Registry block titles, drawer section headers |
| **Body / Cell** | default | Inter / SF Pro | `13.5px` (`0.84375rem`) | `20px` (`1.48`) | `400` / `500` | `-0.005em` | Table rows, payee names, descriptions (`500` for unreviewed) |
| **Dense Meta** | default | Inter / SF Pro | `12px` (`0.75rem`) | `16px` (`1.33`) | `400` / `500` | `0em` | Subtitles, category tags, comparison labels, timestamps |
| **Micro Label** | default | Inter / SF Pro | `11px` (`0.6875rem`) | `14px` (`1.27`) | `600` | `+0.04em` (uppercase) | Table column headers, section eyebrows, keyboard shortcut caps |

### 3.2 Mandatory Financial Numeral Rules
1. **Tabular Figures & Pure Formatting Helpers:** Every currency amount, percentage, date, count badge, and runway day figure MUST apply `font-variant-numeric: tabular-nums` (`.tabular-nums` or `.font-mono-num`) and use pure display formatters in `src/utils/format.ts` (`formatCents`, `formatBps`, `bpsToCssPercent`, `formatShortDate`)—never inline `/ 100` arithmetic in `.tsx`.
2. **Right-Alignment:** All numeric columns in tables (`Budget`, `Accounts`, `Transaction Triage Table`, `Drawer` line items) MUST be right-aligned (`text-right`), with column headers matching the alignment of their data cells.
3. **Positive / Negative Formatting:** Outflows and negative deltas display an explicit minus sign (`-$42.50`); inflows in register/ledger contexts display `+$2,450.00` in `--positive`; neutral balances omit `+`.
4. **Mobile Input Zoom Floor:** On viewports `< 640px`, interactive `<input>` and trigger text remains `>= 16px` to prevent iOS Safari auto-zoom.

---

## 4. Spacing Grid & Layout Hierarchy

### 4.1 4px Base Spacing Scale
All margins, paddings, and gaps MUST snap to the `4px` grid:
- `4px` (`1`): Tight inline icon-to-label gap, micro badge padding
- `8px` (`2`): Table cell vertical gap, compact chip spacing, dense form field gap
- `12px` (`3`): Card header-to-body gap, drawer list row vertical padding, inner element spacing
- `16px` (`4`): Standard card padding (mobile), grid gutter (mobile), action bar padding
- `20px` (`5`): Standard card padding (desktop), drawer horizontal padding
- `24px` (`6`): Section-to-section vertical rhythm, desktop grid gutter
- `32px` (`8`): Major workspace band separation

### 4.2 Unified Workspace Layout Hierarchy
The Workspace landing view answers the 60-second cash-flow loop from top to bottom without duplicating chrome:

```text
+-------------------------------------------------------------------------+
| [Sample Mode Bar - conditional] "Sample Workspace · Explore demo"       |
|   [Switch to My Numbers (pill)] [Import CSV (pill)]                     |
+-------------------------------------------------------------------------+
| TopBar: Workspace  |  < Dec 2026 >  |  [Quick Add] [? Shortcuts] [Theme]|
+-------------------------------------------------------------------------+
| 1. Decision Metric Strip (4-col desktop / 2x2 tablet / 1-col stack)     |
|    [Safe-to-Spend]  [Unreviewed Triage]  [Cash Runway]  [Payday Cushion]|
+-------------------------------------------------------------------------+
| 2. Cash-Flow Map (Sequence-style deterministic flow)                    |
|    [Income Inflows] ──▶ [Needs] · [Bills] · [Savings] · [Discretionary]  |
+-------------------------------------------------------------------------+
| 3. Priority Action Cards (max 3 visible, horizontal 3-col / stack)      |
|    [Rebalance / Drift / Alert Cards — click to Inspect or Apply]        |
+-------------------------------------------------------------------------+
| 4. Split Workspace:                                                     |
|    Left (7 cols): Transaction Triage Table (J/K/X/R/C/S/Enter/Esc)      |
|    Right (5 cols): What-If Simulator (@ui-sdk/react/slider)             |
+-------------------------------------------------------------------------+
```

- **Max Content Width:** `1280px` (`max-w-7xl mx-auto`), centered inside the main scroll region beside the `232px` desktop sidebar (`Sidebar.tsx`).
- **No Duplicate Headers:** Sub-views (`Budget`, `Accounts`, `Paycheck/Cash`, `Reports`, `Bot`) rely on the single global `TopBar` for view title, month navigation, and global actions—never rendering a second redundant month switcher or view title banner (fixing `BotModeView.tsx` duplication).

### 4.3 Desktop-First & Mobile Collapse Rules

| Breakpoint | Shell Navigation | Metric Strip | Cash-Flow Map | Triage Table | Drill-Down Drawer |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Desktop (`>= 1024px`)** | Persistent `232px` left sidebar | 4 equal columns (`gap-4`) | Income source -> 4-column routing (`Needs`, `Bills`, `Savings`, `Discretionary`) with SVG connectors | Full columns: `[Select/Dot] Date · Merchant · Category · Account · Status · Amount` | `side="right"`, `480px–540px` (`w-[500px] max-w-[92vw]`) |
| **Tablet (`640px–1023px`)** | Collapsible `@ui-sdk/react/drawer` (`side="left"`) | 2x2 grid (`gap-3`) | Income banner -> 2×2 bucket node grid | Collapses `Account` under `Merchant` subtitle; keeps `Category` & `Amount` visible | `side="right"`, `480px` (`max-w-[90vw]`) |
| **Mobile (`< 640px`)** | Bottom bar + `@ui-sdk/react/drawer` nav | 2x2 compact or vertical stack (`gap-3`) | Vertical connected stack (`Income` -> `Needs` -> `Bills` -> `Savings` -> `Discretionary`) | Card-row collapse: Line 1 = `[Dot] Merchant + Amount`; Line 2 = `Date · Category · Status`. **Never hides `Spent` or `Received` amounts.** | `side="bottom"`, `snapPoints={[0.55, 0.92]}`, `DrawerHandle` |

- **Touch Target Floor:** All interactive buttons, chips, checkboxes, and row actions on `< 640px` MUST maintain `>= 44px` minimum hit height/area.

---

## 5. Shape Language & Elevation

Shape is strictly bifurcated between **crisp analytical containers** (`4px–8px`) and **tactile pill controls** (`24px–32px` / `9999px`).

### 5.1 Radii Token Table

| Token | Value | Applied To |
| :--- | :--- | :--- |
| `--radius-table` | `6px` | Data tables, transaction rows, ledger wrappers, compact status tags, keyboard shortcut keycaps |
| `--radius-card` | `10px` | `action_card`, `metric_block`, `cash_flow_map` nodes, `what_if_simulator`, nested summary wells |
| `--radius-input` | `8px` | Text inputs, `SelectTrigger`, `DatePickerField` input box, search fields |
| `--radius-drawer` | `12px` | Desktop `drill_down_drawer` (`rounded-l-[12px]`), `AppDialog` desktop surface, `PopoverContent` / `SelectContent` |
| `--radius-sheet-mobile` | `16px` | Mobile bottom-sheet top corners (`rounded-t-[16px]`) for `DrawerContent` and `AppDialog` |
| `--radius-pill` | `9999px` | Primary CTA buttons, secondary pill buttons, interactive filter chips, active view tabs, `Switch` track, `SliderThumb` |

### 5.2 Surface & Elevation Rules
- **Hairline Hierarchy (No Drop Shadows on Cards):** Cards sit on `--canvas` using `--surface` background and `1px solid var(--border)` (`--shadow-card: none`). Nested comparison strips inside cards use `--surface-nested` with `1px solid var(--border-subtle)`.
- **Hover & Interactive Border Shift:** Clickable cards (`action_card`, `metric_block`, flow nodes) transition border from `--border` to `--border-strong` and background subtly toward `--row-hover` in `150ms cubic-bezier(0.22, 1, 0.36, 1)`.
- **Elevation Strictly for Floating Layers:** Only `DrawerContent`, `DialogContent`, `PopoverContent`, `SelectContent`, and `Toast` use `--shadow-sheet` or `--shadow-popover` plus backdrop dimming.

---

## 6. `@ui-sdk/react` Primitive Standards

All interactive widgets MUST be built from `@ui-sdk/react/*` per-component entry imports (never `@ui-sdk/react` root and never `@ui-sdk/core/internal/*`). Global CSS MUST declare `@layer ui-sdk;` at line 1 of `src/index.css` above `@import "tailwindcss";`.

### 6.1 Primitive Mapping Table

| UI Need | Required Import / Wrapper | Replaces Legacy Pattern | Required State & Style Bindings |
| :--- | :--- | :--- | :--- |
| **Drill-Down & Nav Drawers** | `@ui-sdk/react/drawer` (`Drawer`, `DrawerBackdrop`, `DrawerContent`, `DrawerTitle`, `DrawerDescription`, `DrawerClose`, `DrawerHandle`) | Hand-rolled fixed overlay panels in `Sidebar.tsx`, `BudgetView.tsx` | Desktop: `side="right"`, `w-[500px] max-w-[92vw] h-full`, `rounded-l-[8px]`. Mobile: `side="bottom"`, `h-[92dvh] max-h-[92dvh]`, `snapPoints={[0.55, 0.92]}`, `DrawerHandle`, `rounded-t-[12px]`. Inner scroll container: `min-h-0 flex-1 overflow-y-auto`. Add `data-drawer-no-drag` to interactive sliders/charts inside. |
| **What-If & Rebalance Sliders** | `@ui-sdk/react/slider` (`Slider`, `SliderValue`, `SliderControl`, `SliderTrack`, `SliderIndicator`, `SliderThumb`) inside `@ui-sdk/react/field` | `<input type="range">` + `.studio-slider` | Wrap in `Field` + `FieldLabel`. Style focus on `SliderThumb` via `:has(:focus-visible)` (`outline: 2px solid var(--accent)`), active drag via `data-dragging:`, disabled via `data-disabled:`. Use function `format={(v) => unit === 'currency_cents' ? formatCents(v) : formatBps(v)}` (not `Intl` options on raw cents/bps) and `onValueChange` + `onValueCommit`. |
| **Modals & Confirms** | `AppDialog` (`@ui-sdk/react/dialog`) & `ConfirmDialog` (`@ui-sdk/react/alert-dialog`) | Raw `<Dialog>` boilerplate in 6 modal files | Unify `AppDialog` radii to `--radius-drawer` (`8px` desktop) and `--radius-sheet-mobile` (`12px` mobile top). |
| **Dropdowns & Inline Recategorize** | `@ui-sdk/react/select` (`Select`, `SelectTrigger`, `SelectValue`, `SelectContent`, `SelectItem`, `SelectItemIndicator`) | Native `<select>` in `AccountRegisterView`, `TransactionModal`, `GuidedSetupDialog` | `SelectTrigger` uses `--radius-input` (`6px`); `SelectContent` uses `--radius-drawer` (`8px`) and `--shadow-popover`. Style items via `data-highlighted:bg-[var(--row-hover)]`. |
| **Boolean Settings** | `@ui-sdk/react/switch` (`Switch`, `SwitchThumb`) | Hand-rolled `role="switch"` in `AddAccountModal`, `EditAccountModal` | Pill track (`--radius-pill`), `data-checked:bg-[var(--accent)]`, thumb slide transition respecting `prefers-reduced-motion`. |
| **View & Mode Segmented Controls** | `@ui-sdk/react/tabs` (`Tabs`, `TabsList`, `TabsTab`, `TabsPanel`) or `@ui-sdk/react/toggle-group` | Hand-rolled `<button>` tab bars | Pill container (`--radius-pill`) with `data-selected:bg-[var(--surface-elevated)]` and `--shadow-pill`. |
| **Row Checkboxes** | `@ui-sdk/react/checkbox` (`Checkbox`, `CheckboxIndicator`) | Native `<input type="checkbox">` | `4px` radius (`--radius-table`), `data-checked:bg-[var(--accent)]`, `data-indeterminate:` support for select-all header. |
| **Dates & Month Pickers** | `DatePickerField` (`@ui-sdk/react/date-picker`) | Raw `<input type="date">` / `<input type="month">` | Input shell `--radius-input` (`6px`), popover `--radius-drawer` (`8px`). |
| **Popovers & Shortcut Hints** | `@ui-sdk/react/popover`, `@ui-sdk/react/tooltip` | Inline absolute dropdowns | `--radius-drawer` (`8px`), `--shadow-popover`, `data-starting-style` / `data-ending-style` scale/fade. |

---

## 7. Copilot Triage States & Keyboard Shortcut Matrix

### 7.1 `reviewed` vs. `cleared` / `reconciled` Semantics
To eliminate reconciliation anxiety while enabling 30-second daily check-ins, Santana Budget separates **user attention** from **bank settlement**:
- `Transaction.reviewed?: boolean` (User Triage): Tracks whether the household has seen, verified, and approved the transaction's category/amount. New imported or synced transactions default to `reviewed: false`; manually entered transactions default to `reviewed: true`.
- `Transaction.cleared: 'uncleared' | 'cleared' | 'reconciled'` (Ledger Settlement): Tracks whether the transaction has posted to the bank statement or been locked in a reconciliation session.

### 7.2 Visual Row States (`transaction_triage_table`)

| Row State | Leading Indicator | Typography & Surface | Border / Ring |
| :--- | :--- | :--- | :--- |
| **Unreviewed (`reviewed === false`)** | `6px` solid circle in `--triage-unreviewed` (`aria-label="Unreviewed"`) | Payee & Amount weight `500` in `--text-primary`; subtle `--triage-unreviewed-bg` hover | Standard `1px solid var(--border-subtle)` bottom hairline |
| **Reviewed (`reviewed === true`)** | No dot (aligned column gutter) | Payee weight `400` in `--text-primary`; muted metadata in `--text-secondary` | Standard `1px solid var(--border-subtle)` bottom hairline |
| **Keyboard Focused (`J`/`K` cursor)** | `2px` vertical bar in `--accent` on left edge | Surface shifts to `--row-hover` | `outline: 1.5px solid var(--row-focused); outline-offset: -1.5px` |
| **Multi-Selected (`X`)** | Checked `@ui-sdk/react/checkbox` | Surface shifts to `--row-selected` | `border-color: var(--accent-soft)` |
| **Reconciled (`cleared === 'reconciled'`)** | Lock icon (`12px`, `--text-tertiary`) in Status column | Muted status pill; protected from accidental bulk recategorize without confirmation | Standard hairline |

### 7.3 Keyboard Shortcut Matrix

Shortcuts operate on the Workspace and Accounts registers whenever focus is NOT inside a text input (`input`, `textarea`, `select`, `[contenteditable="true"]`) and no modal dialog is capturing focus:

| Key | Action | Scope | Visual & Feedback Behavior |
| :--- | :--- | :--- | :--- |
| `J` / `↓` | Move cursor down | Triage Table | Advances active row cursor, scrolls row into view (`block: 'nearest'`). |
| `K` / `↑` | Move cursor up | Triage Table | Moves active row cursor up one row. |
| `X` | Toggle row selection | Focused row | Toggles checkbox on active row; reveals floating bulk-action pill (`Mark Reviewed (N)`, `Recategorize`). |
| `R` | Mark Reviewed / Toggle | Focused or Selected rows | Marks target row(s) `reviewed: true` (or toggles if single already reviewed), updates Unreviewed count badge immediately, shows undo toast. |
| `C` | Quick Recategorize | Focused or Selected rows | Opens `@ui-sdk/react/select` or searchable category popover anchored to the row's Category cell. |
| `S` | Quick Split | Focused row (single) | Opens `drill_down_drawer` directly in Split Editor mode for the focused transaction. |
| `Enter` | Inspect / Drill-Down | Focused row | Opens `drill_down_drawer` with full transaction details, payee history, and category impact. |
| `Esc` | Clear / Dismiss | Active overlay or selection | Closes open drawer/popover first; if none open, clears multi-selection (`X`), then clears cursor focus. |
| `/` | Focus search/filter | Register / Workspace | Focuses the transaction filter input; `Esc` blurs back to table. |
| `?` | Shortcut legend | Global | Opens non-modal popover listing all triage shortcuts. |

---

## 8. 60-Second Onboarding Flow & Wireframe Spec

### 8.1 Instant Value Timeline (`< 60s`)
1. **T = 0s–5s (Instant Sample Workspace):** First-time visitors load directly into `createSeedBudgetState()` (4 months of realistic household data). No blocking onboarding wall, no `$0.00` empty dashboard.
2. **T = 5s–15s (First Visual Insight):** The Workspace renders real numbers immediately across the Metric Strip, Cash-Flow Map, Priority Action Cards, and 4 unreviewed sample transactions ready to triage with `J`/`K`/`R`.
3. **T = 15s–45s (Non-Blocking Transition):** A calm `40px`-tall Sample Workspace bar sits above the Workspace header:
   - Left: `Sample Workspace — Exploring with realistic demo data`
   - Right: Primary pill CTA `Switch to My Numbers` + Secondary pill `Import CSV` + dismissible `×` (collapses to a subtle `"Demo"` pill in `TopBar`).
4. **T = 45s–60s (1-Step 3-Field Quick-Swap):** Clicking `Switch to My Numbers` opens a focused single-step Drawer/Dialog (replacing the 4-step `GuidedSetupDialog` friction) with exactly **3 high-leverage inputs**:
   1. **Starting Cash:** Checking balance + Savings balance (`$`, integer cents on commit)
   2. **Net Paycheck & Frequency:** Amount (`$`) + `@ui-sdk/react/select` frequency (`Weekly`, `Every 2 weeks`, `Twice a month`, `Monthly`) + Next Payday (`DatePickerField`)
   3. **Fixed Monthly Essentials:** Quick editable list of Rent/Mortgage, Utilities, Debt/Subscriptions (pre-seeded defaults, toggleable/editable in one list, supporting `dueDay` `1..31` with UTC month-end clamping rather than the legacy `max=28` cap) + optional `"Or import bank CSV"` link.
   - Submitting atomically replaces demo state via an engine seed builder (`src/engine/`), pre-populates initial envelope assignments from the paycheck + fixed bills, and closes straight into the user's live Workspace.

### 8.2 Workspace + Onboarding + Drawer Wireframe

```text
+=============================================================================+
| SAMPLE BAR: [Sparkle] Sample Workspace · Exploring demo household           |
|                                   [Import CSV]  [Switch to My Numbers (CTA)]|
+=============================================================================+
| SIDEBAR (232px) | TOPBAR: Workspace      < Dec 2026 >      [+ Add] [?] [◐]  |
|                 +-----------------------------------------------------------+
| * Workspace     | METRIC STRIP (4 cards, radius 6px, hairline 1px)          |
|   Budget        | [Safe-to-Spend  ] [Unreviewed  ] [Runway    ] [Payday Cushion] |
|   Accounts      | [$1,840.00      ] [4 items     ] [34 days   ] [+$1,210       ] |
|   Paycheck/Cash | [On pace · 12d  ] [Review now→ ] [+$340 buf ] [Dec 15        ] |
|   Reports       +-----------------------------------------------------------+
|   Bot           | CASH-FLOW MAP (radius 6px, Sequence-style clickable flow) |
|                 | [Income $6,200] ─┬─▶ [Needs $1,400]  [Bills $2,220]        |
| Accounts:       |                  └─▶ [Savings $940]  [Discretionary $1,640]|
| Checking $4,120 +-----------------------------------------------------------+
| Savings  $9,800 | PRIORITY ACTIONS (radius 6px, max 3 cards)                |
|                 | [! Dining +$85 over] [↻ Netflix +$2/mo] [⇄ Rebalance $85] |
|                 +-----------------------------------------------------------+
|                 | TRIAGE TABLE (7 cols, r=4px)    | WHAT-IF SIM (5 cols,r=6)|
|                 | [x] • Trader Joe's   -$94.20   | "Extra Purchase"        |
|                 | [ ]   ConEdison     -$128.00   | [======●-------] $350   |
|                 | [ ] • Blue Bottle    -$6.75    | Pre-payday: $1,490      |
|                 | Keys: J/K X R C S Enter Esc    | Cushion: +$290 (Safe)   |
+=============================================================================+
                                         || Click any metric, node, card, or row
                                         ▼
                  +----------------------------------------+
                  | DRILL-DOWN DRAWER (@ui-sdk/react/drawer|
                  | side="right", 500px, radius 8px        |
                  +----------------------------------------+
                  | Dining Out · Dec 2026             [×]  |
                  | $485.00 spent of $400.00 ($85.00 over) |
                  | -------------------------------------- |
                  | Line Items (reconciled = $485.00):     |
                  | • Blue Bottle Coffee           $6.75   |
                  | • Sweetgreen                  $18.40   |
                  | • Other / Remaining (14 tx)  $459.85   |
                  | -------------------------------------- |
                  | [Mark Reviewed]  [Rebalance from Flex] |
                  +----------------------------------------+
```
