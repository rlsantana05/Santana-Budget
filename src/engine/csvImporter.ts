import type { BudgetState } from '../types/budget.ts';
import { addDaysISO } from './cashFlowEngine.ts';
import { buildPayeeCategoryMemory } from './quickAddParser.ts';

export type CsvPreset = 'chase_checking' | 'chase_credit' | 'apple_card' | 'generic';

export interface CsvColumnMapping {
  dateCol: number;
  descriptionCol: number;
  amountCol: number;
  categoryCol: number | null;
  invertSign: boolean;
}

export interface ImportPreviewRow {
  rowIndex: number;
  date: string;
  rawDescription: string;
  payee: string;
  amountCents: number;
  categoryId: string | null;
  csvCategory: string;
  isDuplicate: boolean;
  selected: boolean;
}

export function parseCsvText(raw: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (inQuotes) {
      if (ch === '"' && raw[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\n') {
      row.push(field.trim());
      field = '';
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
    } else if (ch !== '\r') {
      field += ch;
    }
  }
  row.push(field.trim());
  if (row.some((c) => c !== '')) rows.push(row);

  return rows;
}

export function detectCsvPreset(headers: string[]): {
  preset: CsvPreset;
  label: string;
  mapping: CsvColumnMapping;
} {
  const lower = headers.map((h) => h.trim().toLowerCase());
  const findCol = (candidates: string[]): number => lower.findIndex(
    (h) => candidates.some((c) => h === c || h.includes(c)),
  );

  // Chase Checking CSV: Details, Posting Date, Description, Amount, Type, Balance, Check or Slip #
  if (lower.includes('posting date') && lower.includes('description') && lower.includes('amount')) {
    return {
      preset: 'chase_checking',
      label: 'Chase Checking',
      mapping: {
        dateCol: lower.indexOf('posting date'),
        descriptionCol: lower.indexOf('description'),
        amountCol: lower.indexOf('amount'),
        categoryCol: null,
        invertSign: false,
      },
    };
  }

  // Chase Credit Card CSV: Transaction Date, Post Date, Description, Category, Type, Amount
  if (lower.includes('transaction date') && lower.includes('description') && lower.includes('amount')) {
    const catIdx = lower.indexOf('category');
    return {
      preset: 'chase_credit',
      label: 'Chase Credit',
      mapping: {
        dateCol: lower.indexOf('transaction date'),
        descriptionCol: lower.indexOf('description'),
        amountCol: lower.indexOf('amount'),
        categoryCol: catIdx >= 0 ? catIdx : null,
        invertSign: false,
      },
    };
  }

  // Apple Card CSV: Transaction Date, Clearing Date, Description, Merchant, Category, Type, Amount (USD)
  if (lower.includes('amount (usd)') && lower.includes('merchant')) {
    const catIdx = lower.indexOf('category');
    return {
      preset: 'apple_card',
      label: 'Apple Card',
      mapping: {
        dateCol: Math.max(0, findCol(['transaction date', 'date'])),
        descriptionCol: lower.indexOf('merchant'),
        amountCol: lower.indexOf('amount (usd)'),
        categoryCol: catIdx >= 0 ? catIdx : null,
        invertSign: true,
      },
    };
  }

  const dateCol = Math.max(0, findCol(['date', 'posted']));
  const descriptionCol = Math.max(0, findCol(['description', 'merchant', 'payee', 'name', 'memo']));
  const amountCol = Math.max(0, findCol(['amount', 'total', 'value']));
  const catCol = findCol(['category', 'type']);

  return {
    preset: 'generic',
    label: 'Generic CSV',
    mapping: {
      dateCol,
      descriptionCol: descriptionCol === dateCol && headers.length > 1 ? 1 : descriptionCol,
      amountCol: amountCol === dateCol && headers.length > 2 ? 2 : amountCol,
      categoryCol: catCol >= 0 ? catCol : null,
      invertSign: false,
    },
  };
}

export function normalizeCsvDate(raw: string): string | null {
  const s = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;

  const slash = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/.exec(s);
  if (slash) {
    const [, m, d, y] = slash;
    const year = y.length === 2 ? `20${y}` : y;
    return `${year}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }
  return null;
}

function toTitleCase(str: string): string {
  return str
    .toLowerCase()
    .replace(/\b([a-z])/g, (m) => m.toUpperCase())
    .replace(/\b(Ny|Fl|Us|Atm|Bjs|Cvs|Ups|Usps|Hulu|Aaa|Fpl)\b/gi, (m) => m.toUpperCase());
}

const KNOWN_MERCHANT_RULES: [string, string][] = [
  ['APPLE.COM', 'Apple Services'],
  ['PUBLIX', 'Publix'],
  ['TRADER JOE', "Trader Joe's"],
  ['COSTCO', 'Costco'],
  ['WALMART', 'Walmart'],
  ['WM SUPERCENTER', 'Walmart'],
  ['TARGET', 'Target'],
  ['ALDI', 'Aldi'],
  ['AMAZON', 'Amazon'],
  ['AMZN', 'Amazon'],
  ['STARBUCKS', 'Starbucks'],
  ['DUNKIN', "Dunkin'"],
  ['CHICK-FIL-A', 'Chick-fil-A'],
  ['CHIPOTLE', 'Chipotle'],
  ['HOME DEPOT', 'The Home Depot'],
  ['LOWES', "Lowe's"],
  ["LOWE'S", "Lowe's"],
  ['WAWA', 'Wawa'],
  ['SUNPASS', 'SunPass Tolls'],
];

export function cleanBankDescription(rawDesc: string, amountCents: number): string {
  const desc = rawDesc.replace(/\s+/g, ' ').trim();
  const upper = desc.toUpperCase();

  if (upper.includes('ZELLE')) {
    return amountCents >= 0 ? 'Zelle Transfer (Received)' : 'Zelle Transfer (Sent)';
  }
  if (upper.includes('VENMO')) {
    return amountCents >= 0 ? 'Venmo Transfer (Received)' : 'Venmo Transfer (Sent)';
  }
  if (upper.includes('PAYROLL') || upper.includes('DIRECT DEP') || upper.includes('SALARY')) {
    return 'Payroll Direct Deposit';
  }
  if (upper.includes('PAYMENT TO CHASE CARD') || upper.includes('CHASE CREDIT CRD')) {
    return 'Credit Card Payment';
  }

  for (const [needle, label] of KNOWN_MERCHANT_RULES) {
    if (upper.includes(needle)) return label;
  }

  const stripped = desc
    .replace(/\b(PPD|WEB|ACH|POS|DEBIT|PURCHASE|RECURRING)\b/gi, '')
    .replace(/#?\d{4,}/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  return toTitleCase(stripped || desc);
}

function parseCsvAmountCents(raw: string, invertSign: boolean): number | null {
  const cleaned = raw.trim().replace(/[$,\s]/g, '');
  if (!cleaned) return null;
  const num = Number.parseFloat(cleaned);
  if (!Number.isFinite(num) || num === 0) return null;
  const signed = invertSign ? -num : num;
  return Math.round(signed * 100);
}

export function prepareImportPreview(
  dataRows: string[][],
  mapping: CsvColumnMapping,
  accountId: string,
  state: BudgetState,
): ImportPreviewRow[] {
  const existingForAccount = state.transactions.filter((tx) => tx.accountId === accountId);
  const exactSignatures = new Set(
    existingForAccount.map((tx) => `${tx.date}|${tx.amount}`),
  );
  const nearSignatures = existingForAccount.map((tx) => ({
    date: tx.date,
    amount: tx.amount,
    prefix: tx.payee.trim().toLowerCase().slice(0, 6),
  }));

  const payeeMemory = buildPayeeCategoryMemory(state.transactions);
  const selectableCategories = state.categories.filter((c) => !c.isCreditCardPayment);
  const catByName = new Map(
    selectableCategories.map((c) => [c.name.trim().toLowerCase(), c.id]),
  );

  const preview: ImportPreviewRow[] = [];

  dataRows.forEach((cols, rowIndex) => {
    const rawDate = cols[mapping.dateCol] ?? '';
    const date = normalizeCsvDate(rawDate);
    const rawDescription = cols[mapping.descriptionCol] ?? '';
    const rawAmount = cols[mapping.amountCol] ?? '';
    const amountCents = parseCsvAmountCents(rawAmount, mapping.invertSign);

    if (!date || !rawDescription || amountCents === null) return;

    const payee = cleanBankDescription(rawDescription, amountCents);
    const csvCategory = mapping.categoryCol !== null ? (cols[mapping.categoryCol] ?? '') : '';

    const exactDup = exactSignatures.has(`${date}|${amountCents}`);
    const payeePrefix = payee.toLowerCase().slice(0, 6);
    const prevDay = addDaysISO(date, -1);
    const nextDay = addDaysISO(date, 1);
    const nearDup = nearSignatures.some(
      (n) => n.amount === amountCents
        && (n.date === date || n.date === prevDay || n.date === nextDay)
        && n.prefix.length >= 4
        && n.prefix === payeePrefix,
    );
    const isDuplicate = exactDup || nearDup;

    let categoryId: string | null = null;
    if (amountCents < 0) {
      const memMatch = payeeMemory.get(payee.toLowerCase());
      if (memMatch) {
        categoryId = memMatch;
      } else if (csvCategory) {
        const directCat = catByName.get(csvCategory.trim().toLowerCase());
        if (directCat) categoryId = directCat;
      }
    }

    preview.push({
      rowIndex,
      date,
      rawDescription,
      payee,
      amountCents,
      categoryId,
      csvCategory,
      isDuplicate,
      selected: !isDuplicate,
    });
  });

  return preview.sort((a, b) => b.date.localeCompare(a.date));
}
