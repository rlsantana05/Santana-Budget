# Agent Guidelines

Run `npm run check` (`npm run lint && npm run test && npm run build`) before finishing any change; CI runs the exact same command.

## ui-sdk

Before using `ui-sdk`, follow the `ui-sdk` skill if it's installed, and read `node_modules/@ui-sdk/react/docs/llms.txt`. To build a new component, also search `node_modules/@ui-sdk/react/docs/core.md` by heading, and read `rendering.md` next to it.

## Rule Enforcement Table

| Rule | Enforced By |
| :--- | :--- |
| Pure `src/engine/`, `src/utils/`, and `src/types/` `.ts` modules use explicit `.ts` relative imports | `.eslintrc.cjs` (`import/extensions` override) + `npm run test` (`node --test tests/*.test.ts`) + `.github/workflows/ci.yml` |
| Never hand-roll modals/ARIA dialog/menu/listbox/slider widgets or import `@ui-sdk/react` root / `@ui-sdk/core/internal/*`; use `AppDialog`, `ConfirmDialog`, or `@ui-sdk/react/<component>` | `.eslintrc.cjs` (`no-restricted-syntax`, `no-restricted-imports`) |
| Never use raw `<input type="date">`; use `DatePickerField` (`src/components/ui/DatePickerField.tsx`) | `.eslintrc.cjs` (`no-restricted-syntax`) |
| Transaction saves/edits go through `applySaveTransaction` (`src/engine/transactionMutations.ts`) and preserve MCP metadata (`idempotencyKey`, `occurredAt`, `linkedBillId`, `cashSweptCents`) | `src/types/budget.ts` (`Transaction`) + `tests/engineParity.test.ts` |
| Web engine (`src/engine/`) and Supabase MCP engine (`supabase/functions/finance-mcp/engine.ts`) stay in numerical and recurrence parity | `tests/engineParity.test.ts` |
| No hardcoded machine-local home paths (`/Users/...`, `C:\Users\...`) in `src/`, `server/`, or `supabase/` | `tests/repoGuards.test.ts` |
| Local and CI checks run the single command `npm run check` | `package.json` + `.github/workflows/ci.yml` |
| Consult `@ui-sdk/react/docs/llms.txt` before building new UI primitives | Judgment call (review / docs) |
