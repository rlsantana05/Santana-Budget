import React, { useState } from 'react';
import { CheckCircle2, ShieldCheck, X } from 'lucide-react';
import { useBudget } from '../../store/BudgetContext';
import { evaluateCurrencyExpression, formatCents, formatCentsPlain } from '../../utils/format';

export const ReconcileModal: React.FC = () => {
  const {
    state,
    accountBalances,
    reconcileAccountId,
    setReconcileAccountId,
    reconcileAccount,
  } = useBudget();

  const [step, setStep] = useState<'confirm' | 'enter'>('confirm');
  const [bankInput, setBankInput] = useState('');

  if (!reconcileAccountId) return null;

  const account = state.accounts.find((a) => a.id === reconcileAccountId);
  if (!account) return null;

  const clearedBal = accountBalances[account.id]?.clearedBalance ?? 0;
  const parsedBank = evaluateCurrencyExpression(bankInput);
  const diff = parsedBank !== null ? parsedBank - clearedBal : 0;

  const handleClose = () => {
    setStep('confirm');
    setBankInput('');
    setReconcileAccountId(null);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <button
        type="button"
        aria-label="Close reconcile dialog"
        className="fixed inset-0 bg-black/30 dark:bg-black/60 backdrop-blur-md cursor-default"
        onClick={handleClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Match Bank — ${account.name}`}
        className="relative z-10 w-full max-w-md rounded-t-[26px] sm:rounded-[22px] bg-[var(--surface)] border-t sm:border border-[var(--border)] p-5 sm:p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:pb-6 animate-sheet"
        style={{ boxShadow: 'var(--shadow-sheet)' }}
      >
        <div className="sm:hidden w-9 h-1 rounded-full bg-[var(--border-strong)] mx-auto mb-3.5" />
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-[10px] bg-[var(--positive-bg)] text-[var(--positive)] flex items-center justify-center">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-display font-semibold text-[16.5px] text-[var(--text-primary)] leading-tight">
                Match Bank —
                {' '}
                {account.name}
              </h2>
              <p className="text-[11.5px] text-[var(--text-tertiary)]">
                Compare your balance with your bank app
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="p-1.5 rounded-full text-[var(--text-secondary)] hover:bg-[var(--control-bg)] apple-transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {step === 'confirm' ? (
          <div className="space-y-4">
            <div className="p-5 rounded-[16px] bg-[var(--surface-nested)] text-center">
              <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-tertiary)]">
                Current Posted Balance
              </div>
              <div className="font-mono-num text-[28px] font-bold tracking-[-0.025em] text-[var(--text-primary)] mt-1">
                {formatCents(clearedBal)}
              </div>
            </div>

            <p className="text-[13px] text-[var(--text-secondary)] text-center leading-relaxed">
              Does your current
              {' '}
              {account.name}
              {' '}
              statement balance match
              {' '}
              <strong className="font-mono-num text-[var(--text-primary)]">
                {formatCents(clearedBal)}
              </strong>
              ?
            </p>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  setBankInput(formatCentsPlain(clearedBal));
                  setStep('enter');
                }}
                className="px-4 py-2.5 rounded-full text-[13px] font-medium bg-[var(--surface-nested)] text-[var(--text-primary)] hover:bg-[var(--control-bg)] apple-transition"
              >
                No, Enter Balance
              </button>
              <button
                type="button"
                onClick={() => {
                  reconcileAccount(account.id, clearedBal, false);
                  handleClose();
                }}
                className="flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-full text-[13px] font-semibold text-white bg-[var(--positive)] hover:opacity-90 active:scale-[0.98] apple-transition"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Yes, Verify Balance</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div>
              <label
                htmlFor="reconcile-bank-balance"
                className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1.5"
              >
                Balance shown in your bank
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-secondary)] font-mono-num">
                  $
                </span>
                <input
                  id="reconcile-bank-balance"
                  type="text"
                  autoFocus
                  value={bankInput}
                  onChange={(e) => setBankInput(e.target.value)}
                  placeholder="0.00"
                  className="w-full pl-7 pr-3.5 py-2.5 rounded-[12px] bg-[var(--surface-nested)] border border-[var(--border)] font-mono-num text-[14px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20 apple-transition"
                />
              </div>
              {account.type === 'credit' && (
                <p className="text-[11.5px] text-[var(--text-tertiary)] mt-1.5">
                  Enter a negative number for a balance owed (e.g., -425.00).
                </p>
              )}
            </div>

            {parsedBank !== null && (
              <div className="p-4 rounded-[14px] bg-[var(--surface-nested)] space-y-1.5 text-[12.5px]">
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">Your Posted Balance</span>
                  <span className="font-mono-num text-[var(--text-primary)]">
                    {formatCents(clearedBal)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">Bank Balance</span>
                  <span className="font-mono-num text-[var(--text-primary)]">
                    {formatCents(parsedBank)}
                  </span>
                </div>
                <div className="pt-2 border-t border-[var(--border)] flex justify-between font-semibold">
                  <span>Difference</span>
                  <span
                    className={`font-mono-num ${
                      diff === 0 ? 'text-[var(--positive)]' : 'text-[var(--warning)]'
                    }`}
                  >
                    {formatCents(diff, { showSign: true })}
                  </span>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => setStep('confirm')}
                className="px-3.5 py-2 rounded-full text-[12.5px] font-medium text-[var(--text-secondary)] hover:bg-[var(--control-bg)] apple-transition"
              >
                Back
              </button>
              <button
                type="button"
                disabled={parsedBank === null}
                onClick={() => {
                  if (parsedBank === null) return;
                  reconcileAccount(account.id, parsedBank, diff !== 0);
                  handleClose();
                }}
                className="px-4 py-2 rounded-full text-[12.5px] font-semibold text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-40 apple-transition"
              >
                {diff === 0 ? 'Verify Posted Entries' : 'Adjust & Verify'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
