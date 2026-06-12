import type { Config } from 'tailwindcss';
import { tokens } from '@gestormilhas/ui/tokens';

const config: Config = {
  content: [
    './index.html',
    './src/**/*.{ts,tsx,html}',
    '../../packages/ui/src/**/*.{ts,tsx}',
  ],
  theme: {
    extend: {
      colors: tokens.colors,
      fontFamily: {
        display: tokens.fonts.display as unknown as string[],
        sans: tokens.fonts.sans as unknown as string[],
        mono: tokens.fonts.mono as unknown as string[],
      },
      spacing: tokens.spacing,
      borderRadius: tokens.radius,
      boxShadow: tokens.shadows,
      transitionDuration: tokens.motion.duration,
      transitionTimingFunction: tokens.motion.easing,
    },
  },
  plugins: [],
};

export default config;
