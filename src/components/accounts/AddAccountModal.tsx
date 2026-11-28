import React, { useState } from 'react';
import { CreditCard, Landmark, PiggyBank, Wallet, X } from 'lucide-react';
import { useBudget } from '../../store/BudgetContext';
import type { AccountType } from '../../types/budget';
import { evaluateCurrencyExpression } from '../../utils/format';

export const AddAccountModal: React.FC = () => {
  const { isAddAccountOpen, setIsAddAccountOpen, addAccount, openAccountView } = useBudget();
  const [name, setName] = useState('');
  const [type, setType] = useState<AccountType>('checking');
  const [balanceStr, setBalanceStr] = useState('');
  const [error, setError] = useState('');

  if (!isAddAccountOpen) return null;

  const accountTypes: { id: AccountType; label: string; icon: React.ReactNode }[] = [
    { id: 'checking', label: 'Checking', icon: <Landmark className="w-4 h-4" /> },
    { id: 'savings', label: 'Savings', icon: <PiggyBank className="w-4 h-4" /> },
    { id: 'cash', label: 'Cash', icon: <Wallet className="w-4 h-4" /> },
    { id: 'credit', label: 'Credit Card', icon: <CreditCard className="w-4 h-4" /> },
  ];

  const handleClose = () => {
    setName('');
    setType('checking');
    setBalanceStr('');
    setError('');
    setIsAddAccountOpen(false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Enter an account nickname.');
      return;
    }
    const parsed = balanceStr.trim() ? evaluateCurrencyExpression(balanceStr) : 0;
    if (parsed === null) {
      setError('Enter a valid starting balance.');
      return;
    }
    // For credit cards, a positive number typed by the user means current balance owed (negative)
    const startingCents = type === 'credit' && parsed > 0 ? -parsed : parsed;
    const created = addAccount(name, type, startingCents);
    handleClose();
    openAccountView(created.id);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="fixed inset-0 bg-black/30 dark:bg-black/60 backdrop-blur-md" onClick={handleClose} />
      <div
        className="relative z-10 w-full max-w-md rounded-t-[26px] sm:rounded-[22px] bg-[var(--surface)] border-t sm:border border-[var(--border)] p-5 sm:p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:pb-6 animate-sheet"
        style={{ boxShadow: 'var(--shadow-sheet)' }}
      >
        <div className="sm:hidden w-9 h-1 rounded-full bg-[var(--border-strong)] mx-auto mb-3.5" />
        <div className="flex items-center justify-between mb-5">
          <h2 className="font-display font-semibold text-[17px] text-[var(--text-primary)]">
            Add Account
          </h2>
          <button
            onClick={handleClose}
            className="p-1.5 rounded-full text-[var(--text-secondary)] hover:bg-[var(--control-bg)] apple-transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1.5">
              Account Type
            </label>
            <div className="grid grid-cols-2 gap-2">
              {accountTypes.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setType(item.id)}
                  className={`flex items-center gap-2 px-3.5 py-2.5 rounded-[13px] border text-[13px] font-medium apple-transition ${
                    type === item.id
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'border-[var(--border)] bg-[var(--surface-nested)] text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1.5">
              Account Nickname
            </label>
            <input
              type="text"
              autoFocus
              placeholder={type === 'credit' ? 'e.g., Amex Gold' : 'e.g., Main Checking'}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError('');
              }}
              className="w-full px-3.5 py-2.5 rounded-[12px] bg-[var(--surface-nested)] border border-[var(--border)] text-[13.5px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20 apple-transition"
            />
          </div>

          <div>
            <label className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1.5">
              {type === 'credit' ? 'Current Balance Owed (optional)' : 'Current Balance'}
            </label>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-secondary)] font-mono-num">
                $
              </span>
              <input
                type="text"
                placeholder="0.00"
                value={balanceStr}
                onChange={(e) => {
                  setBalanceStr(e.target.value);
                  setError('');
                }}
                className="w-full pl-7 pr-3.5 py-2.5 rounded-[12px] bg-[var(--surface-nested)] border border-[var(--border)] font-mono-num text-[14px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20 apple-transition"
              />
            </div>
            {type === 'credit' && (
              <p className="text-[11.5px] text-[var(--text-secondary)] mt-1.5 leading-relaxed">
                A paired <strong>Credit Card Payment</strong> envelope will be added automatically to your budget.
              </p>
            )}
          </div>

          {error && <p className="text-[12px] text-[var(--danger)]">{error}</p>}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={handleClose}
              className="px-4 py-2 rounded-full text-[13px] font-medium text-[var(--text-secondary)] hover:bg-[var(--control-bg)] apple-transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-full text-[13px] font-semibold text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] active:scale-[0.98] apple-transition"
            >
              Create Account
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
