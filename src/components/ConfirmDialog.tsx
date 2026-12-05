import React from 'react';
import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  createConfirm,
} from '@ui-sdk/react/alert-dialog';

export interface ConfirmPayload {
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
}

export const confirmAction = createConfirm<ConfirmPayload>();

export const ConfirmDialogHost: React.FC = () => (
  <AlertDialog controller={confirmAction.controller}>
    <AlertDialogBackdrop className="fixed inset-0 bg-black/35 dark:bg-black/65 backdrop-blur-md transition-opacity duration-150 data-starting-style:opacity-0 data-ending-style:opacity-0" />
    <AlertDialogContent<ConfirmPayload>
      className="fixed inset-0 m-auto h-fit w-[calc(100%-2rem)] max-w-sm rounded-[22px] bg-[var(--surface)] border border-[var(--border)] p-5 sm:p-6 text-[var(--text-primary)] outline-none transition-[opacity,transform] duration-150 data-starting-style:opacity-0 data-starting-style:scale-95 data-ending-style:opacity-0 data-ending-style:scale-95"
      style={{ boxShadow: 'var(--shadow-sheet)' }}
    >
      {(state) => {
        const { payload } = state;
        if (!payload) return null;
        return (
          <div className="space-y-5">
            <div className="space-y-1.5">
              <AlertDialogTitle className="font-display font-semibold text-[16.5px] leading-snug text-[var(--text-primary)]">
                {payload.title}
              </AlertDialogTitle>
              <AlertDialogDescription className="text-[13.5px] leading-relaxed text-[var(--text-secondary)]">
                {payload.description}
              </AlertDialogDescription>
            </div>
            <div className="flex items-center justify-end gap-2">
              <AlertDialogClose className="px-4 py-2 rounded-full text-[13px] font-medium text-[var(--text-secondary)] hover:bg-[var(--control-bg)] apple-transition">
                {payload.cancelLabel ?? 'Cancel'}
              </AlertDialogClose>
              <AlertDialogClose
                value="confirm"
                className={`px-4 py-2 rounded-full text-[13px] font-semibold text-white active:scale-[0.98] apple-transition ${
                  payload.destructive
                    ? 'bg-[var(--danger)] hover:opacity-90'
                    : 'bg-[var(--accent)] hover:bg-[var(--accent-hover)]'
                }`}
              >
                {payload.confirmLabel ?? 'Confirm'}
              </AlertDialogClose>
            </div>
          </div>
        );
      }}
    </AlertDialogContent>
  </AlertDialog>
);
