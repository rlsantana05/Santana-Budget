import React from 'react';
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@ui-sdk/react/dialog';

export { DialogClose, DialogDescription, DialogTitle };

interface AppDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  maxWidthClass?: string;
  contentClassName?: string;
  children: React.ReactNode;
}

export const AppDialog: React.FC<AppDialogProps> = ({
  open,
  onOpenChange,
  maxWidthClass = 'sm:max-w-md',
  contentClassName = 'overflow-y-auto p-5 sm:p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:pb-6',
  children,
}) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogBackdrop className="fixed inset-0 z-50 bg-black/35 dark:bg-black/65 backdrop-blur-md transition-opacity duration-150 data-starting-style:opacity-0 data-ending-style:opacity-0" />
    <DialogContent
      className={`fixed inset-x-0 bottom-0 sm:inset-0 sm:m-auto h-fit max-h-[88dvh] flex flex-col w-full sm:w-[calc(100%-2rem)] ${maxWidthClass} rounded-t-[26px] sm:rounded-[22px] bg-[var(--surface)] border-t sm:border border-[var(--border)] overflow-hidden text-[var(--text-primary)] outline-none transition-[opacity,transform] duration-150 data-starting-style:opacity-0 data-starting-style:translate-y-4 sm:data-starting-style:translate-y-0 sm:data-starting-style:scale-95 data-ending-style:opacity-0 data-ending-style:translate-y-4 sm:data-ending-style:translate-y-0 sm:data-ending-style:scale-95 ${contentClassName}`}
      style={{ boxShadow: 'var(--shadow-sheet)' }}
    >
      {children}
    </DialogContent>
  </Dialog>
);
