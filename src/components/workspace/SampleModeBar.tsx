import React from 'react';
import { FileSpreadsheet, Sparkles, X } from 'lucide-react';
import { useBudget } from '../../store/BudgetContext';

export const SampleModeBar: React.FC = () => {
  const {
    isSampleMode,
    isSampleBarDismissed,
    dismissSampleBanner,
    setIsQuickSwapOpen,
    openCsvImport,
  } = useBudget();

  if (!isSampleMode || isSampleBarDismissed) return null;

  return (
    <div
      role="region"
      aria-label="Sample workspace banner"
      className="min-h-[40px] shrink-0 px-4 lg:px-7 py-1.5 bg-[var(--surface-nested)] border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-2"
    >
      <div className="flex items-center gap-2 min-w-0">
        <Sparkles className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" aria-hidden="true" />
        <span className="text-[12.5px] font-medium text-[var(--text-primary)] truncate">
          Sample Workspace · Exploring demo household
        </span>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => openCsvImport()}
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[12px] font-medium bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--border-strong)] text-[var(--text-primary)] apple-transition"
        >
          <FileSpreadsheet className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
          <span>Import CSV</span>
        </button>

        <button
          type="button"
          onClick={() => setIsQuickSwapOpen(true)}
          className="cta-primary inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-[12px] font-semibold apple-transition"
        >
          <span>Switch to My Numbers</span>
        </button>

        <button
          type="button"
          onClick={dismissSampleBanner}
          aria-label="Dismiss sample workspace banner"
          title="Dismiss banner"
          className="p-1.5 rounded-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--control-bg)] apple-transition"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
};
