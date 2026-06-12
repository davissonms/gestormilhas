/**
 * <Toast> — provider + imperative hook.
 *
 * Huashu reference: not specified; built in the spirit of warm editorial
 * (no slamming colours, restrained accent borders, auto-dismiss after 5s).
 *
 * Usage:
 *   <ToastProvider>
 *     <App />
 *   </ToastProvider>
 *
 *   const toast = useToast();
 *   toast.success('Cliente salvo');
 */
import * as React from 'react';
import { cn } from '../lib/cn.js';

export type ToastVariant = 'success' | 'error' | 'info';

export interface ToastItem {
  id: string;
  variant: ToastVariant;
  message: string;
}

interface ToastContextValue {
  toasts: ToastItem[];
  push: (variant: ToastVariant, message: string) => void;
  dismiss: (id: string) => void;
}

const ToastContext = React.createContext<ToastContextValue | null>(null);

const DEFAULT_AUTO_DISMISS_MS = 5000;

export interface ToastProviderProps {
  children: React.ReactNode;
  autoDismissMs?: number;
}

let _toastIdCounter = 0;

export function ToastProvider({
  children,
  autoDismissMs = DEFAULT_AUTO_DISMISS_MS,
}: ToastProviderProps) {
  const [toasts, setToasts] = React.useState<ToastItem[]>([]);

  const dismiss = React.useCallback((id: string) => {
    setToasts((curr) => curr.filter((t) => t.id !== id));
  }, []);

  const push = React.useCallback(
    (variant: ToastVariant, message: string) => {
      const id = `toast-${++_toastIdCounter}`;
      setToasts((curr) => [...curr, { id, variant, message }]);
      if (autoDismissMs > 0) {
        setTimeout(() => dismiss(id), autoDismissMs);
      }
    },
    [autoDismissMs, dismiss],
  );

  const value = React.useMemo(() => ({ toasts, push, dismiss }), [toasts, push, dismiss]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <ToastViewport toasts={toasts} onDismiss={dismiss} />
    </ToastContext.Provider>
  );
}

interface ToastViewportProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

function ToastViewport({ toasts, onDismiss }: ToastViewportProps) {
  return (
    <div
      aria-live="polite"
      aria-atomic="false"
      className="fixed z-50 bottom-4 right-4 flex flex-col gap-2 pointer-events-none"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          role="status"
          data-testid={`toast-${t.variant}`}
          className={cn(
            'pointer-events-auto min-w-[16rem] max-w-sm px-4 py-3 rounded-md',
            'bg-neutral-0 border shadow-card text-sm flex items-start gap-3',
            t.variant === 'success' && 'border-success-500/40 text-neutral-900',
            t.variant === 'error' && 'border-danger-500/40 text-neutral-900',
            t.variant === 'info' && 'border-neutral-300 text-neutral-900',
          )}
        >
          <span className="flex-1">{t.message}</span>
          <button
            type="button"
            aria-label="Fechar"
            className="text-neutral-500 hover:text-neutral-900"
            onClick={() => onDismiss(t.id)}
          >
            ×
          </button>
        </div>
      ))}
    </div>
  );
}

interface ToastApi {
  success: (msg: string) => void;
  error: (msg: string) => void;
  info: (msg: string) => void;
}

export function useToast(): ToastApi {
  const ctx = React.useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used inside <ToastProvider>');
  }
  return React.useMemo<ToastApi>(
    () => ({
      success: (msg) => ctx.push('success', msg),
      error: (msg) => ctx.push('error', msg),
      info: (msg) => ctx.push('info', msg),
    }),
    [ctx],
  );
}
