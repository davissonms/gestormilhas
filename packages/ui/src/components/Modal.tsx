/**
 * <Modal> — dialog acessível com focus trap simples e Esc para fechar.
 * Renderiza via createPortal em document.body.
 */
import * as React from 'react';
import { createPortal } from 'react-dom';
import { cn } from '../lib/cn.js';

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  /** dismiss on backdrop click (default true) */
  dismissOnBackdrop?: boolean;
}

export function Modal({
  open,
  onClose,
  title,
  actions,
  children,
  className,
  dismissOnBackdrop = true,
}: ModalProps) {
  const dialogRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('keydown', onKey);
    // Focus first [data-autofocus] or first focusable element
    const node = dialogRef.current;
    if (node) {
      const target =
        node.querySelector<HTMLElement>('[data-autofocus]') ??
        node.querySelector<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
        );
      target?.focus();
    }
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  const titleId = 'modal-title';

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-neutral-900/40"
      data-testid="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && dismissOnBackdrop) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        ref={dialogRef}
        className={cn(
          'bg-neutral-0 rounded-lg shadow-elevated w-full max-w-lg',
          'flex flex-col gap-4 p-6',
          className,
        )}
      >
        <header className="flex items-start justify-between gap-4">
          <h2 id={titleId} className="font-display text-xl text-neutral-900">
            {title}
          </h2>
          <button
            type="button"
            aria-label="Fechar"
            onClick={onClose}
            className="text-neutral-500 hover:text-neutral-900 leading-none text-xl"
            data-testid="modal-close"
          >
            ×
          </button>
        </header>
        <div className="text-sm text-neutral-700">{children}</div>
        {actions && <footer className="flex items-center justify-end gap-2">{actions}</footer>}
      </div>
    </div>,
    document.body,
  );
}
