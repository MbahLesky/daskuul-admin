import { tailwindTokens } from './src/theme/tailwind.tokens.mjs';

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: tailwindTokens.colors,
      spacing: tailwindTokens.spacing,
      borderRadius: tailwindTokens.borderRadius,
      fontFamily: tailwindTokens.fontFamily,
      fontSize: tailwindTokens.fontSize,
      transitionDuration: tailwindTokens.transitionDuration,
    },
  },
  plugins: [],
};
