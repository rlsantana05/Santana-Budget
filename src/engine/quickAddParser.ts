import type { BudgetState, Transaction } from '../types/budget.ts';
import { addDaysISO, getPrimaryCheckingAccount } from './cashFlowEngine.ts';

export interface ParsedQuickTransaction {
  amountCents: number | null;
  isIncome: boolean;
  payee: string;
  accountId: string;
  categoryId: string | null;
  date: string;
  matchedAccountName: string | null;
  matchedCategoryName: string | null;
  categorySource: 'explicit' | 'history' | 'default';
}

const IGNORED_PAYEES = new Set([
  'starting balance',
  'reconciliation balance adjustment',
]);

export function buildPayeeCategoryMemory(transactions: Transaction[]): Map<string, string | null> {
  const counts = new Map<string, Map<string, number>>();

  for (const tx of transactions) {
    if (tx.transferAccountId || (tx.splits && tx.splits.length > 0)) continue;
    const normPayee = tx.payee.trim().toLowerCase();
    if (!normPayee || IGNORED_PAYEES.has(normPayee)) continue;

    const catKey = tx.categoryId ?? '__rta__';
    let byCat = counts.get(normPayee);
    if (!byCat) {
      byCat = new Map<string, number>();
      counts.set(normPayee, byCat);
    }
    byCat.set(catKey, (byCat.get(catKey) ?? 0) + 1);
  }

  const best = new Map<string, string | null>();
  for (const [normPayee, byCat] of counts.entries()) {
    let topCatKey = '__rta__';
    let topCount = -1;
    for (const [catKey, count] of byCat.entries()) {
      if (count > topCount) {
        topCount = count;
        topCatKey = catKey;
      }
    }
    best.set(normPayee, topCatKey === '__rta__' ? null : topCatKey);
  }
  return best;
}

function normalizeWords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3);
}

function parseDateToken(token: string, todayISO: string): string | null {
  const lower = token.toLowerCase();
  if (lower === 'today') return todayISO;
  if (lower === 'yesterday') return addDaysISO(todayISO, -1);
  if (/^\d{4}-\d{2}-\d{2}$/.test(token)) return token;
  const slashMatch = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/.exec(token);
  if (slashMatch) {
    const [, mm, dd, yy] = slashMatch;
    let year = todayISO.slice(0, 4);
    if (yy) {
      year = yy.length === 2 ? `20${yy}` : yy;
    }
    return `${year}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`;
  }
  return null;
}

function matchBestEntity<T extends { id: string; name: string }>(
  tokens: string[],
  used: boolean[],
  entities: T[],
): { entity: T; tokenIndex: number } | null {
  let bestEntity: T | null = null;
  let bestIdx = -1;
  let bestScore = 0;

  for (let i = 0; i < tokens.length; i++) {
    if (used[i]) continue;
    const rawTok = tokens[i].toLowerCase().replace(/[^a-z0-9]/g, '');
    if (rawTok.length < 3) continue;

    for (const entity of entities) {
      const entityLower = entity.name.toLowerCase();
      const words = normalizeWords(entity.name);
      let score = 0;

      if (entityLower === rawTok) {
        score = 100 + rawTok.length;
      } else if (words.some((w) => w === rawTok)) {
        score = 60 + rawTok.length;
      } else if (words.some((w) => w.startsWith(rawTok))) {
        score = 30 + rawTok.length;
      }

      if (score > bestScore) {
        bestScore = score;
        bestEntity = entity;
        bestIdx = i;
      }
    }
  }

  if (!bestEntity || bestIdx < 0) return null;
  return { entity: bestEntity, tokenIndex: bestIdx };
}

function formatPayeeText(tokens: string[]): string {
  const joined = tokens.join(' ').trim();
  if (!joined) return '';
  if (joined === joined.toLowerCase()) {
    return joined.replace(/\b([a-z])/g, (m) => m.toUpperCase());
  }
  return joined;
}

export function parseQuickTransaction(
  raw: string,
  state: BudgetState,
  defaultAccountId: string | null,
  todayISO: string,
): ParsedQuickTransaction {
  const tokens = raw.trim().split(/\s+/).filter(Boolean);
  const used = tokens.map(() => false);

  const activeAccounts = state.accounts.filter((a) => !a.closed);
  const fallbackAccountId = (defaultAccountId && activeAccounts.some((a) => a.id === defaultAccountId)
    ? defaultAccountId
    : getPrimaryCheckingAccount(activeAccounts)?.id)
    ?? activeAccounts[0]?.id
    ?? '';

  let absCents: number | null = null;
  let explicitSign: '+' | '-' | null = null;

  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (/^[+-]?\$?\d+(?:,\d{3})*(?:\.\d{1,2})?$/.test(t)) {
      if (t.startsWith('+')) explicitSign = '+';
      else if (t.startsWith('-')) explicitSign = '-';
      const numeric = Number.parseFloat(t.replace(/[+$,]/g, ''));
      if (Number.isFinite(numeric)) {
        absCents = Math.round(Math.abs(numeric) * 100);
        used[i] = true;
        break;
      }
    }
  }

  let date = todayISO;
  for (let i = 0; i < tokens.length; i++) {
    if (used[i]) continue;
    const parsedDate = parseDateToken(tokens[i], todayISO);
    if (parsedDate) {
      date = parsedDate;
      used[i] = true;
      break;
    }
  }

  const accMatch = matchBestEntity(tokens, used, activeAccounts);
  let accountId = fallbackAccountId;
  let matchedAccountName: string | null = null;
  if (accMatch) {
    accountId = accMatch.entity.id;
    matchedAccountName = accMatch.entity.name;
    used[accMatch.tokenIndex] = true;
  }

  const selectableCategories = state.categories.filter((c) => !c.isCreditCardPayment);
  const catMatch = matchBestEntity(tokens, used, selectableCategories);
  const incomeGroupIds = new Set(
    state.categoryGroups.filter((g) => g.isIncomeGroup).map((g) => g.id),
  );

  let categoryId: string | null = null;
  let matchedCategoryName: string | null = null;
  let categorySource: ParsedQuickTransaction['categorySource'] = 'default';
  let isIncome = explicitSign === '+';

  if (catMatch) {
    categoryId = catMatch.entity.id;
    matchedCategoryName = catMatch.entity.name;
    categorySource = 'explicit';
    used[catMatch.tokenIndex] = true;
    if (incomeGroupIds.has(catMatch.entity.groupId) && explicitSign !== '-') {
      isIncome = true;
    }
  }

  const payeeTokens = tokens.filter((_, idx) => !used[idx]);
  const payee = formatPayeeText(payeeTokens);

  if (!catMatch && !isIncome) {
    const memory = buildPayeeCategoryMemory(state.transactions);
    const normPayee = payee.toLowerCase();
    let histCat: string | null | undefined;
    if (normPayee && memory.has(normPayee)) {
      histCat = memory.get(normPayee);
    } else if (normPayee.length >= 3) {
      for (const [known, cat] of memory.entries()) {
        if (known.includes(normPayee) || normPayee.includes(known)) {
          histCat = cat;
          break;
        }
      }
    }

    if (histCat !== undefined && histCat !== null) {
      const catObj = selectableCategories.find((c) => c.id === histCat);
      if (catObj) {
        categoryId = catObj.id;
        matchedCategoryName = catObj.name;
        categorySource = 'history';
      }
    } else if (!catMatch) {
      const firstRegular = selectableCategories.find((c) => !incomeGroupIds.has(c.groupId));
      if (firstRegular) {
        categoryId = firstRegular.id;
        matchedCategoryName = firstRegular.name;
      }
    }
  }

  let amountCents: number | null = null;
  if (absCents !== null) {
    amountCents = isIncome ? absCents : -absCents;
  }

  return {
    amountCents,
    isIncome,
    payee,
    accountId,
    categoryId: isIncome && categorySource !== 'explicit' ? null : categoryId,
    date,
    matchedAccountName,
    matchedCategoryName,
    categorySource,
  };
}
