import React, { useRef, useState } from 'react';
import {
  Download, FilePlus2, FileSpreadsheet, RotateCcw, Sparkles, Upload, X,
} from 'lucide-react';
import { useBudget } from '../store/BudgetContext';
import { getTodayISO } from '../utils/format';
import { confirmAction } from './ConfirmDialog';

export const SettingsModal: React.FC = () => {
  const {
    state,
    isSettingsOpen,
    setIsSettingsOpen,
    setIsGuidedSetupOpen,
    openCsvImport,
    resetToSampleData,
    startFreshBlank,
    exportBudgetJson,
    importBudgetJson,
  } = useBudget();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importError, setImportError] = useState<string>('');

  if (!isSettingsOpen) return null;

  const handleExport = () => {
    const json = exportBudgetJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `santana-budget-backup-${getTodayISO()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const res = importBudgetJson(String(reader.result ?? ''));
      if (res.ok) {
        setImportError('');
        setIsSettingsOpen(false);
      } else {
        setImportError(res.error ?? 'Failed to import backup.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <button
        type="button"
        aria-label="Close settings"
        className="fixed inset-0 bg-black/30 dark:bg-black/60 backdrop-blur-md cursor-default"
        onClick={() => setIsSettingsOpen(false)}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Settings"
        className="relative z-10 w-full max-w-md rounded-t-[26px] sm:rounded-[22px] bg-[var(--surface)] border-t sm:border border-[var(--border)] p-5 sm:p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:pb-6 animate-sheet"
        style={{ boxShadow: 'var(--shadow-sheet)' }}
      >
        <div className="sm:hidden w-9 h-1 rounded-full bg-[var(--border-strong)] mx-auto mb-3.5" />
        <div className="flex items-center justify-between mb-5">
          <div>
            <h2 className="font-display font-semibold text-[17px] text-[var(--text-primary)]">
              Settings
            </h2>
            <p className="text-[12px] text-[var(--text-tertiary)] mt-0.5">
              {state.accounts.length}
              {' '}
              accounts ·
              {' '}
              {state.transactions.length.toLocaleString()}
              {' '}
              transactions saved
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIsSettingsOpen(false)}
            className="p-1.5 rounded-full text-[var(--text-secondary)] hover:bg-[var(--control-bg)] apple-transition"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-5">
          {/* Backup & Import */}
          <div className="space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-tertiary)]">
              Backup &amp; Import
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handleExport}
                className="flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-[13px] bg-[var(--surface-nested)] hover:bg-[var(--control-bg)] text-[13px] font-medium text-[var(--text-primary)] apple-transition"
              >
                <Download className="w-4 h-4 text-[var(--accent)]" />
                <span>Export JSON</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-[13px] bg-[var(--surface-nested)] hover:bg-[var(--control-bg)] text-[13px] font-medium text-[var(--text-primary)] apple-transition"
              >
                <Upload className="w-4 h-4 text-[var(--accent)]" />
                <span>Import JSON</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsSettingsOpen(false);
                  openCsvImport();
                }}
                className="col-span-2 flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-[13px] bg-[var(--surface-nested)] hover:bg-[var(--control-bg)] text-[13px] font-medium text-[var(--text-primary)] apple-transition"
              >
                <FileSpreadsheet className="w-4 h-4 text-[var(--positive)]" />
                <span>Import Bank CSV</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleFileChange}
                className="hidden"
              />
            </div>
            {importError && <p className="text-[12px] text-[var(--danger)]">{importError}</p>}
          </div>

          {/* Data Reset Controls */}
          <div className="space-y-2 pt-4 border-t border-[var(--border-subtle)]">
            <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-tertiary)]">
              Budget Data
            </div>

            <button
              type="button"
              onClick={() => {
                setIsSettingsOpen(false);
                setIsGuidedSetupOpen(true);
              }}
              className="w-full flex items-center justify-between px-4 py-3 rounded-[14px] bg-[var(--accent-soft)]/70 hover:bg-[var(--accent-soft)] text-left apple-transition"
            >
              <div>
                <div className="text-[13.5px] font-medium text-[var(--accent)]">
                  Guided Setup
                </div>
                <div className="text-[11.5px] text-[var(--text-secondary)] mt-0.5">
                  Set up paychecks, accounts, and top bills step by step
                </div>
              </div>
              <Sparkles className="w-4 h-4 text-[var(--accent)] shrink-0 ml-3" />
            </button>

            <button
              type="button"
              onClick={async () => {
                const confirmed = await confirmAction({
                  title: 'Reset to Sample Data?',
                  description: 'Restore the 4-month sample household budget? Your current local changes will be replaced.',
                  confirmLabel: 'Reset Data',
                });
                if (confirmed) {
                  resetToSampleData();
                  setIsSettingsOpen(false);
                }
              }}
              className="w-full flex items-center justify-between px-4 py-3 rounded-[14px] bg-[var(--surface-nested)] hover:bg-[var(--control-bg)] text-left apple-transition"
            >
              <div>
                <div className="text-[13.5px] font-medium text-[var(--text-primary)]">
                  Reset to Sample Data
                </div>
                <div className="text-[11.5px] text-[var(--text-secondary)] mt-0.5">
                  Restore 4 months of realistic accounts, targets & transactions
                </div>
              </div>
              <RotateCcw className="w-4 h-4 text-[var(--text-tertiary)] shrink-0 ml-3" />
            </button>

            <button
              type="button"
              onClick={async () => {
                const confirmed = await confirmAction({
                  title: 'Start a Fresh Blank Budget?',
                  description: 'All current accounts and transactions will be permanently cleared.',
                  confirmLabel: 'Start Fresh',
                  destructive: true,
                });
                if (confirmed) {
                  startFreshBlank();
                  setIsSettingsOpen(false);
                }
              }}
              className="w-full flex items-center justify-between px-4 py-3 rounded-[14px] bg-[var(--danger-bg)]/60 hover:bg-[var(--danger-bg)] text-left apple-transition"
            >
              <div>
                <div className="text-[13.5px] font-medium text-[var(--danger)]">
                  Start Fresh (Blank Budget)
                </div>
                <div className="text-[11.5px] text-[var(--text-secondary)] mt-0.5">
                  Clear demo data and build your personal budget from zero
                </div>
              </div>
              <FilePlus2 className="w-4 h-4 text-[var(--danger)] shrink-0 ml-3" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
