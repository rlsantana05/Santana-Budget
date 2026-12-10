import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  BudgetSnapshot,
  PersistedTransactionRow,
  StoreAccount,
  StoreCategory,
  StoreCategoryGroup,
  StoreScheduledTransaction,
  StoreTransaction,
} from './engine.ts';

const PAGE_SIZE = 1000;

function mapDbTransaction(row: Record<string, unknown>): StoreTransaction {
  return {
    id: String(row.id),
    accountId: String(row.account_id),
    date: String(row.date),
    payee: String(row.payee),
    categoryId: row.category_id ? String(row.category_id) : null,
    memo: row.memo ? String(row.memo) : '',
    amount: Number(row.amount),
    cleared: String(row.cleared),
    reviewed:
      row.reviewed !== null && row.reviewed !== undefined
        ? Boolean(row.reviewed)
        : undefined,
    transferAccountId: row.transfer_account_id ? String(row.transfer_account_id) : null,
    transferTransactionId: row.transfer_transaction_id ? String(row.transfer_transaction_id) : null,
    splits: Array.isArray(row.splits) ? (row.splits as StoreTransaction['splits']) : null,
    idempotencyKey: row.idempotency_key ? String(row.idempotency_key) : null,
    occurredAt: row.occurred_at ? String(row.occurred_at) : null,
    linkedBillId: row.linked_bill_id ? String(row.linked_bill_id) : null,
    cashSweptCents:
      row.cash_swept_cents !== null && row.cash_swept_cents !== undefined
        ? Number(row.cash_swept_cents)
        : 0,
  };
}

async function fetchPaged(
  supabase: SupabaseClient,
  table: string,
  ownerId: string,
  orderCol: string,
  ascending: boolean,
): Promise<Array<Record<string, unknown>>> {
  const rows: Array<Record<string, unknown>> = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const res = await supabase
      .from(table)
      .select('*')
      .eq('owner_id', ownerId)
      .order(orderCol, { ascending })
      .range(from, from + PAGE_SIZE - 1);
    if (res.error) throw new Error(`Supabase ${table} query failed: ${res.error.message}`);
    const page = (res.data || []) as Array<Record<string, unknown>>;
    rows.push(...page);
    if (page.length < PAGE_SIZE) break;
  }
  return rows;
}

export async function loadBudgetSnapshot(
  supabase: SupabaseClient,
  ownerId: string,
): Promise<BudgetSnapshot> {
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
      .select('budget_name,paycheck_plans')
      .eq('owner_id', ownerId)
      .maybeSingle(),
    supabase
      .from('accounts')
      .select('*')
      .eq('owner_id', ownerId)
      .order('created_at', { ascending: true }),
    supabase
      .from('category_groups')
      .select('*')
      .eq('owner_id', ownerId)
      .order('sort_order', { ascending: true }),
    supabase
      .from('categories')
      .select('*')
      .eq('owner_id', ownerId)
      .order('sort_order', { ascending: true }),
    supabase
      .from('scheduled_transactions')
      .select('*')
      .eq('owner_id', ownerId)
      .order('next_date', { ascending: true }),
    fetchPaged(supabase, 'assignments', ownerId, 'month', true),
    fetchPaged(supabase, 'transactions', ownerId, 'date', false),
  ]);

  if (settingsRes.error) throw new Error(`budget_settings failed: ${settingsRes.error.message}`);
  if (accountsRes.error) throw new Error(`accounts failed: ${accountsRes.error.message}`);
  if (groupsRes.error) throw new Error(`category_groups failed: ${groupsRes.error.message}`);
  if (categoriesRes.error) throw new Error(`categories failed: ${categoriesRes.error.message}`);
  if (scheduledRes.error) {
    throw new Error(`scheduled_transactions failed: ${scheduledRes.error.message}`);
  }

  const accounts: StoreAccount[] = (accountsRes.data || []).map((r) => ({
    id: String(r.id),
    name: String(r.name),
    type: String(r.type),
    closed: Boolean(r.closed),
    includeInBudget:
      r.include_in_budget !== null && r.include_in_budget !== undefined
        ? Boolean(r.include_in_budget)
        : true,
    safetyCushion:
      r.safety_cushion !== null && r.safety_cushion !== undefined
        ? Number(r.safety_cushion)
        : undefined,
    linkedPaymentCategoryId: r.linked_payment_category_id
      ? String(r.linked_payment_category_id)
      : null,
    createdAt: r.created_at ? String(r.created_at) : undefined,
  }));

  const categoryGroups: StoreCategoryGroup[] = (groupsRes.data || []).map((r) => ({
    id: String(r.id),
    name: String(r.name),
    sortOrder: Number(r.sort_order),
    isIncomeGroup: Boolean(r.is_income_group),
    isCreditCardGroup: Boolean(r.is_credit_card_group),
  }));

  const categories: StoreCategory[] = (categoriesRes.data || []).map((r) => ({
    id: String(r.id),
    groupId: String(r.group_id),
    name: String(r.name),
    sortOrder: Number(r.sort_order),
    tier: r.tier ? String(r.tier) : null,
    dueDay: r.due_day !== null && r.due_day !== undefined ? Number(r.due_day) : null,
    isCreditCardPayment: Boolean(r.is_credit_card_payment),
    linkedAccountId: r.linked_account_id ? String(r.linked_account_id) : null,
    target: r.target ? (r.target as StoreCategory['target']) : null,
  }));

  const assignments: Record<string, Record<string, number>> = {};
  for (const row of assignmentRows) {
    const month = String(row.month);
    const catId = String(row.category_id);
    if (!assignments[month]) assignments[month] = {};
    assignments[month][catId] = Number(row.amount);
  }

  const scheduledTransactions: StoreScheduledTransaction[] = (scheduledRes.data || []).map((r) => ({
    id: String(r.id),
    accountId: String(r.account_id),
    payee: String(r.payee),
    categoryId: r.category_id ? String(r.category_id) : null,
    memo: r.memo ? String(r.memo) : '',
    amount: Number(r.amount),
    frequency: String(r.frequency),
    nextDate: String(r.next_date),
    autoPost: Boolean(r.auto_post),
    paused: Boolean(r.paused),
    transferAccountId: r.transfer_account_id ? String(r.transfer_account_id) : null,
  }));

  const transactions = transactionRows.map(mapDbTransaction);

  return {
    ownerId,
    budgetName: settingsRes.data?.budget_name ? String(settingsRes.data.budget_name) : 'Santana Budget',
    accounts,
    categoryGroups,
    categories,
    assignments,
    transactions,
    scheduledTransactions,
    paycheckPlans: (settingsRes.data?.paycheck_plans as BudgetSnapshot['paycheckPlans']) ?? null,
  };
}

export async function findTransactionByIdempotencyKey(
  supabase: SupabaseClient,
  ownerId: string,
  idempotencyKey: string,
): Promise<StoreTransaction | null> {
  const res = await supabase
    .from('transactions')
    .select('*')
    .eq('owner_id', ownerId)
    .eq('idempotency_key', idempotencyKey)
    .maybeSingle();

  if (res.error) {
    throw new Error(`Idempotency lookup failed: ${res.error.message}`);
  }
  return res.data ? mapDbTransaction(res.data as Record<string, unknown>) : null;
}

export async function insertTransactionRows(
  supabase: SupabaseClient,
  rows: PersistedTransactionRow[],
): Promise<{ inserted: boolean; existing: StoreTransaction | null }> {
  if (rows.length === 0) {
    return { inserted: false, existing: null };
  }

  const res = await supabase.from('transactions').insert(rows);
  if (!res.error) {
    const bumpRes = await supabase
      .from('budget_settings')
      .update({ updated_at: new Date().toISOString() })
      .eq('owner_id', rows[0].owner_id);
    if (bumpRes.error) {
      throw new Error(`Failed to bump budget_settings updated_at: ${bumpRes.error.message}`);
    }
    return { inserted: true, existing: null };
  }

  // Handle race-condition duplicate idempotency_key cleanly as deduplicated.
  if (res.error.code === '23505') {
    const primary = rows[0];
    const existing = await findTransactionByIdempotencyKey(
      supabase,
      primary.owner_id,
      primary.idempotency_key,
    );
    return { inserted: false, existing };
  }

  throw new Error(`Transaction insert failed: ${res.error.message}`);
}
