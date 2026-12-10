import React, { useState } from 'react';
import {
  CreditCard, Landmark, PiggyBank, Wallet, X,
} from 'lucide-react';
import { Field, FieldDescription, FieldLabel } from '@ui-sdk/react/field';
import { Switch, SwitchThumb } from '@ui-sdk/react/switch';
import { useBudget } from '../../store/BudgetContext';
import type { AccountType } from '../../types/budget';
import { evaluateCurrencyExpression } from '../../utils/format';
import { AppDialog, DialogClose, DialogTitle } from '../ui/AppDialog';

export const AddAccountModal: React.FC = () => {
  const {
    isAddAccountOpen, setIsAddAccountOpen, addAccount, openAccountView,
  } = useBudget();
  const [name, setName] = useState('');
  const [type, setType] = useState<AccountType>('checking');
  const [includeInBudget, setIncludeInBudget] = useState(true);
  const [touchedBudgetToggle, setTouchedBudgetToggle] = useState(false);
  const [balanceStr, setBalanceStr] = useState('');
  const [error, setError] = useState('');

  const accountTypes: { id: AccountType; label: string; icon: React.ReactNode }[] = [
    { id: 'checking', label: 'Checking', icon: <Landmark className="w-4 h-4" aria-hidden="true" /> },
    { id: 'savings', label: 'Savings', icon: <PiggyBank className="w-4 h-4" aria-hidden="true" /> },
    { id: 'cash', label: 'Cash', icon: <Wallet className="w-4 h-4" aria-hidden="true" /> },
    { id: 'credit', label: 'Credit Card', icon: <CreditCard className="w-4 h-4" aria-hidden="true" /> },
  ];

  const handleClose = () => {
    setName('');
    setType('checking');
    setIncludeInBudget(true);
    setTouchedBudgetToggle(false);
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
    const created = addAccount(name, type, startingCents, includeInBudget);
    handleClose();
    openAccountView(created.id);
  };

  return (
    <AppDialog
      open={isAddAccountOpen}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) handleClose();
      }}
    >
      {isAddAccountOpen && (
        <>
          <div className="sm:hidden w-9 h-1 rounded-full bg-[var(--border-strong)] mx-auto mb-3.5" />
          <div className="flex items-center justify-between mb-5">
            <DialogTitle className="font-display font-semibold text-[17px] text-[var(--text-primary)]">
              Add Account
            </DialogTitle>
            <DialogClose
              aria-label="Close"
              className="p-1.5 rounded-full text-[var(--text-secondary)] hover:bg-[var(--control-bg)] apple-transition"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </DialogClose>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <div className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1.5">
                Account Type
              </div>
              <div className="grid grid-cols-2 gap-2">
                {accountTypes.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setType(item.id);
                      if (!touchedBudgetToggle) {
                        setIncludeInBudget(item.id !== 'savings');
                      }
                    }}
                    className={`flex items-center gap-2 px-3.5 py-2.5 rounded-[6px] border text-[13px] font-medium apple-transition ${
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
              <label
                htmlFor="add-account-name"
                className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1.5"
              >
                Account Nickname
              </label>
              <input
                id="add-account-name"
                type="text"
                autoFocus
                placeholder={type === 'credit' ? 'e.g., Amex Gold' : 'e.g., Main Checking'}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setError('');
                }}
                className="w-full px-3.5 py-2.5 rounded-[6px] bg-[var(--surface-nested)] border border-[var(--border)] text-[13.5px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)] apple-transition"
              />
            </div>

            <div>
              <label
                htmlFor="add-account-balance"
                className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1.5"
              >
                {type === 'credit' ? 'Current Balance Owed (optional)' : 'Current Balance'}
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-secondary)] font-mono-num">
                  $
                </span>
                <input
                  id="add-account-balance"
                  type="text"
                  placeholder="0.00"
                  value={balanceStr}
                  onChange={(e) => {
                    setBalanceStr(e.target.value);
                    setError('');
                  }}
                  className="w-full pl-7 pr-3.5 py-2.5 rounded-[6px] bg-[var(--surface-nested)] border border-[var(--border)] font-mono-num text-[14px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)] apple-transition"
                />
              </div>
              {type === 'credit' && (
                <p className="text-[11.5px] text-[var(--text-secondary)] mt-1.5 leading-relaxed">
                  A paired
                  {' '}
                  <strong>Credit Card Payment</strong>
                  {' '}
                  category will be added automatically to your budget.
                </p>
              )}
            </div>

            <Field className="rounded-[6px] bg-[var(--surface-nested)] border border-[var(--border-subtle)] p-3.5 flex items-start justify-between gap-3">
              <div>
                <FieldLabel className="text-[13px] font-medium text-[var(--text-primary)] cursor-pointer">
                  Include in Monthly Budget
                </FieldLabel>
                <FieldDescription className="text-[11.5px] text-[var(--text-tertiary)] mt-0.5 leading-relaxed">
                  On = counts toward Cash to Plan. Off = tracked under Accounts &amp; Reports.
                </FieldDescription>
              </div>
              <Switch
                checked={includeInBudget}
                onCheckedChange={(checked) => {
                  setIncludeInBudget(Boolean(checked));
                  setTouchedBudgetToggle(true);
                }}
                className="shrink-0 w-10 h-6 rounded-full bg-[var(--control-bg)] data-checked:bg-[var(--accent)] p-0.5 flex items-center cursor-pointer apple-transition"
              >
                <SwitchThumb className="w-5 h-5 rounded-full bg-white shadow-[var(--shadow-pill)] translate-x-0 data-checked:translate-x-4 apple-transition" />
              </Switch>
            </Field>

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
                className="cta-primary px-5 py-2 rounded-full text-[13px] font-semibold active:scale-[0.98] apple-transition"
              >
                Create Account
              </button>
            </div>
          </form>
        </>
      )}
    </AppDialog>
  );
};
