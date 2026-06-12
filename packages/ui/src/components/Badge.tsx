/**
 * <Badge> — pill com tokens Huashu.
 * Variantes mapeiam status do produto (ativo, pausado, inativo, enviado, etc).
 */
import * as React from 'react';
import { cn } from '../lib/cn.js';

export type BadgeVariant =
  | 'default'
  | 'success'
  | 'warning'
  | 'danger'
  | 'neutral'
  | 'info';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  children: React.ReactNode;
}

const variantClasses: Record<BadgeVariant, string> = {
  default: 'bg-primary-50 text-primary-700 border border-primary-200',
  success: 'bg-success-50 text-success-700 border border-success-500/30',
  warning: 'bg-warning-50 text-warning-700 border border-warning-500/30',
  danger: 'bg-danger-50 text-danger-700 border border-danger-500/30',
  neutral: 'bg-neutral-100 text-neutral-700 border border-neutral-300',
  info: 'bg-accent-50 text-accent-700 border border-accent-500/30',
};

export function Badge({ variant = 'neutral', className, children, ...rest }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium',
        variantClasses[variant],
        className,
      )}
      {...rest}
    >
      {children}
    </span>
  );
}
