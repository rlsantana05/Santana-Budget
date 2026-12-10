import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { isStaleExpectedTimestamp } from './concurrency.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');
const DEFAULT_OWNER_ID = 'default_household';
const PAGE_SIZE = 1000;
const UPSERT_CHUNK_SIZE = 500;
const DELETE_CHUNK_SIZE = 200;

let envLoaded = false;
let cachedClient = null;
let cachedClientKey = '';
const writeQueues = new Map();

/** Load .env and .env.local once without overriding process.env. */
function ensureEnvLoaded() {
  if (envLoaded) return;
  envLoaded = true;

  for (const filename of ['.env', '.env.local']) {
    const filePath = path.join(PROJECT_ROOT, filename);
    if (!fs.existsSync(filePath)) continue;

    const content = fs.readFileSync(filePath, 'utf8');
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eqIdx = line.indexOf('=');
      if (eqIdx <= 0) continue;

      const key = line.slice(0, eqIdx).trim();
      let value = line.slice(eqIdx + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (process.env[key] === undefined) {
        process.env[key] = value;
      }
    }
  }
}

export function getOwnerId(overrideOwnerId) {
  ensureEnvLoaded();
  return overrideOwnerId || process.env.SANTANA_OWNER_ID || DEFAULT_OWNER_ID;
}

function getSupabaseConfig() {
  ensureEnvLoaded();
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
  const secretKey = process.env.SUPABASE_SECRET_KEY || '';

  if (!url || !secretKey) {
    const err = new Error(
      'Missing SUPABASE_URL or SUPABASE_SECRET_KEY in .env.local. ' +
        'Paste your sb_secret_* key from Supabase Dashboard -> Settings -> API Keys.'
    );
    err.code = 'SUPABASE_CONFIG_MISSING';
    throw err;
  }

  return { url, secretKey };
}

function getSupabaseClient() {
  const { url, secretKey } = getSupabaseConfig();
  const cacheKey = `${url}::${secretKey}`;
  if (!cachedClient || cachedClientKey !== cacheKey) {
    cachedClient = createClient(url, secretKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    cachedClientKey = cacheKey;
  }
  return cachedClient;
}

function throwIfError(result, context) {
  if (result.error) {
    const err = new Error(`Supabase ${context} failed: ${result.error.message}`);
    err.code = result.error.code || 'SUPABASE_ERROR';
    err.cause = result.error;
    throw err;
  }
  return result.data;
}

function chunkArray(items, size) {
  const chunks = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

async function fetchAllTransactions(supabase, ownerId) {
  const rows = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const res = await supabase
      .from('transactions')
      .select('*')
      .eq('owner_id', ownerId)
      .order('date', { ascending: false })
      .order('id', { ascending: true })
      .range(from, from + PAGE_SIZE - 1);

    const page = throwIfError(res, 'transactions read') || [];
    rows.push(...page);
    if (page.length < PAGE_SIZE) break;
  }
  return rows;
}

async function fetchAllAssignments(supabase, ownerId) {
  const rows = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const res = await supabase
      .from('assignments')
      .select('month,category_id,amount')
      .eq('owner_id', ownerId)
      .order('month', { ascending: true })
      .order('category_id', { ascending: true })
      .range(from, from + PAGE_SIZE - 1);

    const page = throwIfError(res, 'assignments read') || [];
    rows.push(...page);
    if (page.length < PAGE_SIZE) break;
  }
  return rows;
}

function mapAccountRow(row) {
  const account = {
    id: row.id,
    name: row.name,
    type: row.type,
    closed: Boolean(row.closed),
    includeInBudget: row.include_in_budget !== null && row.include_in_budget !== undefined
      ? Boolean(row.include_in_budget)
      : true,
    createdAt: row.created_at,
  };
  if (row.safety_cushion !== null && row.safety_cushion !== undefined) {
    account.safetyCushion = Number(row.safety_cushion);
  }
  if (row.card_paydown !== null && row.card_paydown !== undefined) {
    account.cardPaydownTarget = row.card_paydown;
  }
  if (row.linked_payment_category_id) {
    account.linkedPaymentCategoryId = row.linked_payment_category_id;
  }
  if (row.last_reconciled_at) {
    account.lastReconciledAt = row.last_reconciled_at;
  }
  return account;
}

function mapGroupRow(row) {
  return {
    id: row.id,
    name: row.name,
    sortOrder: Number(row.sort_order),
    isIncomeGroup: Boolean(row.is_income_group),
    isCreditCardGroup: Boolean(row.is_credit_card_group),
    collapsed: Boolean(row.collapsed),
  };
}

function mapCategoryRow(row) {
  const category = {
    id: row.id,
    groupId: row.group_id,
    name: row.name,
    sortOrder: Number(row.sort_order),
    isCreditCardPayment: Boolean(row.is_credit_card_payment),
  };
  if (row.tier) category.tier = row.tier;
  if (row.due_day !== null && row.due_day !== undefined) {
    category.dueDay = Number(row.due_day);
  }
  if (row.linked_account_id) category.linkedAccountId = row.linked_account_id;
  if (row.target !== null && row.target !== undefined) category.target = row.target;
  if (row.note) category.note = row.note;
  return category;
}

function mapTransactionRow(row) {
  const tx = {
    id: row.id,
    accountId: row.account_id,
    date: row.date,
    payee: row.payee,
    categoryId: row.category_id ?? null,
    memo: row.memo ?? '',
    amount: Number(row.amount),
    cleared: row.cleared,
  };
  if (row.reviewed !== null && row.reviewed !== undefined) {
    tx.reviewed = Boolean(row.reviewed);
  }
  if (row.transfer_account_id) tx.transferAccountId = row.transfer_account_id;
  if (row.transfer_transaction_id) tx.transferTransactionId = row.transfer_transaction_id;
  if (Array.isArray(row.splits) && row.splits.length > 0) tx.splits = row.splits;
  if (row.idempotency_key) tx.idempotencyKey = row.idempotency_key;
  if (row.occurred_at) tx.occurredAt = row.occurred_at;
  if (row.linked_bill_id) tx.linkedBillId = row.linked_bill_id;
  if (row.cash_swept_cents !== null && row.cash_swept_cents !== undefined && Number(row.cash_swept_cents) !== 0) {
    tx.cashSweptCents = Number(row.cash_swept_cents);
  }
  return tx;
}

function mapScheduledRow(row) {
  const st = {
    id: row.id,
    accountId: row.account_id,
    payee: row.payee,
    categoryId: row.category_id ?? null,
    memo: row.memo ?? '',
    amount: Number(row.amount),
    frequency: row.frequency,
    nextDate: row.next_date,
    autoPost: Boolean(row.auto_post),
    paused: Boolean(row.paused),
  };
  if (row.transfer_account_id) st.transferAccountId = row.transfer_account_id;
  return st;
}

export async function getBudgetStateWithMeta(ownerId = getOwnerId()) {
  const supabase = getSupabaseClient();

  const [
    settingsRes,
    accountsRes,
    groupsRes,
    categoriesRes,
    scheduledRes,
    assignmentRows,
    transactionRows,
  ] = await Promise.all([
    supabase
      .from('budget_settings')
      .select('schema_version,budget_name,real_cash,paycheck_plans,household_memory,updated_at')
      .eq('owner_id', ownerId)
      .maybeSingle(),
    supabase
      .from('accounts')
      .select('*')
      .eq('owner_id', ownerId)
      .order('created_at', { ascending: true })
      .order('id', { ascending: true }),
    supabase
      .from('category_groups')
      .select('*')
      .eq('owner_id', ownerId)
      .order('sort_order', { ascending: true })
      .order('id', { ascending: true }),
    supabase
      .from('categories')
      .select('*')
      .eq('owner_id', ownerId)
      .order('sort_order', { ascending: true })
      .order('id', { ascending: true }),
    supabase
      .from('scheduled_transactions')
      .select('*')
      .eq('owner_id', ownerId)
      .order('next_date', { ascending: true })
      .order('id', { ascending: true }),
    fetchAllAssignments(supabase, ownerId),
    fetchAllTransactions(supabase, ownerId),
  ]);

  const settings = throwIfError(settingsRes, 'budget_settings read');
  const accounts = throwIfError(accountsRes, 'accounts read') || [];
  const groups = throwIfError(groupsRes, 'category_groups read') || [];
  const categories = throwIfError(categoriesRes, 'categories read') || [];
  const scheduled = throwIfError(scheduledRes, 'scheduled_transactions read') || [];

  if (!settings && accounts.length === 0 && transactionRows.length === 0) {
    return null;
  }

  const assignments = {};
  for (const row of assignmentRows) {
    if (!assignments[row.month]) assignments[row.month] = {};
    assignments[row.month][row.category_id] = Number(row.amount);
  }

  const state = {
    schemaVersion: settings ? Number(settings.schema_version) : 1,
    budgetName: settings ? settings.budget_name : 'Santana Budget',
    accounts: accounts.map(mapAccountRow),
    categoryGroups: groups.map(mapGroupRow),
    categories: categories.map(mapCategoryRow),
    assignments,
    transactions: transactionRows.map(mapTransactionRow),
    scheduledTransactions: scheduled.map(mapScheduledRow),
  };

  if (settings?.real_cash !== null && settings?.real_cash !== undefined) {
    state.realCash = settings.real_cash;
  }
  if (settings?.paycheck_plans !== null && settings?.paycheck_plans !== undefined) {
    state.paycheckPlans = settings.paycheck_plans;
  }
  if (settings?.household_memory !== null && settings?.household_memory !== undefined) {
    state.householdMemory = settings.household_memory;
  }

  return {
    state,
    updatedAt: settings?.updated_at ?? null,
  };
}

export async function getBudgetState(ownerId = getOwnerId()) {
  const result = await getBudgetStateWithMeta(ownerId);
  return result ? result.state : null;
}

async function upsertChunks(supabase, table, rows, onConflict, label) {
  if (rows.length === 0) return;
  for (const chunk of chunkArray(rows, UPSERT_CHUNK_SIZE)) {
    const res = await supabase.from(table).upsert(chunk, { onConflict });
    throwIfError(res, `${label} upsert`);
  }
}

async function fetchExistingIds(supabase, table, ownerId) {
  const ids = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const res = await supabase
      .from(table)
      .select('id')
      .eq('owner_id', ownerId)
      .range(from, from + PAGE_SIZE - 1);
    const page = throwIfError(res, `${table} id scan`) || [];
    for (const row of page) ids.push(row.id);
    if (page.length < PAGE_SIZE) break;
  }
  return ids;
}

async function deleteStaleById(supabase, table, ownerId, keepIds) {
  const existingIds = await fetchExistingIds(supabase, table, ownerId);
  const keepSet = new Set(keepIds);
  const staleIds = existingIds.filter((id) => !keepSet.has(id));
  if (staleIds.length === 0) return;

  for (const chunk of chunkArray(staleIds, DELETE_CHUNK_SIZE)) {
    const res = await supabase
      .from(table)
      .delete()
      .eq('owner_id', ownerId)
      .in('id', chunk);
    throwIfError(res, `${table} stale delete`);
  }
}

async function deleteStaleAssignments(supabase, ownerId, assignmentRows) {
  const existing = await fetchAllAssignments(supabase, ownerId);
  const keepKeys = new Set(assignmentRows.map((r) => `${r.month}\u0000${r.category_id}`));
  const staleByMonth = new Map();

  for (const row of existing) {
    if (keepKeys.has(`${row.month}\u0000${row.category_id}`)) continue;
    if (!staleByMonth.has(row.month)) staleByMonth.set(row.month, []);
    staleByMonth.get(row.month).push(row.category_id);
  }

  for (const [month, categoryIds] of staleByMonth.entries()) {
    for (const chunk of chunkArray(categoryIds, DELETE_CHUNK_SIZE)) {
      const res = await supabase
        .from('assignments')
        .delete()
        .eq('owner_id', ownerId)
        .eq('month', month)
        .in('category_id', chunk);
      throwIfError(res, 'assignments stale delete');
    }
  }
}

async function performSaveBudgetState(state, ownerId, options = {}) {
  const supabase = getSupabaseClient();

  if (options?.expectedUpdatedAt) {
    const currentSettingsRes = await supabase
      .from('budget_settings')
      .select('updated_at')
      .eq('owner_id', ownerId)
      .maybeSingle();
    const existing = throwIfError(currentSettingsRes, 'budget_settings concurrency check');
    if (isStaleExpectedTimestamp(existing?.updated_at, options.expectedUpdatedAt)) {
      const err = new Error('Budget was updated elsewhere since this session last synced.');
      err.code = 'BUDGET_CONFLICT';
      err.serverUpdatedAt = existing.updated_at;
      throw err;
    }
  }

  const nowIso = new Date().toISOString();

  const settingsRow = {
    owner_id: ownerId,
    schema_version: state.schemaVersion ?? 1,
    budget_name: state.budgetName ?? 'Santana Budget',
    real_cash: state.realCash ?? null,
    paycheck_plans: state.paycheckPlans ?? null,
    household_memory: state.householdMemory ?? null,
    updated_at: nowIso,
  };

  const accountRows = (state.accounts || []).map((acc) => ({
    id: acc.id,
    owner_id: ownerId,
    name: acc.name,
    type: acc.type,
    closed: Boolean(acc.closed),
    include_in_budget: acc.includeInBudget !== undefined ? Boolean(acc.includeInBudget) : true,
    safety_cushion: acc.safetyCushion ?? null,
    card_paydown: acc.cardPaydownTarget ?? null,
    linked_payment_category_id: acc.linkedPaymentCategoryId ?? null,
    last_reconciled_at: acc.lastReconciledAt ?? null,
    created_at: acc.createdAt || nowIso,
  }));

  const groupRows = (state.categoryGroups || []).map((g) => ({
    id: g.id,
    owner_id: ownerId,
    name: g.name,
    sort_order: g.sortOrder ?? 0,
    is_income_group: Boolean(g.isIncomeGroup),
    is_credit_card_group: Boolean(g.isCreditCardGroup),
    collapsed: Boolean(g.collapsed),
  }));

  const categoryRows = (state.categories || []).map((c) => ({
    id: c.id,
    owner_id: ownerId,
    group_id: c.groupId,
    name: c.name,
    sort_order: c.sortOrder ?? 0,
    tier: c.tier ?? null,
    due_day: c.dueDay ?? null,
    is_credit_card_payment: Boolean(c.isCreditCardPayment),
    linked_account_id: c.linkedAccountId ?? null,
    target: c.target ?? null,
    note: c.note ?? null,
  }));

  const assignmentRows = [];
  for (const [month, cats] of Object.entries(state.assignments || {})) {
    for (const [categoryId, amount] of Object.entries(cats || {})) {
      assignmentRows.push({
        owner_id: ownerId,
        month,
        category_id: categoryId,
        amount: Math.round(Number(amount) || 0),
      });
    }
  }

  const transactionRows = (state.transactions || []).map((t) => ({
    id: t.id,
    owner_id: ownerId,
    account_id: t.accountId,
    date: t.date,
    payee: t.payee,
    category_id: t.categoryId ?? null,
    memo: t.memo ?? '',
    amount: Math.round(Number(t.amount) || 0),
    cleared: t.cleared,
    reviewed: t.reviewed !== undefined && t.reviewed !== null ? Boolean(t.reviewed) : null,
    transfer_account_id: t.transferAccountId ?? null,
    transfer_transaction_id: t.transferTransactionId ?? null,
    splits: t.splits ?? null,
    idempotency_key: t.idempotencyKey ?? null,
    occurred_at: t.occurredAt ?? null,
    linked_bill_id: t.linkedBillId ?? null,
    cash_swept_cents: t.cashSweptCents !== undefined ? Math.round(Number(t.cashSweptCents) || 0) : 0,
  }));

  const scheduledRows = (state.scheduledTransactions || []).map((s) => ({
    id: s.id,
    owner_id: ownerId,
    account_id: s.accountId,
    payee: s.payee,
    category_id: s.categoryId ?? null,
    memo: s.memo ?? '',
    amount: Math.round(Number(s.amount) || 0),
    frequency: s.frequency,
    next_date: s.nextDate,
    auto_post: Boolean(s.autoPost),
    paused: Boolean(s.paused),
    transfer_account_id: s.transferAccountId ?? null,
  }));

  // 1. Upsert parents before children so FK references always exist.
  throwIfError(
    await supabase.from('budget_settings').upsert(settingsRow, { onConflict: 'owner_id' }),
    'budget_settings upsert'
  );
  await upsertChunks(supabase, 'accounts', accountRows, 'id', 'accounts');
  await upsertChunks(supabase, 'category_groups', groupRows, 'id', 'category_groups');
  await upsertChunks(supabase, 'categories', categoryRows, 'id', 'categories');

  // 2. Upsert child rows.
  await upsertChunks(
    supabase,
    'assignments',
    assignmentRows,
    'owner_id,month,category_id',
    'assignments'
  );
  try {
    await upsertChunks(supabase, 'transactions', transactionRows, 'id', 'transactions');
  } catch (err) {
    const msg = String(err?.message || '');
    if (msg.includes('reviewed')) {
      const legacyRows = transactionRows.map(({ reviewed: _reviewed, ...rest }) => rest);
      await upsertChunks(supabase, 'transactions', legacyRows, 'id', 'transactions');
    } else {
      throw err;
    }
  }
  await upsertChunks(
    supabase,
    'scheduled_transactions',
    scheduledRows,
    'id',
    'scheduled_transactions'
  );

  // 3. Delete stale rows in reverse dependency order.
  await deleteStaleById(
    supabase,
    'transactions',
    ownerId,
    transactionRows.map((r) => r.id)
  );
  await deleteStaleById(
    supabase,
    'scheduled_transactions',
    ownerId,
    scheduledRows.map((r) => r.id)
  );
  await deleteStaleAssignments(supabase, ownerId, assignmentRows);
  await deleteStaleById(
    supabase,
    'categories',
    ownerId,
    categoryRows.map((r) => r.id)
  );
  await deleteStaleById(
    supabase,
    'category_groups',
    ownerId,
    groupRows.map((r) => r.id)
  );
  await deleteStaleById(
    supabase,
    'accounts',
    ownerId,
    accountRows.map((r) => r.id)
  );

  return { updatedAt: nowIso };
}

/** Serialize concurrent state writes per owner so autosaves cannot overlap stale deletes. */
export function saveBudgetState(state, ownerId = getOwnerId(), options = {}) {
  const prev = writeQueues.get(ownerId) || Promise.resolve();
  const next = prev.catch(() => undefined).then(() => performSaveBudgetState(state, ownerId, options));
  writeQueues.set(ownerId, next);
  return next;
}

async function countRows(supabase, table, ownerId) {
  const res = await supabase
    .from(table)
    .select('*', { count: 'exact', head: true })
    .eq('owner_id', ownerId);
  if (res.error) {
    const err = new Error(`Supabase ${table} count failed: ${res.error.message}`);
    err.code = res.error.code || 'SUPABASE_ERROR';
    throw err;
  }
  return res.count ?? 0;
}

export async function getDbStats(ownerId = getOwnerId()) {
  const supabase = getSupabaseClient();
  const [
    accounts,
    categoryGroups,
    categories,
    assignments,
    transactions,
    scheduledTransactions,
    settingsRes,
  ] = await Promise.all([
    countRows(supabase, 'accounts', ownerId),
    countRows(supabase, 'category_groups', ownerId),
    countRows(supabase, 'categories', ownerId),
    countRows(supabase, 'assignments', ownerId),
    countRows(supabase, 'transactions', ownerId),
    countRows(supabase, 'scheduled_transactions', ownerId),
    supabase
      .from('budget_settings')
      .select('updated_at')
      .eq('owner_id', ownerId)
      .maybeSingle(),
  ]);

  const settings = throwIfError(settingsRes, 'budget_settings stats read');

  return {
    backend: 'supabase',
    ownerId,
    accounts,
    categoryGroups,
    categories,
    assignments,
    transactions,
    scheduledTransactions,
    updatedAt: settings?.updated_at ?? null,
  };
}
