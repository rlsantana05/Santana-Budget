import React, {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
} from 'react';
import type {
  Account,
  AccountBalances,
  AccountType,
  ActiveView,
  BudgetFilter,
  BudgetState,
  CardPaydownTarget,
  CategoryTarget,
  CategoryTier,
  MonthComputed,
  PaycheckPlanMonth,
  ScheduledTransaction,
  ThemeMode,
  ToastItem,
  Transaction,
  TransactionSplit,
} from '../types/budget';
import {
  computeAccountBalances,
  computeAllMonths,
  computeWorkspaceAccountSummary,
  type WorkspaceAccountSummary,
} from '../engine/budgetEngine';
import { advanceScheduleDate } from '../engine/cashFlowEngine';
import { seedPaycheckPlanMonth } from '../engine/paycheckPlanEngine';
import { resolveHouseholdMemory, type HouseholdProposal } from '../engine/insightsEngine';
import {
  buildCsvLiveBudgetState,
  buildQuickStartBudgetState,
  type QuickStartInput,
} from '../engine/onboardingEngine';
import {
  DrillDownRefSchema,
  type DrillDownDrawerProps,
  type DrillDownRef,
  type TransactionTriageTableProps,
  type UnifiedProposalAction,
} from '../engine/sduiContract';
import {
  buildDrillDownDrawerPayload,
  buildTransactionTriageTable,
  computeWorkspaceSnapshot,
  type WorkspaceSnapshot,
} from '../engine/sduiTools';
import {
  applyQuickRecategorizeTransactions,
  applySaveTransaction,
  applySaveTransactionSplits,
  applySetTransactionsReviewed,
  type SaveTransactionInput,
} from '../engine/transactionMutations';
import { createBlankBudgetState, createSeedBudgetState, CURRENT_SCHEMA_VERSION } from '../data/seedData';
import {
  addMonths, formatCents, generateId, getCurrentMonthKey, getTodayISO,
} from '../utils/format';

const STORAGE_KEY = 'santana_budget_state_v1';
const THEME_STORAGE_KEY = 'santana_budget_theme_v1';
const SAMPLE_BAR_DISMISSED_KEY = 'santana_sample_bar_dismissed';

export type { SaveTransactionInput };

export type SaveScheduledInput = Omit<ScheduledTransaction, 'id'>;

function buildTransactionsFromSchedule(
  sched: ScheduledTransaction,
  accounts: Account[],
  date: string,
  amount: number,
  reviewed = false,
): Transaction[] {
  const id = generateId('tx');
  if (sched.transferAccountId && sched.transferAccountId !== sched.accountId) {
    const fromAcc = accounts.find((a) => a.id === sched.accountId);
    const toAcc = accounts.find((a) => a.id === sched.transferAccountId);
    const pairId = generateId('tx');
    return [
      {
        id,
        accountId: sched.accountId,
        date,
        payee: `Transfer : ${toAcc?.name ?? 'Account'}`,
        categoryId: null,
        memo: sched.memo,
        amount,
        cleared: 'cleared',
        reviewed,
        transferAccountId: sched.transferAccountId,
        transferTransactionId: pairId,
      },
      {
        id: pairId,
        accountId: sched.transferAccountId,
        date,
        payee: `Transfer : ${fromAcc?.name ?? 'Account'}`,
        categoryId: null,
        memo: sched.memo,
        amount: -amount,
        cleared: 'cleared',
        reviewed,
        transferAccountId: sched.accountId,
        transferTransactionId: id,
      },
    ];
  }
  return [
    {
      id,
      accountId: sched.accountId,
      date,
      payee: sched.payee.trim() || 'Scheduled Item',
      categoryId: sched.categoryId,
      memo: sched.memo,
      amount,
      cleared: 'cleared',
      reviewed,
    },
  ];
}

interface BudgetContextValue {
  state: BudgetState;
  allMonths: Record<string, MonthComputed>;
  currentMonthData: MonthComputed;
  accountBalances: Record<string, AccountBalances>;
  // UI Navigation State
  activeView: ActiveView;
  setActiveView: (view: ActiveView) => void;
  activeAccountId: string; // 'all' or specific accountId
  setActiveAccountId: (id: string) => void;
  openAccountView: (accountId: string) => void;
  selectedMonth: string;
  setSelectedMonth: (month: string) => void;
  selectedCategoryId: string | null;
  setSelectedCategoryId: (id: string | null) => void;
  budgetFilter: BudgetFilter;
  setBudgetFilter: (filter: BudgetFilter) => void;
  // Theme
  theme: ThemeMode;
  setTheme: (mode: ThemeMode) => void;
  resolvedTheme: 'light' | 'dark';
  // Modals
  isAddTxOpen: boolean;
  editingTx: Transaction | null;
  defaultTxAccountId: string | null;
  openAddTransaction: (accountId?: string) => void;
  openEditTransaction: (tx: Transaction) => void;
  closeTxModal: () => void;
  isAddAccountOpen: boolean;
  setIsAddAccountOpen: (open: boolean) => void;
  isSettingsOpen: boolean;
  setIsSettingsOpen: (open: boolean) => void;
  isGuidedSetupOpen: boolean;
  setIsGuidedSetupOpen: (open: boolean) => void;
  isQuickAddOpen: boolean;
  setIsQuickAddOpen: (open: boolean) => void;
  isCsvImportOpen: boolean;
  setIsCsvImportOpen: (open: boolean) => void;
  csvImportAccountId: string | null;
  openCsvImport: (accountId?: string) => void;
  reconcileAccountId: string | null;
  setReconcileAccountId: (accountId: string | null) => void;
  editingAccountId: string | null;
  setEditingAccountId: (accountId: string | null) => void;
  // Budget Mutations
  setAssigned: (month: string, categoryId: string, cents: number) => void;
  applyPaydayPlan: (month: string, additions: Record<string, number>) => void;
  setIncomeReceived: (month: string, categoryId: string, targetCents: number) => void;
  moveMoney: (month: string, fromId: string, toId: string, cents: number) => void;
  autoAssignUnderfunded: (month: string, categoryId?: string) => void;
  autoAssignLastMonthAssigned: (month: string, categoryId?: string) => void;
  autoAssignLastMonthSpent: (month: string, categoryId?: string) => void;
  resetAssigned: (month: string, categoryId?: string) => void;
  // Category & Group Mutations
  addCategoryGroup: (name: string) => void;
  renameCategoryGroup: (id: string, name: string) => void;
  toggleGroupCollapse: (id: string) => void;
  deleteCategoryGroup: (id: string) => void;
  reorderCategoryGroup: (id: string, direction: 'up' | 'down') => void;
  moveCategoryGroupTo: (draggedId: string, targetId: string, position?: 'before' | 'after') => void;
  addCategory: (groupId: string, name: string) => void;
  updateCategory: (
    id: string,
    patch: {
      name?: string;
      note?: string;
      target?: CategoryTarget | undefined;
      tier?: CategoryTier;
      dueDay?: number | undefined;
    },
  ) => void;
  deleteCategory: (id: string) => void;
  reorderCategory: (id: string, direction: 'up' | 'down') => void;
  moveCategoryTo: (draggedCatId: string, targetGroupId: string, targetCatId?: string) => void;
  // Account & Transaction Mutations
  addAccount: (
    name: string,
    type: AccountType,
    startingBalanceCents: number,
    includeInBudget?: boolean,
  ) => Account;
  updateAccount: (
    accountId: string,
    patch: {
      name?: string;
      type?: AccountType;
      includeInBudget?: boolean;
      safetyCushion?: number;
      closed?: boolean;
    },
  ) => void;
  deleteAccount: (accountId: string) => void;
  updateAccountSettings: (
    accountId: string,
    patch: { safetyCushion?: number; cardPaydownTarget?: CardPaydownTarget | undefined },
  ) => void;
  toggleAccountInBudget: (accountId: string) => void;
  saveTransaction: (input: SaveTransactionInput, existingId?: string) => void;
  importTransactionsBatch: (txs: Omit<Transaction, 'id'>[]) => void;
  deleteTransaction: (id: string) => void;
  toggleCleared: (id: string) => void;
  reconcileAccount: (accountId: string, bankBalanceCents: number, createAdjustment: boolean) => void;
  // Scheduled Bills & Paychecks
  saveScheduledTransaction: (input: SaveScheduledInput, existingId?: string) => void;
  deleteScheduledTransaction: (id: string) => void;
  toggleScheduledPaused: (id: string) => void;
  confirmScheduledOccurrence: (
    scheduleId: string,
    overrideAmountCents?: number,
    overrideDate?: string,
  ) => void;
  skipScheduledOccurrence: (scheduleId: string) => void;
  // Paycheck Planning
  getPaycheckPlanMonth: (monthKey: string) => PaycheckPlanMonth;
  updatePaycheckPlanMonth: (
    monthKey: string,
    updater: (prev: PaycheckPlanMonth) => PaycheckPlanMonth,
  ) => void;
  resetPaycheckPlanMonth: (monthKey: string) => void;
  // Data Controls
  applyGuidedSetup: (nextState: BudgetState) => void;
  resetToSampleData: () => void;
  startFreshBlank: () => void;
  importBudgetJson: (raw: string) => { ok: boolean; error?: string };
  exportBudgetJson: () => string;
  // Household CFO & Memory
  toggleProtectedCategory: (categoryId: string) => void;
  dismissProposal: (signature: string, detail?: string) => void;
  resetDismissedProposals: () => void;
  approveProposal: (proposal: HouseholdProposal) => void;
  // Unified Workspace Selectors & Drill-Down State
  workspaceSnapshot: WorkspaceSnapshot;
  accountSummary: WorkspaceAccountSummary;
  triageTable: TransactionTriageTableProps;
  activeDrillDownRef: DrillDownRef | null;
  activeDrillDownPayload: DrillDownDrawerProps | null;
  openDrillDown: (ref: DrillDownRef) => void;
  closeDrillDown: () => void;
  isSampleMode: boolean;
  isSampleBarDismissed: boolean;
  dismissSampleBanner: () => void;
  restoreSampleBanner: () => void;
  isQuickSwapOpen: boolean;
  setIsQuickSwapOpen: (open: boolean) => void;
  // Triage & Unified Mutations
  setTransactionsReviewed: (txIds: string[], reviewed: boolean) => void;
  quickRecategorizeTransactions: (txIds: string[], categoryId: string | null) => void;
  saveTransactionSplits: (txId: string, splits: TransactionSplit[]) => void;
  executeUnifiedAction: (action: UnifiedProposalAction, signature?: string) => void;
  applyQuickSwap: (input: QuickStartInput) => void;
  exitSampleMode: () => void;
  addCategoryPaydownAssignment: (month: string, categoryId: string, monthlyCents: number) => void;
  // Toasts
  toasts: ToastItem[];
  dismissToast: (id: string) => void;
}

const BudgetContext = createContext<BudgetContextValue | null>(null);

function loadInitialState(): BudgetState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as BudgetState;
      if (parsed && Array.isArray(parsed.accounts) && Array.isArray(parsed.categories) && Array.isArray(parsed.transactions)) {
        return parsed;
      }
    }
  } catch {
    // Fallback to seed data
  }
  return createSeedBudgetState();
}

function loadInitialTheme(): ThemeMode {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (raw === 'system' || raw === 'light' || raw === 'dark') return raw;
  } catch {
    // ignore
  }
  return 'dark';
}

function loadInitialSampleBarDismissed(): boolean {
  try {
    return localStorage.getItem(SAMPLE_BAR_DISMISSED_KEY) === 'true';
  } catch {
    return false;
  }
}

export const BudgetProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<BudgetState>(loadInitialState);
  const [activeView, setActiveView] = useState<ActiveView>('workspace');
  const [activeAccountId, setActiveAccountId] = useState<string>('all');
  const [selectedMonth, setSelectedMonth] = useState<string>(getCurrentMonthKey);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [budgetFilter, setBudgetFilter] = useState<BudgetFilter>('all');
  const [activeDrillDownRef, setActiveDrillDownRef] = useState<DrillDownRef | null>(null);
  const [isSampleBarDismissed, setIsSampleBarDismissed] = useState<boolean>(loadInitialSampleBarDismissed);
  const [isQuickSwapOpen, setIsQuickSwapOpen] = useState<boolean>(false);

  const [theme, setThemeState] = useState<ThemeMode>(loadInitialTheme);
  const [systemDark, setSystemDark] = useState<boolean>(() => (typeof window !== 'undefined' ? window.matchMedia('(prefers-color-scheme: dark)').matches : false));

  // Modals
  const [isAddTxOpen, setIsAddTxOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [defaultTxAccountId, setDefaultTxAccountId] = useState<string | null>(null);
  const [isAddAccountOpen, setIsAddAccountOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isGuidedSetupOpen, setIsGuidedSetupOpen] = useState(false);
  const [isQuickAddOpen, setIsQuickAddOpen] = useState(false);
  const [isCsvImportOpen, setIsCsvImportOpen] = useState(false);
  const [csvImportAccountId, setCsvImportAccountId] = useState<string | null>(null);
  const [reconcileAccountId, setReconcileAccountId] = useState<string | null>(null);
  const [editingAccountId, setEditingAccountId] = useState<string | null>(null);

  // Toasts
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const pushToast = useCallback((message: string, detail?: string, undo?: () => void) => {
    const id = generateId('toast');
    setToasts((prev) => [...prev.slice(-2), {
      id, message, detail, undo,
    }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5200);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Persist budget state (Supabase via /api/budget + localStorage cache)
  const dbHydratedRef = useRef(false);
  const [dbHydrated, setDbHydrated] = useState(false);
  const skipNextSaveRef = useRef(false);
  const autoPostedOnceRef = useRef(false);
  const lastSyncedUpdatedAtRef = useRef<string | null>(null);

  // Hydrate authoritative state from Supabase on initial mount
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/budget');
        if (!res.ok) return;
        const payload = (await res.json()) as {
          empty?: boolean;
          state?: BudgetState | null;
          updatedAt?: string | null;
        };
        if (cancelled) return;
        if (!payload.empty && payload.state && Array.isArray(payload.state.accounts)) {
          const hydratedState: BudgetState = {
            ...payload.state,
            isSampleData: Boolean(payload.state.isSampleData),
          };
          lastSyncedUpdatedAtRef.current = payload.updatedAt ?? null;
          skipNextSaveRef.current = true;
          setState(hydratedState);
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(hydratedState));
          } catch {
            // ignore
          }
        } else if (!state.isSampleData && state.accounts.length > 0) {
          // Database is empty and local state is a real household: seed Supabase
          const seedRes = await fetch('/api/budget', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(state),
          });
          if (seedRes.ok) {
            const seedPayload = (await seedRes.json()) as { updatedAt?: string | null };
            lastSyncedUpdatedAtRef.current = seedPayload.updatedAt ?? null;
          }
        }
      } catch {
        // Offline or static preview without API — localStorage remains active
      } finally {
        if (!cancelled) {
          dbHydratedRef.current = true;
          setDbHydrated(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-post due recurring rules marked autoPost after initial hydration
  useEffect(() => {
    if (!dbHydrated || autoPostedOnceRef.current) return;
    autoPostedOnceRef.current = true;

    const today = getTodayISO();
    const schedules = state.scheduledTransactions ?? [];
    const hasDueAuto = schedules.some((s) => !s.paused && s.autoPost && s.nextDate <= today);
    if (!hasDueAuto) return;

    let postedCount = 0;
    setState((prev) => {
      const nextTxs = [...prev.transactions];
      const nextSchedules: ScheduledTransaction[] = [];

      for (const sc of prev.scheduledTransactions ?? []) {
        if (sc.paused || !sc.autoPost || sc.nextDate > today) {
          nextSchedules.push(sc);
          continue;
        }
        let cursor: string | null = sc.nextDate;
        let guard = 0;
        while (cursor && cursor <= today && guard < 12) {
          nextTxs.push(...buildTransactionsFromSchedule(sc, prev.accounts, cursor, sc.amount));
          postedCount += 1;
          cursor = advanceScheduleDate(cursor, sc.frequency);
          guard += 1;
        }
        if (cursor) {
          nextSchedules.push({ ...sc, nextDate: cursor });
        }
      }

      return {
        ...prev,
        transactions: nextTxs,
        scheduledTransactions: nextSchedules,
      };
    });

    if (postedCount > 0) {
      pushToast(
        `Auto-posted ${postedCount} scheduled ${postedCount === 1 ? 'item' : 'items'}`,
        'Updated real cash balances',
      );
    }
    if (state.accounts.length === 0 && !state.isSampleData) {
      setIsQuickSwapOpen(true);
    }
  }, [dbHydrated, state.scheduledTransactions, state.accounts.length, state.isSampleData, pushToast]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }

    if (!dbHydratedRef.current) return undefined;
    if (skipNextSaveRef.current) {
      skipNextSaveRef.current = false;
      return undefined;
    }
    if (state.isSampleData) return undefined;

    const timer = setTimeout(async () => {
      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (lastSyncedUpdatedAtRef.current) {
          headers['X-Budget-Updated-At'] = lastSyncedUpdatedAtRef.current;
        }
        const res = await fetch('/api/budget', {
          method: 'PUT',
          headers,
          body: JSON.stringify(state),
        });
        if (res.status === 409) {
          const conflict = (await res.json()) as {
            state?: BudgetState | null;
            updatedAt?: string | null;
          };
          if (conflict.state && Array.isArray(conflict.state.accounts)) {
            lastSyncedUpdatedAtRef.current = conflict.updatedAt ?? null;
            skipNextSaveRef.current = true;
            setState(conflict.state);
            try {
              localStorage.setItem(STORAGE_KEY, JSON.stringify(conflict.state));
            } catch {
              // ignore
            }
            pushToast(
              'Synced newer updates',
              'Refreshed changes made from another device or agent',
            );
          }
          return;
        }
        if (res.ok) {
          const saved = (await res.json()) as { updatedAt?: string | null };
          if (saved.updatedAt) {
            lastSyncedUpdatedAtRef.current = saved.updatedAt;
          }
        }
      } catch {
        // Silent fallback if API unavailable
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [state, pushToast]);

  // System theme watcher
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  let resolvedTheme: 'light' | 'dark' = 'light';
  if (theme === 'system') {
    resolvedTheme = systemDark ? 'dark' : 'light';
  } else {
    resolvedTheme = theme;
  }

  useEffect(() => {
    const root = document.documentElement;
    if (resolvedTheme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [resolvedTheme]);

  const setTheme = useCallback((mode: ThemeMode) => {
    setThemeState(mode);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, mode);
    } catch {
      // ignore
    }
  }, []);

  // Computed Budget Engine
  const allMonths = useMemo(() => computeAllMonths(state, selectedMonth), [state, selectedMonth]);
  const currentMonthData = useMemo<MonthComputed>(() => (
    allMonths[selectedMonth] ?? {
      month: selectedMonth,
      inflowsToRta: 0,
      totalAssigned: 0,
      prevCashOverspending: 0,
      readyToAssign: 0,
      assignedInFuture: 0,
      futureOverassigned: 0,
      totalActivity: 0,
      totalAvailable: 0,
      totalUnderfunded: 0,
      totalOverspentCash: 0,
      totalOverspentCredit: 0,
      categories: {},
    }
  ), [allMonths, selectedMonth]);

  const accountBalances = useMemo(() => computeAccountBalances(state), [state]);
  const asOfDate = getTodayISO();

  const workspaceSnapshot = useMemo(
    () => computeWorkspaceSnapshot(state, selectedMonth, asOfDate),
    [state, selectedMonth, asOfDate],
  );
  const accountSummary = useMemo(
    () => computeWorkspaceAccountSummary(state, accountBalances),
    [state, accountBalances],
  );
  const triageTable = useMemo(
    () => buildTransactionTriageTable(state, { status: 'all', sortField: 'date', sortDirection: 'desc' }),
    [state],
  );
  const activeDrillDownPayload = useMemo(
    () => (activeDrillDownRef
      ? buildDrillDownDrawerPayload(state, activeDrillDownRef, { asOfDate })
      : null),
    [state, activeDrillDownRef, asOfDate],
  );

  const isSampleMode = Boolean(state.isSampleData);

  const openDrillDown = useCallback((ref: DrillDownRef) => {
    const parsed = DrillDownRefSchema.safeParse(ref);
    if (parsed.success) {
      setActiveDrillDownRef(parsed.data);
    }
  }, []);

  const closeDrillDown = useCallback(() => {
    setActiveDrillDownRef(null);
  }, []);

  const dismissSampleBanner = useCallback(() => {
    setIsSampleBarDismissed(true);
    try {
      localStorage.setItem(SAMPLE_BAR_DISMISSED_KEY, 'true');
    } catch {
      // ignore
    }
  }, []);

  const restoreSampleBanner = useCallback(() => {
    setIsSampleBarDismissed(false);
    try {
      localStorage.removeItem(SAMPLE_BAR_DISMISSED_KEY);
    } catch {
      // ignore
    }
  }, []);

  const openAccountView = useCallback((accountId: string) => {
    setActiveAccountId(accountId);
    setActiveView('account');
  }, []);

  const openAddTransaction = useCallback((accountId?: string) => {
    setEditingTx(null);
    setDefaultTxAccountId(accountId ?? null);
    setIsAddTxOpen(true);
  }, []);

  const openEditTransaction = useCallback((tx: Transaction) => {
    setEditingTx(tx);
    setDefaultTxAccountId(tx.accountId);
    setIsAddTxOpen(true);
  }, []);

  const closeTxModal = useCallback(() => {
    setIsAddTxOpen(false);
    setEditingTx(null);
  }, []);

  const openCsvImport = useCallback((accountId?: string) => {
    setCsvImportAccountId(accountId && accountId !== 'all' ? accountId : null);
    setIsCsvImportOpen(true);
  }, []);

  // Budget Mutations
  const setAssigned = useCallback((month: string, categoryId: string, cents: number) => {
    setState((prev) => ({
      ...prev,
      assignments: {
        ...prev.assignments,
        [month]: {
          ...(prev.assignments[month] ?? {}),
          [categoryId]: cents,
        },
      },
    }));
  }, []);

  const applyPaydayPlan = useCallback(
    (month: string, additions: Record<string, number>) => {
      const entries = Object.entries(additions).filter(([, cents]) => cents > 0);
      if (entries.length === 0) return;

      const snapshot = state.assignments;
      const totalAdded = entries.reduce((sum, [, cents]) => sum + cents, 0);

      setState((prev) => {
        const monthMap = { ...(prev.assignments[month] ?? {}) };
        for (const [catId, cents] of entries) {
          monthMap[catId] = (monthMap[catId] ?? 0) + cents;
        }
        return {
          ...prev,
          assignments: {
            ...prev.assignments,
            [month]: monthMap,
          },
        };
      });

      pushToast(
        `Planned ${formatCents(totalAdded)}`,
        `Funded ${entries.length} ${entries.length === 1 ? 'category' : 'categories'}`,
        () => {
          setState((prev) => ({ ...prev, assignments: snapshot }));
        },
      );
    },
    [state.assignments, pushToast],
  );

  const setIncomeReceived = useCallback(
    (month: string, categoryId: string, targetCents: number) => {
      const clampedTarget = Math.max(0, Math.round(targetCents));
      setState((prev) => {
        const budgetAcc = prev.accounts.find((a) => !a.closed && a.includeInBudget !== false && a.type !== 'credit')
          ?? prev.accounts.find((a) => !a.closed && a.type !== 'credit')
          ?? prev.accounts[0];
        if (!budgetAcc) return prev;

        const adjId = `tx_inc_adj_${month}_${categoryId}`;
        const budgetAccIds = new Set(
          prev.accounts
            .filter((a) => a.includeInBudget !== false && a.type !== 'credit')
            .map((a) => a.id),
        );

        // Sum existing cash activity for this income category in this month, excluding our adjustment row
        let baseActivity = 0;
        for (const tx of prev.transactions) {
          if (tx.id === adjId) continue;
          if (!tx.date.startsWith(month) || tx.transferAccountId) continue;
          if (!budgetAccIds.has(tx.accountId)) continue;
          if (tx.splits && tx.splits.length > 0) {
            for (const sp of tx.splits) {
              if (sp.categoryId === categoryId) baseActivity += sp.amount;
            }
          } else if (tx.categoryId === categoryId) {
            baseActivity += tx.amount;
          }
        }

        const neededDelta = clampedTarget - baseActivity;
        const withoutAdj = prev.transactions.filter((t) => t.id !== adjId);

        if (neededDelta === 0) {
          return { ...prev, transactions: withoutAdj };
        }

        const catName = prev.categories.find((c) => c.id === categoryId)?.name ?? 'Income';
        const adjTx: Transaction = {
          id: adjId,
          accountId: budgetAcc.id,
          date: `${month}-01`,
          payee: `${catName} (Adjusted)`,
          categoryId,
          memo: 'Updated from Income card',
          amount: neededDelta,
          cleared: 'cleared',
          reviewed: true,
        };

        return {
          ...prev,
          transactions: [adjTx, ...withoutAdj],
        };
      });
    },
    [],
  );

  const moveMoney = useCallback(
    (month: string, fromId: string, toId: string, cents: number) => {
      if (cents <= 0 || fromId === toId) return;
      const snapshot = state.assignments;
      const fromCat = state.categories.find((c) => c.id === fromId);
      const toCat = state.categories.find((c) => c.id === toId);

      setState((prev) => {
        const monthMap = { ...(prev.assignments[month] ?? {}) };
        if (fromId !== 'rta') {
          monthMap[fromId] = (monthMap[fromId] ?? 0) - cents;
        }
        if (toId !== 'rta') {
          monthMap[toId] = (monthMap[toId] ?? 0) + cents;
        }
        return {
          ...prev,
          assignments: {
            ...prev.assignments,
            [month]: monthMap,
          },
        };
      });

      const fromLabel = fromId === 'rta' ? 'Cash to Plan' : fromCat?.name ?? 'Category';
      const toLabel = toId === 'rta' ? 'Cash to Plan' : toCat?.name ?? 'Category';
      pushToast(`Moved ${formatCents(cents)}`, `${fromLabel} → ${toLabel}`, () => {
        setState((prev) => ({ ...prev, assignments: snapshot }));
      });
    },
    [state.assignments, state.categories, pushToast],
  );

  const autoAssignUnderfunded = useCallback(
    (month: string, categoryId?: string) => {
      const mData = allMonths[month];
      if (!mData) return;
      const snapshot = state.assignments;
      const monthMap = { ...(state.assignments[month] ?? {}) };

      if (categoryId) {
        const catData = mData.categories[categoryId];
        if (!catData || catData.targetUnderfunded <= 0) return;
        monthMap[categoryId] = (monthMap[categoryId] ?? 0) + catData.targetUnderfunded;
        setState((prev) => ({
          ...prev,
          assignments: { ...prev.assignments, [month]: monthMap },
        }));
        const catName = state.categories.find((c) => c.id === categoryId)?.name ?? 'Category';
        pushToast(`Funded ${catName}`, `Assigned ${formatCents(catData.targetUnderfunded)}`, () => {
          setState((prev) => ({ ...prev, assignments: snapshot }));
        });
        return;
      }

      // Auto-assign all underfunded categories in order, respecting available RTA if positive
      let remainingRta = Math.max(0, mData.readyToAssign);
      let totalFunded = 0;
      let fundedCount = 0;

      const sortedGroups = [...state.categoryGroups].sort((a, b) => a.sortOrder - b.sortOrder);
      for (const grp of sortedGroups) {
        const cats = state.categories
          .filter((c) => c.groupId === grp.id && !c.isCreditCardPayment)
          .sort((a, b) => a.sortOrder - b.sortOrder);
        for (const cat of cats) {
          const catData = mData.categories[cat.id];
          if (!catData || catData.targetUnderfunded <= 0) continue;
          const amountToAssign = mData.readyToAssign > 0 ? Math.min(catData.targetUnderfunded, remainingRta) : catData.targetUnderfunded;
          if (amountToAssign <= 0) break;
          monthMap[cat.id] = (monthMap[cat.id] ?? 0) + amountToAssign;
          remainingRta -= amountToAssign;
          totalFunded += amountToAssign;
          fundedCount++;
        }
      }

      if (totalFunded > 0) {
        setState((prev) => ({
          ...prev,
          assignments: { ...prev.assignments, [month]: monthMap },
        }));
        pushToast(
          `Assigned ${formatCents(totalFunded)}`,
          `Funded ${fundedCount} underfunded ${fundedCount === 1 ? 'category' : 'categories'}`,
          () => {
            setState((prev) => ({ ...prev, assignments: snapshot }));
          },
        );
      }
    },
    [allMonths, state.assignments, state.categories, state.categoryGroups, pushToast],
  );

  const autoAssignLastMonthAssigned = useCallback(
    (month: string, categoryId?: string) => {
      const prevMonth = addMonths(month, -1);
      const prevAssignments = state.assignments[prevMonth] ?? {};
      const snapshot = state.assignments;
      const monthMap = { ...(state.assignments[month] ?? {}) };

      if (categoryId) {
        const amt = prevAssignments[categoryId] ?? 0;
        monthMap[categoryId] = amt;
        setState((prev) => ({ ...prev, assignments: { ...prev.assignments, [month]: monthMap } }));
        pushToast('Matched Last Month', `Assigned ${formatCents(amt)}`, () => {
          setState((prev) => ({ ...prev, assignments: snapshot }));
        });
        return;
      }

      let count = 0;
      for (const cat of state.categories) {
        if (cat.isCreditCardPayment) continue;
        const amt = prevAssignments[cat.id] ?? 0;
        if (amt > 0) {
          monthMap[cat.id] = amt;
          count++;
        }
      }
      if (count > 0) {
        setState((prev) => ({ ...prev, assignments: { ...prev.assignments, [month]: monthMap } }));
        pushToast('Assigned Last Month\'s Budget', `Updated ${count} categories`, () => {
          setState((prev) => ({ ...prev, assignments: snapshot }));
        });
      }
    },
    [state.assignments, state.categories, pushToast],
  );

  const autoAssignLastMonthSpent = useCallback(
    (month: string, categoryId?: string) => {
      const prevMonth = addMonths(month, -1);
      const prevData = allMonths[prevMonth];
      if (!prevData) return;
      const snapshot = state.assignments;
      const monthMap = { ...(state.assignments[month] ?? {}) };

      if (categoryId) {
        const spent = Math.max(0, -(prevData.categories[categoryId]?.activity ?? 0));
        monthMap[categoryId] = spent;
        setState((prev) => ({ ...prev, assignments: { ...prev.assignments, [month]: monthMap } }));
        pushToast('Matched Last Month\'s Spending', `Assigned ${formatCents(spent)}`, () => {
          setState((prev) => ({ ...prev, assignments: snapshot }));
        });
        return;
      }

      let count = 0;
      for (const cat of state.categories) {
        if (cat.isCreditCardPayment) continue;
        const spent = Math.max(0, -(prevData.categories[cat.id]?.activity ?? 0));
        if (spent > 0) {
          monthMap[cat.id] = spent;
          count++;
        }
      }
      if (count > 0) {
        setState((prev) => ({ ...prev, assignments: { ...prev.assignments, [month]: monthMap } }));
        pushToast('Matched Last Month\'s Spending', `Updated ${count} categories`, () => {
          setState((prev) => ({ ...prev, assignments: snapshot }));
        });
      }
    },
    [allMonths, state.assignments, state.categories, pushToast],
  );

  const resetAssigned = useCallback(
    (month: string, categoryId?: string) => {
      const snapshot = state.assignments;
      setState((prev) => {
        const monthMap = { ...(prev.assignments[month] ?? {}) };
        if (categoryId) {
          monthMap[categoryId] = 0;
        } else {
          for (const key of Object.keys(monthMap)) {
            monthMap[key] = 0;
          }
        }
        return { ...prev, assignments: { ...prev.assignments, [month]: monthMap } };
      });
      pushToast(categoryId ? 'Reset Assigned to $0.00' : 'Reset Month Assignments', undefined, () => {
        setState((prev) => ({ ...prev, assignments: snapshot }));
      });
    },
    [state.assignments, pushToast],
  );

  // Category & Group Mutations
  const addCategoryGroup = useCallback((name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setState((prev) => {
      const maxOrder = prev.categoryGroups.reduce((m, g) => Math.max(m, g.sortOrder), 0);
      return {
        ...prev,
        categoryGroups: [
          ...prev.categoryGroups,
          { id: generateId('grp'), name: trimmed, sortOrder: maxOrder + 1 },
        ],
      };
    });
  }, []);

  const renameCategoryGroup = useCallback((id: string, name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setState((prev) => ({
      ...prev,
      categoryGroups: prev.categoryGroups.map((g) => (g.id === id ? { ...g, name: trimmed } : g)),
    }));
  }, []);

  const toggleGroupCollapse = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      categoryGroups: prev.categoryGroups.map((g) => (g.id === id ? { ...g, collapsed: !g.collapsed } : g)),
    }));
  }, []);

  const deleteCategoryGroup = useCallback((id: string) => {
    setState((prev) => {
      const grp = prev.categoryGroups.find((g) => g.id === id);
      if (!grp || grp.isCreditCardGroup || grp.isIncomeGroup) return prev;
      const catIds = new Set(prev.categories.filter((c) => c.groupId === id).map((c) => c.id));
      return {
        ...prev,
        categoryGroups: prev.categoryGroups.filter((g) => g.id !== id),
        categories: prev.categories.filter((c) => c.groupId !== id),
        transactions: prev.transactions.map((tx) => ({
          ...tx,
          categoryId: tx.categoryId && catIds.has(tx.categoryId) ? null : tx.categoryId,
        })),
      };
    });
  }, []);

  const reorderCategoryGroup = useCallback((id: string, direction: 'up' | 'down') => {
    setState((prev) => {
      const regular = prev.categoryGroups
        .filter((g) => !g.isCreditCardGroup)
        .sort((a, b) => a.sortOrder - b.sortOrder);
      const idx = regular.findIndex((g) => g.id === id);
      const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (idx < 0 || targetIdx < 0 || targetIdx >= regular.length) return prev;
      const copy = [...regular];
      [copy[idx], copy[targetIdx]] = [copy[targetIdx], copy[idx]];
      const orderMap = new Map(copy.map((g, i) => [g.id, i + 1]));
      return {
        ...prev,
        categoryGroups: prev.categoryGroups.map((g) => (orderMap.has(g.id) ? { ...g, sortOrder: orderMap.get(g.id)! } : g)),
      };
    });
  }, []);

  const moveCategoryGroupTo = useCallback(
    (draggedId: string, targetId: string, position: 'before' | 'after' = 'before') => {
      if (draggedId === targetId) return;
      setState((prev) => {
        const draggedGrp = prev.categoryGroups.find((g) => g.id === draggedId);
        const targetGrp = prev.categoryGroups.find((g) => g.id === targetId);
        // Income group is frozen at the top and cannot be moved or displaced
        if (!draggedGrp || draggedGrp.isIncomeGroup) return prev;
        if (targetGrp?.isIncomeGroup && position === 'before') return prev;

        const pinned = prev.categoryGroups
          .filter((g) => g.isIncomeGroup)
          .sort((a, b) => a.sortOrder - b.sortOrder);
        const movable = prev.categoryGroups
          .filter((g) => !g.isIncomeGroup)
          .sort((a, b) => a.sortOrder - b.sortOrder);

        const fromIdx = movable.findIndex((g) => g.id === draggedId);
        if (fromIdx < 0) return prev;
        const [moved] = movable.splice(fromIdx, 1);

        if (targetGrp?.isIncomeGroup) {
          movable.unshift(moved);
        } else {
          const targetIdx = movable.findIndex((g) => g.id === targetId);
          if (targetIdx < 0) {
            movable.push(moved);
          } else {
            const insertIdx = position === 'after' ? targetIdx + 1 : targetIdx;
            movable.splice(insertIdx, 0, moved);
          }
        }

        const combined = [...pinned, ...movable];
        const orderMap = new Map(combined.map((g, i) => [g.id, i]));
        return {
          ...prev,
          categoryGroups: prev.categoryGroups.map((g) => ({
            ...g,
            sortOrder: orderMap.get(g.id) ?? g.sortOrder,
          })),
        };
      });
    },
    [],
  );

  const addCategory = useCallback((groupId: string, name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setState((prev) => {
      const maxOrder = prev.categories
        .filter((c) => c.groupId === groupId)
        .reduce((m, c) => Math.max(m, c.sortOrder), -1);
      return {
        ...prev,
        categories: [
          ...prev.categories,
          {
            id: generateId('cat'), groupId, name: trimmed, sortOrder: maxOrder + 1,
          },
        ],
      };
    });
  }, []);

  const updateCategory = useCallback(
    (
      id: string,
      patch: {
        name?: string;
        note?: string;
        target?: CategoryTarget | undefined;
        tier?: CategoryTier;
        dueDay?: number | undefined;
      },
    ) => {
      setState((prev) => ({
        ...prev,
        categories: prev.categories.map((c) => {
          if (c.id !== id) return c;
          return {
            ...c,
            ...(patch.name !== undefined ? { name: patch.name.trim() || c.name } : {}),
            ...(patch.note !== undefined ? { note: patch.note } : {}),
            ...('target' in patch ? { target: patch.target } : {}),
            ...(patch.tier !== undefined ? { tier: patch.tier } : {}),
            ...('dueDay' in patch ? { dueDay: patch.dueDay } : {}),
          };
        }),
      }));
    },
    [],
  );

  const deleteCategory = useCallback((id: string) => {
    setState((prev) => {
      const cat = prev.categories.find((c) => c.id === id);
      if (!cat || cat.isCreditCardPayment) return prev;
      return {
        ...prev,
        categories: prev.categories.filter((c) => c.id !== id),
        transactions: prev.transactions.map((tx) => ({
          ...tx,
          categoryId: tx.categoryId === id ? null : tx.categoryId,
        })),
      };
    });
    setSelectedCategoryId((prev) => (prev === id ? null : prev));
  }, []);

  const reorderCategory = useCallback((id: string, direction: 'up' | 'down') => {
    setState((prev) => {
      const cat = prev.categories.find((c) => c.id === id);
      if (!cat) return prev;
      const siblings = prev.categories
        .filter((c) => c.groupId === cat.groupId)
        .sort((a, b) => a.sortOrder - b.sortOrder);
      const idx = siblings.findIndex((c) => c.id === id);
      const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (idx < 0 || targetIdx < 0 || targetIdx >= siblings.length) return prev;
      const copy = [...siblings];
      [copy[idx], copy[targetIdx]] = [copy[targetIdx], copy[idx]];
      const orderMap = new Map(copy.map((c, i) => [c.id, i]));
      return {
        ...prev,
        categories: prev.categories.map((c) => (orderMap.has(c.id) ? { ...c, sortOrder: orderMap.get(c.id)! } : c)),
      };
    });
  }, []);

  const moveCategoryTo = useCallback(
    (draggedCatId: string, targetGroupId: string, targetCatId?: string) => {
      if (draggedCatId === targetCatId) return;
      setState((prev) => {
        const dragged = prev.categories.find((c) => c.id === draggedCatId);
        const targetGroup = prev.categoryGroups.find((g) => g.id === targetGroupId);
        if (!dragged || !targetGroup) return prev;

        const sourceGroup = prev.categoryGroups.find((g) => g.id === dragged.groupId);
        // Keep credit card payment categories inside the credit card group, and income categories inside Income
        if (dragged.isCreditCardPayment && !targetGroup.isCreditCardGroup) return prev;
        if (!dragged.isCreditCardPayment && targetGroup.isCreditCardGroup) return prev;
        if (sourceGroup?.isIncomeGroup && !targetGroup.isIncomeGroup) return prev;
        if (!sourceGroup?.isIncomeGroup && targetGroup.isIncomeGroup) return prev;

        const sourceGroupId = dragged.groupId;

        if (sourceGroupId === targetGroupId) {
          const siblings = prev.categories
            .filter((c) => c.groupId === targetGroupId)
            .sort((a, b) => a.sortOrder - b.sortOrder);
          const fromIdx = siblings.findIndex((c) => c.id === draggedCatId);
          if (fromIdx < 0) return prev;
          const [moved] = siblings.splice(fromIdx, 1);
          const toIdx = targetCatId
            ? siblings.findIndex((c) => c.id === targetCatId)
            : siblings.length;
          siblings.splice(toIdx < 0 ? siblings.length : toIdx, 0, moved);
          const orderMap = new Map(siblings.map((c, i) => [c.id, i]));
          return {
            ...prev,
            categories: prev.categories.map((c) => (orderMap.has(c.id) ? { ...c, sortOrder: orderMap.get(c.id)! } : c)),
          };
        }

        // Cross-group move
        const sourceSiblings = prev.categories
          .filter((c) => c.groupId === sourceGroupId && c.id !== draggedCatId)
          .sort((a, b) => a.sortOrder - b.sortOrder);
        const targetSiblings = prev.categories
          .filter((c) => c.groupId === targetGroupId)
          .sort((a, b) => a.sortOrder - b.sortOrder);

        const movedCat = { ...dragged, groupId: targetGroupId };
        const insertIdx = targetCatId
          ? targetSiblings.findIndex((c) => c.id === targetCatId)
          : targetSiblings.length;
        targetSiblings.splice(insertIdx < 0 ? targetSiblings.length : insertIdx, 0, movedCat);

        const sourceOrder = new Map(sourceSiblings.map((c, i) => [c.id, i]));
        const targetOrder = new Map(targetSiblings.map((c, i) => [c.id, i]));

        return {
          ...prev,
          categories: prev.categories.map((c) => {
            if (c.id === draggedCatId) {
              return { ...c, groupId: targetGroupId, sortOrder: targetOrder.get(c.id) ?? 0 };
            }
            if (sourceOrder.has(c.id)) {
              return { ...c, sortOrder: sourceOrder.get(c.id)! };
            }
            if (targetOrder.has(c.id)) {
              return { ...c, sortOrder: targetOrder.get(c.id)! };
            }
            return c;
          }),
        };
      });
    },
    [],
  );

  // Account & Transaction Mutations
  const addAccount = useCallback(
    (
      name: string,
      type: AccountType,
      startingBalanceCents: number,
      includeInBudget = true,
    ): Account => {
      const accId = generateId('acc');
      const linkedPaymentCatId = type === 'credit' ? generateId('cat_cc') : undefined;
      const newAcc: Account = {
        id: accId,
        name: name.trim(),
        type,
        closed: false,
        includeInBudget,
        linkedPaymentCategoryId: linkedPaymentCatId,
        createdAt: new Date().toISOString(),
      };

      setState((prev) => {
        let nextGroups = [...prev.categoryGroups];
        const nextCats = [...prev.categories];

        if (type === 'credit' && linkedPaymentCatId) {
          let ccGroup = nextGroups.find((g) => g.isCreditCardGroup);
          if (!ccGroup) {
            ccGroup = {
              id: 'grp_cc',
              name: 'Credit Card Payments',
              sortOrder: 0,
              isCreditCardGroup: true,
            };
            nextGroups = [ccGroup, ...nextGroups];
          }
          const ccOrder = nextCats.filter((c) => c.groupId === ccGroup!.id).length;
          nextCats.push({
            id: linkedPaymentCatId,
            groupId: ccGroup.id,
            name: newAcc.name,
            sortOrder: ccOrder,
            isCreditCardPayment: true,
            linkedAccountId: accId,
          });
        }

        const nextTxs = [...prev.transactions];
        if (startingBalanceCents !== 0) {
          nextTxs.push({
            id: generateId('tx'),
            accountId: accId,
            date: getTodayISO(),
            payee: 'Starting Balance',
            categoryId: null,
            memo: 'Opening account balance',
            amount: startingBalanceCents,
            cleared: 'cleared',
          });
        }

        return {
          ...prev,
          accounts: [...prev.accounts, newAcc],
          categoryGroups: nextGroups,
          categories: nextCats,
          transactions: nextTxs,
        };
      });

      pushToast(`Added ${newAcc.name}`, type === 'credit' ? 'Created paired card payment line' : undefined);
      return newAcc;
    },
    [pushToast],
  );

  const updateAccount = useCallback(
    (
      accountId: string,
      patch: {
        name?: string;
        type?: AccountType;
        includeInBudget?: boolean;
        safetyCushion?: number;
        closed?: boolean;
      },
    ) => {
      const target = state.accounts.find((a) => a.id === accountId);
      if (!target) return;
      const nextName = patch.name !== undefined ? patch.name.trim() : target.name;
      if (!nextName) return;

      const nextType = patch.type ?? target.type;
      const needsLinkedCat = nextType === 'credit'
        && (!target.linkedPaymentCategoryId
          || !state.categories.some((c) => c.id === target.linkedPaymentCategoryId));
      const newLinkedCatId = needsLinkedCat ? generateId('cat_cc') : target.linkedPaymentCategoryId;

      setState((prev) => {
        let nextGroups = [...prev.categoryGroups];
        let nextCats = [...prev.categories];

        if (needsLinkedCat && newLinkedCatId) {
          let ccGroup = nextGroups.find((g) => g.isCreditCardGroup);
          if (!ccGroup) {
            ccGroup = {
              id: 'grp_cc',
              name: 'Credit Card Payments',
              sortOrder: 0,
              isCreditCardGroup: true,
            };
            nextGroups = [ccGroup, ...nextGroups];
          }
          const ccOrder = nextCats.filter((c) => c.groupId === ccGroup!.id).length;
          nextCats.push({
            id: newLinkedCatId,
            groupId: ccGroup.id,
            name: nextName,
            sortOrder: ccOrder,
            isCreditCardPayment: true,
            linkedAccountId: accountId,
          });
        } else if (patch.name !== undefined && target.linkedPaymentCategoryId) {
          nextCats = nextCats.map((c) => (
            c.id === target.linkedPaymentCategoryId ? { ...c, name: nextName } : c
          ));
        }

        const nextAccounts = prev.accounts.map((a) => {
          if (a.id !== accountId) return a;
          return {
            ...a,
            name: nextName,
            type: nextType,
            ...(patch.includeInBudget !== undefined
              ? { includeInBudget: patch.includeInBudget }
              : {}),
            ...(patch.safetyCushion !== undefined
              ? { safetyCushion: Math.max(0, Math.round(patch.safetyCushion)) }
              : {}),
            ...(patch.closed !== undefined ? { closed: patch.closed } : {}),
            ...(newLinkedCatId ? { linkedPaymentCategoryId: newLinkedCatId } : {}),
          };
        });

        return {
          ...prev,
          accounts: nextAccounts,
          categoryGroups: nextGroups,
          categories: nextCats,
        };
      });

      pushToast(`Updated ${nextName}`);
    },
    [state.accounts, state.categories, pushToast],
  );

  const deleteAccount = useCallback(
    (accountId: string) => {
      const target = state.accounts.find((a) => a.id === accountId);
      if (!target) return;

      const snapshotAccounts = state.accounts;
      const snapshotTxs = state.transactions;
      const snapshotCategories = state.categories;
      const snapshotScheds = state.scheduledTransactions ?? [];
      const snapshotAssignments = state.assignments;

      const pairedTransferIds = new Set(
        snapshotTxs
          .filter((t) => t.accountId === accountId && t.transferTransactionId)
          .map((t) => t.transferTransactionId!),
      );

      setState((prev) => {
        const nextAccounts = prev.accounts.filter((a) => a.id !== accountId);
        const nextTxs = prev.transactions.filter(
          (t) => t.accountId !== accountId && !pairedTransferIds.has(t.id),
        );
        const nextScheds = (prev.scheduledTransactions ?? []).filter(
          (s) => s.accountId !== accountId && s.transferAccountId !== accountId,
        );
        const linkedCatId = target.linkedPaymentCategoryId;
        const nextCats = linkedCatId
          ? prev.categories.filter((c) => c.id !== linkedCatId)
          : prev.categories;
        const nextAssignments = { ...prev.assignments };
        if (linkedCatId) {
          for (const monthKey of Object.keys(nextAssignments)) {
            if (linkedCatId in nextAssignments[monthKey]) {
              const copy = { ...nextAssignments[monthKey] };
              delete copy[linkedCatId];
              nextAssignments[monthKey] = copy;
            }
          }
        }

        return {
          ...prev,
          accounts: nextAccounts,
          transactions: nextTxs,
          scheduledTransactions: nextScheds,
          categories: nextCats,
          assignments: nextAssignments,
        };
      });

      setEditingAccountId(null);
      if (activeAccountId === accountId) {
        if (snapshotAccounts.length <= 1) {
          setActiveAccountId('all');
          setActiveView('budget');
        } else {
          setActiveAccountId('all');
        }
      }

      pushToast(`Deleted ${target.name}`, undefined, () => {
        setState((prev) => ({
          ...prev,
          accounts: snapshotAccounts,
          transactions: snapshotTxs,
          categories: snapshotCategories,
          scheduledTransactions: snapshotScheds,
          assignments: snapshotAssignments,
        }));
      });
    },
    [
      state.accounts,
      state.transactions,
      state.categories,
      state.scheduledTransactions,
      state.assignments,
      activeAccountId,
      pushToast,
    ],
  );

  const updateAccountSettings = useCallback(
    (
      accountId: string,
      patch: { safetyCushion?: number; cardPaydownTarget?: CardPaydownTarget | undefined },
    ) => {
      setState((prev) => ({
        ...prev,
        accounts: prev.accounts.map((a) => {
          if (a.id !== accountId) return a;
          return {
            ...a,
            ...(patch.safetyCushion !== undefined
              ? { safetyCushion: Math.max(0, Math.round(patch.safetyCushion)) }
              : {}),
            ...('cardPaydownTarget' in patch ? { cardPaydownTarget: patch.cardPaydownTarget } : {}),
          };
        }),
      }));
    },
    [],
  );

  const toggleAccountInBudget = useCallback(
    (accountId: string) => {
      const target = state.accounts.find((a) => a.id === accountId);
      if (!target) return;
      const nextVal = target.includeInBudget === false;
      setState((prev) => ({
        ...prev,
        accounts: prev.accounts.map((a) => (a.id === accountId ? { ...a, includeInBudget: nextVal } : a)),
      }));
      pushToast(
        nextVal ? `${target.name} added to budget` : `${target.name} excluded from budget`,
        nextVal
          ? 'Transactions and balance now count toward your budget'
          : 'Tracked in Accounts & Reports without affecting your budget',
      );
    },
    [state.accounts, pushToast],
  );

  const saveTransaction = useCallback(
    (input: SaveTransactionInput, existingId?: string) => {
      setState((prev) => ({
        ...prev,
        transactions: applySaveTransaction(prev.transactions, prev.accounts, input, existingId),
      }));
    },
    [],
  );

  const importTransactionsBatch = useCallback(
    (txs: Omit<Transaction, 'id'>[]) => {
      if (txs.length === 0) return;
      const snapshotState = state;
      const stamped: Transaction[] = txs.map((tx) => ({
        ...tx,
        id: generateId('tx'),
        reviewed: tx.reviewed ?? false,
      }));
      if (state.isSampleData) {
        const cleanLive = buildCsvLiveBudgetState(
          stamped.map(({ id: _id, ...rest }) => rest),
          getTodayISO(),
          state.budgetName === 'Santana Household' ? 'My Household Budget' : state.budgetName,
        );
        setState(cleanLive);
        setSelectedMonth(getCurrentMonthKey());
        setSelectedCategoryId(null);
        setActiveView('workspace');
        pushToast(
          `Imported ${cleanLive.transactions.length} ${cleanLive.transactions.length === 1 ? 'transaction' : 'transactions'}`,
          'Switched from sample data to your live CSV account',
          () => {
            setState(snapshotState);
          },
        );
        return;
      }

      setState((prev) => ({
        ...prev,
        isSampleData: false,
        transactions: [...stamped, ...prev.transactions],
      }));
      pushToast(
        `Imported ${stamped.length} ${stamped.length === 1 ? 'transaction' : 'transactions'}`,
        'Added from CSV statement',
        () => {
          setState(snapshotState);
        },
      );
    },
    [state, pushToast],
  );

  const deleteTransaction = useCallback(
    (id: string) => {
      const snapshot = state.transactions;
      setState((prev) => {
        const target = prev.transactions.find((t) => t.id === id);
        if (!target) return prev;
        const removeIds = new Set<string>([id]);
        if (target.transferTransactionId) removeIds.add(target.transferTransactionId);
        return {
          ...prev,
          transactions: prev.transactions.filter((t) => !removeIds.has(t.id)),
        };
      });
      pushToast('Deleted transaction', undefined, () => {
        setState((prev) => ({ ...prev, transactions: snapshot }));
      });
    },
    [state.transactions, pushToast],
  );

  const toggleCleared = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      transactions: prev.transactions.map((t) => {
        if (t.id !== id) return t;
        if (t.cleared === 'reconciled') return t;
        return { ...t, cleared: t.cleared === 'cleared' ? 'uncleared' : 'cleared' };
      }),
    }));
  }, []);

  const reconcileAccount = useCallback(
    (accountId: string, bankBalanceCents: number, createAdjustment: boolean) => {
      const snapshotTxs = state.transactions;
      const snapshotAccounts = state.accounts;
      const acc = state.accounts.find((a) => a.id === accountId);
      const currentCleared = accountBalances[accountId]?.clearedBalance ?? 0;
      const diff = bankBalanceCents - currentCleared;

      setState((prev) => {
        const nextTxs = prev.transactions.map((t) => (t.accountId === accountId && t.cleared === 'cleared'
          ? { ...t, cleared: 'reconciled' as const, reviewed: true }
          : t));

        if (createAdjustment && diff !== 0) {
          nextTxs.push({
            id: generateId('tx'),
            accountId,
            date: getTodayISO(),
            payee: 'Reconciliation Balance Adjustment',
            categoryId: null,
            memo: 'Auto-generated during account reconciliation',
            amount: diff,
            cleared: 'reconciled',
            reviewed: true,
          });
        }

        return {
          ...prev,
          transactions: nextTxs,
          accounts: prev.accounts.map((a) => (a.id === accountId ? { ...a, lastReconciledAt: new Date().toISOString() } : a)),
        };
      });

      pushToast(
        `Matched ${acc?.name ?? 'Account'} with Bank`,
        createAdjustment && diff !== 0
          ? `Verified posted entries + ${formatCents(diff, { showSign: true })} adjustment`
          : 'All posted transactions are now verified',
        () => {
          setState((prev) => ({
            ...prev,
            transactions: snapshotTxs,
            accounts: snapshotAccounts,
          }));
        },
      );
    },
    [state.transactions, state.accounts, accountBalances, pushToast],
  );

  const saveScheduledTransaction = useCallback(
    (input: SaveScheduledInput, existingId?: string) => {
      const id = existingId ?? generateId('sched');
      const item: ScheduledTransaction = {
        ...input,
        id,
        payee: input.payee.trim() || 'Scheduled Item',
        memo: input.memo.trim(),
      };
      setState((prev) => {
        const list = prev.scheduledTransactions ?? [];
        const exists = list.some((s) => s.id === id);
        const parsedDay = Number.parseInt(item.nextDate.slice(8, 10), 10);
        const syncDueDay = !item.transferAccountId
          && item.amount < 0
          && item.categoryId
          && parsedDay >= 1
          && parsedDay <= 31;

        return {
          ...prev,
          scheduledTransactions: exists
            ? list.map((s) => (s.id === id ? item : s))
            : [...list, item],
          categories: syncDueDay
            ? prev.categories.map((c) => (
              c.id === item.categoryId
                ? { ...c, tier: 'bill', dueDay: parsedDay }
                : c
            ))
            : prev.categories,
        };
      });
      pushToast(existingId ? 'Updated scheduled item' : 'Added scheduled item', item.payee);
    },
    [pushToast],
  );

  const deleteScheduledTransaction = useCallback(
    (id: string) => {
      const snapshot = state.scheduledTransactions ?? [];
      setState((prev) => ({
        ...prev,
        scheduledTransactions: (prev.scheduledTransactions ?? []).filter((s) => s.id !== id),
      }));
      pushToast('Removed scheduled item', undefined, () => {
        setState((prev) => ({ ...prev, scheduledTransactions: snapshot }));
      });
    },
    [state.scheduledTransactions, pushToast],
  );

  const toggleScheduledPaused = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      scheduledTransactions: (prev.scheduledTransactions ?? []).map((s) => (
        s.id === id ? { ...s, paused: !s.paused } : s
      )),
    }));
  }, []);

  const confirmScheduledOccurrence = useCallback(
    (scheduleId: string, overrideAmountCents?: number, overrideDate?: string) => {
      const target = (state.scheduledTransactions ?? []).find((s) => s.id === scheduleId);
      if (!target) return;

      const snapshotTxs = state.transactions;
      const snapshotScheds = state.scheduledTransactions ?? [];
      const postDate = overrideDate ?? target.nextDate;
      const postAmount = overrideAmountCents ?? target.amount;
      const nextNextDate = advanceScheduleDate(target.nextDate, target.frequency);

      setState((prev) => {
        const sc = (prev.scheduledTransactions ?? []).find((s) => s.id === scheduleId);
        if (!sc) return prev;
        const created = buildTransactionsFromSchedule(sc, prev.accounts, postDate, postAmount, true);
        const remainingSchedules = (prev.scheduledTransactions ?? [])
          .map((item) => {
            if (item.id !== scheduleId) return item;
            if (!nextNextDate) return null;
            return { ...item, nextDate: nextNextDate };
          })
          .filter((item): item is ScheduledTransaction => item !== null);

        return {
          ...prev,
          transactions: [...created, ...prev.transactions],
          scheduledTransactions: remainingSchedules,
        };
      });

      const actionWord = postAmount >= 0 ? 'Recorded income' : 'Recorded payment';
      pushToast(`${actionWord}: ${target.payee}`, formatCents(Math.abs(postAmount)), () => {
        setState((prev) => ({
          ...prev,
          transactions: snapshotTxs,
          scheduledTransactions: snapshotScheds,
        }));
      });
    },
    [state.scheduledTransactions, state.transactions, pushToast],
  );

  const skipScheduledOccurrence = useCallback(
    (scheduleId: string) => {
      const snapshotScheds = state.scheduledTransactions ?? [];
      setState((prev) => ({
        ...prev,
        scheduledTransactions: (prev.scheduledTransactions ?? [])
          .map((item) => {
            if (item.id !== scheduleId) return item;
            const nextDate = advanceScheduleDate(item.nextDate, item.frequency);
            if (!nextDate) return null;
            return { ...item, nextDate };
          })
          .filter((item): item is ScheduledTransaction => item !== null),
      }));
      pushToast('Skipped this occurrence', undefined, () => {
        setState((prev) => ({ ...prev, scheduledTransactions: snapshotScheds }));
      });
    },
    [state.scheduledTransactions, pushToast],
  );

  // Paycheck Planning
  const getPaycheckPlanMonth = useCallback(
    (monthKey: string): PaycheckPlanMonth => {
      const saved = state.paycheckPlans?.[monthKey];
      if (saved) return saved;
      return seedPaycheckPlanMonth(state, monthKey, accountBalances);
    },
    [state, accountBalances],
  );

  const updatePaycheckPlanMonth = useCallback(
    (monthKey: string, updater: (prev: PaycheckPlanMonth) => PaycheckPlanMonth) => {
      setState((prev) => {
        const existing = prev.paycheckPlans?.[monthKey]
          ?? seedPaycheckPlanMonth(prev, monthKey, computeAccountBalances(prev));
        const nextMonth = updater(existing);
        return {
          ...prev,
          paycheckPlans: {
            ...(prev.paycheckPlans ?? {}),
            [monthKey]: nextMonth,
          },
        };
      });
    },
    [],
  );

  const resetPaycheckPlanMonth = useCallback(
    (monthKey: string) => {
      setState((prev) => {
        const seeded = seedPaycheckPlanMonth(prev, monthKey, computeAccountBalances(prev));
        return {
          ...prev,
          paycheckPlans: {
            ...(prev.paycheckPlans ?? {}),
            [monthKey]: seeded,
          },
        };
      });
      pushToast('Paycheck plan synced', `Reloaded schedule & budget items for ${monthKey}`);
    },
    [pushToast],
  );

  // Data Controls
  const applyGuidedSetup = useCallback(
    (nextState: BudgetState) => {
      setState({ ...nextState, isSampleData: false });
      setSelectedMonth(getCurrentMonthKey());
      setSelectedCategoryId(null);
      setActiveView('workspace');
      pushToast('Your household budget is ready', 'Explore your live cash-flow workspace');
    },
    [pushToast],
  );

  const resetToSampleData = useCallback(() => {
    const seeded = createSeedBudgetState();
    setState(seeded);
    setIsSampleBarDismissed(false);
    try {
      localStorage.removeItem(SAMPLE_BAR_DISMISSED_KEY);
    } catch {
      // ignore
    }
    setSelectedMonth(getCurrentMonthKey());
    setSelectedCategoryId(null);
    setActiveDrillDownRef(null);
    setActiveView('workspace');
    pushToast('Restored Sample Data', 'Loaded 4 months of realistic household data');
  }, [pushToast]);

  const startFreshBlank = useCallback(() => {
    const blank = createBlankBudgetState();
    setState({ ...blank, isSampleData: false });
    setSelectedMonth(getCurrentMonthKey());
    setSelectedCategoryId(null);
    setActiveDrillDownRef(null);
    setActiveView('workspace');
    pushToast('Started Fresh Budget', 'Cleared all sample accounts and transactions');
  }, [pushToast]);

  const exportBudgetJson = useCallback(() => JSON.stringify(
    {
      ...state,
      exportedAt: new Date().toISOString(),
      schemaVersion: CURRENT_SCHEMA_VERSION,
    },
    null,
    2,
  ), [state]);

  const importBudgetJson = useCallback(
    (raw: string): { ok: boolean; error?: string } => {
      try {
        const parsed = JSON.parse(raw) as BudgetState;
        if (
          !parsed
          || !Array.isArray(parsed.accounts)
          || !Array.isArray(parsed.categoryGroups)
          || !Array.isArray(parsed.categories)
          || !Array.isArray(parsed.transactions)
          || typeof parsed.assignments !== 'object'
        ) {
          return { ok: false, error: 'Invalid Santana Budget JSON backup structure.' };
        }
        setState({
          schemaVersion: parsed.schemaVersion ?? CURRENT_SCHEMA_VERSION,
          budgetName: parsed.budgetName || 'Santana Budget',
          isSampleData: false,
          accounts: parsed.accounts,
          categoryGroups: parsed.categoryGroups,
          categories: parsed.categories,
          assignments: parsed.assignments,
          transactions: parsed.transactions,
          ...(Array.isArray(parsed.scheduledTransactions)
            ? { scheduledTransactions: parsed.scheduledTransactions }
            : {}),
          ...(parsed.paycheckPlans ? { paycheckPlans: parsed.paycheckPlans } : {}),
        });
        setSelectedCategoryId(null);
        pushToast('Imported Budget Backup', `${parsed.transactions.length} transactions restored`);
        return { ok: true };
      } catch {
        return { ok: false, error: 'Could not parse JSON file. Please check the file format.' };
      }
    },
    [pushToast],
  );

  const toggleProtectedCategory = useCallback(
    (categoryId: string) => {
      const catName = state.categories.find((c) => c.id === categoryId)?.name ?? 'Category';
      const currentlyProtected = resolveHouseholdMemory(state).protectedCategoryIds.includes(categoryId);
      setState((prev) => {
        const memory = resolveHouseholdMemory(prev);
        const isProtected = memory.protectedCategoryIds.includes(categoryId);
        const nextProtected = isProtected
          ? memory.protectedCategoryIds.filter((id) => id !== categoryId)
          : [...memory.protectedCategoryIds, categoryId];
        return {
          ...prev,
          householdMemory: {
            ...memory,
            protectedCategoryIds: nextProtected,
          },
        };
      });
      pushToast(
        currentlyProtected ? `Unprotected ${catName}` : `Protected ${catName}`,
        currentlyProtected
          ? 'Household CFO can suggest trimming this category if needed'
          : 'Household CFO will never suggest pulling from this category',
      );
    },
    [state, pushToast],
  );

  const dismissProposal = useCallback(
    (signature: string, detail?: string) => {
      const today = getTodayISO();
      setState((prev) => {
        const memory = resolveHouseholdMemory(prev);
        return {
          ...prev,
          householdMemory: {
            ...memory,
            dismissedProposalSignatures: {
              ...memory.dismissedProposalSignatures,
              [signature]: today,
            },
          },
        };
      });
      pushToast('Suggestion dismissed', detail);
    },
    [pushToast],
  );

  const resetDismissedProposals = useCallback(() => {
    setState((prev) => {
      const memory = resolveHouseholdMemory(prev);
      return {
        ...prev,
        householdMemory: {
          ...memory,
          dismissedProposalSignatures: {},
        },
      };
    });
    pushToast('Restored dismissed suggestions');
  }, [pushToast]);

  const approveProposal = useCallback(
    (proposal: HouseholdProposal) => {
      const { action } = proposal;
      if (action.type === 'move_money') {
        moveMoney(action.month, action.fromId, action.toId, action.amountCents);
      } else if (action.type === 'assign_rta') {
        setState((prev) => {
          const monthMap = { ...(prev.assignments[action.month] ?? {}) };
          monthMap[action.categoryId] = (monthMap[action.categoryId] ?? 0) + action.amountCents;
          return {
            ...prev,
            assignments: {
              ...prev.assignments,
              [action.month]: monthMap,
            },
          };
        });
        const catName = state.categories.find((c) => c.id === action.categoryId)?.name ?? 'Category';
        pushToast(`Assigned ${formatCents(action.amountCents)} to ${catName}`, 'Applied by Household CFO');
      } else if (action.type === 'create_schedule') {
        saveScheduledTransaction({
          accountId: action.accountId,
          payee: action.payee,
          categoryId: action.categoryId,
          memo: 'Added by Household CFO',
          amount: -Math.abs(action.amountCents),
          frequency: action.frequency,
          nextDate: action.nextDate,
          autoPost: false,
          paused: false,
        });
      }

      const today = getTodayISO();
      setState((prev) => {
        const memory = resolveHouseholdMemory(prev);
        return {
          ...prev,
          householdMemory: {
            ...memory,
            approvedProposalCount: memory.approvedProposalCount + 1,
            ...(action.type === 'acknowledge'
              ? {
                dismissedProposalSignatures: {
                  ...memory.dismissedProposalSignatures,
                  [proposal.signature]: today,
                },
              }
              : {}),
          },
        };
      });
    },
    [moveMoney, saveScheduledTransaction, state.categories, pushToast],
  );

  const setTransactionsReviewed = useCallback(
    (txIds: string[], reviewed: boolean) => {
      if (txIds.length === 0) return;
      const snapshotTxs = state.transactions;
      setState((prev) => ({
        ...prev,
        transactions: applySetTransactionsReviewed(prev.transactions, txIds, reviewed),
      }));
      pushToast(
        reviewed
          ? `Marked ${txIds.length} ${txIds.length === 1 ? 'transaction' : 'transactions'} reviewed`
          : `Marked ${txIds.length} ${txIds.length === 1 ? 'transaction' : 'transactions'} unreviewed`,
        undefined,
        () => {
          setState((prev) => ({ ...prev, transactions: snapshotTxs }));
        },
      );
    },
    [state.transactions, pushToast],
  );

  const quickRecategorizeTransactions = useCallback(
    (txIds: string[], categoryId: string | null) => {
      if (txIds.length === 0) return;
      const snapshotTxs = state.transactions;
      const catName = categoryId
        ? (state.categories.find((c) => c.id === categoryId)?.name ?? 'Category')
        : 'Cash to Plan';
      setState((prev) => ({
        ...prev,
        transactions: applyQuickRecategorizeTransactions(prev.transactions, txIds, categoryId),
      }));
      pushToast(
        `Categorized ${txIds.length} ${txIds.length === 1 ? 'item' : 'items'} as ${catName}`,
        'Marked reviewed',
        () => {
          setState((prev) => ({ ...prev, transactions: snapshotTxs }));
        },
      );
    },
    [state.transactions, state.categories, pushToast],
  );

  const saveTransactionSplits = useCallback(
    (txId: string, splits: TransactionSplit[]) => {
      const snapshotTxs = state.transactions;
      setState((prev) => ({
        ...prev,
        transactions: applySaveTransactionSplits(prev.transactions, prev.accounts, txId, splits),
      }));
      pushToast('Saved split transaction', 'Marked reviewed', () => {
        setState((prev) => ({ ...prev, transactions: snapshotTxs }));
      });
    },
    [state.transactions, pushToast],
  );

  const executeUnifiedAction = useCallback(
    (action: UnifiedProposalAction, signature?: string) => {
      if (action.type === 'move_money') {
        moveMoney(action.month, action.fromId, action.toId, action.amountCents);
      } else if (action.type === 'assign_rta') {
        setState((prev) => {
          const monthMap = { ...(prev.assignments[action.month] ?? {}) };
          monthMap[action.categoryId] = (monthMap[action.categoryId] ?? 0) + action.amountCents;
          return {
            ...prev,
            assignments: {
              ...prev.assignments,
              [action.month]: monthMap,
            },
          };
        });
        const catName = state.categories.find((c) => c.id === action.categoryId)?.name ?? 'Category';
        pushToast(`Assigned ${formatCents(action.amountCents)} to ${catName}`, 'Applied from Workspace');
      } else if (action.type === 'create_schedule') {
        saveScheduledTransaction({
          accountId: action.accountId,
          payee: action.payee,
          categoryId: action.categoryId,
          memo: 'Created from Action Feed',
          amount: action.amountCents,
          frequency: action.frequency,
          nextDate: action.nextDate,
          autoPost: false,
          paused: false,
        });
      } else if (action.type === 'navigate_triage') {
        if (action.accountId) {
          openAccountView(action.accountId);
        } else {
          setActiveView('workspace');
        }
        return;
      } else if (action.type === 'open_simulator') {
        setActiveView('workspace');
        return;
      }

      const today = getTodayISO();
      setState((prev) => {
        const memory = resolveHouseholdMemory(prev);
        return {
          ...prev,
          householdMemory: {
            ...memory,
            approvedProposalCount: memory.approvedProposalCount + 1,
            ...(action.type === 'acknowledge' && signature
              ? {
                dismissedProposalSignatures: {
                  ...memory.dismissedProposalSignatures,
                  [signature]: today,
                },
              }
              : {}),
          },
        };
      });
    },
    [moveMoney, saveScheduledTransaction, openAccountView, state.categories, pushToast],
  );

  const applyQuickSwap = useCallback(
    (input: QuickStartInput) => {
      const nextState = buildQuickStartBudgetState(input);
      setState(nextState);
      setActiveDrillDownRef(null);
      setIsQuickSwapOpen(false);
      setSelectedCategoryId(null);
      setSelectedMonth(input.asOfDate.slice(0, 7));
      setActiveView('workspace');
      pushToast('Your household workspace is live', 'Envelopes and cash-flow map ready');
    },
    [pushToast],
  );

  const exitSampleMode = useCallback(() => {
    setIsQuickSwapOpen(true);
  }, []);

  const addCategoryPaydownAssignment = useCallback(
    (month: string, categoryId: string, monthlyCents: number) => {
      if (monthlyCents <= 0) return;
      setState((prev) => {
        const monthMap = { ...(prev.assignments[month] ?? {}) };
        monthMap[categoryId] = (monthMap[categoryId] ?? 0) + monthlyCents;
        return {
          ...prev,
          assignments: {
            ...prev.assignments,
            [month]: monthMap,
          },
        };
      });
    },
    [],
  );

  const value = useMemo<BudgetContextValue>(() => ({
    state,
    allMonths,
    currentMonthData,
    accountBalances,
    activeView,
    setActiveView,
    activeAccountId,
    setActiveAccountId,
    openAccountView,
    selectedMonth,
    setSelectedMonth,
    selectedCategoryId,
    setSelectedCategoryId,
    budgetFilter,
    setBudgetFilter,
    theme,
    setTheme,
    resolvedTheme,
    isAddTxOpen,
    editingTx,
    defaultTxAccountId,
    openAddTransaction,
    openEditTransaction,
    closeTxModal,
    isAddAccountOpen,
    setIsAddAccountOpen,
    isSettingsOpen,
    setIsSettingsOpen,
    isGuidedSetupOpen,
    setIsGuidedSetupOpen,
    isQuickAddOpen,
    setIsQuickAddOpen,
    isCsvImportOpen,
    setIsCsvImportOpen,
    csvImportAccountId,
    openCsvImport,
    reconcileAccountId,
    setReconcileAccountId,
    editingAccountId,
    setEditingAccountId,
    setAssigned,
    applyPaydayPlan,
    setIncomeReceived,
    moveMoney,
    autoAssignUnderfunded,
    autoAssignLastMonthAssigned,
    autoAssignLastMonthSpent,
    resetAssigned,
    addCategoryGroup,
    renameCategoryGroup,
    toggleGroupCollapse,
    deleteCategoryGroup,
    reorderCategoryGroup,
    moveCategoryGroupTo,
    addCategory,
    updateCategory,
    deleteCategory,
    reorderCategory,
    moveCategoryTo,
    addAccount,
    updateAccount,
    deleteAccount,
    updateAccountSettings,
    toggleAccountInBudget,
    saveTransaction,
    importTransactionsBatch,
    deleteTransaction,
    toggleCleared,
    reconcileAccount,
    saveScheduledTransaction,
    deleteScheduledTransaction,
    toggleScheduledPaused,
    confirmScheduledOccurrence,
    skipScheduledOccurrence,
    getPaycheckPlanMonth,
    updatePaycheckPlanMonth,
    resetPaycheckPlanMonth,
    applyGuidedSetup,
    resetToSampleData,
    startFreshBlank,
    importBudgetJson,
    exportBudgetJson,
    toggleProtectedCategory,
    dismissProposal,
    resetDismissedProposals,
    approveProposal,
    workspaceSnapshot,
    accountSummary,
    triageTable,
    activeDrillDownRef,
    activeDrillDownPayload,
    openDrillDown,
    closeDrillDown,
    isSampleMode,
    isSampleBarDismissed,
    dismissSampleBanner,
    restoreSampleBanner,
    isQuickSwapOpen,
    setIsQuickSwapOpen,
    setTransactionsReviewed,
    quickRecategorizeTransactions,
    saveTransactionSplits,
    executeUnifiedAction,
    applyQuickSwap,
    exitSampleMode,
    addCategoryPaydownAssignment,
    toasts,
    dismissToast,
  }), [
    state,
    allMonths,
    currentMonthData,
    accountBalances,
    activeView,
    activeAccountId,
    openAccountView,
    selectedMonth,
    selectedCategoryId,
    budgetFilter,
    theme,
    setTheme,
    resolvedTheme,
    isAddTxOpen,
    editingTx,
    defaultTxAccountId,
    openAddTransaction,
    openEditTransaction,
    closeTxModal,
    isAddAccountOpen,
    isSettingsOpen,
    isGuidedSetupOpen,
    isQuickAddOpen,
    isCsvImportOpen,
    csvImportAccountId,
    openCsvImport,
    reconcileAccountId,
    editingAccountId,
    setAssigned,
    applyPaydayPlan,
    setIncomeReceived,
    moveMoney,
    autoAssignUnderfunded,
    autoAssignLastMonthAssigned,
    autoAssignLastMonthSpent,
    resetAssigned,
    addCategoryGroup,
    renameCategoryGroup,
    toggleGroupCollapse,
    deleteCategoryGroup,
    reorderCategoryGroup,
    moveCategoryGroupTo,
    addCategory,
    updateCategory,
    deleteCategory,
    reorderCategory,
    moveCategoryTo,
    addAccount,
    updateAccount,
    deleteAccount,
    updateAccountSettings,
    toggleAccountInBudget,
    saveTransaction,
    importTransactionsBatch,
    deleteTransaction,
    toggleCleared,
    reconcileAccount,
    saveScheduledTransaction,
    deleteScheduledTransaction,
    toggleScheduledPaused,
    confirmScheduledOccurrence,
    skipScheduledOccurrence,
    getPaycheckPlanMonth,
    updatePaycheckPlanMonth,
    resetPaycheckPlanMonth,
    applyGuidedSetup,
    resetToSampleData,
    startFreshBlank,
    importBudgetJson,
    exportBudgetJson,
    toggleProtectedCategory,
    dismissProposal,
    resetDismissedProposals,
    approveProposal,
    workspaceSnapshot,
    accountSummary,
    triageTable,
    activeDrillDownRef,
    activeDrillDownPayload,
    openDrillDown,
    closeDrillDown,
    isSampleMode,
    isSampleBarDismissed,
    dismissSampleBanner,
    restoreSampleBanner,
    isQuickSwapOpen,
    setIsQuickSwapOpen,
    setTransactionsReviewed,
    quickRecategorizeTransactions,
    saveTransactionSplits,
    executeUnifiedAction,
    applyQuickSwap,
    exitSampleMode,
    addCategoryPaydownAssignment,
    toasts,
    dismissToast,
  ]);

  return <BudgetContext.Provider value={value}>{children}</BudgetContext.Provider>;
};

export function useBudget(): BudgetContextValue {
  const ctx = useContext(BudgetContext);
  if (!ctx) throw new Error('useBudget must be used within BudgetProvider');
  return ctx;
}
