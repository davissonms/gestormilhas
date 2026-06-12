/**
 * <Form> + <FormField> — wrappers leves sem deps externas.
 *
 * Form: <form onSubmit> que coleta valores via FormData e chama callback
 * com objeto plano. Mantém children controlados ou não — apenas serializa.
 *
 * FormField: label + slot para input + slot de erro. Erros vêm via prop
 * (calculados externamente via Zod ou consumidor preferido).
 */
import * as React from 'react';
import { cn } from '../lib/cn.js';

export interface FormProps
  extends Omit<React.FormHTMLAttributes<HTMLFormElement>, 'onSubmit'> {
  onSubmit?: (values: Record<string, string>, ev: React.FormEvent<HTMLFormElement>) => void;
  children: React.ReactNode;
}

export function Form({ onSubmit, children, className, ...rest }: FormProps) {
  return (
    <form
      noValidate
      onSubmit={(ev) => {
        const fd = new FormData(ev.currentTarget);
        const values: Record<string, string> = {};
        for (const [k, v] of fd.entries()) {
          if (typeof v === 'string') values[k] = v;
        }
        onSubmit?.(values, ev);
      }}
      className={cn('flex flex-col gap-4', className)}
      {...rest}
    >
      {children}
    </form>
  );
}

export interface FormFieldProps {
  /** Field name (used as <label htmlFor>). */
  name: string;
  label?: React.ReactNode;
  error?: string;
  hint?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

export function FormField({ name, label, error, hint, children, className }: FormFieldProps) {
  const errorId = `${name}-error`;
  const hintId = `${name}-hint`;
  return (
    <div className={cn('flex flex-col gap-1', className)} data-field-name={name}>
      {label && (
        <label htmlFor={name} className="text-sm font-medium text-neutral-900">
          {label}
        </label>
      )}
      {children}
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
}
