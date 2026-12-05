import React, { useState } from 'react';
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@ui-sdk/react/dialog';
import {
  ArrowLeft, ArrowRight, Check, Sparkles, X,
} from 'lucide-react';
import { useBudget } from '../../store/BudgetContext';
import type {
  Account,
  BudgetState,
  Category,
  CategoryGroup,
  ScheduleFrequency,
  ScheduledTransaction,
  Transaction,
} from '../../types/budget';
import { CURRENT_SCHEMA_VERSION } from '../../data/seedData';
import {
  evaluateCurrencyExpression,
  formatCents,
  generateId,
  getCurrentMonthKey,
  getTodayISO,
} from '../../utils/format';

interface PaycheckDraft {
  id: string;
  enabled: boolean;
  name: string;
  amountStr: string;
  frequency: ScheduleFrequency;
  nextDate: string;
}

interface BillDraft {
  id: string;
  enabled: boolean;
  name: string;
  amountStr: string;
  dueDay: number;
}

function nextDateFromDueDay(todayISO: string, dueDay: number): string {
  const [y, m, d] = todayISO.split('-').map(Number);
  const clamped = Math.min(28, Math.max(1, dueDay));
  if (clamped >= d) {
    return `${y}-${String(m).padStart(2, '0')}-${String(clamped).padStart(2, '0')}`;
  }
  const nextMonth = new Date(Date.UTC(y, m, clamped));
  return nextMonth.toISOString().slice(0, 10);
}

export const GuidedSetupDialog: React.FC = () => {
  const { isGuidedSetupOpen, setIsGuidedSetupOpen } = useBudget();

  return (
    <Dialog
      open={isGuidedSetupOpen}
      onOpenChange={(nextOpen) => setIsGuidedSetupOpen(nextOpen)}
    >
      <DialogBackdrop className="fixed inset-0 z-50 bg-black/40 dark:bg-black/70 backdrop-blur-md transition-opacity duration-150 data-starting-style:opacity-0 data-ending-style:opacity-0" />
      <DialogContent
        className="fixed inset-0 z-50 m-auto h-fit max-h-[92dvh] flex flex-col w-[calc(100%-2rem)] max-w-xl rounded-[22px] bg-[var(--surface)] border border-[var(--border)] text-[var(--text-primary)] outline-none overflow-hidden transition-[opacity,transform] duration-150 data-starting-style:opacity-0 data-starting-style:scale-95 data-ending-style:opacity-0 data-ending-style:scale-95"
        style={{ boxShadow: 'var(--shadow-sheet)' }}
      >
        {isGuidedSetupOpen && (
          <GuidedSetupInner onClose={() => setIsGuidedSetupOpen(false)} />
        )}
      </DialogContent>
    </Dialog>
  );
};

const GuidedSetupInner: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { applyGuidedSetup } = useBudget();
  const todayISO = getTodayISO();

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [budgetName, setBudgetName] = useState('My Household');

  // Step 1: 1 or 2 Paychecks
  const [paychecks, setPaychecks] = useState<PaycheckDraft[]>([
    {
      id: 'p1',
      enabled: true,
      name: 'Paycheck 1',
      amountStr: '2400',
      frequency: 'biweekly',
      nextDate: todayISO,
    },
    {
      id: 'p2',
      enabled: true,
      name: 'Paycheck 2',
      amountStr: '1800',
      frequency: 'semimonthly',
      nextDate: todayISO,
    },
  ]);

  // Step 2: 3-account household + optional credit card
  const [checkingName, setCheckingName] = useState('Primary Checking');
  const [checkingBalStr, setCheckingBalStr] = useState('2500');
  const [cushionStr, setCushionStr] = useState('250');

  const [includeSavings, setIncludeSavings] = useState(true);
  const [savingsName, setSavingsName] = useState('Household Savings');
  const [savingsBalStr, setSavingsBalStr] = useState('5000');

  const [includeAllowance, setIncludeAllowance] = useState(true);
  const [allowanceName, setAllowanceName] = useState('Partner Allowance');
  const [allowanceBalStr, setAllowanceBalStr] = useState('300');

  const [includeCard, setIncludeCard] = useState(false);
  const [cardName, setCardName] = useState('Everyday Credit Card');
  const [cardOwedStr, setCardOwedStr] = useState('0');

  // Step 3: Top Recurring Bills
  const [bills, setBills] = useState<BillDraft[]>([
    {
      id: 'b_rent', enabled: true, name: 'Rent / Mortgage', amountStr: '2000', dueDay: 1,
    },
    {
      id: 'b_util', enabled: true, name: 'Electric & Gas', amountStr: '150', dueDay: 12,
    },
    {
      id: 'b_net', enabled: true, name: 'Internet & Phone', amountStr: '130', dueDay: 18,
    },
    {
      id: 'b_ins', enabled: false, name: 'Car & Health Insurance', amountStr: '240', dueDay: 20,
    },
    {
      id: 'b_subs', enabled: true, name: 'Subscriptions', amountStr: '55', dueDay: 24,
    },
  ]);

  const toCents = (raw: string): number => {
    const val = raw.trim() ? evaluateCurrencyExpression(raw) : 0;
    return val !== null && val > 0 ? val : 0;
  };

  const checkingCents = toCents(checkingBalStr);
  const savingsCents = includeSavings ? toCents(savingsBalStr) : 0;
  const allowanceCents = includeAllowance ? toCents(allowanceBalStr) : 0;
  const cardOwedCents = includeCard ? toCents(cardOwedStr) : 0;
  const realBudgetCash = checkingCents + savingsCents;
  const enabledBills = bills.filter((b) => b.enabled && toCents(b.amountStr) > 0);
  const enabledPaychecks = paychecks.filter((p) => p.enabled && toCents(p.amountStr) > 0);

  const handleLaunch = () => {
    const nowISO = new Date().toISOString();
    const chkId = generateId('acc_chk');
    const accounts: Account[] = [
      {
        id: chkId,
        name: checkingName.trim() || 'Primary Checking',
        type: 'checking',
        closed: false,
        includeInBudget: true,
        safetyCushion: toCents(cushionStr),
        createdAt: nowISO,
      },
    ];

    const transactions: Transaction[] = [];
    if (checkingCents > 0) {
      transactions.push({
        id: generateId('tx'),
        accountId: chkId,
        date: todayISO,
        payee: 'Starting Balance',
        categoryId: null,
        memo: 'Opening balance',
        amount: checkingCents,
        cleared: 'cleared',
      });
    }

    if (includeSavings) {
      const savId = generateId('acc_sav');
      accounts.push({
        id: savId,
        name: savingsName.trim() || 'Savings',
        type: 'savings',
        closed: false,
        includeInBudget: true,
        createdAt: nowISO,
      });
      if (savingsCents > 0) {
        transactions.push({
          id: generateId('tx'),
          accountId: savId,
          date: todayISO,
          payee: 'Starting Balance',
          categoryId: null,
          memo: 'Opening savings balance',
          amount: savingsCents,
          cleared: 'cleared',
        });
      }
    }

    if (includeAllowance) {
      const allowId = generateId('acc_allow');
      accounts.push({
        id: allowId,
        name: allowanceName.trim() || 'Partner Allowance',
        type: 'checking',
        closed: false,
        includeInBudget: false,
        createdAt: nowISO,
      });
      if (allowanceCents > 0) {
        transactions.push({
          id: generateId('tx'),
          accountId: allowId,
          date: todayISO,
          payee: 'Starting Balance',
          categoryId: null,
          memo: 'Off-budget allowance balance',
          amount: allowanceCents,
          cleared: 'cleared',
        });
      }
    }

    const categoryGroups: CategoryGroup[] = [];
    const categories: Category[] = [];

    if (includeCard) {
      const cardId = generateId('acc_cc');
      const cardCatId = generateId('cat_cc');
      accounts.push({
        id: cardId,
        name: cardName.trim() || 'Credit Card',
        type: 'credit',
        closed: false,
        includeInBudget: true,
        linkedPaymentCategoryId: cardCatId,
        createdAt: nowISO,
      });
      categoryGroups.push({
        id: 'grp_cc',
        name: 'Credit Card Payments',
        sortOrder: 0,
        isCreditCardGroup: true,
      });
      categories.push({
        id: cardCatId,
        groupId: 'grp_cc',
        name: cardName.trim() || 'Credit Card',
        sortOrder: 0,
        isCreditCardPayment: true,
        linkedAccountId: cardId,
      });
      if (cardOwedCents > 0) {
        transactions.push({
          id: generateId('tx'),
          accountId: cardId,
          date: todayISO,
          payee: 'Starting Balance',
          categoryId: null,
          memo: 'Initial balance owed',
          amount: -cardOwedCents,
          cleared: 'cleared',
        });
      }
    }

    categoryGroups.push(
      {
        id: 'grp_income', name: 'Income', sortOrder: 1, isIncomeGroup: true,
      },
      { id: 'grp_bills', name: 'Bills & Fixed', sortOrder: 2 },
      { id: 'grp_flex', name: 'Everyday Flex', sortOrder: 3 },
      { id: 'grp_goals', name: 'Savings & Goals', sortOrder: 4 },
    );

    enabledPaychecks.forEach((p, idx) => {
      categories.push({
        id: generateId('cat_inc'),
        groupId: 'grp_income',
        name: p.name.trim() || `Paycheck ${idx + 1}`,
        sortOrder: idx,
      });
    });

    const scheduledTransactions: ScheduledTransaction[] = enabledPaychecks.map((p) => ({
      id: generateId('sched'),
      accountId: chkId,
      payee: p.name.trim() || 'Paycheck',
      categoryId: null,
      memo: 'Household paycheck',
      amount: toCents(p.amountStr),
      frequency: p.frequency,
      nextDate: p.nextDate,
    }));

    enabledBills.forEach((b, idx) => {
      const catId = generateId('cat_bill');
      const amt = toCents(b.amountStr);
      categories.push({
        id: catId,
        groupId: 'grp_bills',
        name: b.name.trim() || 'Bill',
        sortOrder: idx,
        tier: 'bill',
        dueDay: b.dueDay,
        target: { type: 'monthly_spending', amount: amt },
      });
      scheduledTransactions.push({
        id: generateId('sched'),
        accountId: chkId,
        payee: b.name.trim() || 'Bill',
        categoryId: catId,
        memo: '',
        amount: -amt,
        frequency: 'monthly',
        nextDate: nextDateFromDueDay(todayISO, b.dueDay),
      });
    });

    categories.push(
      {
        id: generateId('cat_flex'),
        groupId: 'grp_flex',
        name: 'Groceries',
        sortOrder: 0,
        tier: 'flex',
        target: { type: 'monthly_spending', amount: 65000 },
      },
      {
        id: generateId('cat_flex'),
        groupId: 'grp_flex',
        name: 'Dining & Coffee',
        sortOrder: 1,
        tier: 'flex',
        target: { type: 'monthly_spending', amount: 25000 },
      },
      {
        id: generateId('cat_flex'),
        groupId: 'grp_flex',
        name: 'Gas & Transit',
        sortOrder: 2,
        tier: 'flex',
        target: { type: 'monthly_spending', amount: 18000 },
      },
      {
        id: generateId('cat_flex'),
        groupId: 'grp_flex',
        name: 'Fun Money',
        sortOrder: 3,
        tier: 'flex',
        target: { type: 'monthly_spending', amount: 15000 },
      },
      {
        id: generateId('cat_goal'),
        groupId: 'grp_goals',
        name: 'Emergency Reserve',
        sortOrder: 0,
        tier: 'goal',
        target: { type: 'monthly_savings', amount: 40000 },
      },
    );

    const monthKey = getCurrentMonthKey();
    const nextState: BudgetState = {
      schemaVersion: CURRENT_SCHEMA_VERSION,
      budgetName: budgetName.trim() || 'My Household',
      accounts,
      categoryGroups,
      categories,
      assignments: { [monthKey]: {} },
      transactions,
      scheduledTransactions,
    };

    applyGuidedSetup(nextState);
    onClose();
  };

  return (
    <>
      <div className="p-5 pb-4 border-b border-[var(--border-subtle)] flex items-start justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-[10px] bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <DialogTitle className="font-display font-semibold text-[16.5px] leading-tight">
              90-Second Household Setup
            </DialogTitle>
            <DialogDescription className="text-[12px] text-[var(--text-tertiary)] mt-0.5">
              Step
              {' '}
              {step}
              {' '}
              of 4 · Plan only with real cash while staying ahead of every bill
            </DialogDescription>
          </div>
        </div>
        <DialogClose
          aria-label="Close"
          className="p-1.5 rounded-full text-[var(--text-secondary)] hover:bg-[var(--control-bg)] apple-transition"
        >
          <X className="w-4 h-4" />
        </DialogClose>
      </div>

      <div className="p-5 overflow-y-auto space-y-4 flex-1">
        {step === 1 && (
          <div className="space-y-4">
            <div>
              <label
                htmlFor="setup-budget-name"
                className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
              >
                Household Name
              </label>
              <input
                id="setup-budget-name"
                type="text"
                value={budgetName}
                onChange={(e) => setBudgetName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[var(--canvas)] border border-[var(--border-strong)] text-[13.5px] text-[var(--text-primary)]"
              />
            </div>

            <div className="space-y-2.5">
              <div className="text-[12.5px] font-semibold text-[var(--text-secondary)]">
                Your Paydays (powers the Cash Flow timeline — never creates fake cash)
              </div>
              {paychecks.map((p) => (
                <div key={p.id} className="p-3.5 rounded-[14px] bg-[var(--surface-nested)] space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor={`chk_${p.id}`} className="flex items-center gap-2 cursor-pointer">
                      <input
                        id={`chk_${p.id}`}
                        type="checkbox"
                        checked={p.enabled}
                        onChange={(e) => setPaychecks((prev) => prev.map((x) => (
                          x.id === p.id ? { ...x, enabled: e.target.checked } : x
                        )))}
                        className="accent-[var(--accent)] w-4 h-4"
                      />
                      <span className="text-[13px] font-semibold text-[var(--text-primary)]">
                        {p.name}
                      </span>
                    </label>
                  </div>

                  {p.enabled && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <input
                        type="text"
                        aria-label={`${p.name} label`}
                        placeholder="Name"
                        value={p.name}
                        onChange={(e) => setPaychecks((prev) => prev.map((x) => (
                          x.id === p.id ? { ...x, name: e.target.value } : x
                        )))}
                        className="px-2.5 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[12.5px]"
                      />
                      <input
                        type="text"
                        aria-label={`${p.name} take-home amount`}
                        placeholder="Amount ($)"
                        value={p.amountStr}
                        onChange={(e) => setPaychecks((prev) => prev.map((x) => (
                          x.id === p.id ? { ...x, amountStr: e.target.value } : x
                        )))}
                        className="px-2.5 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] font-mono-num text-[12.5px]"
                      />
                      <input
                        type="date"
                        aria-label={`${p.name} next payday`}
                        value={p.nextDate}
                        onChange={(e) => setPaychecks((prev) => prev.map((x) => (
                          x.id === p.id ? { ...x, nextDate: e.target.value } : x
                        )))}
                        className="px-2.5 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[12.5px]"
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-3">
            <div className="p-3.5 rounded-[14px] bg-[var(--surface-nested)] space-y-2">
              <div className="text-[12.5px] font-semibold text-[var(--text-primary)]">
                1. Main Budgeting Checking (In Budget)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  aria-label="Checking account name"
                  value={checkingName}
                  onChange={(e) => setCheckingName(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[12.5px]"
                />
                <input
                  type="text"
                  aria-label="Checking balance"
                  placeholder="Balance ($)"
                  value={checkingBalStr}
                  onChange={(e) => setCheckingBalStr(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] font-mono-num text-[12.5px]"
                />
                <input
                  type="text"
                  aria-label="Checking safety buffer"
                  placeholder="Safety Buffer ($)"
                  value={cushionStr}
                  onChange={(e) => setCushionStr(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] font-mono-num text-[12.5px]"
                />
              </div>
            </div>

            <div className="p-3.5 rounded-[14px] bg-[var(--surface-nested)] space-y-2">
              <label htmlFor="setup-savings-toggle" className="flex items-center gap-2 cursor-pointer">
                <input
                  id="setup-savings-toggle"
                  type="checkbox"
                  checked={includeSavings}
                  onChange={(e) => setIncludeSavings(e.target.checked)}
                  className="accent-[var(--accent)] w-4 h-4"
                />
                <span className="text-[12.5px] font-semibold text-[var(--text-primary)]">
                  2. Savings Account (In Budget for Emergency / Goal jobs)
                </span>
              </label>
              {includeSavings && (
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    aria-label="Savings account name"
                    value={savingsName}
                    onChange={(e) => setSavingsName(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[12.5px]"
                  />
                  <input
                    type="text"
                    aria-label="Savings balance"
                    placeholder="Balance ($)"
                    value={savingsBalStr}
                    onChange={(e) => setSavingsBalStr(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] font-mono-num text-[12.5px]"
                  />
                </div>
              )}
            </div>

            <div className="p-3.5 rounded-[14px] bg-[var(--surface-nested)] space-y-2">
              <label htmlFor="setup-allowance-toggle" className="flex items-center gap-2 cursor-pointer">
                <input
                  id="setup-allowance-toggle"
                  type="checkbox"
                  checked={includeAllowance}
                  onChange={(e) => setIncludeAllowance(e.target.checked)}
                  className="accent-[var(--accent)] w-4 h-4"
                />
                <span className="text-[12.5px] font-semibold text-[var(--text-primary)]">
                  3. Partner Allowance Account (Off Budget — zero tracking friction)
                </span>
              </label>
              {includeAllowance && (
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    aria-label="Allowance account name"
                    value={allowanceName}
                    onChange={(e) => setAllowanceName(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[12.5px]"
                  />
                  <input
                    type="text"
                    aria-label="Allowance balance"
                    placeholder="Balance ($)"
                    value={allowanceBalStr}
                    onChange={(e) => setAllowanceBalStr(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] font-mono-num text-[12.5px]"
                  />
                </div>
              )}
            </div>

            <div className="p-3.5 rounded-[14px] bg-[var(--surface-nested)] space-y-2">
              <label htmlFor="setup-card-toggle" className="flex items-center gap-2 cursor-pointer">
                <input
                  id="setup-card-toggle"
                  type="checkbox"
                  checked={includeCard}
                  onChange={(e) => setIncludeCard(e.target.checked)}
                  className="accent-[var(--accent)] w-4 h-4"
                />
                <span className="text-[12.5px] font-semibold text-[var(--text-primary)]">
                  Optional Credit Card (auto-tracks purchases & debt paydown)
                </span>
              </label>
              {includeCard && (
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    aria-label="Credit card name"
                    value={cardName}
                    onChange={(e) => setCardName(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[12.5px]"
                  />
                  <input
                    type="text"
                    aria-label="Credit card current balance owed"
                    placeholder="Owed ($)"
                    value={cardOwedStr}
                    onChange={(e) => setCardOwedStr(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] font-mono-num text-[12.5px]"
                  />
                </div>
              )}
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-2.5">
            <div className="text-[12.5px] text-[var(--text-secondary)]">
              Check your regular bills and their due day. They sync directly into Cash Flow & Budget.
            </div>
            {bills.map((b) => (
              <div
                key={b.id}
                className="grid grid-cols-[auto_1fr_92px_68px] items-center gap-2 p-2.5 rounded-[12px] bg-[var(--surface-nested)]"
              >
                <input
                  type="checkbox"
                  aria-label={`Enable ${b.name}`}
                  checked={b.enabled}
                  onChange={(e) => setBills((prev) => prev.map((x) => (
                    x.id === b.id ? { ...x, enabled: e.target.checked } : x
                  )))}
                  className="accent-[var(--accent)] w-4 h-4"
                />
                <input
                  type="text"
                  aria-label={`${b.name} title`}
                  value={b.name}
                  onChange={(e) => setBills((prev) => prev.map((x) => (
                    x.id === b.id ? { ...x, name: e.target.value } : x
                  )))}
                  className="px-2.5 py-1 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[12.5px]"
                />
                <input
                  type="text"
                  aria-label={`${b.name} monthly amount`}
                  value={b.amountStr}
                  onChange={(e) => setBills((prev) => prev.map((x) => (
                    x.id === b.id ? { ...x, amountStr: e.target.value } : x
                  )))}
                  className="px-2.5 py-1 rounded-lg bg-[var(--surface)] border border-[var(--border)] font-mono-num text-[12.5px] text-right"
                />
                <input
                  type="number"
                  min={1}
                  max={28}
                  aria-label={`${b.name} due day`}
                  value={b.dueDay}
                  onChange={(e) => {
                    const parsed = Number.parseInt(e.target.value, 10) || 1;
                    const clamped = Math.min(28, Math.max(1, parsed));
                    setBills((prev) => prev.map((x) => (
                      x.id === b.id ? { ...x, dueDay: clamped } : x
                    )));
                  }}
                  className="px-2 py-1 rounded-lg bg-[var(--surface)] border border-[var(--border)] font-mono-num text-[12.5px] text-right"
                />
              </div>
            ))}
          </div>
        )}

        {step === 4 && (
          <div className="p-4 rounded-[16px] bg-[var(--surface-nested)] space-y-3 text-[13.5px]">
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)]">Real Cash to Plan Today</span>
              <strong className="font-mono-num text-[var(--positive)]">
                {formatCents(realBudgetCash)}
              </strong>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)]">Scheduled Paydays</span>
              <span className="font-medium">{enabledPaychecks.length}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)]">Recurring Bills</span>
              <span className="font-medium">
                {enabledBills.length}
                {' '}
                (
                {formatCents(enabledBills.reduce((s, b) => s + toCents(b.amountStr), 0))}
                /mo)
              </span>
            </div>
            <p className="text-[12px] text-[var(--text-tertiary)] pt-2 border-t border-[var(--border)]">
              Launching replaces the active local budget with this tailored household setup.
            </p>
          </div>
        )}
      </div>

      <div className="p-4 px-5 border-t border-[var(--border-subtle)] flex items-center justify-between shrink-0">
        {step > 1 ? (
          <button
            type="button"
            onClick={() => setStep((s) => (s > 1 ? ((s - 1) as 1 | 2 | 3 | 4) : 1))}
            className="inline-flex items-center gap-1 px-3.5 py-2 rounded-full text-[13px] font-medium text-[var(--text-secondary)] hover:bg-[var(--control-bg)]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </button>
        ) : (
          <DialogClose className="px-3.5 py-2 rounded-full text-[13px] font-medium text-[var(--text-secondary)] hover:bg-[var(--control-bg)]">
            Skip
          </DialogClose>
        )}

        {step < 4 ? (
          <button
            type="button"
            onClick={() => setStep((s) => (s < 4 ? ((s + 1) as 1 | 2 | 3 | 4) : 4))}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-[13px] font-semibold text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)]"
          >
            <span>Continue</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={handleLaunch}
            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full text-[13px] font-semibold text-white bg-[var(--positive)] hover:opacity-90"
          >
            <Check className="w-4 h-4 stroke-[2.4]" />
            <span>Launch Budget</span>
          </button>
        )}
      </div>
    </>
  );
};
