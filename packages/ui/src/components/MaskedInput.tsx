/**
 * <MaskedInput> — TextField com máscara de CPF ou telefone BR.
 *
 * applyMask exposto para reuso. onChange é (masked, raw).
 */
import * as React from 'react';
import { cn } from '../lib/cn.js';

export type MaskKind = 'cpf' | 'telefone';

export function applyCpfMask(raw: string): string {
  const d = raw.replace(/\D/g, '').slice(0, 11);
  const p1 = d.slice(0, 3);
  const p2 = d.slice(3, 6);
  const p3 = d.slice(6, 9);
  const p4 = d.slice(9, 11);
  let out = p1;
  if (d.length > 3) out += '.' + p2;
  if (d.length > 6) out += '.' + p3;
  if (d.length > 9) out += '-' + p4;
  return out;
}

export function applyTelefoneMask(raw: string): string {
  const d = raw.replace(/\D/g, '').slice(0, 11);
  if (d.length === 0) return '';
  if (d.length <= 2) return `(${d}`;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

export function applyMask(kind: MaskKind, raw: string): string {
  return kind === 'cpf' ? applyCpfMask(raw) : applyTelefoneMask(raw);
}

export interface MaskedInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'size' | 'value'> {
  label: string;
  mask: MaskKind;
  value?: string;
  error?: string;
  hint?: string;
  onChange?: (masked: string, raw: string) => void;
}

let _idCounter = 0;
function useFieldId(provided?: string) {
  const [id] = React.useState(() => provided ?? `gm-masked-${++_idCounter}`);
  return id;
}

export const MaskedInput = React.forwardRef<HTMLInputElement, MaskedInputProps>(
  function MaskedInput(
    { label, mask, value, error, hint, id, className, onChange, ...rest },
    ref,
  ) {
    const fieldId = useFieldId(id);
    const errorId = `${fieldId}-error`;
    const hintId = `${fieldId}-hint`;
    const describedBy =
      [error ? errorId : null, hint ? hintId : null].filter(Boolean).join(' ') || undefined;

    const displayValue =
      value !== undefined ? applyMask(mask, value) : undefined;

    return (
      <div className="flex flex-col gap-1">
        <label htmlFor={fieldId} className="text-sm font-medium text-neutral-900">
          {label}
        </label>
        <input
          ref={ref}
          id={fieldId}
          inputMode="numeric"
          value={displayValue}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          onChange={(e) => {
            const raw = e.target.value.replace(/\D/g, '');
            const masked = applyMask(mask, raw);
            onChange?.(masked, raw);
          }}
          className={cn(
            'h-10 px-3 rounded-md border bg-neutral-0',
            'text-neutral-900 placeholder:text-neutral-500',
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
