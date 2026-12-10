import React, { useMemo } from 'react';
import { CheckCircle2, CreditCard, ShieldAlert } from 'lucide-react';
import { computeFinancialVitals } from '../../engine/budgetEngine';
import { simulateWhatIfScenario } from '../../engine/sduiTools';
import { useBudget } from '../../store/BudgetContext';
import {
  bpsToCssPercent,
  formatCents,
  getCurrentMonthKey,
  getTodayISO,
} from '../../utils/format';
import { WhatIfSimulatorCard } from '../workspace/WhatIfSimulatorCard';

export const FinancialVitalsPanel: React.FC = () => {
  const {
    state,
    accountSummary,
    currentMonthData,
    setIsQuickSwapOpen,
  } = useBudget();
  const currentMonthKey = getCurrentMonthKey();
  const asOfDate = getTodayISO();

  const trackingCash = accountSummary.trackingTotalCents;

  const vitals = useMemo(
    () => computeFinancialVitals(state, currentMonthData, currentMonthKey),
    [state, currentMonthData, currentMonthKey],
  );

  const baselineSim = useMemo(
    () => simulateWhatIfScenario(state, {
      mode: 'one_time_spend',
      selectedMonth: currentMonthKey,
      asOfDate,
      oneTimeSpendCents: 0,
    }),
    [state, currentMonthKey, asOfDate],
  );

  let floatColor = 'text-[var(--positive)]';
  let floatBg = 'bg-[var(--positive-bg)] text-[var(--positive)]';
  let floatLabel = '100% Covered by Cash ✓';
  if (vitals.cardCount === 0) {
    floatLabel = 'No active credit cards';
    floatColor = 'text-[var(--text-secondary)]';
    floatBg = 'bg-[var(--surface-nested)] text-[var(--text-secondary)]';
  } else if (vitals.totalCardFloat > 0) {
    floatLabel = `${formatCents(vitals.totalCardFloat)} Uncovered`;
    floatColor = 'text-[var(--warning)]';
    floatBg = 'bg-[var(--warning-bg)] text-[var(--warning)]';
  }

  let runwayColor = 'text-[var(--danger)]';
  let runwayBarColor = 'bg-[var(--danger)]';
  if (vitals.runwayDays >= 45) {
    runwayColor = 'text-[var(--positive)]';
    runwayBarColor = 'bg-[var(--positive)]';
  } else if (vitals.runwayDays >= 20) {
    runwayColor = 'text-[var(--warning)]';
    runwayBarColor = 'bg-[var(--warning)]';
  }

  return (
    <div className="space-y-5">
      {/* Top 2 Decision Cards: Cash Runway + Credit Card Coverage */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <section className="rounded-[6px] surface-card p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-semibold text-[var(--text-secondary)]">
              True Cash Runway
            </span>
            <span className="px-2.5 py-0.5 rounded-full text-[11.5px] font-medium bg-[var(--surface-nested)] text-[var(--text-secondary)]">
              Liquid Cash
              {' '}
              {formatCents(vitals.totalLiquidCash)}
            </span>
          </div>

          <div className="flex items-baseline gap-2.5">
            <span
              className={`font-hero-num text-[34px] font-semibold leading-none tracking-[-0.03em] ${runwayColor}`}
            >
              {vitals.runwayDays}
              {' days'}
            </span>
            <span className="text-[13px] text-[var(--text-secondary)]">
              of essential bills covered right now
            </span>
          </div>

          <div className="space-y-1.5">
            <div className="relative h-1.5 w-full rounded-full bg-[var(--control-bg)] overflow-visible">
              <div
                className={`h-full rounded-full apple-transition ${runwayBarColor}`}
                style={{ width: bpsToCssPercent(baselineSim.projected.runwayBarFillBps) }}
              />
              <span
                aria-hidden="true"
                className="absolute -top-0.5 -bottom-0.5 w-[1.5px] bg-[var(--text-tertiary)]/50"
                style={{ left: '33.3%' }}
                title="30-day target"
              />
              <span
                aria-hidden="true"
                className="absolute -top-0.5 -bottom-0.5 w-[1.5px] bg-[var(--text-tertiary)]/50"
                style={{ left: '66.6%' }}
                title="60-day cushion"
              />
            </div>
            <div className="flex items-center justify-between text-[10.5px] font-mono-num text-[var(--text-tertiary)]">
              <span>0d</span>
              <span>30d</span>
              <span>60d</span>
              <span>90d+</span>
            </div>
          </div>

          <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2.5 text-[12.5px]">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <div className="text-[var(--text-tertiary)]">Essential Burn / mo</div>
                <div className="font-mono-num font-semibold text-[var(--text-primary)] mt-0.5">
                  {formatCents(vitals.avgMonthlyEssentialSpend)}
                </div>
              </div>
              <div>
                <div className="text-[var(--text-tertiary)]">All-Spend Runway</div>
                <div className="font-mono-num font-semibold text-[var(--text-primary)] mt-0.5">
                  {vitals.totalSpendRunwayDays}
                  {' days'}
                </div>
              </div>
            </div>
            {trackingCash > 0 && (
              <div className="text-[11.5px] text-[var(--text-tertiary)]">
                Budget accounts only · Excludes
                {' '}
                {formatCents(trackingCash)}
                {' in Off-Budget accounts'}
              </div>
            )}
          </div>
        </section>

        <section className="rounded-[6px] surface-card p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
              <CreditCard className="w-4 h-4 text-[var(--text-secondary)]" aria-hidden="true" />
              <span>Credit Card Coverage</span>
            </span>
            <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-[4px] text-[11.5px] font-semibold ${floatBg}`}>
              {vitals.totalCardFloat > 0 ? (
                <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{floatLabel}</span>
            </span>
          </div>

          {vitals.cardCount === 0 ? (
            <div className="flex items-baseline gap-2.5">
              <span className="font-hero-num text-[34px] font-semibold leading-none tracking-[-0.03em] text-[var(--text-primary)]">
                All clear
              </span>
              <span className="text-[13px] text-[var(--text-secondary)]">
                add a credit card to track coverage
              </span>
            </div>
          ) : (
            <div className="flex items-baseline gap-2.5">
              <span className={`font-hero-num text-[34px] font-semibold leading-none tracking-[-0.03em] ${floatColor}`}>
                {formatCents(vitals.totalCardFloat)}
              </span>
              <span className="text-[13px] text-[var(--text-secondary)]">
                not backed by cash yet
              </span>
            </div>
          )}

          <div className="pt-3 border-t border-[var(--border-subtle)] grid grid-cols-2 gap-4 text-[12.5px]">
            <div>
              <div className="text-[var(--text-tertiary)]">Total Card Balances</div>
              <div className="font-mono-num font-semibold text-[var(--text-primary)] mt-0.5">
                {formatCents(vitals.totalCardOwed)}
              </div>
            </div>
            <div>
              <div className="text-[var(--text-tertiary)]">Cash Set Aside</div>
              <div className="font-mono-num font-semibold text-[var(--positive)] mt-0.5">
                {formatCents(vitals.totalCardCovered)}
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Unified What-If Simulator */}
      <WhatIfSimulatorCard
        data={baselineSim}
        onEnterBalance={() => setIsQuickSwapOpen(true)}
      />
    </div>
  );
};
