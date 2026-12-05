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
  Archive,
  CreditCard,
  Landmark,
  PiggyBank,
  ShieldCheck,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { useBudget } from '../../store/BudgetContext';
import { confirmAction } from '../ConfirmDialog';
import { getDefaultSafetyCushion } from '../../engine/cashFlowEngine';
import type { Account, AccountType } from '../../types/budget';
import { evaluateCurrencyExpression, formatCentsPlain } from '../../utils/format';

export const EditAccountModal: React.FC = () => {
  const { state, editingAccountId, setEditingAccountId } = useBudget();
  const account = editingAccountId
    ? state.accounts.find((a) => a.id === editingAccountId) ?? null
    : null;

  return (
    <Dialog
      open={Boolean(account)}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) setEditingAccountId(null);
      }}
    >
      <DialogBackdrop className="fixed inset-0 z-50 bg-black/35 dark:bg-black/65 backdrop-blur-md transition-opacity duration-150 data-starting-style:opacity-0 data-ending-style:opacity-0" />
      <DialogContent
        className="fixed inset-x-0 bottom-0 sm:inset-0 sm:m-auto h-fit max-h-[88dvh] flex flex-col w-full sm:w-[calc(100%-2rem)] sm:max-w-md rounded-t-[26px] sm:rounded-[22px] bg-[var(--surface)] border-t sm:border border-[var(--border)] overflow-hidden text-[var(--text-primary)] outline-none transition-[opacity,transform] duration-150 data-starting-style:opacity-0 data-starting-style:translate-y-4 sm:data-starting-style:translate-y-0 sm:data-starting-style:scale-95 data-ending-style:opacity-0 data-ending-style:translate-y-4 sm:data-ending-style:translate-y-0 sm:data-ending-style:scale-95"
        style={{ boxShadow: 'var(--shadow-sheet)' }}
      >
        {account && (
          <EditAccountForm
            key={account.id}
            account={account}
            onClose={() => setEditingAccountId(null)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
};

interface EditAccountFormProps {
  account: Account;
  onClose: () => void;
}

const EditAccountForm: React.FC<EditAccountFormProps> = ({ account, onClose }) => {
  const { state, updateAccount, deleteAccount } = useBudget();

  const [name, setName] = useState(account.name);
  const [type, setType] = useState<AccountType>(account.type);
  const [includeInBudget, setIncludeInBudget] = useState(account.includeInBudget !== false);
  const [safetyBufferStr, setSafetyBufferStr] = useState(() => (
    account.type === 'credit' ? '0' : formatCentsPlain(getDefaultSafetyCushion(account))
  ));
  const [closed, setClosed] = useState(account.closed);
  const [error, setError] = useState('');

  const accountTypes: { id: AccountType; label: string; icon: React.ReactNode }[] = [
    { id: 'checking', label: 'Checking', icon: <Landmark className="w-4 h-4" /> },
    { id: 'savings', label: 'Savings', icon: <PiggyBank className="w-4 h-4" /> },
    { id: 'cash', label: 'Cash', icon: <Wallet className="w-4 h-4" /> },
    { id: 'credit', label: 'Credit Card', icon: <CreditCard className="w-4 h-4" /> },
  ];

  const txCount = state.transactions.filter((t) => t.accountId === account.id).length;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Enter an account nickname.');
      return;
    }

    let nextCushion: number | undefined;
    if (type !== 'credit') {
      const parsed = safetyBufferStr.trim() ? evaluateCurrencyExpression(safetyBufferStr) : 0;
      if (parsed === null || parsed < 0) {
        setError('Enter a valid Safety Buffer amount ($0 or higher).');
        return;
      }
      nextCushion = parsed;
    }

    updateAccount(account.id, {
      name: name.trim(),
      type,
      includeInBudget,
      ...(nextCushion !== undefined ? { safetyCushion: nextCushion } : {}),
      closed,
    });
    onClose();
  };

  const handleDelete = async () => {
    const confirmed = await confirmAction({
      title: `Delete "${account.name}"?`,
      description: txCount > 0
        ? `This removes the account and its ${txCount} ${txCount === 1 ? 'transaction' : 'transactions'} from your budget. You can undo right after deleting.`
        : 'This removes the account from your budget. You can undo right after deleting.',
      confirmLabel: 'Delete Account',
      destructive: true,
    });
    if (confirmed) {
      deleteAccount(account.id);
    }
  };

  return (
    <div className="flex flex-col max-h-[88dvh]">
      <div className="px-5 sm:px-6 pt-3 sm:pt-5 pb-3.5 shrink-0 border-b border-[var(--border-subtle)]">
        <div className="sm:hidden w-9 h-1 rounded-full bg-[var(--border-strong)] mx-auto mb-3" />
        <div className="flex items-start justify-between gap-3">
          <div>
            <DialogTitle className="font-display font-semibold text-[17px] text-[var(--text-primary)]">
              Edit Account
            </DialogTitle>
            <DialogDescription className="text-[12px] text-[var(--text-tertiary)] mt-0.5">
              Rename, switch account type, or adjust how it works in your budget.
            </DialogDescription>
          </div>
          <DialogClose
            aria-label="Close"
            className="p-2 rounded-full text-[var(--text-secondary)] hover:bg-[var(--control-bg)] apple-transition"
          >
            <X className="w-4 h-4" />
          </DialogClose>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col">
        <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-4 space-y-4">
          <div>
            <label
              htmlFor="edit-account-name"
              className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1.5"
            >
              Account Nickname
            </label>
            <input
              id="edit-account-name"
              type="text"
              autoFocus
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError('');
              }}
              className="w-full px-3.5 py-2.5 rounded-[12px] bg-[var(--surface-nested)] border border-[var(--border)] text-[13.5px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20 apple-transition"
            />
          </div>

          <div>
            <div className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1.5">
              Account Type
            </div>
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
            {type === 'credit' && account.type !== 'credit' && (
            <p className="text-[11.5px] text-[var(--text-secondary)] mt-1.5 leading-relaxed">
              A paired
              {' '}
              <strong>Credit Card Payment</strong>
              {' '}
              line will be linked in your budget automatically.
            </p>
            )}
          </div>

          <div className="rounded-[14px] bg-[var(--surface-nested)] p-3.5 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-[13px] font-medium text-[var(--text-primary)]">
                  Include in Monthly Budget
                </div>
                <p className="text-[11.5px] text-[var(--text-tertiary)] mt-0.5 leading-relaxed">
                  On = its cash is part of Cash to Plan. Off = tracked under Accounts &amp; Reports only.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={includeInBudget}
                aria-label="Include in Monthly Budget"
                onClick={() => setIncludeInBudget((v) => !v)}
                className={`shrink-0 px-3 py-1.5 rounded-full text-[12px] font-semibold apple-transition ${
                  includeInBudget
                    ? 'bg-[var(--positive-bg)] text-[var(--positive)]'
                    : 'bg-[var(--control-bg)] text-[var(--text-secondary)]'
                }`}
              >
                {includeInBudget ? 'In Budget' : 'Off Budget'}
              </button>
            </div>

            {type !== 'credit' && (
            <div className="pt-2.5 border-t border-[var(--border-subtle)] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <label
                  htmlFor="edit-account-buffer"
                  className="flex items-center gap-1.5 text-[13px] font-medium text-[var(--text-primary)]"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-[var(--positive)] shrink-0" />
                  <span>Safety Buffer</span>
                </label>
                <p className="text-[11.5px] text-[var(--text-tertiary)] mt-0.5 leading-relaxed">
                  Minimum balance floor before Overdraft Radar alerts you.
                </p>
              </div>
              <div className="relative w-28 shrink-0">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-secondary)] font-mono-num text-[13px]">
                  $
                </span>
                <input
                  id="edit-account-buffer"
                  type="text"
                  inputMode="decimal"
                  value={safetyBufferStr}
                  onChange={(e) => {
                    setSafetyBufferStr(e.target.value);
                    setError('');
                  }}
                  className="w-full pl-6 pr-2.5 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--border-strong)] font-mono-num text-[13px] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/40"
                />
              </div>
            </div>
            )}

            <div className="pt-2.5 border-t border-[var(--border-subtle)] flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-1.5 text-[13px] font-medium text-[var(--text-primary)]">
                  <Archive className="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
                  <span>{closed ? 'Reopen Account' : 'Close Account'}</span>
                </div>
                <p className="text-[11.5px] text-[var(--text-tertiary)] mt-0.5 leading-relaxed">
                  Closed accounts keep all past transactions but hide from active totals.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setClosed((v) => !v)}
                className={`shrink-0 px-3 py-1.5 rounded-full text-[12px] font-semibold apple-transition ${
                  closed
                    ? 'bg-[var(--warning-bg)] text-[var(--warning)]'
                    : 'bg-[var(--control-bg)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {closed ? 'Closed' : 'Active'}
              </button>
            </div>
          </div>

          {error && <p className="text-[12px] text-[var(--danger)]">{error}</p>}
        </div>

        <div className="px-5 sm:px-6 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:pb-5 border-t border-[var(--border-subtle)] bg-[var(--surface)] flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={handleDelete}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full text-[12.5px] font-medium text-[var(--danger)] hover:bg-[var(--danger-bg)] apple-transition"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Delete</span>
          </button>

          <div className="flex items-center gap-2">
            <DialogClose className="px-4 py-2 rounded-full text-[13px] font-medium text-[var(--text-secondary)] hover:bg-[var(--control-bg)] apple-transition">
              Cancel
            </DialogClose>
            <button
              type="submit"
              className="px-5 py-2 rounded-full text-[13px] font-semibold text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] active:scale-[0.98] apple-transition"
            >
              Save Changes
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
