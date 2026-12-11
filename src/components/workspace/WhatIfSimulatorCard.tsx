import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle, CheckCircle2, RotateCcw, SlidersHorizontal,
} from 'lucide-react';
import { Field, FieldLabel } from '@ui-sdk/react/field';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectItemIndicator,
  SelectTrigger,
  SelectValue,
} from '@ui-sdk/react/select';
import {
  Slider,
  SliderControl,
  SliderIndicator,
  SliderThumb,
  SliderTrack,
  SliderValue,
} from '@ui-sdk/react/slider';
import { Tabs, TabsList, TabsTab } from '@ui-sdk/react/tabs';
import type {
  WhatIfMode,
  WhatIfSimulatorInput,
  WhatIfSimulatorProps,
} from '../../engine/sduiContract';
import { simulateWhatIfScenario } from '../../engine/sduiTools';
import { useBudget } from '../../store/BudgetContext';
import { bpsToCssPercent, formatBps, formatCents } from '../../utils/format';

export interface WhatIfSimulatorCardProps {
  data: WhatIfSimulatorProps;
  loading?: boolean;
  error?: string;
  onRetry?: () => void;
  onEnterBalance?: () => void;
}

const CUT_PRESETS_BPS = [1000, 1500, 2500, 5000] as const;
const INCOME_PRESETS_CENTS = [25000, 50000, 100000, -25000] as const;
const SPEND_PRESETS_CENTS = [5000, 15000, 50000] as const;

export const WhatIfSimulatorCard: React.FC<WhatIfSimulatorCardProps> = ({
  data: initialProps,
  loading = false,
  error,
  onRetry,
  onEnterBalance,
}) => {
  const { state } = useBudget();

  const [overrideInput, setOverrideInput] = useState<WhatIfSimulatorInput | null>(null);

  // Sync reset when upstream preset changes (e.g. from ActionCard open_simulator)
  useEffect(() => {
    setOverrideInput(null);
  }, [initialProps.id, initialProps.mode, initialProps.selectedCategoryId, initialProps.slider.value]);

  const simProps: WhatIfSimulatorProps = useMemo(() => {
    if (!overrideInput) return initialProps;
    return simulateWhatIfScenario(state, overrideInput);
  }, [overrideInput, initialProps, state]);

  if (loading) {
    return (
      <section
        aria-label="What-If simulator"
        aria-busy="true"
        className="surface-card rounded-[10px] p-4 sm:p-5 min-h-[236px] space-y-4"
      >
        <div className="h-4 w-40 rounded-[4px] bg-[var(--control-bg)] animate-pulse" />
        <div className="h-9 w-full rounded-full bg-[var(--control-bg)] animate-pulse" />
        <div className="h-24 w-full rounded-[6px] bg-[var(--control-bg)] animate-pulse" />
      </section>
    );
  }

  if (error) {
    return (
      <section
        aria-label="What-If simulator"
        className="surface-card rounded-[10px] border-[var(--danger)] p-4 sm:p-5 space-y-3"
      >
        <div className="flex items-center justify-between gap-2 text-[13px] font-medium text-[var(--danger)]">
          <span>Simulator unavailable</span>
          <button
            type="button"
            onClick={() => {
              setOverrideInput(null);
              onRetry?.();
            }}
            className="px-3 py-1 rounded-full text-[12px] font-semibold bg-[var(--danger-bg)] text-[var(--danger)]"
          >
            Reset Simulator
          </button>
        </div>
      </section>
    );
  }

  const {
    mode,
    selectedMonth,
    asOfDate,
    accountName,
    slider,
    selectedCategoryId,
    availableCategories,
    baseline,
    projected,
    statusSummary,
  } = simProps;

  const isEmptyCash = baseline.liquidCashCents === 0 && mode === 'one_time_spend';

  let statusClass = 'bg-[var(--positive-bg)] text-[var(--positive)]';
  let barClass = 'bg-[var(--positive)]';
  let StatusIcon = CheckCircle2;
  let statusText = 'Safe';
  if (projected.runwayStatus === 'overdraft') {
    statusClass = 'bg-[var(--danger-bg)] text-[var(--danger)]';
    barClass = 'bg-[var(--danger)]';
    StatusIcon = AlertTriangle;
    statusText = 'Overdraft';
  } else if (projected.runwayStatus === 'below_cushion') {
    statusClass = 'bg-[var(--warning-bg)] text-[var(--warning)]';
    barClass = 'bg-[var(--warning)]';
    StatusIcon = AlertTriangle;
    statusText = 'Below cushion';
  }

  const applyInput = (patch: Partial<WhatIfSimulatorInput>) => {
    const baseMode = patch.mode ?? mode;
    const nextCat = patch.categoryId ?? selectedCategoryId ?? availableCategories[0]?.categoryId;
    const nextInput: WhatIfSimulatorInput = {
      mode: baseMode,
      selectedMonth,
      asOfDate,
      categoryId: baseMode === 'category_pct_cut' ? nextCat : undefined,
      cutBps: baseMode === 'category_pct_cut'
        ? (patch.cutBps ?? (mode === 'category_pct_cut' ? slider.value : 1500))
        : undefined,
      monthlyIncomeDeltaCents: baseMode === 'income_delta'
        ? (patch.monthlyIncomeDeltaCents ?? (mode === 'income_delta' ? slider.value : 50000))
        : undefined,
      oneTimeSpendCents: baseMode === 'one_time_spend'
        ? (patch.oneTimeSpendCents ?? (mode === 'one_time_spend' ? slider.value : 15000))
        : undefined,
    };
    setOverrideInput(nextInput);
  };

  const handleSliderChange = (rawNext: number | number[]) => {
    const nextNum = Array.isArray(rawNext) ? rawNext[0] : rawNext;
    if (mode === 'category_pct_cut') {
      applyInput({ mode: 'category_pct_cut', cutBps: nextNum });
    } else if (mode === 'income_delta') {
      applyInput({ mode: 'income_delta', monthlyIncomeDeltaCents: nextNum });
    } else {
      applyInput({ mode: 'one_time_spend', oneTimeSpendCents: nextNum });
    }
  };

  const formatSliderVal = (v: number): string => (
    slider.unit === 'currency_cents'
      ? formatCents(v, { showSign: mode === 'income_delta' && v > 0 })
      : formatBps(v)
  );

  let sliderFieldLabel = 'Extra one-time spend';
  if (mode === 'category_pct_cut') sliderFieldLabel = 'Category spending cut';
  else if (mode === 'income_delta') sliderFieldLabel = 'Monthly income change';

  return (
    <section
      aria-label="What-If Cash Runway Simulator"
      data-sdui-component="what_if_simulator"
      className="surface-card rounded-[10px] p-4 sm:p-5 space-y-4"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2.5">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-tertiary)]">
            <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
            <span>What-If Simulator</span>
          </div>
          <h2 className="mt-0.5 font-display text-[15px] font-semibold text-[var(--text-primary)] truncate">
            {simProps.scenarioLabel}
          </h2>
          <p className="text-[12px] text-[var(--text-tertiary)] truncate">
            {accountName}
            {' · '}
            {formatCents(baseline.liquidCashCents)}
            {' liquid'}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {overrideInput && (
            <button
              type="button"
              onClick={() => setOverrideInput(null)}
              aria-label="Reset simulator"
              title="Reset simulator"
              className="p-1.5 rounded-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--control-bg)] apple-transition"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
          <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold ${statusClass}`}>
            <StatusIcon className="w-3 h-3 shrink-0" aria-hidden="true" />
            <span>{statusText}</span>
          </span>
        </div>
      </div>

      {/* Mode Switcher Tabs */}
      <Tabs
        value={mode}
        onValueChange={(nextMode) => {
          if (!nextMode) return;
          applyInput({ mode: nextMode as WhatIfMode });
        }}
      >
        <TabsList
          aria-label="Simulation mode"
          className="grid grid-cols-3 items-center p-1 rounded-full bg-[var(--control-bg)]"
        >
          <TabsTab
            value="one_time_spend"
            className="flex items-center justify-center min-h-[30px] px-2.5 py-1 rounded-full text-[11.5px] font-medium leading-none text-center text-[var(--text-secondary)] data-selected:bg-[var(--surface-elevated)] data-selected:text-[var(--text-primary)] data-selected:font-semibold data-selected:shadow-[var(--shadow-pill)] apple-transition"
          >
            <span className="truncate">Spend</span>
          </TabsTab>
          <TabsTab
            value="category_pct_cut"
            className="flex items-center justify-center min-h-[30px] px-2.5 py-1 rounded-full text-[11.5px] font-medium leading-none text-center text-[var(--text-secondary)] data-selected:bg-[var(--surface-elevated)] data-selected:text-[var(--text-primary)] data-selected:font-semibold data-selected:shadow-[var(--shadow-pill)] apple-transition"
          >
            <span className="truncate">Cut Category %</span>
          </TabsTab>
          <TabsTab
            value="income_delta"
            className="flex items-center justify-center min-h-[30px] px-2.5 py-1 rounded-full text-[11.5px] font-medium leading-none text-center text-[var(--text-secondary)] data-selected:bg-[var(--surface-elevated)] data-selected:text-[var(--text-primary)] data-selected:font-semibold data-selected:shadow-[var(--shadow-pill)] apple-transition"
          >
            <span className="truncate">Income</span>
          </TabsTab>
        </TabsList>
      </Tabs>

      {isEmptyCash ? (
        <div className="rounded-[8px] bg-[var(--surface-nested)] border border-[var(--border-subtle)] p-4 text-center space-y-2.5">
          <p className="text-[12.5px] text-[var(--text-secondary)]">
            Connect or enter a checking balance to model What-If spending
          </p>
          {onEnterBalance && (
            <button
              type="button"
              onClick={onEnterBalance}
              className="cta-primary px-3.5 py-1.5 rounded-full text-[12px] font-semibold apple-transition"
            >
              Enter Balance
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Category Selector for Cut Category % */}
          {mode === 'category_pct_cut' && availableCategories.length > 0 && (
            <Field className="space-y-1">
              <FieldLabel className="text-[11.5px] font-medium text-[var(--text-secondary)]">
                Target Category
              </FieldLabel>
              <Select
                value={selectedCategoryId ?? availableCategories[0].categoryId}
                onValueChange={(nextCatId) => {
                  if (typeof nextCatId === 'string') {
                    applyInput({ mode: 'category_pct_cut', categoryId: nextCatId });
                  }
                }}
              >
                <SelectTrigger className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-[6px] bg-[var(--surface-nested)] border border-[var(--border)] text-[13px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent
                  sideOffset={4}
                  className="z-50 max-h-60 overflow-y-auto rounded-[8px] bg-[var(--surface)] border border-[var(--border)] p-1 shadow-[var(--shadow-popover)]"
                >
                  {availableCategories.map((cat) => (
                    <SelectItem
                      key={cat.categoryId}
                      value={cat.categoryId}
                      label={cat.name}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[4px] text-[12.5px] text-[var(--text-primary)] data-highlighted:bg-[var(--row-hover)] cursor-pointer outline-none"
                    >
                      <span>{cat.name}</span>
                      <span className="font-mono-num text-[11.5px] text-[var(--text-tertiary)]">
                        {formatCents(cat.baselineMonthlySpendCents)}
                        /mo
                      </span>
                      <SelectItemIndicator className="sr-only">Selected</SelectItemIndicator>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          )}

          {/* @ui-sdk/react/slider inside Field */}
          <div
            data-drawer-no-drag
            className="rounded-[8px] bg-[var(--surface-nested)] border border-[var(--border-subtle)] p-3.5 space-y-2.5"
          >
            <Field>
              <Slider
                min={slider.min}
                max={slider.max}
                step={slider.step}
                value={slider.value}
                onValueChange={handleSliderChange}
                format={formatSliderVal}
              >
                <div className="flex items-center justify-between gap-2">
                  <FieldLabel className="text-[12px] font-medium text-[var(--text-secondary)]">
                    {sliderFieldLabel}
                  </FieldLabel>
                  <SliderValue className="font-mono-num text-[18px] font-semibold text-[var(--text-primary)]" />
                </div>

                <SliderControl className="relative flex items-center w-full h-11 sm:h-7 touch-none cursor-pointer select-none">
                  <SliderTrack className="relative h-1.5 w-full rounded-full bg-[var(--control-bg)]">
                    <SliderIndicator className={`h-full rounded-full ${barClass}`} />
                    <SliderThumb
                      aria-label={sliderFieldLabel}
                      className="block w-[22px] h-[22px] sm:w-4 sm:h-4 rounded-full bg-[var(--surface)] border-2 border-[var(--accent)] shadow-[var(--shadow-pill)] -translate-x-1/2 -translate-y-1/2 top-1/2 [&:has(:focus-visible)]:outline-2 [&:has(:focus-visible)]:outline-offset-2 [&:has(:focus-visible)]:outline-[var(--accent)] data-dragging:scale-110 data-dragging:ring-4 data-dragging:ring-[var(--accent-soft)] data-disabled:opacity-45 apple-transition"
                    />
                  </SliderTrack>
                </SliderControl>
              </Slider>
            </Field>

            {/* Quick Presets */}
            <div className="flex items-center gap-1.5 flex-wrap">
              {mode === 'category_pct_cut' && CUT_PRESETS_BPS.map((bps) => (
                <button
                  key={bps}
                  type="button"
                  onClick={() => applyInput({ mode: 'category_pct_cut', cutBps: bps })}
                  className={`px-2.5 py-1 rounded-full text-[11.5px] font-semibold font-mono-num apple-transition ${
                    slider.value === bps
                      ? 'cta-primary'
                      : 'bg-[var(--surface)] border border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {formatBps(bps)}
                </button>
              ))}

              {mode === 'income_delta' && INCOME_PRESETS_CENTS.map((cents) => (
                <button
                  key={cents}
                  type="button"
                  onClick={() => applyInput({ mode: 'income_delta', monthlyIncomeDeltaCents: cents })}
                  className={`px-2.5 py-1 rounded-full text-[11.5px] font-semibold font-mono-num apple-transition ${
                    slider.value === cents
                      ? 'cta-primary'
                      : 'bg-[var(--surface)] border border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {formatCents(cents, { showSign: true })}
                </button>
              ))}

              {mode === 'one_time_spend' && (
                <>
                  {SPEND_PRESETS_CENTS.map((cents) => (
                    <button
                      key={cents}
                      type="button"
                      onClick={() => applyInput({ mode: 'one_time_spend', oneTimeSpendCents: cents })}
                      className={`px-2.5 py-1 rounded-full text-[11.5px] font-semibold font-mono-num apple-transition ${
                        slider.value === cents
                          ? 'cta-primary'
                          : 'bg-[var(--surface)] border border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {formatCents(cents)}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => applyInput({
                      mode: 'one_time_spend',
                      oneTimeSpendCents: baseline.maxSafeSpendCents,
                    })}
                    className={`px-2.5 py-1 rounded-full text-[11.5px] font-semibold font-mono-num apple-transition ${
                      slider.value === baseline.maxSafeSpendCents
                        ? 'cta-primary'
                        : 'bg-[var(--surface)] border border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    Max Safe (
                    {formatCents(baseline.maxSafeSpendCents)}
                    )
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Runway Gauge Positioned Strictly with bpsToCssPercent */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[12px]">
              <span className="text-[var(--text-secondary)]">Pre-payday projected cash</span>
              <span className="font-mono-num font-semibold text-[var(--text-primary)]">
                {formatCents(projected.prePaydayCashCents)}
              </span>
            </div>
            <div className="relative h-2 w-full rounded-full bg-[var(--control-bg)] overflow-visible">
              <div
                className={`h-full rounded-full apple-transition ${barClass}`}
                style={{ width: bpsToCssPercent(projected.runwayBarFillBps) }}
              />
              <div
                title={`Safety cushion: ${formatCents(baseline.safetyCushionCents)}`}
                className="absolute -top-1 -bottom-1 w-[2px] rounded-full bg-[var(--text-primary)]"
                style={{ left: bpsToCssPercent(projected.cushionMarkerBps) }}
              />
            </div>
            <div className="flex items-center justify-between text-[11.5px] text-[var(--text-tertiary)] font-mono-num">
              <span>
                Cushion:
                {' '}
                {formatCents(baseline.safetyCushionCents)}
              </span>
              <span
                className={
                  projected.cushionDeltaCents >= 0 ? 'text-[var(--positive)]' : 'text-[var(--danger)]'
                }
              >
                {formatCents(projected.cushionDeltaCents, { showSign: true })}
                {' vs cushion'}
              </span>
            </div>
          </div>

          {/* Projected Metrics Grid */}
          <div className="grid grid-cols-2 gap-2.5 text-[12px]">
            <div className="rounded-[8px] bg-[var(--surface-nested)] border border-[var(--border-subtle)] px-3 py-2">
              <div className="text-[11px] text-[var(--text-tertiary)]">Runway &amp; 12-Mo Impact</div>
              <div className="font-mono-num font-semibold text-[var(--text-primary)] mt-0.5">
                {projected.runwayDays}
                d
                {projected.runwayDeltaDays !== 0 && (
                  <span
                    className={`ml-1.5 text-[11px] ${
                      projected.runwayDeltaDays > 0 ? 'text-[var(--positive)]' : 'text-[var(--danger)]'
                    }`}
                  >
                    (
                    {projected.runwayDeltaDays > 0 ? `+${projected.runwayDeltaDays}` : projected.runwayDeltaDays}
                    d)
                  </span>
                )}
              </div>
              <div className="font-mono-num text-[11px] text-[var(--text-secondary)]">
                {formatCents(projected.annualImpactCents, { showSign: true })}
                /yr
              </div>
            </div>

            <div className="rounded-[8px] bg-[var(--surface-nested)] border border-[var(--border-subtle)] px-3 py-2">
              <div className="text-[11px] text-[var(--text-tertiary)]">
                {baseline.nextPaydayDate ? `After payday (${baseline.nextPaydayDate})` : 'Monthly Net'}
              </div>
              <div className="font-mono-num font-semibold text-[var(--text-primary)] mt-0.5">
                {formatCents(projected.postPaydayCashCents)}
              </div>
              <div className="font-mono-num text-[11px] text-[var(--text-secondary)]">
                {statusSummary}
              </div>
            </div>
          </div>
        </>
      )}
    </section>
  );
};
