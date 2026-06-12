/**
 * <DatePicker> — wrapper sobre <input type="date">. MVP: usa picker nativo
 * do browser, exibe label + erro consistente com TextField.
 *
 * Valor em ISO (YYYY-MM-DD). Browser nativo já cuida da localização BR no
 * navegador do usuário.
 */
import * as React from 'react';
import { cn } from '../lib/cn.js';

export interface DatePickerProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'size'> {
  label: string;
  error?: string;
  hint?: string;
}

let _idCounter = 0;
function useFieldId(provided?: string) {
  const [id] = React.useState(() => provided ?? `gm-date-${++_idCounter}`);
  return id;
}

export const DatePicker = React.forwardRef<HTMLInputElement, DatePickerProps>(
  function DatePicker({ label, error, hint, id, className, ...rest }, ref) {
    const fieldId = useFieldId(id);
    const errorId = `${fieldId}-error`;
    const hintId = `${fieldId}-hint`;
    const describedBy =
      [error ? errorId : null, hint ? hintId : null].filter(Boolean).join(' ') || undefined;

    return (
      <div className="flex flex-col gap-1">
        <label htmlFor={fieldId} className="text-sm font-medium text-neutral-900">
          {label}
        </label>
        <input
          ref={ref}
          id={fieldId}
          type="date"
          data-format="DD/MM/AAAA"
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={cn(
            'h-10 px-3 rounded-md border bg-neutral-0',
            'text-neutral-900',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500',
            error
              ? 'border-danger-500 focus-visible:ring-danger-500'
              : 'border-neutral-300',
            className,
          )}
          {...rest}
        />
        {hint && !error && (
          <span id={hintId} className="text-xs text-neutral-500">
            {hint}
          </span>
        )}
        {error && (
          <span id={errorId} role="alert" className="text-xs text-danger-500">
            {error}
          </span>
        )}
      </div>
    );
  },
);
