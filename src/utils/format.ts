export function formatCents(cents: number, options?: { showSign?: boolean; compact?: boolean }): string {
  const isNegative = cents < 0;
  const absDollars = Math.abs(cents) / 100;

  let formatted: string;
  if (options?.compact && absDollars >= 1000) {
    formatted = new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      notation: 'compact',
      maximumFractionDigits: 1,
    }).format(absDollars);
  } else {
    formatted = new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(absDollars);
  }

  if (isNegative) return `-${formatted}`;
  if (options?.showSign && cents > 0) return `+${formatted}`;
  return formatted;
}

export function formatCentsPlain(cents: number): string {
  return (cents / 100).toFixed(2);
}

/**
 * Format integer basis points (10000 = 100.00%) for human display, e.g. 1525 -> "15.3%".
 */
export function formatBps(
  bps: number,
  options?: { signed?: boolean; decimals?: number },
): string {
  const safe = Number.isFinite(bps) ? Math.round(bps) : 0;
  const decimals = options?.decimals ?? (safe % 100 === 0 ? 0 : 1);
  const pct = (Math.abs(safe) / 100).toFixed(decimals);
  if (safe < 0) return `-${pct}%`;
  if (options?.signed && safe > 0) return `+${pct}%`;
  return `${pct}%`;
}

/**
 * Convert integer basis points (clamped 0..10000) to an unsigned CSS width/left percentage string.
 */
export function bpsToCssPercent(bps: number): string {
  const safe = Number.isFinite(bps) ? Math.round(bps) : 0;
  const clamped = Math.max(0, Math.min(10000, safe));
  return `${(clamped / 100).toFixed(2)}%`;
}

/**
 * Pure recursive-descent arithmetic evaluator supporting +, -, *, /, and parentheses.
 * Avoids Function/eval so strict CSP and @typescript-eslint/no-implied-eval stay clean.
 */
function parseArithmeticExpression(expr: string): number | null {
  let pos = 0;

  const parseExpr = (): number => {
    let left = parseTerm();
    while (pos < expr.length && (expr[pos] === '+' || expr[pos] === '-')) {
      const op = expr[pos];
      pos += 1;
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  };

  function parseTerm(): number {
    let left = parseFactor();
    while (pos < expr.length && (expr[pos] === '*' || expr[pos] === '/')) {
      const op = expr[pos];
      pos += 1;
      const right = parseFactor();
      if (op === '/' && right === 0) return Number.NaN;
      left = op === '*' ? left * right : left / right;
    }
    return left;
  }

  function parseFactor(): number {
    if (expr[pos] === '+') {
      pos += 1;
      return parseFactor();
    }
    if (expr[pos] === '-') {
      pos += 1;
      return -parseFactor();
    }
    if (expr[pos] === '(') {
      pos += 1;
      const val = parseExpr();
      if (expr[pos] !== ')') return Number.NaN;
      pos += 1;
      return val;
    }
    const start = pos;
    let hasDot = false;
    while (pos < expr.length && ((expr[pos] >= '0' && expr[pos] <= '9') || expr[pos] === '.')) {
      if (expr[pos] === '.') {
        if (hasDot) return Number.NaN;
        hasDot = true;
      }
      pos += 1;
    }
    if (pos === start) return Number.NaN;
    return Number.parseFloat(expr.slice(start, pos));
  }

  const result = parseExpr();
  if (pos !== expr.length || !Number.isFinite(result)) {
    return null;
  }
  return result;
}

/**
 * Evaluates a user-typed numeric or arithmetic expression for currency inputs.
 * Supports:
 * - Direct numbers: "450", "125.50", "-50"
 * - Relative expressions when starting with + or - and currentCents is provided: "+50", "-20"
 * - Arithmetic expressions: "400/2", "120+35.50", "25*4"
 */
export function evaluateCurrencyExpression(rawInput: string, currentCents?: number): number | null {
  const cleaned = rawInput.trim().replace(/[$,\s]/g, '');
  if (!cleaned) return 0;

  // Check if relative expression like "+50" or "-20.5"
  if (currentCents !== undefined && /^[+-]\d+(\.\d+)?$/.test(cleaned)) {
    const delta = Math.round(parseFloat(cleaned) * 100);
    return currentCents + delta;
  }

  // Validate safe math characters only
  if (!/^[\d.+\-*/()]+$/.test(cleaned)) {
    return null;
  }

  const result = parseArithmeticExpression(cleaned);
  if (result === null) return null;
  return Math.round(result * 100);
}

export function parseMonthKey(month: string): { year: number; monthIndex: number } {
  const [y, m] = month.split('-').map(Number);
  return { year: y, monthIndex: m - 1 };
}

export function toMonthKey(year: number, monthIndex: number): string {
  const d = new Date(year, monthIndex, 1);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function addMonths(month: string, delta: number): string {
  const { year, monthIndex } = parseMonthKey(month);
  return toMonthKey(year, monthIndex + delta);
}

export function monthDiff(fromMonth: string, toMonth: string): number {
  const a = parseMonthKey(fromMonth);
  const b = parseMonthKey(toMonth);
  return (b.year - a.year) * 12 + (b.monthIndex - a.monthIndex);
}

export function formatMonthLabel(month: string, style: 'long' | 'short' = 'long'): string {
  const { year, monthIndex } = parseMonthKey(month);
  const d = new Date(year, monthIndex, 1);
  return d.toLocaleDateString('en-US', {
    month: style === 'long' ? 'long' : 'short',
    year: 'numeric',
  });
}

export function formatShortDate(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatCompactDate(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

export function toDisplayTitleCase(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  return trimmed
    .split(/\s+/)
    .map((word) => {
      if (word.length > 1 && word === word.toUpperCase() && /^[A-Z0-9&]+$/.test(word)) {
        return word;
      }
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(' ');
}

export function getCurrentMonthKey(): string {
  const now = new Date();
  return toMonthKey(now.getFullYear(), now.getMonth());
}

export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getMonthFromDate(dateStr: string): string {
  return dateStr.slice(0, 7);
}

export function generateId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}
