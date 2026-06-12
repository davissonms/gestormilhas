/**
 * Huashu Design tokens — GestorMilhas adaptation.
 *
 * Source: https://github.com/alchaincyf/huashu-design
 * Pinned commit: 55ff7cc03e0817a39a7987a6331b7eef17faf40c
 *
 * Huashu Design is an AI design *skill* (agent-driven), not a discrete
 * token JSON. The canonical color/typography baseline used inside the
 * skill's worked example (`references/design-context.md`) is:
 *   primary #C27558, background #FDF9F0, text #1A1A1A, muted #6B6B6B
 *   display: serif, body: geist/system sans
 *   spacing scale: 4, 8, 12, 16, 24, 32, 48, 64
 *   radius: 4 (small) / 8 (button) / 12 (card)
 *   shadow: 0 1px 2px rgba(0,0,0,0.04) subtle / 0 10px 40px rgba(0,0,0,0.1) modal
 *
 * We adopt that baseline verbatim and extend it (50-950 ramps, semantic
 * tokens, motion) "in the spirit of" the Huashu aesthetic (warm editorial,
 * principled accent, generous whitespace). Anything marked `[derived]`
 * is interpreted, not lifted directly.
 *
 * Per D-24: every color exposed both as a literal hex AND as a CSS-var
 * reference (`var(--color-...)`), so dark mode can layer later without
 * touching components.
 */

const cssVar = (name: string, fallback: string) => `var(${name}, ${fallback})`;

export const tokens = {
  colors: {
    // [canonical] Primary palette — warm terracotta from Huashu's
    // worked design-context example (#C27558).
    primary: {
      50: cssVar('--color-primary-50', '#FAF1EC'),
      100: cssVar('--color-primary-100', '#F4DFD3'),
      200: cssVar('--color-primary-200', '#E8BFA8'),
      300: cssVar('--color-primary-300', '#DB9F7D'),
      400: cssVar('--color-primary-400', '#CF8769'),
      500: cssVar('--color-primary-500', '#C27558'), // Huashu canonical primary
      600: cssVar('--color-primary-600', '#A6603F'),
      700: cssVar('--color-primary-700', '#854C30'),
      800: cssVar('--color-primary-800', '#5F3621'),
      900: cssVar('--color-primary-900', '#3D2214'),
      950: cssVar('--color-primary-950', '#24130A'),
      DEFAULT: cssVar('--color-primary-500', '#C27558'),
    },
    // [derived] Accent — calm jade green for confirmations/success-leaning
    // CTAs that aren't quite "success" semantically (e.g. "Saldo positivo").
    accent: {
      50: cssVar('--color-accent-50', '#EAF3EE'),
      100: cssVar('--color-accent-100', '#CFE3D7'),
      200: cssVar('--color-accent-200', '#A0C7AF'),
      300: cssVar('--color-accent-300', '#70AB87'),
      400: cssVar('--color-accent-400', '#4B9069'),
      500: cssVar('--color-accent-500', '#347455'),
      600: cssVar('--color-accent-600', '#285C44'),
      700: cssVar('--color-accent-700', '#1E4534'),
      800: cssVar('--color-accent-800', '#152F24'),
      900: cssVar('--color-accent-900', '#0C1B14'),
      950: cssVar('--color-accent-950', '#060D09'),
      DEFAULT: cssVar('--color-accent-500', '#347455'),
    },
    // [canonical] Neutral — warm cream background + near-black text
    // from Huashu (#FDF9F0 / #1A1A1A) with a derived scale.
    neutral: {
      0: cssVar('--color-neutral-0', '#FFFFFF'),
      50: cssVar('--color-neutral-50', '#FDF9F0'), // Huashu canonical bg
      100: cssVar('--color-neutral-100', '#F5EFE2'),
      200: cssVar('--color-neutral-200', '#E8E0CE'),
      300: cssVar('--color-neutral-300', '#CFC6B0'),
      400: cssVar('--color-neutral-400', '#A39B86'),
      500: cssVar('--color-neutral-500', '#6B6B6B'), // Huashu canonical muted
      600: cssVar('--color-neutral-600', '#4D4D4D'),
      700: cssVar('--color-neutral-700', '#333333'),
      800: cssVar('--color-neutral-800', '#262626'),
      900: cssVar('--color-neutral-900', '#1A1A1A'), // Huashu canonical text
      950: cssVar('--color-neutral-950', '#0D0D0D'),
    },
    // [derived] Semantic — mapped in the spirit of warm editorial palette.
    success: {
      50: cssVar('--color-success-50', '#EAF3EE'),
      500: cssVar('--color-success-500', '#347455'),
      700: cssVar('--color-success-700', '#1E4534'),
      DEFAULT: cssVar('--color-success-500', '#347455'),
    },
    warning: {
      50: cssVar('--color-warning-50', '#FBF1DD'),
      500: cssVar('--color-warning-500', '#C99100'),
      700: cssVar('--color-warning-700', '#7A5800'),
      DEFAULT: cssVar('--color-warning-500', '#C99100'),
    },
    danger: {
      50: cssVar('--color-danger-50', '#FBEAE5'),
      500: cssVar('--color-danger-500', '#B43A2C'),
      700: cssVar('--color-danger-700', '#7A2419'),
      DEFAULT: cssVar('--color-danger-500', '#B43A2C'),
    },
  },
  // [canonical] Huashu names display serif + body sans + mono. Mapped to
  // Google Fonts equivalents with web-safe fallbacks.
  fonts: {
    display: ['"Fraunces"', '"Instrument Serif"', 'Georgia', 'serif'],
    sans: ['"Inter"', '"Geist Sans"', 'system-ui', '-apple-system', 'sans-serif'],
    mono: ['"JetBrains Mono"', '"Geist Mono"', 'ui-monospace', 'monospace'],
  },
  // [canonical] Huashu's worked spacing scale: 4, 8, 12, 16, 24, 32, 48, 64.
  spacing: {
    '0': '0',
    '1': '4px',
    '2': '8px',
    '3': '12px',
    '4': '16px',
    '6': '24px',
    '8': '32px',
    '12': '48px',
    '16': '64px',
    '24': '96px',
    '32': '128px',
  },
  // [canonical] 4 small / 8 button / 12 card from Huashu component vocabulary.
  radius: {
    none: '0',
    sm: '4px',
    md: '8px',
    lg: '12px',
    xl: '16px',
    full: '9999px',
  },
  // [canonical] Two shadow tiers documented in Huashu component vocab,
  // extended [derived] with one more for popovers.
  shadows: {
    none: 'none',
    subtle: '0 1px 2px rgba(0, 0, 0, 0.04)',
    card: '0 4px 12px rgba(0, 0, 0, 0.06)',
    elevated: '0 10px 40px rgba(0, 0, 0, 0.10)',
    overlay: '0 24px 60px rgba(0, 0, 0, 0.18)',
  },
  // [derived] Motion — Huashu doesn't fix a curve set; these are conservative
  // material-y defaults that respect the calm editorial feel.
  motion: {
    duration: {
      fast: '120ms',
      base: '200ms',
      slow: '320ms',
    },
    easing: {
      standard: 'cubic-bezier(0.2, 0, 0, 1)',
      emphasized: 'cubic-bezier(0.2, 0, 0, 1.2)',
      decelerate: 'cubic-bezier(0, 0, 0.2, 1)',
    },
  },
} as const;

export type Tokens = typeof tokens;

/**
 * Light-mode CSS variable declarations. Inject into :root via globals.css.
 * Dark mode (D-24, deferred) will overlay a second block on `[data-theme="dark"]`.
 */
export const lightCssVars: Record<string, string> = {
  '--color-primary-50': '#FAF1EC',
  '--color-primary-100': '#F4DFD3',
  '--color-primary-200': '#E8BFA8',
  '--color-primary-300': '#DB9F7D',
  '--color-primary-400': '#CF8769',
  '--color-primary-500': '#C27558',
  '--color-primary-600': '#A6603F',
  '--color-primary-700': '#854C30',
  '--color-primary-800': '#5F3621',
  '--color-primary-900': '#3D2214',
  '--color-primary-950': '#24130A',
  '--color-accent-500': '#347455',
  '--color-neutral-0': '#FFFFFF',
  '--color-neutral-50': '#FDF9F0',
  '--color-neutral-100': '#F5EFE2',
  '--color-neutral-500': '#6B6B6B',
  '--color-neutral-900': '#1A1A1A',
  '--color-success-500': '#347455',
  '--color-warning-500': '#C99100',
  '--color-danger-500': '#B43A2C',
};
