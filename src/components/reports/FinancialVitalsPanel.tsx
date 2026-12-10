import React, { useMemo, useState } from 'react';
import {
  CheckCircle2, CreditCard, RotateCcw, ShieldAlert, SlidersHorizontal,
} from 'lucide-react';
import { useBudget } from '../../store/BudgetContext';
import { computeFinancialVitals, simulateWhatIf } from '../../engine/budgetEngine';
import { formatCents, getCurrentMonthKey } from '../../utils/format';

interface SimDollarInputProps {
  value: number;
  step: number;
  ariaLabel: string;
  onChange: (next: number) => void;
}

const SimDollarInput: React.FC<SimDollarInputProps> = ({
  value, step, ariaLabel, onChange,
}) => {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState(String(value));
  const displayed = focused ? draft : String(value);

  return (
    <div className="relative w-24 shrink-0">
      <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[11.5px] text-[var(--text-tertiary)] font-mono-num">
        $
      </span>
      <input
        type="number"
        step={step}
        aria-label={ariaLabel}
        value={displayed}
        onFocus={(e) => {
          setFocused(true);
          setDraft(value === 0 ? '' : String(value));
          e.currentTarget.select();
        }}
        onChange={(e) => {
          const raw = e.target.value;
          setDraft(raw);
          if (raw === '' || raw === '-') {
            onChange(0);
            return;
          }
          const n = Number(raw);
          if (Number.isFinite(n)) onChange(Math.round(n));
        }}
        onBlur={() => {
          setFocused(false);
          setDraft(String(value));
        }}
        className="w-full pl-5 pr-2 py-1 rounded-lg bg-[var(--surface-nested)] border border-[var(--border)] font-mono-num text-[12.5px] font-semibold text-right text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
      />
    </div>
  );
};

export const FinancialVitalsPanel: React.FC = () => {
  const { state, accountBalances, currentMonthData } = useBudget();
  const currentMonthKey = getCurrentMonthKey();

  const [incomeDelta, setIncomeDelta] = useState(0);
  const [expenseDelta, setExpenseDelta] = useState(0);
  const [cashDelta, setCashDelta] = useState(0);

  const trackingCash = useMemo(
    () => state.accounts
      .filter((a) => !a.closed && a.type !== 'credit' && a.includeInBudget === false)
      .reduce((sum, a) => sum + (accountBalances[a.id]?.workingBalance ?? 0), 0),
    [state.accounts, accountBalances],
  );

  const vitals = useMemo(
    () => computeFinancialVitals(state, currentMonthData, currentMonthKey),
    [state, currentMonthData, currentMonthKey],
  );

  const sim = useMemo(
    () => simulateWhatIf(vitals, {
      monthlyIncomeDeltaCents: incomeDelta * 100,
      monthlyExpenseDeltaCents: expenseDelta * 100,
      oneTimeCashDeltaCents: cashDelta * 100,
    }),
    [vitals, incomeDelta, expenseDelta, cashDelta],
  );

  const hasChanges = incomeDelta !== 0 || expenseDelta !== 0 || cashDelta !== 0;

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
  const runwayGaugePct = Math.min(100, Math.max(0, Math.round((vitals.runwayDays / 90) * 100)));

  let deltaRunwayClass = 'text-[var(--text-secondary)]';
  if (sim.runwayDeltaDays > 0) deltaRunwayClass = 'text-[var(--positive)]';
  else if (sim.runwayDeltaDays < 0) deltaRunwayClass = 'text-[var(--danger)]';

  return (
    <div className="space-y-5">
      {/* Top 2 Decision Cards: Cash Runway + Credit Card Float Detector */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <section className="rounded-[22px] apple-card p-5 sm:p-6 space-y-4">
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
              className={`font-hero-num text-[38px] font-semibold leading-none tracking-[-0.03em] ${runwayColor}`}
            >
              {vitals.runwayDays}
              {' '}
              days
            </span>
            <span className="text-[13px] text-[var(--text-secondary)]">
              of essential bills covered right now
            </span>
          </div>

          <div className="space-y-1.5">
            <div className="relative h-1.5 w-full rounded-full bg-[var(--control-bg)] overflow-visible">
              <div
                className={`h-full rounded-full apple-transition ${runwayBarColor}`}
                style={{ width: `${Math.max(vitals.runwayDays > 0 ? 3 : 0, runwayGaugePct)}%` }}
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
                  {' '}
                  days
                </div>
              </div>
            </div>
            {trackingCash > 0 && (
              <div className="text-[11.5px] text-[var(--text-tertiary)]">
                Budget accounts only · Excludes
                {' '}
                {formatCents(trackingCash)}
                {' '}
                in Off-Budget accounts
              </div>
            )}
          </div>
        </section>

        <section className="rounded-[22px] apple-card p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
              <CreditCard className="w-4 h-4 text-[var(--text-secondary)]" />
              <span>Credit Card Coverage</span>
            </span>
            <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold ${floatBg}`}>
              {vitals.totalCardFloat > 0 ? (
                <ShieldAlert className="w-3.5 h-3.5" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5" />
              )}
              <span>{floatLabel}</span>
            </span>
          </div>

          {vitals.cardCount === 0 ? (
            <div className="flex items-baseline gap-2.5">
              <span className="font-hero-num text-[38px] font-semibold leading-none tracking-[-0.03em] text-[var(--text-primary)]">
                All clear
              </span>
              <span className="text-[13px] text-[var(--text-secondary)]">
                add a credit card to track coverage
              </span>
            </div>
          ) : (
            <div className="flex items-baseline gap-2.5">
              <span className={`font-hero-num text-[38px] font-semibold leading-none tracking-[-0.03em] ${floatColor}`}>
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

      {/* Interactive What-If Simulator */}
      <section className="rounded-[22px] apple-card p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-[var(--text-secondary)]" />
            <div>
              <h3 className="font-display font-semibold text-[16px] text-[var(--text-primary)]">
                What-If Simulator
              </h3>
              <p className="text-[12px] text-[var(--text-tertiary)]">
                Test major decisions before committing a dollar
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setExpenseDelta(450)}
              className={`px-2.5 py-1 rounded-full text-[12px] font-medium apple-transition ${
                expenseDelta === 450
                  ? 'cta-primary'
                  : 'bg-[var(--surface-nested)] hover:bg-[var(--control-bg)] text-[var(--text-secondary)]'
              }`}
            >
              +$450/mo Car Payment
            </button>
            <button
              type="button"
              onClick={() => setExpenseDelta(-200)}
              className={`px-2.5 py-1 rounded-full text-[12px] font-medium apple-transition ${
                expenseDelta === -200
                  ? 'cta-primary'
                  : 'bg-[var(--surface-nested)] hover:bg-[var(--control-bg)] text-[var(--text-secondary)]'
              }`}
            >
              Cut $200/mo Spend
            </button>
            <button
              type="button"
              onClick={() => setIncomeDelta(500)}
              className={`px-2.5 py-1 rounded-full text-[12px] font-medium apple-transition ${
                incomeDelta === 500
                  ? 'cta-primary'
                  : 'bg-[var(--surface-nested)] hover:bg-[var(--control-bg)] text-[var(--text-secondary)]'
              }`}
            >
              +$500/mo Income
            </button>
            {hasChanges && (
              <button
                type="button"
                onClick={() => {
                  setIncomeDelta(0);
                  setExpenseDelta(0);
                  setCashDelta(0);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[12px] font-semibold text-[var(--text-primary)] bg-[var(--control-bg)] hover:bg-[var(--row-selected)] apple-transition"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-[12.5px]">
              <label htmlFor="sim-income" className="font-medium text-[var(--text-secondary)]">
                Monthly Income Change
              </label>
              <SimDollarInput
                value={incomeDelta}
                step={25}
                ariaLabel="Monthly Income Change dollars"
                onChange={setIncomeDelta}
              />
            </div>
            <input
              id="sim-income"
              type="range"
              min={-2000}
              max={3000}
              step={50}
              value={Math.min(3000, Math.max(-2000, incomeDelta))}
              onChange={(e) => setIncomeDelta(Number(e.target.value))}
              className="studio-slider w-full"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-[12.5px]">
              <label htmlFor="sim-expense" className="font-medium text-[var(--text-secondary)]">
                Monthly Spending / New Bill
              </label>
              <SimDollarInput
                value={expenseDelta}
                step={25}
                ariaLabel="Monthly Spending or New Bill dollars"
                onChange={setExpenseDelta}
              />
            </div>
            <input
              id="sim-expense"
              type="range"
              min={-1500}
              max={2000}
              step={25}
              value={Math.min(2000, Math.max(-1500, expenseDelta))}
              onChange={(e) => setExpenseDelta(Number(e.target.value))}
              className="studio-slider w-full"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-[12.5px]">
              <label htmlFor="sim-cash" className="font-medium text-[var(--text-secondary)]">
                One-Time Cash Event
              </label>
              <SimDollarInput
                value={cashDelta}
                step={50}
                ariaLabel="One-Time Cash Event dollars"
                onChange={setCashDelta}
              />
            </div>
            <input
              id="sim-cash"
              type="range"
              min={-5000}
              max={10000}
              step={100}
              value={Math.min(10000, Math.max(-5000, cashDelta))}
              onChange={(e) => setCashDelta(Number(e.target.value))}
              className="studio-slider w-full"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 rounded-[16px] bg-[var(--surface-nested)]">
          <div>
            <div className="text-[12px] text-[var(--text-tertiary)]">
              Projected Monthly Net (3-mo avg)
            </div>
            <div
              className={`font-mono-num text-[20px] font-bold mt-0.5 ${
                sim.projectedMonthlyNet >= 0 ? 'text-[var(--positive)]' : 'text-[var(--danger)]'
              }`}
            >
              {formatCents(sim.projectedMonthlyNet, { showSign: sim.projectedMonthlyNet > 0 })}
              <span className="text-[12px] font-normal text-[var(--text-tertiary)]">/mo</span>
            </div>
          </div>

          <div>
            <div className="text-[12px] text-[var(--text-tertiary)]">12-Month Impact</div>
            <div
              className={`font-mono-num text-[20px] font-bold mt-0.5 ${
                sim.annualImpactCents >= 0 ? 'text-[var(--positive)]' : 'text-[var(--danger)]'
              }`}
            >
              {formatCents(sim.annualImpactCents, { showSign: sim.annualImpactCents > 0 })}
            </div>
          </div>

          <div>
            <div className="text-[12px] text-[var(--text-tertiary)]">Projected Runway</div>
            <div className="flex items-baseline gap-2 mt-0.5">
              <span className="font-mono-num text-[20px] font-bold text-[var(--text-primary)]">
                {sim.projectedRunwayDays}
                {' '}
                days
              </span>
              {sim.runwayDeltaDays !== 0 && (
                <span className={`font-mono-num text-[12.5px] font-semibold ${deltaRunwayClass}`}>
                  {sim.runwayDeltaDays > 0 ? `+${sim.runwayDeltaDays}` : sim.runwayDeltaDays}
                  d
                </span>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
