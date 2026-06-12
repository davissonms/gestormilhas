/**
 * <AuthLayout> — single-column centered auth screen (D-23).
 *
 * Huashu reference: "Bold Big-Type Editorial" half-page composition —
 * generous whitespace, single card on cream background, brand mark on top.
 */
import * as React from 'react';
import { cn } from '../lib/cn.js';
import { Logo } from './Logo.js';

export interface AuthLayoutProps {
  children: React.ReactNode;
  /** Optional headline shown above the card. */
  title?: string;
  className?: string;
}

export function AuthLayout({ children, title, className }: AuthLayoutProps) {
  return (
    <div
      className={cn(
        'min-h-screen w-full flex flex-col items-center justify-center',
        'bg-neutral-50 px-4 py-12',
        className,
      )}
    >
      <div className="mb-8">
        <Logo size={36} />
      </div>
      {title && (
        <h1 className="font-display text-2xl text-neutral-900 mb-6 text-center">{title}</h1>
      )}
      <div
        className={cn(
          'w-full max-w-sm bg-neutral-0 rounded-lg shadow-card p-6',
        )}
      >
        {children}
      </div>
    </div>
  );
}
