import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Plus,
  Scissors,
  Trash2,
  X,
} from 'lucide-react';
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
  SelectGroup,
  SelectGroupLabel,
  SelectItem,
  SelectItemIndicator,
  SelectTrigger,
  SelectValue,
} from '@ui-sdk/react/select';
import type { DrillDownDrawerProps } from '../../engine/sduiContract';
import {
  computeTransactionSplitRemainder,
  isTransactionReviewed,
} from '../../engine/transactionMutations';
import type { Transaction, TransactionSplit } from '../../types/budget';
import { useBudget } from '../../store/BudgetContext';
import {
  evaluateCurrencyExpression,
  formatBps,
  formatCents,
  formatCentsPlain,
  formatShortDate,
  generateId,
} from '../../utils/format';

interface SplitLineDraft {
  id: string;
  categoryId: string;
  memo: string;
  amountStr: string;
}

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

export const DRILL_DOWN_DRAWER_ID = 'santana-drill-down-drawer';

export const DrillDownDrawer: React.FC<{
  overridePayload?: DrillDownDrawerProps | null;
  onCloseOverride?: () => void;
}> = ({ overridePayload, onCloseOverride }) => {
  const {
    state,
    activeDrillDownRef,
    activeDrillDownPayload,
    closeDrillDown,
    setTransactionsReviewed,
    saveTransactionSplits,
  } = useBudget();

  const isDesktop = useIsDesktop();
  const payload = overridePayload ?? activeDrillDownPayload;
  const open = Boolean(payload);

  const [splittingTxId, setSplittingTxId] = useState<string | null>(null);
  const [splitDrafts, setSplitDrafts] = useState<SplitLineDraft[]>([]);
  const [dirtyDismissNotice, setDirtyDismissNotice] = useState(false);

  const txMap = useMemo(
    () => new Map(state.transactions.map((t) => [t.id, t])),
    [state.transactions],
  );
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

  const startSplitEditor = (tx: Transaction) => {
    setSplittingTxId(tx.id);
    setDirtyDismissNotice(false);
    if (tx.splits && tx.splits.length > 0) {
      setSplitDrafts(
        tx.splits.map((s) => ({
          id: s.id,
          categoryId: s.categoryId ?? '__rta__',
          memo: s.memo,
          amountStr: formatCentsPlain(Math.abs(s.amount)),
        })),
      );
      return;
    }
    const defaultCat = tx.categoryId ?? regularCategories[0]?.id ?? '__rta__';
    setSplitDrafts([
      {
        id: generateId('sp'),
        categoryId: defaultCat,
        memo: tx.memo || '',
        amountStr: formatCentsPlain(Math.abs(tx.amount)),
      },
      {
        id: generateId('sp'),
        categoryId: regularCategories[1]?.id ?? defaultCat,
        memo: '',
        amountStr: '0.00',
      },
    ]);
  };

  // Auto-enter Split Editor if opened via `S` shortcut
  useEffect(() => {
    if (!open || !activeDrillDownRef) {
      setSplittingTxId(null);
      setDirtyDismissNotice(false);
      return;
    }
    if (
      activeDrillDownRef.title.startsWith('Split · ')
      && activeDrillDownRef.txIds?.length === 1
    ) {
      const target = txMap.get(activeDrillDownRef.txIds[0]);
      if (target && !target.transferAccountId) {
        startSplitEditor(target);
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, activeDrillDownRef?.title, activeDrillDownRef?.txIds]);

  const splittingTx = splittingTxId ? txMap.get(splittingTxId) ?? null : null;

  const parsedSplitAmountsCents = useMemo(
    () => splitDrafts.map((d) => Math.max(0, evaluateCurrencyExpression(d.amountStr) ?? 0)),
    [splitDrafts],
  );

  const splitRemainder = useMemo(() => {
    if (!splittingTx) return { splitsSumCents: 0, remainingSplitCents: 0, isBalanced: false };
    return computeTransactionSplitRemainder(splittingTx.amount, parsedSplitAmountsCents);
  }, [splittingTx, parsedSplitAmountsCents]);

  const handleClose = () => {
    setSplittingTxId(null);
    setDirtyDismissNotice(false);
    if (onCloseOverride) onCloseOverride();
    else closeDrillDown();
  };

  const handleSaveSplits = () => {
    if (!splittingTx || !splitRemainder.isBalanced || splitDrafts.length < 2) return;
    const isOutflow = splittingTx.amount < 0;
    const nextSplits: TransactionSplit[] = splitDrafts.map((d, idx) => {
      const absCents = parsedSplitAmountsCents[idx] ?? 0;
      return {
        id: d.id,
        categoryId: d.categoryId === '__rta__' ? null : d.categoryId,
        memo: d.memo.trim(),
        amount: isOutflow ? -absCents : absCents,
      };
    });
    saveTransactionSplits(splittingTx.id, nextSplits);
    setSplittingTxId(null);
    setDirtyDismissNotice(false);
  };

  const unreviewedLineTxIds = useMemo(() => {
    if (!payload) return [];
    const ids: string[] = [];
    for (const item of payload.items) {
      if (!item.transactionId) continue;
      const tx = txMap.get(item.transactionId);
      if (tx && !isTransactionReviewed(tx)) ids.push(tx.id);
    }
    return ids;
  }, [payload, txMap]);

  return (
    <Drawer
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) handleClose();
      }}
      side={isDesktop ? 'right' : 'bottom'}
      snapPoints={isDesktop ? undefined : [0.55, 0.92]}
      defaultSnapPoint={isDesktop ? undefined : 0.55}
      dismissible={!splittingTxId}
      onDismissAttempt={() => {
        if (splittingTxId) setDirtyDismissNotice(true);
      }}
      modal
      preventEdgeSwipe={isDesktop}
    >
      <DrawerBackdrop className="fixed inset-0 z-50 bg-black/35 dark:bg-black/60 backdrop-blur-xs transition-opacity duration-150 data-starting-style:opacity-0 data-ending-style:opacity-0" />
      <DrawerContent
        id={DRILL_DOWN_DRAWER_ID}
        initialFocus="content"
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

        {payload && (
          <>
            {/* Sticky Header */}
            <div className="px-5 py-4 border-b border-[var(--border)] flex items-start justify-between gap-3 shrink-0">
              <div className="min-w-0 space-y-1">
                <DrawerTitle className="font-display text-[17px] font-semibold text-[var(--text-primary)] truncate">
                  {payload.title}
                </DrawerTitle>
                <DrawerDescription className="text-[12.5px] text-[var(--text-secondary)]">
                  {payload.subtitle || `${payload.totalLineCount} line items`}
                </DrawerDescription>
                <div className="font-mono-num text-[20px] font-semibold text-[var(--text-primary)] pt-0.5">
                  {formatCents(payload.parentTotalCents)}
                </div>
              </div>

              <DrawerClose
                aria-label="Close drill-down drawer"
                className="p-2 rounded-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--control-bg)] apple-transition shrink-0"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </DrawerClose>
            </div>

            {/* Scrollable Body */}
            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 space-y-3">
              {dirtyDismissNotice && splittingTx && (
                <div
                  role="alert"
                  className="p-3 rounded-[6px] bg-[var(--warning-bg)] border border-[var(--warning)] flex items-center justify-between gap-2 text-[12px]"
                >
                  <span className="font-medium text-[var(--warning)]">
                    Discard unsaved split changes?
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setDirtyDismissNotice(false)}
                      className="px-2.5 py-1 rounded-full bg-[var(--surface)] text-[var(--text-primary)] font-medium"
                    >
                      Keep Editing
                    </button>
                    <button
                      type="button"
                      onClick={handleClose}
                      className="px-2.5 py-1 rounded-full bg-[var(--danger)] text-white font-semibold"
                    >
                      Discard
                    </button>
                  </div>
                </div>
              )}

              {splittingTx && (
                <div data-drawer-no-drag className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                        Split Transaction ·
                        {' '}
                        {splittingTx.payee}
                      </div>
                      <div className="text-[12px] text-[var(--text-tertiary)] font-mono-num">
                        {formatShortDate(splittingTx.date)}
                        {' · Total '}
                        {formatCents(splittingTx.amount)}
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-[4px] font-mono-num text-[11.5px] font-semibold ${
                        splitRemainder.isBalanced
                          ? 'bg-[var(--positive-bg)] text-[var(--positive)]'
                          : 'bg-[var(--warning-bg)] text-[var(--warning)]'
                      }`}
                    >
                      {splitRemainder.isBalanced
                        ? 'Balanced ($0.00 left)'
                        : `${formatCents(Math.abs(splitRemainder.remainingSplitCents))} ${
                          splitRemainder.remainingSplitCents > 0 ? 'left' : 'over'
                        }`}
                    </span>
                  </div>

                  <div className="space-y-2">
                    {splitDrafts.map((sp, idx) => (
                      <div
                        key={sp.id}
                        className="p-2.5 rounded-[6px] bg-[var(--surface-nested)] border border-[var(--border)] space-y-2"
                      >
                        <div className="grid grid-cols-[1fr_104px_28px] gap-2 items-center">
                          <Select
                            value={sp.categoryId}
                            onValueChange={(val) => {
                              if (typeof val === 'string') {
                                setSplitDrafts((prev) => prev.map((item, i) => (
                                  i === idx ? { ...item, categoryId: val } : item
                                )));
                              }
                            }}
                          >
                            <SelectTrigger
                              aria-label={`Split ${idx + 1} category`}
                              className="px-2.5 py-1.5 rounded-[6px] bg-[var(--surface)] border border-[var(--border)] text-[12px] text-[var(--text-primary)] truncate"
                            >
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent
                              sideOffset={4}
                              className="z-[60] max-h-56 overflow-y-auto rounded-[8px] bg-[var(--surface)] border border-[var(--border)] p-1 shadow-[var(--shadow-popover)]"
                            >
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
                                const cats = regularCategories.filter((c) => c.groupId === grp.id);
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
                            </SelectContent>
                          </Select>

                          <input
                            type="text"
                            aria-label={`Split ${idx + 1} amount`}
                            placeholder="0.00"
                            value={sp.amountStr}
                            onChange={(e) => {
                              const { value } = e.target;
                              setSplitDrafts((prev) => prev.map((item, i) => (
                                i === idx ? { ...item, amountStr: value } : item
                              )));
                            }}
                            className="px-2.5 py-1.5 rounded-[6px] bg-[var(--surface)] border border-[var(--border)] font-mono-num text-[12.5px] text-right text-[var(--text-primary)]"
                          />

                          <button
                            type="button"
                            disabled={splitDrafts.length <= 2}
                            onClick={() => setSplitDrafts((prev) => prev.filter((_, i) => i !== idx))}
                            aria-label="Remove split line"
                            className="p-1 rounded-[4px] text-[var(--text-tertiary)] hover:text-[var(--danger)] disabled:opacity-30"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>

                        <input
                          type="text"
                          aria-label={`Split ${idx + 1} memo`}
                          placeholder="Optional memo..."
                          value={sp.memo}
                          onChange={(e) => {
                            const { value } = e.target;
                            setSplitDrafts((prev) => prev.map((item, i) => (
                              i === idx ? { ...item, memo: value } : item
                            )));
                          }}
                          className="w-full px-2.5 py-1 rounded-[6px] bg-[var(--surface)] border border-[var(--border-subtle)] text-[12px] text-[var(--text-secondary)]"
                        />
                      </div>
                    ))}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setSplitDrafts((prev) => [
                        ...prev,
                        {
                          id: generateId('sp'),
                          categoryId: regularCategories[0]?.id ?? '__rta__',
                          memo: '',
                          amountStr: splitRemainder.remainingSplitCents > 0
                            ? formatCentsPlain(splitRemainder.remainingSplitCents)
                            : '0.00',
                        },
                      ])}
                      className="inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--accent)] hover:underline"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Add Split Line</span>
                    </button>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSplittingTxId(null);
                          setDirtyDismissNotice(false);
                        }}
                        className="px-3 py-1.5 rounded-full text-[12px] font-medium text-[var(--text-secondary)] hover:bg-[var(--control-bg)]"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={!splitRemainder.isBalanced || splitDrafts.length < 2}
                        onClick={handleSaveSplits}
                        className="cta-primary px-4 py-1.5 rounded-full text-[12px] font-semibold disabled:opacity-40"
                      >
                        Save Splits
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {!splittingTx && payload.items.length === 0 && (
                <div className="py-10 text-center space-y-2">
                  <p className="text-[13px] font-medium text-[var(--text-secondary)]">
                    No line items for this selection
                  </p>
                  <DrawerClose className="px-3.5 py-1.5 rounded-full text-[12px] font-medium bg-[var(--surface-nested)] border border-[var(--border)]">
                    Close
                  </DrawerClose>
                </div>
              )}

              {!splittingTx && payload.items.length > 0 && (
                <div className="divide-y divide-[var(--border-subtle)] rounded-[8px] border border-[var(--border)] overflow-hidden">
                  {payload.items.map((item) => {
                    const tx = item.transactionId ? txMap.get(item.transactionId) : undefined;
                    const reviewed = tx ? isTransactionReviewed(tx) : true;
                    return (
                      <div
                        key={item.id}
                        className={`px-3.5 py-3 flex items-center justify-between gap-3 ${
                          item.isOverflow ? 'bg-[var(--surface-nested)]' : 'bg-[var(--surface)]'
                        }`}
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-2 min-w-0">
                            {tx && !reviewed && (
                              <span
                                className="w-1.5 h-1.5 rounded-full bg-[var(--triage-unreviewed)] shrink-0"
                                aria-label="Unreviewed"
                              />
                            )}
                            <span className="text-[13px] font-medium text-[var(--text-primary)] truncate">
                              {item.label}
                            </span>
                          </div>
                          <div className="text-[11.5px] text-[var(--text-tertiary)] truncate">
                            {[
                              item.date ? formatShortDate(item.date) : null,
                              item.categoryName,
                              item.sublabel,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </div>
                          {tx && !tx.transferAccountId && (
                            <div className="flex items-center gap-1.5 pt-1">
                              <button
                                type="button"
                                onClick={() => setTransactionsReviewed([tx.id], !reviewed)}
                                className={`px-2 py-0.5 rounded-[4px] text-[11px] font-medium ${
                                  reviewed
                                    ? 'bg-[var(--surface-nested)] text-[var(--text-secondary)]'
                                    : 'bg-[var(--triage-unreviewed-bg)] text-[var(--triage-unreviewed)]'
                                }`}
                              >
                                {reviewed ? 'Reviewed' : 'Mark Reviewed'}
                              </button>
                              <button
                                type="button"
                                onClick={() => startSplitEditor(tx)}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[4px] text-[11px] font-medium bg-[var(--surface-nested)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                              >
                                <Scissors className="w-3 h-3" aria-hidden="true" />
                                <span>Split</span>
                              </button>
                            </div>
                          )}
                        </div>

                        <div className="text-right shrink-0 space-y-0.5">
                          <div className="font-mono-num text-[13px] font-semibold text-[var(--text-primary)] tabular-nums">
                            {formatCents(item.amountCents)}
                          </div>
                          {item.shareBps !== undefined && (
                            <div className="font-mono-num text-[11px] text-[var(--text-tertiary)]">
                              {formatBps(item.shareBps)}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Sticky Reconciled Footer */}
            <div className="px-5 py-3.5 border-t border-[var(--border)] bg-[var(--surface)] flex flex-wrap items-center justify-between gap-2 shrink-0 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
              <div className="flex items-center gap-1.5 text-[12px]">
                <CheckCircle2
                  className={`w-4 h-4 shrink-0 ${
                    payload.mathVerified ? 'text-[var(--positive)]' : 'text-[var(--warning)]'
                  }`}
                  aria-hidden="true"
                />
                <span className="text-[var(--text-secondary)]">Subtotal:</span>
                <span className="font-mono-num font-semibold text-[var(--text-primary)]">
                  {formatCents(payload.itemsSumCents)}
                </span>
              </div>

              <div className="flex items-center gap-2">
                {unreviewedLineTxIds.length > 0 && !splittingTx && (
                  <button
                    type="button"
                    onClick={() => setTransactionsReviewed(unreviewedLineTxIds, true)}
                    className="cta-primary px-3.5 py-1.5 rounded-full text-[12px] font-semibold apple-transition"
                  >
                    Mark All Reviewed (
                    {unreviewedLineTxIds.length}
                    )
                  </button>
                )}
                <DrawerClose className="px-3.5 py-1.5 rounded-full text-[12px] font-medium bg-[var(--surface-nested)] border border-[var(--border)] text-[var(--text-primary)] hover:border-[var(--border-strong)] apple-transition">
                  Done
                </DrawerClose>
              </div>
            </div>
          </>
        )}
      </DrawerContent>
    </Drawer>
  );
};
