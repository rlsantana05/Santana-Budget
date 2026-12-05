import React from 'react';
import { RotateCcw, X } from 'lucide-react';
import { useBudget } from '../store/BudgetContext';

export const ToastContainer: React.FC = () => {
  const { toasts, dismissToast } = useBudget();

  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-[70] flex flex-col gap-2 items-center pointer-events-none px-4 w-full max-w-md">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className="pointer-events-auto animate-toast w-full flex items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-[var(--surface)]/90 apple-vibrancy border border-[var(--border-strong)] text-[13px]"
          style={{ boxShadow: 'var(--shadow-popover)' }}
        >
          <div className="min-w-0">
            <div className="font-semibold text-[var(--text-primary)] truncate">{toast.message}</div>
            {toast.detail && (
              <div className="text-[12px] text-[var(--text-secondary)] truncate mt-0.5">{toast.detail}</div>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {toast.undo && (
              <button
                type="button"
                onClick={() => {
                  toast.undo?.();
                  dismissToast(toast.id);
                }}
                className="flex items-center gap-1 px-3 py-1 rounded-full text-[12px] font-semibold text-[var(--accent)] bg-[var(--accent-soft)] hover:opacity-85 apple-transition"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Undo</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              className="p-1.5 rounded-full text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--control-bg)] apple-transition"
              aria-label="Dismiss notification"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      ))}
    </div>
  );
};
