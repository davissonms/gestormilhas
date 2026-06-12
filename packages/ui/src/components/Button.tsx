/**
 * <Button> — primary CTA primitive.
 *
 * Huashu reference: references/design-context.md → "component vocabulary"
 *   ("Button: filled primary, outlined secondary, ghost tertiary, all 8px radius")
 * Variants beyond those (danger, sizes, loading) are interpreted in the
 * spirit of warm-editorial design — calm, opinionated, single accent.
 */
import * as React from 'react';
import { tv, type VariantProps } from 'tailwind-variants';
import { cn } from '../lib/cn.js';

const button = tv({
  base: [
    'inline-flex items-center justify-center gap-2',
    'font-sans font-medium select-none',
    'rounded-md transition-all duration-base ease-standard',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2',
    'disabled:cursor-not-allowed disabled:opacity-50',
  ],
  variants: {
    variant: {
      primary:
        'bg-primary-500 text-neutral-0 hover:bg-primary-600 active:bg-primary-700 shadow-subtle',
      secondary:
        'bg-neutral-0 text-primary-700 border border-primary-300 hover:bg-primary-50',
      ghost: 'bg-transparent text-neutral-900 hover:bg-neutral-100',
      danger:
        'bg-danger-500 text-neutral-0 hover:bg-danger-700 shadow-subtle',
    },
    size: {
      sm: 'h-8 px-3 text-sm',
      md: 'h-10 px-4 text-base',
      lg: 'h-12 px-6 text-lg',
    },
  },
  defaultVariants: { variant: 'primary', size: 'md' },
});

type ButtonVariants = VariantProps<typeof button>;

export interface ButtonProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'children'>,
    ButtonVariants {
  loading?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  children?: React.ReactNode;
}

function Spinner() {
  return (
    <svg
      aria-hidden="true"
      data-testid="button-spinner"
      className="animate-spin h-4 w-4"
      viewBox="0 0 24 24"
      fill="none"
    >
      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeOpacity="0.25" strokeWidth="4" />
      <path d="M4 12a8 8 0 018-8" stroke="currentColor" strokeWidth="4" />
    </svg>
  );
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant, size, loading, leftIcon, rightIcon, className, disabled, children, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={rest.type ?? 'button'}
      className={cn(button({ variant, size }), className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? <Spinner /> : leftIcon}
      {children}
      {!loading && rightIcon}
    </button>
  );
});
