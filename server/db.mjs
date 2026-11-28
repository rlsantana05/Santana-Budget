import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DEFAULT_DB_PATH = path.resolve(
  path.dirname(new URL(import.meta.url).pathname),
  '../data/santana-budget.sqlite'
);

let dbInstance = null;

export function getDbPath() {
  return process.env.SANTANA_DB_PATH || DEFAULT_DB_PATH;
}

export function openDb() {
  if (dbInstance) return dbInstance;
  const dbPath = getDbPath();
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = OFF;');
  initSchema(db);
  dbInstance = db;
  return db;
}

function initSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS budget_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      closed INTEGER NOT NULL DEFAULT 0,
      include_in_budget INTEGER NOT NULL DEFAULT 1,
      linked_payment_category_id TEXT,
      last_reconciled_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS category_groups (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      sort_order INTEGER NOT NULL,
      is_income_group INTEGER NOT NULL DEFAULT 0,
      is_credit_card_group INTEGER NOT NULL DEFAULT 0,
      collapsed INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY,
      group_id TEXT NOT NULL,
      name TEXT NOT NULL,
      sort_order INTEGER NOT NULL,
      is_credit_card_payment INTEGER NOT NULL DEFAULT 0,
      linked_account_id TEXT,
      target_json TEXT,
      note TEXT
    );

    CREATE TABLE IF NOT EXISTS assignments (
      month TEXT NOT NULL,
      category_id TEXT NOT NULL,
      amount INTEGER NOT NULL,
      PRIMARY KEY (month, category_id)
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL,
      date TEXT NOT NULL,
      payee TEXT NOT NULL,
      category_id TEXT,
      memo TEXT NOT NULL DEFAULT '',
      amount INTEGER NOT NULL,
      cleared TEXT NOT NULL DEFAULT 'cleared',
      transfer_account_id TEXT,
      transfer_transaction_id TEXT,
      splits_json TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_tx_date ON transactions(date DESC);
    CREATE INDEX IF NOT EXISTS idx_tx_account ON transactions(account_id);
    CREATE INDEX IF NOT EXISTS idx_tx_category ON transactions(category_id);
  `);

  // Safe migration for existing DBs created before is_income_group / include_in_budget existed
  const grpCols = db.prepare('PRAGMA table_info(category_groups)').all();
  if (!grpCols.some((c) => c.name === 'is_income_group')) {
    db.exec('ALTER TABLE category_groups ADD COLUMN is_income_group INTEGER NOT NULL DEFAULT 0;');
  }
  const accCols = db.prepare('PRAGMA table_info(accounts)').all();
  if (!accCols.some((c) => c.name === 'include_in_budget')) {
    db.exec('ALTER TABLE accounts ADD COLUMN include_in_budget INTEGER NOT NULL DEFAULT 1;');
  }
}

export function hasBudgetData() {
  const db = openDb();
  const row = db.prepare('SELECT COUNT(*) AS count FROM budget_meta').get();
  return Number(row?.count ?? 0) > 0;
}

export function getBudgetState() {
  const db = openDb();
  if (!hasBudgetData()) return null;

  const metaRows = db.prepare('SELECT key, value FROM budget_meta').all();
  const meta = Object.fromEntries(metaRows.map((r) => [r.key, r.value]));

  const accounts = db
    .prepare('SELECT * FROM accounts ORDER BY created_at ASC, id ASC')
    .all()
    .map((r) => ({
      id: r.id,
      name: r.name,
      type: r.type,
      closed: Boolean(r.closed),
      includeInBudget: r.include_in_budget === undefined ? true : Boolean(r.include_in_budget),
      ...(r.linked_payment_category_id ? { linkedPaymentCategoryId: r.linked_payment_category_id } : {}),
      ...(r.last_reconciled_at ? { lastReconciledAt: r.last_reconciled_at } : {}),
      createdAt: r.created_at,
    }));

  const categoryGroups = db
    .prepare('SELECT * FROM category_groups ORDER BY sort_order ASC')
    .all()
    .map((r) => ({
      id: r.id,
      name: r.name,
      sortOrder: Number(r.sort_order),
      ...(r.is_income_group ? { isIncomeGroup: true } : {}),
      ...(r.is_credit_card_group ? { isCreditCardGroup: true } : {}),
      ...(r.collapsed ? { collapsed: true } : {}),
    }));

  const categories = db
    .prepare('SELECT * FROM categories ORDER BY sort_order ASC')
    .all()
    .map((r) => ({
      id: r.id,
      groupId: r.group_id,
      name: r.name,
      sortOrder: Number(r.sort_order),
      ...(r.is_credit_card_payment ? { isCreditCardPayment: true } : {}),
      ...(r.linked_account_id ? { linkedAccountId: r.linked_account_id } : {}),
      ...(r.target_json ? { target: JSON.parse(r.target_json) } : {}),
      ...(r.note ? { note: r.note } : {}),
    }));

  const assignmentRows = db.prepare('SELECT month, category_id, amount FROM assignments').all();
  const assignments = {};
  for (const r of assignmentRows) {
    if (!assignments[r.month]) assignments[r.month] = {};
    assignments[r.month][r.category_id] = Number(r.amount);
  }

  const transactions = db
    .prepare('SELECT * FROM transactions ORDER BY date DESC, id DESC')
    .all()
    .map((r) => ({
      id: r.id,
      accountId: r.account_id,
      date: r.date,
      payee: r.payee,
      categoryId: r.category_id ?? null,
      memo: r.memo ?? '',
      amount: Number(r.amount),
      cleared: r.cleared,
      ...(r.transfer_account_id ? { transferAccountId: r.transfer_account_id } : {}),
      ...(r.transfer_transaction_id ? { transferTransactionId: r.transfer_transaction_id } : {}),
      ...(r.splits_json ? { splits: JSON.parse(r.splits_json) } : {}),
    }));

  return {
    schemaVersion: Number(meta.schemaVersion ?? 1),
    budgetName: meta.budgetName || 'Santana Budget',
    accounts,
    categoryGroups,
    categories,
    assignments,
    transactions,
  };
}

export function saveBudgetState(state) {
  const db = openDb();
  db.exec('BEGIN IMMEDIATE;');
  try {
    db.exec(`
      DELETE FROM budget_meta;
      DELETE FROM accounts;
      DELETE FROM category_groups;
      DELETE FROM categories;
      DELETE FROM assignments;
      DELETE FROM transactions;
    `);

    const insMeta = db.prepare('INSERT INTO budget_meta (key, value) VALUES (?, ?)');
    insMeta.run('schemaVersion', String(state.schemaVersion ?? 1));
    insMeta.run('budgetName', String(state.budgetName || 'Santana Budget'));
    insMeta.run('updatedAt', new Date().toISOString());

    const insAcc = db.prepare(`
      INSERT INTO accounts (id, name, type, closed, include_in_budget, linked_payment_category_id, last_reconciled_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const acc of state.accounts ?? []) {
      insAcc.run(
        acc.id,
        acc.name,
        acc.type,
        acc.closed ? 1 : 0,
        acc.includeInBudget === false ? 0 : 1,
        acc.linkedPaymentCategoryId ?? null,
        acc.lastReconciledAt ?? null,
        acc.createdAt || new Date().toISOString()
      );
    }

    const insGrp = db.prepare(`
      INSERT INTO category_groups (id, name, sort_order, is_income_group, is_credit_card_group, collapsed)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    for (const g of state.categoryGroups ?? []) {
      insGrp.run(
        g.id,
        g.name,
        Number(g.sortOrder ?? 0),
        g.isIncomeGroup ? 1 : 0,
        g.isCreditCardGroup ? 1 : 0,
        g.collapsed ? 1 : 0
      );
    }

    const insCat = db.prepare(`
      INSERT INTO categories (id, group_id, name, sort_order, is_credit_card_payment, linked_account_id, target_json, note)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const c of state.categories ?? []) {
      insCat.run(
        c.id,
        c.groupId,
        c.name,
        Number(c.sortOrder ?? 0),
        c.isCreditCardPayment ? 1 : 0,
        c.linkedAccountId ?? null,
        c.target ? JSON.stringify(c.target) : null,
        c.note ?? null
      );
    }

    const insAssign = db.prepare(`
      INSERT INTO assignments (month, category_id, amount) VALUES (?, ?, ?)
    `);
    for (const [month, catMap] of Object.entries(state.assignments ?? {})) {
      for (const [catId, amt] of Object.entries(catMap ?? {})) {
        if (typeof amt === 'number' && !Number.isNaN(amt)) {
          insAssign.run(month, catId, Math.round(amt));
        }
      }
    }

    const insTx = db.prepare(`
      INSERT INTO transactions (
        id, account_id, date, payee, category_id, memo, amount, cleared,
        transfer_account_id, transfer_transaction_id, splits_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const tx of state.transactions ?? []) {
      insTx.run(
        tx.id,
        tx.accountId,
        tx.date,
        tx.payee ?? '',
        tx.categoryId ?? null,
        tx.memo ?? '',
        Math.round(Number(tx.amount ?? 0)),
        tx.cleared || 'cleared',
        tx.transferAccountId ?? null,
        tx.transferTransactionId ?? null,
        tx.splits && tx.splits.length > 0 ? JSON.stringify(tx.splits) : null
      );
    }

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

export function getDbStats() {
  const db = openDb();
  const accounts = db.prepare('SELECT COUNT(*) AS c FROM accounts').get().c;
  const groups = db.prepare('SELECT COUNT(*) AS c FROM category_groups').get().c;
  const categories = db.prepare('SELECT COUNT(*) AS c FROM categories').get().c;
  const transactions = db.prepare('SELECT COUNT(*) AS c FROM transactions').get().c;
  return {
    dbPath: getDbPath(),
    accounts: Number(accounts),
    categoryGroups: Number(groups),
    categories: Number(categories),
    transactions: Number(transactions),
  };
}
