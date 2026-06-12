/**
 * <Logo> — GestorMilhas wordmark.
 *
 * Huashu reference: built in the spirit of warm-editorial brand marks
 * (display serif + warm terracotta accent). Phase 1 placeholder; brand
 * design refinement is deferred to a marketing pass.
 */
import * as React from 'react';
import { cn } from '../lib/cn.js';

export interface LogoProps extends React.SVGAttributes<SVGSVGElement> {
  /** Pixel height; width auto-scales. */
  size?: number;
  /** Show the wordmark next to the glyph. */
  withWordmark?: boolean;
}

export function Logo({
  size = 32,
  withWordmark = true,
  className,
  ...rest
}: LogoProps) {
  const height = size;
  const width = withWordmark ? size * 5.5 : size;
  return (
    <svg
      role="img"
      aria-label="GestorMilhas"
      width={width}
      height={height}
      viewBox={`0 0 ${withWordmark ? 220 : 40} 40`}
      className={cn('inline-block', className)}
      {...rest}
    >
      {/* Glyph: stylized M built from two warm-terracotta strokes */}
      <path
        d="M4 32 L4 8 L14 24 L24 8 L24 32"
        stroke="var(--color-primary-500, #C27558)"
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      <circle cx="32" cy="20" r="4" fill="var(--color-accent-500, #347455)" />
      {withWordmark && (
        <text
          x="48"
          y="27"
          fontFamily="Fraunces, Georgia, serif"
          fontSize="20"
          fontWeight={600}
          fill="var(--color-neutral-900, #1A1A1A)"
        >
          GestorMilhas
        </text>
      )}
    </svg>
  );
}
