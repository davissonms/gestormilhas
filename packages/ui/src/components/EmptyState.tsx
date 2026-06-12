/**
 * <EmptyState> — centered placeholder card.
 *
 * Huashu reference: built in the spirit of editorial calm — generous
 * whitespace, single accent, optional CTA.
 */
import * as React from 'react';
import { cn } from '../lib/cn.js';

export interface EmptyStateProps {
  /** Optional icon/illustration slot. */
  icon?: React.ReactNode;
  title: string;
  description?: string;
  /** Optional CTA — typically a <Button>. */
  action?: React.ReactNode;
  className?: string;
}

export function EmptyState({ icon, title, description, action, className }: EmptyStateProps) {
  return (
    <div
      role="region"
      aria-label={title}
      className={cn(
        'flex flex-col items-center text-center gap-3',
        'rounded-lg border border-neutral-200 bg-neutral-0',
        'px-6 py-12 shadow-subtle',
        className,
      )}
    >
      {icon && (
        <div aria-hidden="true" className="text-primary-500">
          {icon}
        </div>
      )}
      <h3 className="font-display text-xl text-neutral-900">{title}</h3>
      {description && <p className="text-sm text-neutral-500 max-w-md">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
