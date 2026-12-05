# Santana Budget — Gemini MCP Connector

Connect Google Gemini (Web, Mobile, Gemini CLI, and Antigravity) directly to your live Santana Budget database in Supabase using **Streamable HTTP**.

## Endpoint Details
- **MCP Server URL:** `https://aewrregrjkesabsmhcyk.supabase.co/functions/v1/finance-mcp/mcp`
- **Health Check:** `https://aewrregrjkesabsmhcyk.supabase.co/functions/v1/finance-mcp/health`
- **Auth Modes:**
  - **OAuth 2.1 (PKCE + Dynamic Client Registration):** used automatically by Gemini Web & Mobile apps. During sign-in, enter your `MCP_API_KEY` passphrase.
  - **Bearer API Key:** used by Gemini CLI / Antigravity / scripts via `Authorization: Bearer <MCP_API_KEY>`.

## Available Tools
1. `list_accounts` — Lists active checking, savings, and credit card accounts with IDs and working balances.
2. `get_envelopes_and_bills` — Reads real-cash envelope balances (`priorityRank ASC, envelopeId ASC`), upcoming/overdue bills (`dueDate ASC, billId ASC`), credit card cash-sweep state, and biweekly pay-cycle context.
3. `log_transaction` — Idempotently logs an outflow or inflow using `idempotencyKey`, returning updated envelope, bill funding, credit card sweep status, and pay cycle (supports `dryRun: true`).
4. `generate_daily_finance_brief` — Produces a structured cash-on-hand, Ready to Assign, priority bills, tight envelopes, paycheck plan risk, and markdown brief.

---

## Connect in Gemini Web & Mobile Apps (`gemini.google.com`)
1. Open the **Gemini web app** (`https://gemini.google.com`) or the **Gemini mobile app**.
2. Go to **Settings & help** → **Connected Apps** → **Add a custom app**.
3. Enter the MCP Server URL:
   ```text
   https://aewrregrjkesabsmhcyk.supabase.co/functions/v1/finance-mcp/mcp
   ```
4. A browser sign-in prompt will open for authentication:
   - **Username:** anything (e.g. `santana`)
   - **Password:** your `MCP_API_KEY` secret passphrase configured in Supabase Edge Function secrets.
5. In chat, mention `@Santana Budget` (or ask naturally: *"Give me my daily finance brief"* or *"Log $42.50 at Aldi on Primary Checking from Groceries"*).

*(Note: Google Workspace or managed accounts may require your workspace admin to allow custom MCP connectors or use Gemini Enterprise data stores.)*

---

## Connect in Gemini CLI / Antigravity

### Gemini CLI
```bash
gemini mcp add santana-budget \
  https://aewrregrjkesabsmhcyk.supabase.co/functions/v1/finance-mcp/mcp \
  --transport http \
  --header "Authorization: Bearer YOUR_MCP_API_KEY"
```

### `.gemini/settings.json` / Antigravity MCP Config
```json
{
  "mcpServers": {
    "santana-budget": {
      "httpUrl": "https://aewrregrjkesabsmhcyk.supabase.co/functions/v1/finance-mcp/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_MCP_API_KEY"
      }
    }
  }
}
```
