# Component Registry — UX & State Specifications (Draft)

> **Status:** Phase 1 Design Foundation  
> **Tokens & Primitives Reference:** [DESIGN.md](../../DESIGN.md)  
> **Scope:** Exact anatomy, token bindings, visual states (`default`, `loading`, `empty`, `error`, interactive), accessibility, and mobile collapse specifications for all 6 core Workspace & SDUI Registry components.

---

## Global Rules Across All 6 Registry Components

1. **Zero Client-Side Financial Math:** Components receive pre-computed integer cents (`*Cents`), basis points / rounded percentages (`*Pct`), and formatted labels from `src/engine/`. Never sum arrays or calculate percentages inside React render bodies.
2. **Tabular Numerals & Right Alignment:** Every monetary figure, delta, percentage, and day count uses `tabular-nums` (`.font-mono-num` or `.font-hero-num`). Table and comparison amounts align `text-right`.
3. **Hairline Surfaces:** All cards use `background: var(--surface)`, `border: 1px solid var(--border)`, `border-radius: var(--radius-card)` (`6px`), and `box-shadow: var(--shadow-card)` (`none`). Only floating drawers/popovers use `--shadow-sheet` / `--shadow-popover`.
4. **Click-to-Drill-Down:** `action_card`, `cash_flow_map` nodes, `metric_block`, and `transaction_triage_table` rows share a unified `onDrillDown(target)` callback that opens `drill_down_drawer` (`@ui-sdk/react/drawer`) with focus restoration to the triggering element on close.

---

## 1. `action_card`

### 1.1 Purpose & User Decision Answered
Surfaces high-leverage household anomalies, recurring bill drift, or deterministic envelope rebalance proposals—answering **"What needs my attention right now, and can I fix it in one click?"** Maps cleanly to both Workspace priority actions and Bot SDUI `rebalance_action` / alert blocks.

### 1.2 Layout Anatomy, Spacing & Token Bindings
- **Outer Container:** `<article>` or clickable card wrapper with `padding: 16px` (`p-4`), `border-radius: var(--radius-card)` (`6px`), `background: var(--surface)`, `border: 1px solid var(--border)`.
- **Header Row (`gap: 8px`, `mb: 8px`):**
  - Leading `16px` status icon (`AlertTriangle`, `RefreshCw`, `ArrowLeftRight`) tinted `--warning`, `--danger`, `--accent`, or `--positive` + `24px` square soft badge (`--warning-bg`, `--danger-bg`, `--accent-soft`, `--positive-bg`, `rounded-[4px]`).
  - Micro eyebrow label (`11px`, weight `600`, uppercase, `--text-secondary`), e.g. `REBALANCE PROPOSAL` or `RECURRING DRIFT`.
  - Trailing concise status tag (`4px` radius, `11px`, e.g., `+$85.00 over`).
- **Body (`gap: 4px`, `mb: 12px`):**
  - Title (`14px`–`15px`, weight `600`, `--text-primary`): e.g. `Cover Dining Out from Travel Buffer`.
  - 1-line deterministic rationale (`12px`, `--text-secondary`, max 2 lines with `line-clamp-2`).
  - Optional Before/After comparison strip (`background: var(--surface-nested)`, `border: 1px solid var(--border-subtle)`, `border-radius: var(--radius-table)` `4px`, `padding: 8px 12px`): 2-column numeric diff (`tabular-nums`, `text-right`) showing exact pre-computed `fromBeforeCents -> fromAfterCents` and `toBeforeCents -> toAfterCents`.
- **Footer Actions (`gap: 8px`, `pt: 12px`, `border-top: 1px solid var(--border-subtle)`):**
  - Primary pill CTA (`border-radius: var(--radius-pill)`, height `32px` desktop / `44px` mobile, `background: var(--ink-cta)`, `color: var(--ink-cta-text)`), e.g., `Apply $85.00`.
  - Secondary pill button (`border-radius: var(--radius-pill)`, `border: 1px solid var(--border-strong)`, `color: var(--text-primary)`), e.g., `Inspect` (opens `drill_down_drawer`).
  - Optional `Dismiss` icon button (`28px` desktop / `44px` mobile).

### 1.3 Visual States
- **`default`:** Neutral `--surface` card with `--border`; severity expressed strictly via the leading status badge + signed delta text (`--warning`, `--danger`, `--accent`, `--positive`), never a full-card tinted gradient.
- **`hover` / `focus-visible`:** Card border shifts to `var(--border-strong)`; primary/secondary pill buttons darken/lighten per `--ink-cta-hover` / `--row-hover`. Focus ring uses `outline: 2px solid var(--accent); outline-offset: 2px`.
- **`applied` (Post-Action Confirmation):** Replaces footer CTAs with calm `--positive-bg` inline confirmation badge (`Check` icon + `Applied · Undo` link button) while retaining the before/after figures for clarity.
- **`loading`:** Card shell (`min-height: 152px`, `p-4`, `border: 1px solid var(--border)`, `rounded-[6px]`) with 3 skeleton bars (`--control-bg`, `animate-pulse` disabled under `prefers-reduced-motion`):
  - Eyebrow bar: `96px × 12px` (`rounded-[4px]`)
  - Title + rationale: `75% × 16px` and `90% × 12px` (`mt-2`)
  - Footer pill skeletons: two `88px × 32px` (`rounded-full`, `mt-4`)
- **`empty`:** Shown when zero action alerts exist: single-row calm confirmation card (`min-height: 72px`, `flex items-center justify-between`, `p-4`) with `--positive` check badge, `"All envelopes on pace — no urgent actions"`, and subtle `"Ask CFO Bot"` secondary pill.
- **`error`:** Inline card (`border-color: var(--danger)`, `--danger-bg` icon badge): `"Could not load action recommendations"` + `"Retry"` pill button (`--border-strong`). Never fails silently or displays `$NaN`.

### 1.4 Accessibility & Mobile Collapse
- **ARIA:** Container uses `role="region"` or `<article aria-labelledby="action-title-{id}">`. Primary action button announces full context via `aria-label` (e.g., `"Apply $85.00 rebalance from Travel Buffer to Dining Out"`).
- **Keyboard:** Standard `Tab` stops between primary CTA, `Inspect` drawer trigger, and `Dismiss`; `Enter`/`Space` activates.
- **Mobile (`< 640px`):** 3-column action row collapses to single-column vertical stack (`gap-3`). Primary and secondary pill buttons expand to `min-h-[44px]` and flex evenly (`flex-1`) so tap targets never crowd.

---

## 2. `cash_flow_map`

### 2.1 Purpose & User Decision Answered
Visualizes where this month's net inflows are routed across Fixed Bills/Targets, Flex Envelopes, and Unallocated/Savings Cushion—answering **"Where is every dollar going right now, and how much breathing room remains?"**

### 2.2 Layout Anatomy, Spacing & Token Bindings
- **Outer Container:** `padding: 20px` desktop / `16px` mobile, `background: var(--surface)`, `border: 1px solid var(--border)`, `border-radius: var(--radius-card)` (`6px`).
- **Header (`flex items-center justify-between`, `mb: 16px`):**
  - Title (`15px`, weight `600`, `.font-display`) + period subtitle (`12px`, `--text-secondary`, e.g., `Dec 2026 · Net Cash Routing`).
  - Right-aligned summary pill (`12px`, `tabular-nums`, `--surface-nested`, `rounded-full`, `px-3 py-1`): e.g. `100% routed` or `$420.00 unassigned` (`--warning`).
- **3-Stage Routing Diagram (Desktop horizontal 3-column grid `grid-cols-[1fr_28px_1fr_28px_1fr] items-stretch`):**
  - **Stage 1 — Inflows:** Single source node (`Received` + `Expected remaining`, `tabular-nums`, `text-right`).
  - **Stage 2 — Committed Outflows:** Stacked sub-nodes inside `--surface-nested` (`Fixed Bills`, `Goal Targets`) with thin proportional fill bar (`height: 4px`, `rounded-full`, `--accent` / `--positive`).
  - **Stage 3 — Flex & Cushion:** Stacked sub-nodes (`Flex Envelopes`, `Unassigned / Cushion`) showing remaining safe balance.
  - **Connectors:** Clean `1.5px` SVG cubic Bézier paths in `--border-strong` (highlighted in `--accent` on node hover/focus), zero neon glow or animated particle clutter.
  - **Node Cards:** `background: var(--surface)`, `border: 1px solid var(--border)`, `border-radius: var(--radius-card)` (`6px`), `padding: 12px`, interactive `<button type="button">` that opens `drill_down_drawer` scoped to that bucket.

### 2.3 Visual States
- **`default`:** All 3 stages populated from deterministic `cashFlowEngine` / `budgetEngine` outputs. Overspent nodes show a `6px` `--danger` dot + `-$XX.XX` label beside the node amount.
- **`hover` / `focus-visible` (on a Node):** Node border upgrades to `--border-strong`, background shifts to `--row-hover`, and its inbound/outbound SVG connector stroke highlights to `--accent` (`opacity: 1`). Keyboard focus displays `2px solid var(--accent)` outline with `2px` offset.
- **`loading`:** Outer card (`min-height: 196px` desktop) containing 3 rectangular node skeletons (`height: 112px`, `rounded-[6px]`, `--control-bg`) separated by `28px` horizontal gaps (`12px` vertical gaps on mobile).
- **`empty`:** Shown only if both inflows and outflows are `$0`: centered calm well (`min-height: 140px`, `--surface-nested`, `rounded-[6px]`) reading `"No cash-flow activity recorded for this month"` with two pill actions: `"Add Paycheck"` and `"Import CSV"`.
- **`error`:** Replaces diagram area with compact error banner (`--danger-bg` icon, `--text-primary` message `"Cash-flow routing unavailable"`, `"Reload"` pill button) while keeping the outer `6px` card shell intact.

### 2.4 Accessibility & Mobile Collapse
- **ARIA:** Diagram wrapper has `role="region" aria-label="Monthly cash-flow routing map"`. SVG connectors carry `aria-hidden="true"`. Each clickable node is a native `<button>` with descriptive `aria-label` (e.g., `"Fixed Bills: $3,420.00 of $3,420.00 funded. Open breakdown drawer"`).
- **Keyboard:** Arrow Left/Right (or `Tab`) moves cleanly across stage buttons; `Enter`/`Space` opens `drill_down_drawer` for that node.
- **Mobile (`< 640px`):** Horizontal 3-column flow collapses into a **vertical 3-stage connected stack** (`flex-col gap-2`) connected by centered `16px` vertical down-arrows (`ArrowDown` `14px`, `--text-tertiary`), keeping all numeric labels visible without horizontal scrolling.

---

## 3. `metric_block`

### 3.1 Purpose & User Decision Answered
Provides instant scannability for the 4 critical Workspace decisions: **Safe-to-Spend**, **Unreviewed Triage Count**, **Cash Runway (Days)**, and **Next Payday Cushion**. Each block answers one binary/quantitative question in under 2 seconds.

### 3.2 Layout Anatomy, Spacing & Token Bindings
- **Outer Container:** Interactive `<button type="button">` card (`width: 100%`, `text-left`, `padding: 16px`, `background: var(--surface)`, `border: 1px solid var(--border)`, `border-radius: var(--radius-card)` `6px`).
- **Row 1 — Eyebrow & Affordance (`flex items-center justify-between`, `mb: 8px`):**
  - Metric label (`12px`, weight `500`, `--text-secondary`), e.g., `Safe to Spend`.
  - Subtle `ChevronRight` (`14px`, `--text-tertiary`, shifts right `2px` on hover) or `6px` `--triage-unreviewed` dot on the Unreviewed metric when `count > 0`.
- **Row 2 — Primary Figure (`mb: 4px`):**
  - Hero or secondary metric figure (`24px`–`32px` for primary Safe-to-Spend, `20px`–`24px` for strip peers; `.font-hero-num` or `.font-mono-num`, weight `600`, `tabular-nums`, `--text-primary` or `--danger` if negative).
- **Row 3 — Delta & Context (`flex items-center gap-1.5`, `12px`):**
  - Status pill or signed delta (`--positive` / `--warning` / `--danger` / `--text-secondary`, `tabular-nums`) paired with comparison label (`vs last mo`, `before Dec 15`, `at current burn`).

### 3.3 Visual States
- **`default` (Tones: `neutral`, `positive`, `warning`, `danger`):** Flat `--surface` card; tone affects ONLY the delta badge (`--positive-bg` + `--positive`, etc.) or negative figure ink (`--danger`), never a background radial glow.
- **`hover` / `focus-visible`:** Border transitions to `--border-strong`, background to `--row-hover`; `focus-visible` renders `2px solid var(--accent)` outline.
- **`active` / `selected` (Drawer Open for This Metric):** Border locks to `--accent` and background subtly tinted `--accent-soft` while its corresponding `drill_down_drawer` is open.
- **`loading`:** Fixed card height (`104px`, `p-4`, `rounded-[6px]`) with 3 stacked skeleton bars (`84px × 12px`, `128px × 26px` `mt-2`, `108px × 12px` `mt-2`).
- **`empty` (e.g., `0 Unreviewed` or `No Payday Scheduled`):**
  - For `Unreviewed`: shows `0` in `--text-primary` + `--positive` check `"All caught up"` (never an awkward blank card).
  - For `Next Payday`: shows `"—"` + subtle `"Set payday →"` link opening the Quick-Swap / Paycheck drawer.
- **`error`:** Renders `"Unavailable"` (`16px`, `--text-tertiary`) with `--danger` `"Retry"` inline button (`min-h-[32px]`) preserving the `104px` grid footprint so adjacent cards never jump.

### 3.4 Accessibility & Mobile Collapse
- **ARIA:** Native `<button>` with `aria-expanded={isDrawerOpen}` and `aria-controls="drill-down-drawer"` when active, plus full screen-reader summary (`"Safe to Spend: $1,840.00, 12 days until payday. Activate to inspect breakdown"`).
- **Mobile (`< 640px`):** 4-column strip collapses to `grid-cols-2 gap-3` (with primary `Safe-to-Spend` optionally `col-span-2` when hero emphasis is needed, or clean `2×2` grid). Minimum card height `96px` guarantees `>= 44px` tap target.

---

## 4. `transaction_triage_table`

### 4.1 Purpose & User Decision Answered
Enables Copilot-style 30-second daily transaction check-in directly on the Workspace and in `Accounts`—answering **"What hit my accounts since yesterday, is each category right, and have I reviewed it?"**

### 4.2 Layout Anatomy, Spacing & Token Bindings
- **Outer Container:** `background: var(--surface)`, `border: 1px solid var(--border)`, `border-radius: var(--radius-table)` (`4px`) for the table frame inside a `6px` card header/toolbar.
- **Toolbar (`padding: 12px 16px`, `border-bottom: 1px solid var(--border)`):**
  - Left: `@ui-sdk/react/tabs` filter pills (`All`, `Unreviewed (N)`, `Flagged`) using `--radius-pill`.
  - Right: Compact search input (`--radius-input` `6px`, `/` shortcut hint) + `?` keyboard legend `@ui-sdk/react/popover` trigger.
- **Table Columns (Desktop `>= 1024px`):**
  1. `36px` — `@ui-sdk/react/checkbox` (`4px` radius) + `6px` `--triage-unreviewed` dot indicator
  2. `88px` — Date (`tabular-nums`, `12px`, `--text-secondary`)
  3. `minmax(160px, 1.4fr)` — Payee & Memo (`13.5px`, weight `500` if unreviewed / `400` if reviewed, `--text-primary`)
  4. `160px` — Category inline `@ui-sdk/react/select` or pill trigger (`C` shortcut)
  5. `120px` — Account (`12px`, `--text-secondary`)
  6. `84px` — Ledger Status (`Cleared` / `Pending` / `Reconciled` lock icon, `11px`)
  7. `110px` — Amount (`text-right`, `tabular-nums`, `13.5px`, `--positive` for inflows, `--text-primary` for outflows)
- **Floating Bulk Action Bar (Shown when `selectedIds.size > 0`):**
  - Sticky bottom pill bar (`border-radius: var(--radius-pill)`, `background: var(--ink-cta)`, `color: var(--ink-cta-text)`, `box-shadow: var(--shadow-popover)`): `N selected` · `Mark Reviewed (R)` · `Recategorize (C)` · `Clear (Esc)`.

### 4.3 Visual States
- **`default`:** Mixed reviewed/unreviewed rows separated by `1px solid var(--border-subtle)`. Unreviewed rows carry the `6px` `--triage-unreviewed` dot and `500` weight payee text.
- **`hover`:** Row background shifts to `var(--row-hover)`. Quick-approve `Check` icon button fades in cleanly without shifting column widths.
- **`keyboard-focused` (`J`/`K` cursor):** `outline: 1.5px solid var(--row-focused); outline-offset: -1.5px` + `2px` `--accent` left edge bar.
- **`selected` (`X` or Checkbox):** Background shifts to `var(--row-selected)`; `@ui-sdk/react/checkbox` renders checked state (`--accent` fill).
- **`editing-category` (`C`):** Anchored `@ui-sdk/react/select` opens directly over the Category cell without leaving the table; `Esc` cancels back to the focused row.
- **`loading`:** Header toolbar skeleton + `6` fixed-height row skeletons (`height: 44px` each, `border-bottom: 1px solid var(--border-subtle)`) with aligned cell bars (`16px` square, `56px` date, `140px` merchant, `96px` category, `72px` right-aligned amount).
- **`empty`:**
  - Inside `Unreviewed` tab: calm centered state (`min-height: 180px`) with `--positive` check icon, `"Inbox zero — all transactions reviewed"`, and `"View all transactions"` secondary pill.
  - Inside `All` tab (no matching search/filter): `"No transactions match your filter"` + `"Clear filters"` pill.
- **`error`:** Inline alert strip (`--danger-bg`, `border: 1px solid var(--danger)`, `rounded-[4px]`) above last cached rows (or empty state): `"Failed to sync transaction update"` + `"Retry"` pill button.

### 4.4 Accessibility & Mobile Collapse
- **ARIA:** Uses semantic `<table>` (or `role="grid"` with `aria-activedescendant` when `J`/`K` cursor is active) + `aria-live="polite"` region announcing `"Marked Trader Joe's as reviewed. 3 unreviewed remaining."`
- **Keyboard:** Full `J`/`K` (or `ArrowDown`/`ArrowUp`), `X`, `R`, `C`, `S`, `Enter`, `Esc`, `/`, `?` support; automatically disabled while typing inside search/inputs or when a modal/drawer is open.
- **Mobile (`< 640px`):** Collapses multi-column grid into stacked 2-line ledger cards (`min-height: 60px`, `padding: 12px 16px`) so **neither Amount nor Category is ever hidden**:
  - Line 1: `[Checkbox / 6px Dot]` + `Payee` (flex-1 truncate) + `Amount` (`text-right`, `tabular-nums`, always visible)
  - Line 2: `Date · Category pill · Cleared status` (`12px`, `--text-secondary`) + `44px` tap-friendly `"Review"` action chip on unreviewed rows.

---

## 5. `drill_down_drawer`

### 5.1 Purpose & User Decision Answered
Serves as the universal inspection and action workspace across all 5 views and the Workspace landing page—answering **"Exactly which transactions, bills, or splits make up this number, and what can I adjust right here?"**

### 5.2 Layout Anatomy, Spacing & Token Bindings
Built strictly on `@ui-sdk/react/drawer` (`Drawer`, `DrawerBackdrop`, `DrawerContent`, `DrawerTitle`, `DrawerDescription`, `DrawerClose`, `DrawerHandle`):
- **Backdrop (`DrawerBackdrop`):** `bg-black/30 dark:bg-black/60 backdrop-blur-[2px]` (opacity controlled by `@ui-sdk/react/drawer`).
- **Sheet Container (`DrawerContent`):**
  - Desktop (`>= 640px`): `side="right"`, `w-[500px] max-w-[92vw] h-full`, `rounded-l-[8px]` (`--radius-drawer`), `bg-[var(--surface)]`, `border-l border-[var(--border)]`, `box-shadow: var(--shadow-sheet)`.
  - Mobile (`< 640px`): `side="bottom"`, `snapPoints={[0.55, 0.92]}`, `defaultSnapPoint={0.55}`, `max-h-[92dvh]`, `rounded-t-[12px]`, `border-t border-[var(--border)]`, `DrawerHandle` pill (`36px × 4px`, `--border-strong`) centered at top.
- **3-Zone Vertical Flex Shell (`flex flex-col h-full`):**
  1. **Sticky Header (`padding: 16px 20px`, `border-bottom: 1px solid var(--border)`):**
     - `DrawerTitle` (`16px`, weight `600`, `.font-display`) + `DrawerClose` (`32px` circle desktop / `44px` mobile, `X` icon).
     - `DrawerDescription` (`12px`, `--text-secondary`) + headline reconciled total (`24px`, `.font-hero-num`, `tabular-nums`).
  2. **Scrollable Body (`min-h-0 flex-1 overflow-y-auto px-5 py-4`):**
     - Reconciled line-item list (`--radius-table` `4px` frame, `tabular-nums`, `text-right` amounts, plus explicit `"Other / Remaining (N items)"` row whenever sliced so `itemsSumCents === parentTotalCents`), OR Transaction Detail + Split Editor (`S` shortcut), OR Quick-Swap 3-field onboarding form.
     - Interactive sliders/charts inside the body MUST carry `data-drawer-no-drag` so dragging them never drags the drawer.
  3. **Sticky Footer (`padding: 12px 20px`, `pb-[calc(12px+env(safe-area-inset-bottom))]`, `border-top: 1px solid var(--border)`, `background: var(--surface)`):**
     - Left: Reconciled sum check (`Total: $485.00`, `--text-secondary`, `tabular-nums`).
     - Right: Primary & secondary `--radius-pill` actions (`Mark Reviewed`, `Apply`, `Save Split`, `Done`).

### 5.3 Visual States
- **`default` (Open):** Slides smoothly from right (desktop) or bottom (mobile); respects `prefers-reduced-motion` (fades instead of sliding).
- **`loading`:** Header renders title if known; scrollable body displays 1 summary bar skeleton (`100% × 56px`, `rounded-[6px]`) + 5 itemized row skeletons (`100% × 42px`, `rounded-[4px]`).
- **`empty`:** Body centers calm editorial state (`"No line items for this selection"`, `13.5px`, `--text-secondary`) with contextual pill CTA (e.g., `"Record Transaction"` or `"Close"`).
- **`error`:** Displays inline `--danger-bg` banner inside body (`"Unable to load breakdown details — reconciliation mismatch or network error"`) + `"Retry"` pill button while keeping `DrawerClose` and `Esc` active.
- **`unsaved-dirty` (Split / Form Edit Mode):** Sets `dismissible={false}` on `Drawer` when edits are unsaved and responds to `onDismissAttempt` by highlighting `"Discard changes?"` / `"Save"` actions in the sticky footer.

### 5.4 Accessibility & Mobile Collapse
- **ARIA & Focus:** `@ui-sdk/react/drawer` provides `role="dialog"`, `aria-modal="true"`, `aria-labelledby` (`DrawerTitle`), `aria-describedby` (`DrawerDescription`), focus trapping (`modal={true}`), and automatic focus restoration to the opening trigger/table row on close.
- **Keyboard:** `Esc` dismisses; `Tab` cycles inside the sheet; on mobile snap-point sheets, `DrawerHandle` responds to `ArrowUp`/`ArrowDown`/`Home`/`End` and `Enter`/`Space`.
- **Mobile (`< 640px`):** Automatically switches `side` from `"right"` to `"bottom"` with `snapPoints={[0.55, 0.92]}` and safe-area bottom padding (`env(safe-area-inset-bottom)`).

---

## 6. `what_if_simulator`

### 6.1 Purpose & User Decision Answered
Models real-time pre-payday cash impact of a discretionary purchase, extra debt payment, or savings boost—answering **"If I spend or move $X today, will my checking cushion survive until next payday?"**

### 6.2 Layout Anatomy, Spacing & Token Bindings
Built with `@ui-sdk/react/slider` inside `@ui-sdk/react/field`, replacing `.studio-slider` and raw `<input type="range">`:
- **Outer Container:** `padding: 20px` desktop / `16px` mobile, `background: var(--surface)`, `border: 1px solid var(--border)`, `border-radius: var(--radius-card)` (`6px`).
- **Header (`flex items-start justify-between gap-3`, `mb: 16px`):**
  - Left: `FieldLabel` (`15px`, weight `600`, `.font-display`, e.g. `What-If Purchase Simulator`) + subtitle (`12px`, `--text-secondary`, e.g., `Checking · Next payday Dec 15`).
  - Right: `SliderValue` (`20px`, weight `600`, `.font-mono-num`, `tabular-nums`, formatted via `format={{ style: 'currency', currency: 'USD', maximumFractionDigits: 0 }}`).
- **Interactive Control (`@ui-sdk/react/slider` with `data-drawer-no-drag` when nested):**
  - `SliderControl`: `height: 36px` (`44px` mobile) hit area centered around the track.
  - `SliderTrack`: `height: 6px`, `width: 100%`, `border-radius: var(--radius-pill)`, `background: var(--control-bg)`.
  - `SliderIndicator`: `background: var(--ink-cta)` (shifts to `--warning` or `--danger` when simulated cushion breaches `safetyCushionCents` or `$0`).
  - `SliderThumb`: `18px × 18px` (`22px` mobile), `border-radius: var(--radius-pill)`, `background: var(--surface)`, `border: 2px solid var(--ink-cta)`, `box-shadow: var(--shadow-pill)`.
- **Pre-Computed Impact Well (`background: var(--surface-nested)`, `border: 1px solid var(--border-subtle)`, `border-radius: var(--radius-card)` `6px`, `padding: 12px`, `mt: 16px`):**
  - 2-row deterministic readout (`tabular-nums`, `text-right`):
    - `Projected Pre-Payday Cash`: `$1,490.00` (with `--positive` / `--warning` / `--danger` status tag: `Above $1,200 cushion`, `Tight cushion`, or `Overdraft risk`)
    - `Cash Runway Impact`: `34 days -> 29 days (-5d)`
  - Proportional runway gauge (`height: 6px`, `rounded-full`, `--control-bg` track + vertical `1.5px` safety cushion marker tick).
- **Footer (`mt: 12px`, `flex items-center justify-between`):**
  - Preset quick-amount pills (`$50`, `$150`, `$500`, `Max Safe`, `height: 28px` desktop / `36px` mobile, `--radius-pill`).
  - `"Reset"` link or `"Ask Bot to Model Deeper"` pill opening `Bot` or `drill_down_drawer`.

### 6.3 Visual States
- **`default`:** Interactive slider initialized at `defaultAmountCents`; impact readout reflects deterministic `simulateWhatIf` output (via integer-cent math in `src/engine/`).
- **`dragging` (`data-dragging` on `SliderThumb` / `SliderTrack`):** Thumb scales `1.12x`; active ring halo (`4px solid var(--accent-soft)`) appears; impact numbers update live with `tabular-nums` preventing any horizontal jitter.
- **`focus-visible` (`:has(:focus-visible)` on `SliderThumb`):** Renders `outline: 2px solid var(--accent); outline-offset: 2px` around the thumb.
- **`warning` / `danger` threshold:** When projected pre-payday cash dips below `safetyCushionCents` (`--warning`) or below `$0` (`--danger`), `SliderIndicator` and the status pill update in lockstep with explicit text (`-$120.00 below safety cushion`).
- **`disabled` (`data-disabled`):** Track and thumb drop to `opacity: 0.45`, `cursor: not-allowed`, with `FieldDescription` explaining why (e.g., `"Add a checking account to simulate cash runway"`).
- **`loading`:** Card shell (`min-height: 236px`) with header bar (`140px × 16px`), value pill (`64px × 24px`), track skeleton (`100% × 6px` `mt-5`), and nested impact box skeleton (`100% × 76px`, `rounded-[6px]`, `mt-5`).
- **`empty`:** Shown when no budget checking account or upcoming payday exists: nested `--surface-nested` well (`min-height: 140px`) with `"Connect or enter a checking balance to model What-If spending"` + `"Enter Balance"` pill button.
- **`error`:** Preserves outer card shell; displays `--danger-bg` inline notice (`"Simulation engine unavailable for current month"`) + `"Reset Simulator"` pill button.

### 6.4 Accessibility & Mobile Collapse
- **ARIA:** `@ui-sdk/react/slider` renders a native visually-hidden `<input type="range">` inside `SliderThumb` connected to `FieldLabel`, providing full screen-reader `aria-valuemin`, `aria-valuemax`, `aria-valuenow`, and `aria-valuetext`.
- **Keyboard:** `ArrowLeft`/`ArrowDown` decreases by `step`; `ArrowRight`/`ArrowUp` increases by `step`; `PageUp`/`PageDown` or `Shift + Arrow` jumps by `largeStep` (10x step); `Home`/`End` jumps to `min`/`max`.
- **Mobile (`< 640px`):** `SliderControl` increases vertical touch height to `44px` and thumb to `22px`; quick preset pills wrap cleanly (`flex-wrap gap-2`) with `min-h-[36px]`; impact readout stacks cleanly without truncation.
