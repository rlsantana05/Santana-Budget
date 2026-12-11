import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  FileSpreadsheet,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { Checkbox, CheckboxIndicator } from '@ui-sdk/react/checkbox';
import {
  Drawer,
  DrawerBackdrop,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerHandle,
  DrawerTitle,
} from '@ui-sdk/react/drawer';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectItemIndicator,
  SelectTrigger,
  SelectValue,
} from '@ui-sdk/react/select';
import {
  type QuickStartInput,
  summarizeQuickStartDraft,
} from '../../engine/onboardingEngine';
import { addDaysISO } from '../../engine/cashFlowEngine';
import type { ScheduleFrequency } from '../../types/budget';
import { useBudget } from '../../store/BudgetContext';
import {
  evaluateCurrencyExpression,
  formatCents,
  generateId,
  getTodayISO,
} from '../../utils/format';
import { DatePickerField } from '../ui/DatePickerField';

interface BillRowDraft {
  id: string;
  enabled: boolean;
  name: string;
  amountStr: string;
  dueDay: number;
}

const DEFAULT_BILLS: BillRowDraft[] = [
  {
    id: 'qb_rent', enabled: true, name: 'Rent / Mortgage', amountStr: '1850', dueDay: 1,
  },
  {
    id: 'qb_electric', enabled: true, name: 'Electric & Gas', amountStr: '135', dueDay: 15,
  },
  {
    id: 'qb_internet', enabled: true, name: 'Internet & Phone', amountStr: '110', dueDay: 18,
  },
  {
    id: 'qb_insurance', enabled: true, name: 'Insurance', amountStr: '165', dueDay: 22,
  },
  {
    id: 'qb_subs', enabled: true, name: 'Subscriptions', amountStr: '45', dueDay: 28,
  },
];

const FREQUENCY_OPTIONS: Array<{ value: ScheduleFrequency; label: string }> = [
  { value: 'weekly', label: 'Weekly' },
  { value: 'biweekly', label: 'Every 2 weeks' },
  { value: 'semimonthly', label: 'Twice a month' },
  { value: 'monthly', label: 'Monthly' },
];

function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = useState<boolean>(() => (
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 640px)').matches : true
  ));

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 640px)');
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return isDesktop;
}

export const QuickSwapDrawer: React.FC = () => {
  const {
    isQuickSwapOpen,
    setIsQuickSwapOpen,
    applyQuickSwap,
    openCsvImport,
  } = useBudget();

  const isDesktop = useIsDesktop();
  const todayISO = getTodayISO();

  const [checkingStr, setCheckingStr] = useState('3200');
  const [savingsStr, setSavingsStr] = useState('5000');
  const [paycheckStr, setPaycheckStr] = useState('2450');
  const [paycheckFrequency, setPaycheckFrequency] = useState<ScheduleFrequency>('biweekly');
  const [nextPaydayISO, setNextPaydayISO] = useState(() => addDaysISO(todayISO, 7));
  const [bills, setBills] = useState<BillRowDraft[]>(DEFAULT_BILLS);
  const [error, setError] = useState('');

  const quickStartInput: QuickStartInput = useMemo(() => {
    const checkingCents = Math.max(0, evaluateCurrencyExpression(checkingStr) ?? 0);
    const savingsCents = Math.max(0, evaluateCurrencyExpression(savingsStr) ?? 0);
    const paycheckAmountCents = Math.max(0, evaluateCurrencyExpression(paycheckStr) ?? 0);
    const fixedBills = bills
      .filter((b) => b.enabled && b.name.trim().length > 0)
      .map((b) => ({
        name: b.name.trim(),
        amountCents: Math.max(0, evaluateCurrencyExpression(b.amountStr) ?? 0),
        dueDay: Math.max(1, Math.min(31, Math.trunc(b.dueDay) || 1)),
      }))
      .filter((b) => b.amountCents > 0);

    return {
      checkingCents,
      savingsCents,
      paycheckAmountCents,
      paycheckFrequency,
      nextPaydayISO: nextPaydayISO || todayISO,
      fixedBills,
      asOfDate: todayISO,
    };
  }, [checkingStr, savingsStr, paycheckStr, paycheckFrequency, nextPaydayISO, bills, todayISO]);

  const draftSummary = useMemo(
    () => summarizeQuickStartDraft(quickStartInput),
    [quickStartInput],
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const checkingParsed = evaluateCurrencyExpression(checkingStr);
    const savingsParsed = evaluateCurrencyExpression(savingsStr);
    const paycheckParsed = evaluateCurrencyExpression(paycheckStr);

    if (checkingParsed === null || checkingParsed < 0) {
      setError('Enter a valid Checking balance ($0 or higher).');
      return;
    }
    if (savingsParsed === null || savingsParsed < 0) {
      setError('Enter a valid Savings balance ($0 or higher).');
      return;
    }
    if (paycheckParsed === null || paycheckParsed < 0) {
      setError('Enter a valid Net Paycheck amount ($0 or higher).');
      return;
    }

    applyQuickSwap(quickStartInput);
    setIsQuickSwapOpen(false);
  };

  return (
    <Drawer
      open={isQuickSwapOpen}
      onOpenChange={setIsQuickSwapOpen}
      side={isDesktop ? 'right' : 'bottom'}
      snapPoints={isDesktop ? undefined : [0.92]}
      defaultSnapPoint={isDesktop ? undefined : 0.92}
      modal
      preventEdgeSwipe={isDesktop}
    >
      <DrawerBackdrop className="fixed inset-0 z-50 bg-black/35 dark:bg-black/60 backdrop-blur-xs transition-opacity duration-150 data-starting-style:opacity-0 data-ending-style:opacity-0" />
      <DrawerContent
        className={
          isDesktop
            ? 'fixed inset-y-0 right-0 z-50 w-[500px] max-w-[92vw] h-full rounded-l-[12px] bg-[var(--surface)] border-l border-[var(--border)] shadow-[var(--shadow-sheet)] flex flex-col outline-none text-[var(--text-primary)]'
            : 'fixed inset-x-0 bottom-0 z-50 h-[92dvh] max-h-[92dvh] rounded-t-[16px] bg-[var(--surface)] border-t border-[var(--border)] shadow-[var(--shadow-sheet)] flex flex-col outline-none text-[var(--text-primary)]'
        }
      >
        {!isDesktop && (
          <div className="pt-2.5 pb-1 flex justify-center shrink-0">
            <DrawerHandle
              aria-label="Resize drawer"
              className="w-9 h-1 rounded-full bg-[var(--border-strong)]"
            />
          </div>
        )}

        {/* Sticky Header */}
        <div className="px-5 py-4 border-b border-[var(--border)] flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-[6px] bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <DrawerTitle className="font-display text-[17px] font-semibold text-[var(--text-primary)] truncate">
                Switch to My Numbers
              </DrawerTitle>
              <DrawerDescription className="text-[12px] text-[var(--text-secondary)]">
                3 quick inputs to replace demo data with your live cash-flow plan
              </DrawerDescription>
            </div>
          </div>
          <DrawerClose
            aria-label="Close quick setup drawer"
            className="p-2 rounded-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--control-bg)] apple-transition shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </DrawerClose>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="min-h-0 flex-1 flex flex-col">
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 space-y-5">
            {/* Live Summary Strip */}
            <div className="rounded-[10px] bg-[var(--surface-nested)] border border-[var(--border)] p-3.5 grid grid-cols-3 gap-2 text-[12px]">
              <div>
                <div className="text-[11px] text-[var(--text-tertiary)]">Starting Cash</div>
                <div className="font-mono-num text-[14px] font-semibold text-[var(--text-primary)] mt-0.5">
                  {formatCents(draftSummary.totalCashCents)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[var(--text-tertiary)]">Fixed Bills</div>
                <div className="font-mono-num text-[14px] font-semibold text-[var(--text-primary)] mt-0.5">
                  {formatCents(draftSummary.totalFixedBillsCents)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[var(--text-tertiary)]">After Bills</div>
                <div
                  className={`font-mono-num text-[14px] font-semibold mt-0.5 ${
                    draftSummary.remainingAfterBillsCents >= 0
                      ? 'text-[var(--positive)]'
                      : 'text-[var(--danger)]'
                  }`}
                >
                  {formatCents(draftSummary.remainingAfterBillsCents)}
                </div>
              </div>
            </div>

            {/* 1. Starting Cash Balances */}
            <section className="space-y-2.5">
              <div className="text-[12px] font-semibold uppercase tracking-[0.04em] text-[var(--text-tertiary)]">
                1 · Starting Cash
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="qs-checking"
                    className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
                  >
                    Checking Balance
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-secondary)] font-mono-num text-[13px]">
                      $
                    </span>
                    <input
                      id="qs-checking"
                      type="text"
                      inputMode="decimal"
                      value={checkingStr}
                      onChange={(e) => {
                        setCheckingStr(e.target.value);
                        setError('');
                      }}
                      className="w-full pl-6 pr-3 py-2 rounded-[6px] bg-[var(--surface-nested)] border border-[var(--border)] font-mono-num text-[13.5px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="qs-savings"
                    className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
                  >
                    Savings Balance (optional)
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-secondary)] font-mono-num text-[13px]">
                      $
                    </span>
                    <input
                      id="qs-savings"
                      type="text"
                      inputMode="decimal"
                      value={savingsStr}
                      onChange={(e) => {
                        setSavingsStr(e.target.value);
                        setError('');
                      }}
                      className="w-full pl-6 pr-3 py-2 rounded-[6px] bg-[var(--surface-nested)] border border-[var(--border)] font-mono-num text-[13.5px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                    />
                  </div>
                </div>
              </div>
            </section>

            {/* 2. Net Paycheck & Frequency */}
            <section className="space-y-2.5">
              <div className="text-[12px] font-semibold uppercase tracking-[0.04em] text-[var(--text-tertiary)]">
                2 · Net Paycheck &amp; Cadence
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label
                    htmlFor="qs-paycheck"
                    className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
                  >
                    Net Paycheck
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-secondary)] font-mono-num text-[13px]">
                      $
                    </span>
                    <input
                      id="qs-paycheck"
                      type="text"
                      inputMode="decimal"
                      value={paycheckStr}
                      onChange={(e) => {
                        setPaycheckStr(e.target.value);
                        setError('');
                      }}
                      className="w-full pl-6 pr-2.5 py-2 rounded-[6px] bg-[var(--surface-nested)] border border-[var(--border)] font-mono-num text-[13.5px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                    />
                  </div>
                </div>

                <div>
                  <span className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
                    Frequency
                  </span>
                  <Select
                    value={paycheckFrequency}
                    onValueChange={(val) => {
                      if (val === 'weekly' || val === 'biweekly' || val === 'semimonthly' || val === 'monthly') {
                        setPaycheckFrequency(val);
                      }
                    }}
                  >
                    <SelectTrigger
                      aria-label="Paycheck frequency"
                      className="w-full px-3 py-2 rounded-[6px] bg-[var(--surface-nested)] border border-[var(--border)] text-[13px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent
                      sideOffset={4}
                      className="z-[60] rounded-[8px] bg-[var(--surface)] border border-[var(--border)] p-1 shadow-[var(--shadow-popover)]"
                    >
                      {FREQUENCY_OPTIONS.map((opt) => (
                        <SelectItem
                          key={opt.value}
                          value={opt.value}
                          label={opt.label}
                          className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[4px] text-[12.5px] text-[var(--text-primary)] data-highlighted:bg-[var(--row-hover)] cursor-pointer outline-none"
                        >
                          <span>{opt.label}</span>
                          <SelectItemIndicator>
                            <Check className="w-3.5 h-3.5 text-[var(--accent)]" />
                          </SelectItemIndicator>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <label
                    htmlFor="qs-payday"
                    className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
                  >
                    Next Payday
                  </label>
                  <DatePickerField
                    id="qs-payday"
                    value={nextPaydayISO}
                    onChange={setNextPaydayISO}
                    ariaLabel="Next Payday"
                  />
                </div>
              </div>
            </section>

            {/* 3. Fixed Monthly Essentials */}
            <section className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-semibold uppercase tracking-[0.04em] text-[var(--text-tertiary)]">
                  3 · Fixed Monthly Essentials
                </span>
                <button
                  type="button"
                  onClick={() => setBills((prev) => [
                    ...prev,
                    {
                      id: generateId('qb'),
                      enabled: true,
                      name: '',
                      amountStr: '',
                      dueDay: 1,
                    },
                  ])}
                  className="inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--accent)] hover:underline"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Add essential</span>
                </button>
              </div>

              <div className="space-y-2">
                {bills.map((bill, idx) => (
                  <div
                    key={bill.id}
                    className="grid grid-cols-[24px_1fr_88px_62px_28px] items-center gap-2 p-2 rounded-[6px] bg-[var(--surface-nested)] border border-[var(--border-subtle)]"
                  >
                    <Checkbox
                      checked={bill.enabled}
                      aria-label={`Enable ${bill.name || `bill ${idx + 1}`}`}
                      onCheckedChange={(checked) => {
                        setBills((prev) => prev.map((b, i) => (
                          i === idx ? { ...b, enabled: Boolean(checked) } : b
                        )));
                      }}
                      className="w-4 h-4 rounded-[4px] border border-[var(--border-strong)] bg-[var(--surface)] flex items-center justify-center data-checked:bg-[var(--accent)] data-checked:border-[var(--accent)]"
                    >
                      <CheckboxIndicator className="text-white">
                        <Check className="w-3 h-3" aria-hidden="true" />
                      </CheckboxIndicator>
                    </Checkbox>

                    <input
                      type="text"
                      aria-label={`Essential ${idx + 1} name`}
                      placeholder="Bill name"
                      value={bill.name}
                      onChange={(e) => {
                        const { value } = e.target;
                        setBills((prev) => prev.map((b, i) => (
                          i === idx ? { ...b, name: value } : b
                        )));
                      }}
                      className="min-w-0 px-2 py-1 rounded-[6px] bg-[var(--surface)] border border-[var(--border)] text-[12.5px] text-[var(--text-primary)]"
                    />

                    <div className="relative">
                      <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[11px] text-[var(--text-tertiary)] font-mono-num">
                        $
                      </span>
                      <input
                        type="text"
                        inputMode="decimal"
                        aria-label={`Essential ${idx + 1} monthly amount`}
                        placeholder="0"
                        value={bill.amountStr}
                        onChange={(e) => {
                          const { value } = e.target;
                          setBills((prev) => prev.map((b, i) => (
                            i === idx ? { ...b, amountStr: value } : b
                          )));
                        }}
                        className="w-full pl-5 pr-2 py-1 rounded-[6px] bg-[var(--surface)] border border-[var(--border)] font-mono-num text-[12.5px] text-right text-[var(--text-primary)]"
                      />
                    </div>

                    <input
                      type="number"
                      min={1}
                      max={31}
                      aria-label={`Essential ${idx + 1} due day`}
                      title="Due day (1-31)"
                      value={bill.dueDay}
                      onChange={(e) => {
                        const parsed = Number.parseInt(e.target.value, 10);
                        const clamped = Number.isFinite(parsed)
                          ? Math.max(1, Math.min(31, parsed))
                          : 1;
                        setBills((prev) => prev.map((b, i) => (
                          i === idx ? { ...b, dueDay: clamped } : b
                        )));
                      }}
                      className="w-full px-2 py-1 rounded-[6px] bg-[var(--surface)] border border-[var(--border)] font-mono-num text-[12px] text-right text-[var(--text-primary)]"
                    />

                    <button
                      type="button"
                      disabled={bills.length <= 1}
                      onClick={() => setBills((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label={`Remove ${bill.name || 'bill'}`}
                      className="p-1 rounded-[4px] text-[var(--text-tertiary)] hover:text-[var(--danger)] disabled:opacity-30"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            </section>

            <div className="pt-1">
              <button
                type="button"
                onClick={() => {
                  setIsQuickSwapOpen(false);
                  openCsvImport();
                }}
                className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[var(--accent)] hover:underline"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Or import a bank CSV instead →</span>
              </button>
            </div>

            {error && <p className="text-[12.5px] text-[var(--danger)]">{error}</p>}
          </div>

          {/* Sticky Footer */}
          <div className="px-5 py-3.5 border-t border-[var(--border)] bg-[var(--surface)] flex items-center justify-end gap-2 shrink-0 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
            <DrawerClose className="px-4 py-2 rounded-full text-[13px] font-medium text-[var(--text-secondary)] hover:bg-[var(--control-bg)] apple-transition">
              Cancel
            </DrawerClose>
            <button
              type="submit"
              className="cta-primary px-5 py-2 rounded-full text-[13px] font-semibold apple-transition"
            >
              Launch My Workspace
            </button>
          </div>
        </form>
      </DrawerContent>
    </Drawer>
  );
};
