import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Check,
  HelpCircle,
  Lock,
  Scissors,
  Search,
  Sparkles,
} from 'lucide-react';
import { Checkbox, CheckboxGroup, CheckboxIndicator } from '@ui-sdk/react/checkbox';
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverTitle,
  PopoverTrigger,
} from '@ui-sdk/react/popover';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectGroupLabel,
  SelectItem,
  SelectItemIndicator,
  SelectTrigger,
  SelectValue,
} from '@ui-sdk/react/select';
import { Tabs, TabsList, TabsTab } from '@ui-sdk/react/tabs';
import type {
  DrillDownRef,
  TransactionTriageRow,
  TransactionTriageTableProps,
  TriageFilterStatus,
} from '../../engine/sduiContract';
import { buildTransactionTriageTable } from '../../engine/sduiTools';
import { useBudget } from '../../store/BudgetContext';
import { formatCents, formatCompactDate } from '../../utils/format';
import { confirmAction } from '../ConfirmDialog';

export interface TransactionTriageTableViewProps {
  data: TransactionTriageTableProps;
  enableGlobalShortcuts?: boolean;
  onDrillDown?: (ref: DrillDownRef) => void;
  focusTriggerNonce?: number;
  loading?: boolean;
  error?: string;
  onRetry?: () => void;
}

const SHORTCUT_LEGEND = [
  { key: 'J / ↓', desc: 'Next row' },
  { key: 'K / ↑', desc: 'Previous row' },
  { key: 'X', desc: 'Toggle select' },
  { key: 'R', desc: 'Mark reviewed' },
  { key: 'C', desc: 'Recategorize' },
  { key: 'S', desc: 'Split transaction' },
  { key: 'Enter', desc: 'Inspect details' },
  { key: '/', desc: 'Filter search' },
  { key: 'Esc', desc: 'Clear / Dismiss' },
] as const;

export const TransactionTriageTable: React.FC<TransactionTriageTableViewProps> = ({
  data,
  enableGlobalShortcuts = false,
  onDrillDown,
  focusTriggerNonce = 0,
  loading = false,
  error,
  onRetry,
}) => {
  const {
    title,
    summary: initialSummary,
    filter: initialFilter,
    sort: initialSort,
    rows: initialRows,
  } = data;
  const {
    state,
    setTransactionsReviewed,
    quickRecategorizeTransactions,
    openDrillDown,
    activeDrillDownRef,
    isQuickSwapOpen,
    isAddTxOpen,
    isQuickAddOpen,
    isCsvImportOpen,
    isSettingsOpen,
    isAddAccountOpen,
    editingAccountId,
    reconcileAccountId,
  } = useBudget();

  const [tabStatus, setTabStatus] = useState<'unreviewed' | 'all' | 'uncategorized'>(() => {
    if (initialFilter.status === 'uncategorized') return 'uncategorized';
    if (initialFilter.status === 'unreviewed') return 'unreviewed';
    return initialSummary.unreviewedCount > 0 && enableGlobalShortcuts ? 'unreviewed' : 'all';
  });
  const [clearedFilter, setClearedFilter] = useState<'all' | 'uncleared' | 'cleared' | 'reconciled'>('all');
  const [searchQuery, setSearchQuery] = useState(initialFilter.searchQuery ?? '');
  const [activeCursorId, setActiveCursorId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [editingCategoryRowId, setEditingCategoryRowId] = useState<string | null>(null);
  const [bulkCategoryOpen, setBulkCategoryOpen] = useState(false);
  const [announcement, setAnnouncement] = useState('');

  const searchInputRef = useRef<HTMLInputElement>(null);
  const tableContainerRef = useRef<HTMLDivElement>(null);
  const lastHandledFocusNonceRef = useRef<number>(0);

  const effectiveStatus: TriageFilterStatus = clearedFilter !== 'all' ? clearedFilter : tabStatus;

  const liveTable = useMemo(() => {
    if (!enableGlobalShortcuts && clearedFilter === 'all' && !searchQuery && tabStatus === initialFilter.status) {
      return {
        summary: initialSummary,
        rows: initialRows,
      };
    }
    const built = buildTransactionTriageTable(state, {
      status: effectiveStatus,
      accountId: initialFilter.accountId,
      categoryId: initialFilter.categoryId,
      searchQuery: searchQuery.trim() || undefined,
      sortField: initialSort.field,
      sortDirection: initialSort.direction,
      limit: 25,
    });
    return {
      summary: built.summary,
      rows: built.rows,
    };
  }, [
    enableGlobalShortcuts,
    clearedFilter,
    searchQuery,
    tabStatus,
    initialFilter.status,
    initialFilter.accountId,
    initialFilter.categoryId,
    initialSummary,
    initialRows,
    state,
    effectiveStatus,
    initialSort.field,
    initialSort.direction,
  ]);

  const { summary, rows } = liveTable;

  // Focus first unreviewed row only when a new external focus trigger arrives
  useEffect(() => {
    if (focusTriggerNonce > lastHandledFocusNonceRef.current) {
      lastHandledFocusNonceRef.current = focusTriggerNonce;
      setTabStatus('unreviewed');
      setClearedFilter('all');
      const firstUnrev = rows.find((r) => !r.reviewed) ?? rows[0];
      if (firstUnrev) {
        setActiveCursorId(firstUnrev.id);
      }
      tableContainerRef.current?.focus();
    }
  }, [focusTriggerNonce, rows]);

  const sortedGroups = useMemo(
    () => [...state.categoryGroups]
      .filter((g) => !g.isCreditCardGroup)
      .sort((a, b) => a.sortOrder - b.sortOrder),
    [state.categoryGroups],
  );
  const regularCategories = useMemo(
    () => state.categories.filter((c) => !c.isCreditCardPayment),
    [state.categories],
  );

  const triggerInspect = useCallback((row: TransactionTriageRow, splitMode = false) => {
    const ref: DrillDownRef = {
      scope: 'unreviewed_transactions',
      title: splitMode ? `Split · ${row.payee}` : row.payee,
      month: row.date.slice(0, 7),
      txIds: [row.id],
    };
    if (onDrillDown) {
      onDrillDown(ref);
    } else {
      openDrillDown(ref);
    }
  }, [onDrillDown, openDrillDown]);

  const handleToggleReviewed = useCallback((targetIds: string[], nextReviewed: boolean) => {
    if (targetIds.length === 0) return;
    setTransactionsReviewed(targetIds, nextReviewed);
    setAnnouncement(
      `Marked ${targetIds.length} ${targetIds.length === 1 ? 'transaction' : 'transactions'} ${nextReviewed ? 'reviewed' : 'unreviewed'}`,
    );
    setSelectedIds(new Set());
  }, [setTransactionsReviewed]);

  const handleRecategorize = useCallback(async (targetIds: string[], categoryId: string | null) => {
    if (targetIds.length === 0) return;
    const targetRows = rows.filter((r) => targetIds.includes(r.id));
    const hasReconciled = targetRows.some((r) => r.cleared === 'reconciled');
    if (hasReconciled) {
      const ok = await confirmAction({
        title: 'Recategorize reconciled transaction?',
        description: 'One or more selected rows are reconciled with your bank statement. Confirm to update their category.',
        confirmLabel: 'Recategorize',
      });
      if (!ok) return;
    }
    quickRecategorizeTransactions(targetIds, categoryId);
    setAnnouncement(`Updated category for ${targetIds.length} ${targetIds.length === 1 ? 'transaction' : 'transactions'}`);
    setEditingCategoryRowId(null);
    setBulkCategoryOpen(false);
    setSelectedIds(new Set());
  }, [rows, quickRecategorizeTransactions]);

  const anyModalOrDrawerOpen = Boolean(
    activeDrillDownRef
    || isQuickSwapOpen
    || isAddTxOpen
    || isQuickAddOpen
    || isCsvImportOpen
    || isSettingsOpen
    || isAddAccountOpen
    || editingAccountId
    || reconcileAccountId,
  );

  const handleTriageKeyDown = useCallback((e: KeyboardEvent) => {
    if (anyModalOrDrawerOpen) return;
    const target = e.target as HTMLElement | null;
    if (
      target
      && (target.tagName === 'INPUT'
        || target.tagName === 'TEXTAREA'
        || target.tagName === 'SELECT'
        || target.isContentEditable)
    ) {
      if (e.key === 'Escape' && target === searchInputRef.current) {
        searchInputRef.current?.blur();
        tableContainerRef.current?.focus();
      }
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;

    const key = e.key.toLowerCase();

    if (e.key === '/') {
      e.preventDefault();
      searchInputRef.current?.focus();
      return;
    }

    if (e.key === 'Escape') {
      if (editingCategoryRowId || bulkCategoryOpen) {
        e.preventDefault();
        setEditingCategoryRowId(null);
        setBulkCategoryOpen(false);
        return;
      }
      if (selectedIds.size > 0) {
        e.preventDefault();
        setSelectedIds(new Set());
        return;
      }
      if (activeCursorId) {
        e.preventDefault();
        setActiveCursorId(null);
      }
      return;
    }

    if (rows.length === 0) return;

    if (key === 'j' || e.key === 'ArrowDown') {
      e.preventDefault();
      const idx = activeCursorId ? rows.findIndex((r) => r.id === activeCursorId) : -1;
      const nextIdx = Math.min(rows.length - 1, idx + 1);
      const nextRow = rows[nextIdx];
      if (nextRow) {
        setActiveCursorId(nextRow.id);
        document.getElementById(`triage-row-${nextRow.id}`)?.scrollIntoView({ block: 'nearest' });
      }
      return;
    }

    if (key === 'k' || e.key === 'ArrowUp') {
      e.preventDefault();
      const idx = activeCursorId ? rows.findIndex((r) => r.id === activeCursorId) : rows.length;
      const prevIdx = Math.max(0, idx - 1);
      const prevRow = rows[prevIdx];
      if (prevRow) {
        setActiveCursorId(prevRow.id);
        document.getElementById(`triage-row-${prevRow.id}`)?.scrollIntoView({ block: 'nearest' });
      }
      return;
    }

    const activeRow = activeCursorId ? rows.find((r) => r.id === activeCursorId) ?? null : null;
    if (!activeRow) return;

    if (key === 'x') {
      e.preventDefault();
      setSelectedIds((prev) => {
        const next = new Set(prev);
        if (next.has(activeRow.id)) next.delete(activeRow.id);
        else next.add(activeRow.id);
        return next;
      });
      return;
    }

    if (key === 'r') {
      e.preventDefault();
      if (selectedIds.size > 0) {
        handleToggleReviewed(Array.from(selectedIds), true);
      } else {
        handleToggleReviewed([activeRow.id], !activeRow.reviewed);
      }
      return;
    }

    if (key === 'c') {
      e.preventDefault();
      if (selectedIds.size > 0) {
        setBulkCategoryOpen(true);
      } else if (!activeRow.isTransfer) {
        setEditingCategoryRowId(activeRow.id);
      }
      return;
    }

    if (key === 's') {
      e.preventDefault();
      if (!activeRow.isTransfer) {
        triggerInspect(activeRow, true);
      }
      return;
    }

    if (e.key === 'Enter') {
      if (target && (target.tagName === 'BUTTON' || target.tagName === 'A')) return;
      e.preventDefault();
      triggerInspect(activeRow, false);
    }
  }, [
    anyModalOrDrawerOpen,
    editingCategoryRowId,
    bulkCategoryOpen,
    selectedIds,
    activeCursorId,
    rows,
    handleToggleReviewed,
    triggerInspect,
  ]);

  useEffect(() => {
    if (!enableGlobalShortcuts) return undefined;
    window.addEventListener('keydown', handleTriageKeyDown);
    return () => window.removeEventListener('keydown', handleTriageKeyDown);
  }, [enableGlobalShortcuts, handleTriageKeyDown]);

  if (loading) {
    return (
      <section aria-busy="true" className="surface-card rounded-[4px] p-4 space-y-2">
        {['sk1', 'sk2', 'sk3', 'sk4', 'sk5', 'sk6'].map((k) => (
          <div key={k} className="h-11 rounded-[4px] bg-[var(--control-bg)] animate-pulse" />
        ))}
      </section>
    );
  }

  if (error) {
    return (
      <section className="surface-card rounded-[4px] border-[var(--danger)] p-4 flex items-center justify-between gap-3">
        <span className="text-[13px] font-medium text-[var(--danger)]">{error}</span>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="px-3 py-1 rounded-full text-[12px] font-semibold bg-[var(--danger-bg)] text-[var(--danger)]"
          >
            Retry
          </button>
        )}
      </section>
    );
  }

  const allRowIds = rows.map((r) => r.id);
  const selectedRowIdArray = Array.from(selectedIds);

  const renderCategorySelectItems = () => (
    <>
      <SelectItem
        value="__rta__"
        label="Cash to Plan"
        className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[4px] text-[12px] text-[var(--text-primary)] data-highlighted:bg-[var(--row-hover)] cursor-pointer outline-none"
      >
        <span>Cash to Plan</span>
        <SelectItemIndicator>
          <Check className="w-3.5 h-3.5 text-[var(--accent)]" />
        </SelectItemIndicator>
      </SelectItem>
      {sortedGroups.map((grp) => {
        const cats = regularCategories
          .filter((c) => c.groupId === grp.id)
          .sort((a, b) => a.sortOrder - b.sortOrder);
        if (cats.length === 0) return null;
        return (
          <SelectGroup key={grp.id}>
            <SelectGroupLabel className="px-2.5 pt-2 pb-1 text-[10.5px] font-semibold uppercase tracking-[0.04em] text-[var(--text-tertiary)]">
              {grp.name}
            </SelectGroupLabel>
            {cats.map((cat) => (
              <SelectItem
                key={cat.id}
                value={cat.id}
                label={cat.name}
                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[4px] text-[12px] text-[var(--text-primary)] data-highlighted:bg-[var(--row-hover)] cursor-pointer outline-none"
              >
                <span>{cat.name}</span>
                <SelectItemIndicator>
                  <Check className="w-3.5 h-3.5 text-[var(--accent)]" />
                </SelectItemIndicator>
              </SelectItem>
            ))}
          </SelectGroup>
        );
      })}
    </>
  );

  return (
    <section
      ref={tableContainerRef}
      aria-label={title}
      onKeyDown={!enableGlobalShortcuts ? (e) => handleTriageKeyDown(e.nativeEvent) : undefined}
      data-sdui-component="transaction_triage_table"
      className="surface-card rounded-[10px] overflow-hidden outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent)]"
    >
      {/* Screen Reader Triage Announcements */}
      <div className="sr-only" aria-live="polite">
        {announcement}
      </div>

      {/* Header & Toolbar */}
      <div className="px-4 py-3 border-b border-[var(--border)] space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="font-display text-[15px] font-semibold text-[var(--text-primary)]">
              {title}
            </h2>
            {summary.unreviewedCount > 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--triage-unreviewed-bg)] text-[var(--triage-unreviewed)] font-mono-num">
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--triage-unreviewed)]" aria-hidden="true" />
                <span>
                  {summary.unreviewedCount}
                  {' to review'}
                </span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <Popover>
              <PopoverTrigger
                type="button"
                aria-label="Keyboard triage shortcuts"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11.5px] font-medium bg-[var(--surface-nested)] border border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] apple-transition"
              >
                <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Keys</span>
              </PopoverTrigger>
              <PopoverContent
                side="bottom"
                align="end"
                sideOffset={8}
                className="z-50 w-64 rounded-[8px] bg-[var(--surface)] border border-[var(--border)] p-3.5 shadow-[var(--shadow-popover)] text-[var(--text-primary)] outline-none"
              >
                <PopoverTitle className="font-display text-[13px] font-semibold">
                  Triage Shortcuts
                </PopoverTitle>
                <PopoverDescription className="text-[11.5px] text-[var(--text-tertiary)] mb-2.5">
                  Fast daily check-in without leaving the keyboard
                </PopoverDescription>
                <div className="space-y-1.5 text-[12px]">
                  {SHORTCUT_LEGEND.map((item) => (
                    <div key={item.key} className="flex items-center justify-between gap-2">
                      <span className="text-[var(--text-secondary)]">{item.desc}</span>
                      <kbd className="px-1.5 py-0.5 rounded-[4px] bg-[var(--surface-nested)] border border-[var(--border)] font-mono-num text-[11px] text-[var(--text-primary)]">
                        {item.key}
                      </kbd>
                    </div>
                  ))}
                </div>
              </PopoverContent>
            </Popover>
          </div>
        </div>

        {/* Filter Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Tabs
            value={tabStatus}
            onValueChange={(next) => {
              if (next === 'unreviewed' || next === 'all' || next === 'uncategorized') {
                setTabStatus(next);
                setClearedFilter('all');
              }
            }}
          >
            <TabsList
              aria-label="Triage queue tabs"
              className="inline-flex items-center p-1 rounded-full bg-[var(--control-bg)]"
            >
              <TabsTab
                value="unreviewed"
                className="inline-flex items-center justify-center min-h-[28px] px-3 py-1 rounded-full text-[12px] font-medium leading-none text-center text-[var(--text-secondary)] data-selected:bg-[var(--surface-elevated)] data-selected:text-[var(--text-primary)] data-selected:font-semibold data-selected:shadow-[var(--shadow-pill)] apple-transition"
              >
                {`Unreviewed (${summary.unreviewedCount})`}
              </TabsTab>
              <TabsTab
                value="all"
                className="inline-flex items-center justify-center min-h-[28px] px-3 py-1 rounded-full text-[12px] font-medium leading-none text-center text-[var(--text-secondary)] data-selected:bg-[var(--surface-elevated)] data-selected:text-[var(--text-primary)] data-selected:font-semibold data-selected:shadow-[var(--shadow-pill)] apple-transition"
              >
                {`All (${summary.totalCount})`}
              </TabsTab>
              <TabsTab
                value="uncategorized"
                className="inline-flex items-center justify-center min-h-[28px] px-3 py-1 rounded-full text-[12px] font-medium leading-none text-center text-[var(--text-secondary)] data-selected:bg-[var(--surface-elevated)] data-selected:text-[var(--text-primary)] data-selected:font-semibold data-selected:shadow-[var(--shadow-pill)] apple-transition"
              >
                {`Uncategorized (${summary.uncategorizedCount})`}
              </TabsTab>
            </TabsList>
          </Tabs>

          <div className="flex items-center gap-2 flex-1 sm:flex-initial justify-end">
            <div className="relative flex-1 sm:w-44">
              <Search className="w-3.5 h-3.5 text-[var(--text-tertiary)] absolute left-2.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter (/)..."
                aria-label="Filter triage transactions"
                className="w-full pl-8 pr-2.5 py-1.5 rounded-[6px] bg-[var(--surface-nested)] border border-[var(--border)] text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            <Select
              value={clearedFilter}
              onValueChange={(val) => {
                if (val === 'all' || val === 'uncleared' || val === 'cleared' || val === 'reconciled') {
                  setClearedFilter(val);
                }
              }}
            >
              <SelectTrigger
                aria-label="Cleared status filter"
                className="px-2.5 py-1.5 rounded-[6px] bg-[var(--surface-nested)] border border-[var(--border)] text-[12px] font-medium text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)] shrink-0"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent
                sideOffset={4}
                className="z-50 rounded-[8px] bg-[var(--surface)] border border-[var(--border)] p-1 shadow-[var(--shadow-popover)]"
              >
                {[
                  { value: 'all', label: 'All Statuses' },
                  { value: 'uncleared', label: 'Uncleared' },
                  { value: 'cleared', label: 'Cleared' },
                  { value: 'reconciled', label: 'Reconciled' },
                ].map((opt) => (
                  <SelectItem
                    key={opt.value}
                    value={opt.value}
                    label={opt.label}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[4px] text-[12px] text-[var(--text-primary)] data-highlighted:bg-[var(--row-hover)] cursor-pointer outline-none"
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
        </div>
      </div>

      {/* Sticky Bulk Action Pill */}
      {selectedIds.size > 0 && (
        <div className="px-4 py-2 bg-[var(--surface-nested)] border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-2">
          <span className="text-[12px] font-semibold text-[var(--text-primary)] font-mono-num">
            {selectedIds.size}
            {' selected'}
          </span>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => handleToggleReviewed(selectedRowIdArray, true)}
              className="cta-primary inline-flex items-center gap-1 px-3 py-1 rounded-full text-[12px] font-semibold"
            >
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                Mark Reviewed (
                {selectedIds.size}
                )
              </span>
            </button>

            <Select
              open={bulkCategoryOpen}
              onOpenChange={setBulkCategoryOpen}
              value={null}
              onValueChange={(val) => {
                if (typeof val === 'string') {
                  handleRecategorize(selectedRowIdArray, val === '__rta__' ? null : val).catch(() => {});
                }
              }}
            >
              <SelectTrigger className="px-3 py-1 rounded-full text-[12px] font-medium bg-[var(--surface)] border border-[var(--border)] text-[var(--text-primary)]">
                <SelectValue placeholder="Recategorize…" />
              </SelectTrigger>
              <SelectContent
                sideOffset={4}
                className="z-50 max-h-64 overflow-y-auto rounded-[8px] bg-[var(--surface)] border border-[var(--border)] p-1 shadow-[var(--shadow-popover)]"
              >
                {renderCategorySelectItems()}
              </SelectContent>
            </Select>

            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="px-2.5 py-1 rounded-full text-[12px] font-medium text-[var(--text-secondary)] hover:bg-[var(--control-bg)]"
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {/* Desktop Column Headers */}
      <CheckboxGroup
        aria-label="Transactions to triage"
        value={selectedRowIdArray}
        onValueChange={(next) => setSelectedIds(new Set(next))}
        allValues={allRowIds}
      >
        <div className="hidden sm:grid grid-cols-[44px_76px_1fr_148px_100px_80px_96px] items-center px-3 py-2 border-b border-[var(--border)] bg-[var(--surface-nested)]/60 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-tertiary)]">
          <div className="flex items-center justify-center">
            <Checkbox
              parent
              aria-label="Select all visible transactions"
              className="w-4 h-4 rounded-[4px] border border-[var(--border-strong)] bg-[var(--surface)] flex items-center justify-center data-checked:bg-[var(--accent)] data-checked:border-[var(--accent)] data-indeterminate:bg-[var(--accent)] data-indeterminate:border-[var(--accent)]"
            >
              <CheckboxIndicator className="text-white">
                <Check className="w-3 h-3" aria-hidden="true" />
              </CheckboxIndicator>
            </Checkbox>
          </div>
          <div>Date</div>
          <div>Merchant</div>
          <div>Category</div>
          <div>Account</div>
          <div>Status</div>
          <div className="text-right">Amount</div>
        </div>

        {/* Rows / Empty State */}
        {rows.length === 0 ? (
          <div className="py-12 px-4 text-center space-y-2">
            <Sparkles className="w-6 h-6 text-[var(--positive)] mx-auto" aria-hidden="true" />
            <p className="text-[13.5px] font-semibold text-[var(--text-primary)]">
              {tabStatus === 'unreviewed'
                ? 'Inbox zero — all transactions reviewed'
                : 'No matching transactions'}
            </p>
            <p className="text-[12px] text-[var(--text-tertiary)]">
              {tabStatus === 'unreviewed'
                ? 'Switch to All to inspect settled activity or add a new transaction.'
                : 'Try adjusting your search query or status filter.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)]">
            {rows.map((row) => {
              const isFocused = activeCursorId === row.id;
              const isSelected = selectedIds.has(row.id);
              const isInflow = row.amountCents > 0;
              const isUnreviewed = !row.reviewed;

              let rowClass = 'hover:bg-[var(--row-hover)]';
              if (isSelected) rowClass = 'bg-[var(--row-selected)]';
              else if (isUnreviewed) rowClass = 'hover:bg-[var(--triage-unreviewed-bg)]';

              return (
                <div
                  key={row.id}
                  id={`triage-row-${row.id}`}
                  className={`relative apple-transition ${rowClass} ${
                    isFocused
                      ? 'border-l-2 border-l-[var(--accent)] outline-[1.5px] outline-[var(--row-focused)] -outline-offset-1'
                      : ''
                  }`}
                >
                  {/* Desktop Row */}
                  <div className="hidden sm:grid grid-cols-[44px_76px_1fr_148px_100px_80px_96px] items-center px-3 py-2.5 text-[13px] gap-1">
                    <div className="flex items-center justify-center gap-1.5">
                      <Checkbox
                        value={row.id}
                        aria-label={`Select ${row.payee}`}
                        className="w-4 h-4 rounded-[4px] border border-[var(--border-strong)] bg-[var(--surface)] flex items-center justify-center data-checked:bg-[var(--accent)] data-checked:border-[var(--accent)]"
                      >
                        <CheckboxIndicator className="text-white">
                          <Check className="w-3 h-3" aria-hidden="true" />
                        </CheckboxIndicator>
                      </Checkbox>
                      <span className="w-2 flex justify-center">
                        {isUnreviewed && (
                          <span
                            className="w-1.5 h-1.5 rounded-full bg-[var(--triage-unreviewed)]"
                            aria-label="Unreviewed"
                            title="Unreviewed"
                          />
                        )}
                      </span>
                    </div>

                    <div className="font-mono-num text-[12px] text-[var(--text-tertiary)]">
                      {formatCompactDate(row.date)}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setActiveCursorId(row.id);
                        triggerInspect(row, false);
                      }}
                      className="text-left min-w-0 pr-2 focus:outline-none"
                    >
                      <div className={`truncate text-[var(--text-primary)] ${isUnreviewed ? 'font-medium' : 'font-normal'}`}>
                        {row.payee}
                      </div>
                      {row.memo && (
                        <div className="text-[11.5px] text-[var(--text-tertiary)] truncate">
                          {row.memo}
                        </div>
                      )}
                    </button>

                    <div className="min-w-0 pr-1">
                      {row.isTransfer || row.isSplit ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[4px] bg-[var(--surface-nested)] text-[11.5px] text-[var(--text-secondary)] truncate">
                          {row.isSplit && <Scissors className="w-3 h-3 shrink-0" aria-hidden="true" />}
                          <span className="truncate">{row.categoryName}</span>
                        </span>
                      ) : (
                        <Select
                          open={editingCategoryRowId === row.id ? true : undefined}
                          onOpenChange={(open) => {
                            if (!open && editingCategoryRowId === row.id) {
                              setEditingCategoryRowId(null);
                            }
                          }}
                          value={row.categoryId ?? '__rta__'}
                          onValueChange={(val) => {
                            if (typeof val === 'string') {
                              handleRecategorize([row.id], val === '__rta__' ? null : val).catch(() => {});
                            }
                          }}
                        >
                          <SelectTrigger
                            aria-label={`Category for ${row.payee}`}
                            className="max-w-full px-2 py-1 rounded-[4px] bg-[var(--surface-nested)] border border-[var(--border)] hover:border-[var(--border-strong)] text-[11.5px] text-[var(--text-primary)] truncate"
                          >
                            <SelectValue>{row.categoryName}</SelectValue>
                          </SelectTrigger>
                          <SelectContent
                            sideOffset={4}
                            className="z-50 max-h-60 overflow-y-auto rounded-[8px] bg-[var(--surface)] border border-[var(--border)] p-1 shadow-[var(--shadow-popover)]"
                          >
                            {renderCategorySelectItems()}
                          </SelectContent>
                        </Select>
                      )}
                    </div>

                    <div className="text-[12px] text-[var(--text-secondary)] truncate">
                      {row.accountName}
                    </div>

                    <div className="flex items-center gap-1">
                      {row.cleared === 'reconciled' && (
                        <Lock className="w-3 h-3 text-[var(--text-tertiary)] shrink-0" aria-label="Reconciled" />
                      )}
                      <button
                        type="button"
                        onClick={() => handleToggleReviewed([row.id], !row.reviewed)}
                        aria-label={row.reviewed ? `Mark ${row.payee} unreviewed` : `Mark ${row.payee} reviewed`}
                        className={`px-2 py-0.5 rounded-[4px] text-[11px] font-medium apple-transition ${
                          row.reviewed
                            ? 'bg-[var(--surface-nested)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                            : 'bg-[var(--triage-unreviewed-bg)] text-[var(--triage-unreviewed)] hover:opacity-85'
                        }`}
                      >
                        {row.reviewed ? 'Reviewed' : 'Review'}
                      </button>
                    </div>

                    <div
                      className={`text-right font-mono-num tabular-nums whitespace-nowrap ${
                        isInflow ? 'text-[var(--positive)]' : 'text-[var(--text-primary)]'
                      } ${isUnreviewed ? 'font-semibold' : 'font-medium'}`}
                    >
                      {formatCents(row.amountCents, { showSign: isInflow })}
                    </div>
                  </div>

                  {/* Mobile 2-Line Card Row (< 640px) */}
                  <div className="sm:hidden px-3.5 py-3 min-h-[60px] flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <Checkbox
                          value={row.id}
                          aria-label={`Select ${row.payee}`}
                          className="w-5 h-5 rounded-[4px] border border-[var(--border-strong)] bg-[var(--surface)] flex items-center justify-center data-checked:bg-[var(--accent)] data-checked:border-[var(--accent)] shrink-0"
                        >
                          <CheckboxIndicator className="text-white">
                            <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          </CheckboxIndicator>
                        </Checkbox>
                        {isUnreviewed && (
                          <span
                            className="w-1.5 h-1.5 rounded-full bg-[var(--triage-unreviewed)] shrink-0"
                            aria-label="Unreviewed"
                          />
                        )}
                        <button
                          type="button"
                          onClick={() => triggerInspect(row, false)}
                          className={`text-left text-[13.5px] text-[var(--text-primary)] truncate ${
                            isUnreviewed ? 'font-medium' : 'font-normal'
                          }`}
                        >
                          {row.payee}
                        </button>
                      </div>

                      <span
                        className={`font-mono-num text-[13.5px] tabular-nums shrink-0 ${
                          isInflow ? 'text-[var(--positive)]' : 'text-[var(--text-primary)]'
                        } ${isUnreviewed ? 'font-semibold' : 'font-medium'}`}
                      >
                        {formatCents(row.amountCents, { showSign: isInflow })}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 pl-7">
                      <span className="text-[12px] text-[var(--text-secondary)] truncate">
                        {formatCompactDate(row.date)}
                        {' · '}
                        {row.categoryName}
                        {row.cleared === 'reconciled' ? ' · Locked' : ''}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleToggleReviewed([row.id], !row.reviewed)}
                        className={`min-h-[44px] px-3 rounded-full text-[12px] font-semibold shrink-0 ${
                          row.reviewed
                            ? 'bg-[var(--surface-nested)] text-[var(--text-secondary)]'
                            : 'bg-[var(--triage-unreviewed-bg)] text-[var(--triage-unreviewed)]'
                        }`}
                      >
                        {row.reviewed ? 'Reviewed' : 'Review'}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CheckboxGroup>
    </section>
  );
};
