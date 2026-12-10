import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { createClient } from '@supabase/supabase-js';
import { Hono } from 'hono';
import { z } from 'zod';
import {
  authorizeRequest,
  isAllowedRedirectUri,
  parseBasicAuth,
  sha256Base64Url,
  signToken,
  timingSafeEqualStrings,
  verifyAuthorizePassphrase,
  verifyPkceS256,
  verifyToken,
} from './auth.ts';
import {
  buildAccountList,
  buildDailyFinanceBrief,
  buildEnvelopesAndBills,
  formatUsd,
  prepareLogTransaction,
} from './engine.ts';
import {
  findTransactionByIdempotencyKey,
  insertTransactionRows,
  loadBudgetSnapshot,
} from './store.ts';

const FUNCTION_NAME = 'finance-mcp';
const DEFAULT_OWNER_ID = Deno.env.get('SANTANA_OWNER_ID') || 'default_household';
const ACCESS_TOKEN_TTL_SECONDS = 3600;
const REFRESH_TOKEN_TTL_SECONDS = 2592000;
const AUTH_CODE_TTL_MS = 10 * 60 * 1000;

function getServiceSupabase() {
  const url = Deno.env.get('SUPABASE_URL') || '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  if (!url || !serviceKey) {
    throw new Error('SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is missing in Edge Function env');
  }
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function getBaseUrl(req: Request): string {
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const url = new URL(req.url);
  if (url.hostname === 'localhost' || url.hostname === '127.0.0.1') {
    return `${url.protocol}//${url.host}/functions/v1/${FUNCTION_NAME}`;
  }
  if (supabaseUrl) {
    return `${supabaseUrl.replace(/\/+$/, '')}/functions/v1/${FUNCTION_NAME}`;
  }
  return `https://${url.host}/functions/v1/${FUNCTION_NAME}`;
}

function corsHeaders(baseUrl: string): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type, Accept, Mcp-Session-Id, MCP-Protocol-Version',
    'Access-Control-Expose-Headers': 'WWW-Authenticate, Mcp-Session-Id',
    'X-MCP-Resource': `${baseUrl}/mcp`,
  };
}

// --- Shared Zod Field Shapes (required by @modelcontextprotocol/sdk v1.x) ---

const IsoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const IsoTimestampSchema = z.string().datetime();

const PayCycleWindowShape = {
  cycleId: z.string(),
  cadence: z.literal('biweekly'),
  startDate: IsoDateSchema,
  nextPaydayDate: IsoDateSchema,
  projectedPaycheckCents: z.number().int(),
  safeToSpendCents: z.number().int(),
};

const EnvelopeSummaryShape = {
  envelopeId: z.string(),
  name: z.string(),
  allocatedCents: z.number().int(),
  spentCents: z.number().int(),
  availableCents: z.number().int(),
  priorityRank: z.number().int(),
  rolloverEnabled: z.boolean(),
};

const UpcomingBillSummaryShape = {
  billId: z.string(),
  name: z.string(),
  dueDate: IsoDateSchema,
  amountDueCents: z.number().int(),
  fundedCents: z.number().int(),
  shortfallCents: z.number().int(),
  linkedEnvelopeId: z.string().nullable(),
  autoPay: z.boolean(),
  status: z.enum(['funded', 'partial', 'unfunded', 'overdue']),
};

const CreditCardSummaryShape = {
  accountId: z.string(),
  name: z.string(),
  statementBalanceCents: z.number().int(),
  pendingChargesCents: z.number().int(),
  reservedCashCents: z.number().int(),
  unsweptGapCents: z.number().int(),
  nextDueDate: IsoDateSchema.nullable(),
};

const TransactionRecordShape = {
  transactionId: z.string(),
  idempotencyKey: z.string(),
  occurredAt: IsoTimestampSchema,
  merchant: z.string(),
  note: z.string().optional(),
  amountCents: z.number().int(),
  accountId: z.string(),
  accountType: z.enum(['cash_checking', 'credit_card']),
  envelopeId: z.string().nullable(),
  linkedBillId: z.string().nullable(),
  transferAccountId: z.string().nullable().optional(),
  cashSweptCents: z.number().int(),
  reviewed: z.boolean().optional(),
};

function createFinanceMcpServer(ownerId: string): McpServer {
  const server = new McpServer({
    name: 'santana-finance-mcp',
    version: '1.0.0',
  });

  server.registerTool(
    'log_transaction',
    {
      title: 'Log Transaction',
      description:
        'Log a real-cash or credit-card transaction into Santana Budget using an idempotencyKey. Updates envelope balances, bill funding, and credit card cash-sweep state deterministically.',
      inputSchema: {
        idempotencyKey: z
          .string()
          .min(8)
          .describe('Unique key per transaction attempt to prevent duplicate entries on retries.'),
        occurredAt: IsoTimestampSchema.describe('ISO-8601 timestamp when the transaction occurred.'),
        merchant: z.string().min(1).max(160),
        note: z.string().max(500).optional(),
        amountCents: z.number().int().positive().describe('Positive integer amount in USD cents.'),
        direction: z.enum(['outflow', 'inflow']).default('outflow'),
        accountId: z.string().min(1),
        envelopeId: z.string().nullable().optional(),
        linkedBillId: z.string().nullable().optional(),
        transferAccountId: z
          .string()
          .nullable()
          .optional()
          .describe('Optional counterparty account ID to log a paired two-leg internal transfer.'),
        dryRun: z
          .boolean()
          .default(false)
          .describe('When true, compute resulting balances without persisting state.'),
      },
      outputSchema: {
        status: z.enum(['created', 'deduplicated', 'dry_run']),
        transaction: z.object(TransactionRecordShape),
        updatedEnvelope: z.object(EnvelopeSummaryShape).nullable(),
        updatedBill: z.object(UpcomingBillSummaryShape).nullable(),
        updatedCreditCard: z.object(CreditCardSummaryShape).nullable(),
        payCycle: z.object(PayCycleWindowShape),
      },
    },
    async (args) => {
      try {
        const supabase = getServiceSupabase();
        const [snapshot, existingTx] = await Promise.all([
          loadBudgetSnapshot(supabase, ownerId),
          findTransactionByIdempotencyKey(supabase, ownerId, args.idempotencyKey),
        ]);

        const prepared = prepareLogTransaction(snapshot, args, existingTx);
        let finalOutput = prepared.output;

        if (!args.dryRun && prepared.dbRows.length > 0) {
          const writeRes = await insertTransactionRows(supabase, prepared.dbRows);
          if (!writeRes.inserted && writeRes.existing) {
            finalOutput = prepareLogTransaction(snapshot, args, writeRes.existing).output;
          }
        }

        return {
          content: [
            {
              type: 'text',
              text: `${finalOutput.status.toUpperCase()}: ${finalOutput.transaction.merchant} (${formatUsd(Math.abs(finalOutput.transaction.amountCents))})`,
            },
          ],
          structuredContent: finalOutput as unknown as Record<string, unknown>,
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error('log_transaction error:', msg);
        return {
          isError: true,
          content: [{ type: 'text', text: msg }],
        };
      }
    },
  );

  server.registerTool(
    'get_envelopes_and_bills',
    {
      title: 'Get Envelopes and Bills',
      description:
        'Read current real-cash envelope balances, upcoming bills within a lookahead window, credit card cash-sweep status, and biweekly pay-cycle context.',
      inputSchema: {
        asOfDate: IsoDateSchema.optional().describe('Reference date (YYYY-MM-DD); defaults to today.'),
        horizonDays: z.number().int().min(1).max(90).default(14),
        includeZeroBalanceEnvelopes: z.boolean().default(true),
        billStatusFilter: z
          .array(z.enum(['funded', 'partial', 'unfunded', 'overdue']))
          .optional(),
      },
      outputSchema: {
        asOfDate: IsoDateSchema,
        horizonDays: z.number().int(),
        totalCashOnHandCents: z.number().int(),
        envelopes: z.array(z.object(EnvelopeSummaryShape)),
        upcomingBills: z.array(z.object(UpcomingBillSummaryShape)),
        creditCards: z.array(z.object(CreditCardSummaryShape)),
        payCycle: z.object(PayCycleWindowShape),
      },
    },
    async (args) => {
      try {
        const supabase = getServiceSupabase();
        const snapshot = await loadBudgetSnapshot(supabase, ownerId);
        const result = buildEnvelopesAndBills(snapshot, args);
        return {
          content: [
            {
              type: 'text',
              text: `As of ${result.asOfDate}: Cash ${formatUsd(result.totalCashOnHandCents)}, ${result.upcomingBills.length} bills in ${result.horizonDays}d window, Ready to Assign ${formatUsd(result.payCycle.safeToSpendCents)}.`,
            },
          ],
          structuredContent: result as unknown as Record<string, unknown>,
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error('get_envelopes_and_bills error:', msg);
        return {
          isError: true,
          content: [{ type: 'text', text: msg }],
        };
      }
    },
  );

  server.registerTool(
    'generate_daily_finance_brief',
    {
      title: 'Generate Daily Finance Brief',
      description:
        'Assemble a structured daily finance brief combining cash-on-hand, biweekly paycheck runway, near-term bills, tight envelopes, credit card sweep gaps, and recent activity.',
      inputSchema: {
        briefDate: IsoDateSchema.optional(),
        horizonDays: z.number().int().min(1).max(30).default(7),
        recentTransactionLimit: z.number().int().min(1).max(50).default(10),
        includePaycheckPlan: z.boolean().default(true),
      },
      outputSchema: {
        briefDate: IsoDateSchema,
        headline: z.string(),
        snapshot: z.object({
          cashOnHandCents: z.number().int(),
          safeToSpendCents: z.number().int(),
          nextPaydayDate: IsoDateSchema,
          projectedPaycheckCents: z.number().int(),
          billsDueInHorizonCents: z.number().int(),
          totalCreditCardUnsweptGapCents: z.number().int(),
        }),
        priorityBills: z.array(z.object(UpcomingBillSummaryShape)),
        tightEnvelopes: z.array(z.object(EnvelopeSummaryShape)),
        recentTransactions: z.array(z.object(TransactionRecordShape)),
        actionItems: z.array(
          z.object({
            id: z.string(),
            priority: z.enum(['high', 'medium', 'low']),
            title: z.string(),
            detail: z.string(),
            relatedBillId: z.string().optional(),
            relatedEnvelopeId: z.string().optional(),
            relatedAccountId: z.string().optional(),
          }),
        ),
        markdownBrief: z.string(),
      },
    },
    async (args) => {
      try {
        const supabase = getServiceSupabase();
        const snapshot = await loadBudgetSnapshot(supabase, ownerId);
        const result = buildDailyFinanceBrief(snapshot, args);
        return {
          content: [{ type: 'text', text: result.markdownBrief }],
          structuredContent: result as unknown as Record<string, unknown>,
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error('generate_daily_finance_brief error:', msg);
        return {
          isError: true,
          content: [{ type: 'text', text: msg }],
        };
      }
    },
  );

  server.registerTool(
    'list_accounts',
    {
      title: 'List Accounts',
      description:
        'List all checking, savings, cash, and credit card accounts with current working balances and IDs.',
      inputSchema: {},
      outputSchema: {
        accounts: z.array(
          z.object({
            accountId: z.string(),
            name: z.string(),
            accountType: z.enum(['cash_checking', 'credit_card']),
            rawType: z.string(),
            balanceCents: z.number().int(),
            includeInBudget: z.boolean(),
            closed: z.boolean(),
          }),
        ),
        totalCashOnHandCents: z.number().int(),
      },
    },
    async () => {
      try {
        const supabase = getServiceSupabase();
        const snapshot = await loadBudgetSnapshot(supabase, ownerId);
        const result = buildAccountList(snapshot);
        const summary = result.accounts
          .filter((a) => !a.closed)
          .map((a) => `- ${a.name} (${a.accountId}, ${a.accountType}): ${formatUsd(a.balanceCents)}`)
          .join('\n');
        return {
          content: [{ type: 'text', text: summary || 'No accounts found.' }],
          structuredContent: result as unknown as Record<string, unknown>,
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error('list_accounts error:', msg);
        return {
          isError: true,
          content: [{ type: 'text', text: msg }],
        };
      }
    },
  );

  return server;
}

const app = new Hono().basePath(`/${FUNCTION_NAME}`);

app.use('*', async (c, next) => {
  const baseUrl = getBaseUrl(c.req.raw);
  const headers = corsHeaders(baseUrl);
  if (c.req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers });
  }
  await next();
  for (const [k, v] of Object.entries(headers)) {
    c.res.headers.set(k, v);
  }
});

app.get('/health', (c) => {
  const secretKey = Deno.env.get('MCP_API_KEY');
  return c.json({
    ok: true,
    service: FUNCTION_NAME,
    configured: Boolean(secretKey && secretKey.trim()),
    endpoint: `${getBaseUrl(c.req.raw)}/mcp`,
  });
});

function protectedResourceMetadataHandler(c: { req: { raw: Request }; json: (d: unknown) => Response }) {
  const baseUrl = getBaseUrl(c.req.raw);
  return c.json({
    resource: `${baseUrl}/mcp`,
    authorization_servers: [baseUrl],
    bearer_methods_supported: ['header'],
    scopes_supported: ['finance:read', 'finance:write'],
  });
}

app.get('/.well-known/oauth-protected-resource', protectedResourceMetadataHandler);
app.get('/.well-known/oauth-protected-resource/mcp', protectedResourceMetadataHandler);

app.get('/.well-known/oauth-authorization-server', (c) => {
  const baseUrl = getBaseUrl(c.req.raw);
  return c.json({
    issuer: baseUrl,
    authorization_endpoint: `${baseUrl}/oauth/authorize`,
    token_endpoint: `${baseUrl}/oauth/token`,
    registration_endpoint: `${baseUrl}/oauth/register`,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none', 'client_secret_post', 'client_secret_basic'],
    scopes_supported: ['finance:read', 'finance:write'],
  });
});

app.post('/oauth/register', async (c) => {
  try {
    const body = (await c.req.json()) as {
      client_name?: string;
      redirect_uris?: string[];
      token_endpoint_auth_method?: string;
    };

    const redirectUris = Array.isArray(body.redirect_uris)
      ? body.redirect_uris.filter((u) => typeof u === 'string' && isAllowedRedirectUri(u))
      : [];

    if (redirectUris.length === 0) {
      return c.json(
        { error: 'invalid_redirect_uri', error_description: 'At least one valid HTTPS/localhost redirect_uri is required.' },
        400,
      );
    }

    const clientId = `gemini_${crypto.randomUUID()}`;
    const authMethod = body.token_endpoint_auth_method || 'none';
    const clientSecret = authMethod === 'none' ? null : `${crypto.randomUUID()}${crypto.randomUUID()}`;
    const clientSecretHash = clientSecret ? await sha256Base64Url(clientSecret) : null;
    const clientName = (body.client_name || 'Gemini').slice(0, 120);

    const supabase = getServiceSupabase();
    const { error } = await supabase.from('mcp_oauth_clients').insert({
      client_id: clientId,
      client_secret_hash: clientSecretHash,
      client_name: clientName,
      redirect_uris: redirectUris,
    });

    if (error) {
      console.error('OAuth DCR insert error:', error.message);
      return c.json({ error: 'server_error', error_description: error.message }, 500);
    }

    const responsePayload: Record<string, unknown> = {
      client_id: clientId,
      client_name: clientName,
      redirect_uris: redirectUris,
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: authMethod,
    };
    if (clientSecret) {
      responsePayload.client_secret = clientSecret;
      responsePayload.client_secret_expires_at = 0;
    }

    return c.json(responsePayload, 201);
  } catch (err) {
    return c.json(
      { error: 'invalid_request', error_description: err instanceof Error ? err.message : String(err) },
      400,
    );
  }
});

app.get('/oauth/authorize', async (c) => {
  const q = c.req.query();
  const clientId = q.client_id || '';
  const redirectUri = q.redirect_uri || '';
  const state = q.state || '';
  const scope = q.scope || 'finance:read finance:write';
  const codeChallenge = q.code_challenge || '';
  const codeChallengeMethod = q.code_challenge_method || 'S256';
  const responseType = q.response_type || '';

  if (responseType !== 'code' || !clientId || !redirectUri || !codeChallenge || codeChallengeMethod !== 'S256') {
    return c.text('Invalid OAuth authorization request (PKCE S256 & response_type=code required).', 400);
  }

  const supabase = getServiceSupabase();
  const { data: client, error } = await supabase
    .from('mcp_oauth_clients')
    .select('client_id, client_name, redirect_uris')
    .eq('client_id', clientId)
    .maybeSingle();

  if (error || !client) {
    return c.text('Unknown OAuth client_id.', 400);
  }

  const allowedUris = Array.isArray(client.redirect_uris) ? (client.redirect_uris as string[]) : [];
  if (!allowedUris.includes(redirectUri)) {
    return c.text('redirect_uri does not match registered client.', 400);
  }

  const secretKey = Deno.env.get('MCP_API_KEY') || '';
  const passphraseCheck = await verifyAuthorizePassphrase(c.req.header('authorization'), secretKey);
  if (passphraseCheck === 'unconfigured') {
    return c.text('MCP_API_KEY is not configured in Supabase Edge Function secrets.', 503);
  }
  if (passphraseCheck === 'unauthorized') {
    return new Response(
      'Authorization required. Enter any username (e.g. santana) and your MCP_API_KEY as the password.',
      {
        status: 401,
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'WWW-Authenticate': 'Basic realm="Santana Budget MCP (enter MCP_API_KEY as password)", charset="UTF-8"',
          'Cache-Control': 'no-store',
        },
      },
    );
  }

  // Opportunistically prune expired authorization codes before issuing a new one.
  await supabase.from('mcp_oauth_codes').delete().lt('expires_at', new Date().toISOString());

  const code = `code_${crypto.randomUUID().replace(/-/g, '')}`;
  const expiresAt = new Date(Date.now() + AUTH_CODE_TTL_MS).toISOString();

  const { error: insertErr } = await supabase.from('mcp_oauth_codes').insert({
    code,
    client_id: clientId,
    redirect_uri: redirectUri,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    scope,
    expires_at: expiresAt,
  });

  if (insertErr) {
    console.error('OAuth code insert error:', insertErr.message);
    return c.text('Could not create authorization code.', 500);
  }

  const redirect = new URL(redirectUri);
  redirect.searchParams.set('code', code);
  if (state) redirect.searchParams.set('state', state);

  return new Response(null, {
    status: 302,
    headers: {
      Location: redirect.toString(),
      'Cache-Control': 'no-store',
    },
  });
});

async function parseTokenRequestBody(req: Request): Promise<Record<string, string>> {
  const ct = (req.headers.get('content-type') || '').toLowerCase();
  if (ct.includes('application/json')) {
    const json = (await req.json()) as Record<string, unknown>;
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(json || {})) {
      if (v !== undefined && v !== null) out[k] = String(v);
    }
    return out;
  }
  const text = await req.text();
  const params = new URLSearchParams(text);
  const out: Record<string, string> = {};
  for (const [k, v] of params.entries()) {
    out[k] = v;
  }
  return out;
}

app.post('/oauth/token', async (c) => {
  const secretKey = Deno.env.get('MCP_API_KEY') || '';
  if (!secretKey.trim()) {
    return c.json({ error: 'temporarily_unavailable', error_description: 'MCP_API_KEY not configured' }, 503);
  }

  const body = await parseTokenRequestBody(c.req.raw);
  const grantType = body.grant_type || '';
  const basicHeader = c.req.header('authorization') || '';
  let clientId = body.client_id || '';
  let clientSecret = body.client_secret || '';

  if (basicHeader.toLowerCase().startsWith('basic ')) {
    const basicCreds = parseBasicAuth(basicHeader);
    if (!basicCreds) {
      return c.json({ error: 'invalid_client' }, 401);
    }
    try {
      clientId = clientId || decodeURIComponent(basicCreds.username);
      clientSecret = clientSecret || decodeURIComponent(basicCreds.password);
    } catch {
      clientId = clientId || basicCreds.username;
      clientSecret = clientSecret || basicCreds.password;
    }
  }

  const supabase = getServiceSupabase();

  if (grantType === 'authorization_code') {
    const code = body.code || '';
    const redirectUri = body.redirect_uri || '';
    const codeVerifier = body.code_verifier || '';

    if (!code || !redirectUri || !codeVerifier) {
      return c.json({ error: 'invalid_request', error_description: 'Missing code, redirect_uri, or code_verifier' }, 400);
    }

    const { data: codeRow } = await supabase
      .from('mcp_oauth_codes')
      .select('code, client_id, redirect_uri, code_challenge, scope, expires_at, used_at')
      .eq('code', code)
      .maybeSingle();

    if (!codeRow || codeRow.used_at || new Date(String(codeRow.expires_at)).getTime() <= Date.now()) {
      return c.json({ error: 'invalid_grant', error_description: 'Authorization code invalid or expired' }, 400);
    }

    if (clientId && clientId !== codeRow.client_id) {
      return c.json({ error: 'invalid_grant', error_description: 'client_id mismatch' }, 400);
    }
    if (codeRow.redirect_uri !== redirectUri) {
      return c.json({ error: 'invalid_grant', error_description: 'redirect_uri mismatch' }, 400);
    }

    const { data: client } = await supabase
      .from('mcp_oauth_clients')
      .select('client_secret_hash')
      .eq('client_id', codeRow.client_id)
      .maybeSingle();

    if (client?.client_secret_hash) {
      const presentedHash = clientSecret ? await sha256Base64Url(clientSecret) : '';
      if (!presentedHash || !(await timingSafeEqualStrings(presentedHash, String(client.client_secret_hash)))) {
        return c.json({ error: 'invalid_client' }, 401);
      }
    }

    const pkceOk = await verifyPkceS256(codeVerifier, String(codeRow.code_challenge));
    if (!pkceOk) {
      return c.json({ error: 'invalid_grant', error_description: 'PKCE code_verifier mismatch' }, 400);
    }

    const { data: marked, error: markErr } = await supabase
      .from('mcp_oauth_codes')
      .update({ used_at: new Date().toISOString() })
      .eq('code', code)
      .is('used_at', null)
      .select('code');

    if (markErr || !marked || marked.length === 0) {
      return c.json({ error: 'invalid_grant', error_description: 'Authorization code already used' }, 400);
    }

    const nowSec = Math.floor(Date.now() / 1000);
    const scope = String(codeRow.scope || 'finance:read finance:write');
    const resolvedClientId = String(codeRow.client_id);

    const [accessToken, refreshToken] = await Promise.all([
      signToken(
        {
          sub: DEFAULT_OWNER_ID,
          typ: 'access',
          client_id: resolvedClientId,
          scope,
          iat: nowSec,
          exp: nowSec + ACCESS_TOKEN_TTL_SECONDS,
        },
        secretKey,
      ),
      signToken(
        {
          sub: DEFAULT_OWNER_ID,
          typ: 'refresh',
          client_id: resolvedClientId,
          scope,
          iat: nowSec,
          exp: nowSec + REFRESH_TOKEN_TTL_SECONDS,
        },
        secretKey,
      ),
    ]);

    return c.json(
      {
        access_token: accessToken,
        token_type: 'Bearer',
        expires_in: ACCESS_TOKEN_TTL_SECONDS,
        refresh_token: refreshToken,
        scope,
      },
      200,
      {
        'Cache-Control': 'no-store',
        Pragma: 'no-cache',
      },
    );
  }

  if (grantType === 'refresh_token') {
    const rt = body.refresh_token || '';
    const verified = await verifyToken(rt, secretKey, 'refresh');
    if (!verified) {
      return c.json({ error: 'invalid_grant', error_description: 'Invalid or expired refresh_token' }, 400);
    }

    const nowSec = Math.floor(Date.now() / 1000);
    const [accessToken, nextRefreshToken] = await Promise.all([
      signToken(
        {
          sub: verified.sub || DEFAULT_OWNER_ID,
          typ: 'access',
          client_id: verified.client_id,
          scope: verified.scope,
          iat: nowSec,
          exp: nowSec + ACCESS_TOKEN_TTL_SECONDS,
        },
        secretKey,
      ),
      signToken(
        {
          sub: verified.sub || DEFAULT_OWNER_ID,
          typ: 'refresh',
          client_id: verified.client_id,
          scope: verified.scope,
          iat: nowSec,
          exp: nowSec + REFRESH_TOKEN_TTL_SECONDS,
        },
        secretKey,
      ),
    ]);

    return c.json(
      {
        access_token: accessToken,
        token_type: 'Bearer',
        expires_in: ACCESS_TOKEN_TTL_SECONDS,
        refresh_token: nextRefreshToken,
        scope: verified.scope,
      },
      200,
      {
        'Cache-Control': 'no-store',
        Pragma: 'no-cache',
      },
    );
  }

  return c.json({ error: 'unsupported_grant_type' }, 400);
});

async function handleMcpRequest(c: { req: { raw: Request; header: (name: string) => string | undefined }; json: (d: unknown, status?: number) => Response }) {
  const baseUrl = getBaseUrl(c.req.raw);
  const secretKey = Deno.env.get('MCP_API_KEY');
  const auth = await authorizeRequest(c.req.header('authorization'), secretKey, DEFAULT_OWNER_ID);

  if (!auth.ok) {
    if (auth.status === 503) {
      return c.json({ error: 'service_unavailable', message: auth.error }, 503);
    }
    return new Response(
      JSON.stringify({ error: 'unauthorized', message: auth.error }),
      {
        status: 401,
        headers: {
          'Content-Type': 'application/json',
          'WWW-Authenticate': `Bearer realm="santana-finance-mcp", resource_metadata="${baseUrl}/.well-known/oauth-protected-resource"`,
        },
      },
    );
  }

  const server = createFinanceMcpServer(auth.ownerId);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
  });
  await server.connect(transport);
  return transport.handleRequest(c.req.raw);
}

app.all('/mcp', handleMcpRequest);
app.all('/', handleMcpRequest);

Deno.serve(app.fetch);
