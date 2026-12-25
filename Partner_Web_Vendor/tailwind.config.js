/** @type {import('tailwindcss').Config} */
// Yobou Premium Design — navy / orange / gold on ivory (customer app).
// IDENTICAL in APP_shopper_and_buyer, Partner_Web_Vendor and
// Internal_Web_Admin: change all three together so the whole system
// stays one product. Component classes live in src/styles/index.css
// (@layer components — also kept identical across the apps).
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // Neutral, slightly cool canvas — lets product imagery and the
        // brand blue carry the colour instead of a blue-tinted page.
        surface: '#f7f2e8',
        'surface-dim': '#e8dfcd',
        'surface-bright': '#ffffff',
        'surface-lowest': '#ffffff',
        'surface-low': '#f3ecdd',
        'surface-container': '#efe6d4',
        'surface-high': '#eadfc8',
        'surface-highest': '#e0d0ae',
        // Ink text: near-black with a hint of navy (never pure #000).
        ink: '#0a1f44',
        'on-surface': '#14213d',
        'on-surface-variant': '#6b6455',
        outline: '#a89a7d',
        'outline-variant': '#ddd2ba',
        // Brand
        primary: '#0a1f44',
        'primary-container': '#123064',
        'on-primary': '#ffffff',
        'inverse-primary': '#f3d9a4',
        navy: '#0a1f44',
        'navy-deep': '#050f24',
        gold: '#c9a24b',
        'gold-light': '#f3d9a4',
        orange: '#f97316',
        ivory: '#fdfbf7',
        // Accents
        secondary: '#c9a24b',
        'on-secondary': '#0a1f44',
        tertiary: '#c2410c',
        'tertiary-container': '#f97316',
        'on-tertiary': '#ffffff',
        // Status
        success: '#10b981',
        warning: '#f59e0b',
        error: '#c81e1e',
        'error-container': '#ffe1de',
        sale: '#e11d48',
        // Midnight Ocean dark tokens (dark rules in styles/index.css use
        // the literal hex values; kept here for utilities).
        'dark-bg': '#0a1024',
        'dark-bg-2': '#0e1432',
        'dark-surface': '#142454',
        'dark-surface-high': '#1c2f5e',
        'dark-surface-highest': '#243d7a',
        'dark-modal': '#243d7a',
        'dark-brand': '#7c9eff',
        'dark-on': '#f4f7ff',
        'dark-on-variant': '#b4c0d8',
        'dark-on-tertiary': '#8b95b3',
        'dark-on-muted': '#c8d4ff',
      },
      fontFamily: {
        sans: ['"Be Vietnam Pro"', 'system-ui', 'sans-serif'],
        display: ['Georgia', '"Times New Roman"', 'serif'],
      },
      fontSize: {
        display: ['32px', { lineHeight: '40px', fontWeight: '800', letterSpacing: '-0.025em' }],
        'headline-lg': ['24px', { lineHeight: '32px', fontWeight: '700', letterSpacing: '-0.02em' }],
        'headline-md': ['18px', { lineHeight: '24px', fontWeight: '700', letterSpacing: '-0.01em' }],
        'body-lg': ['16px', { lineHeight: '24px' }],
        'body-md': ['14px', { lineHeight: '20px' }],
        'label-md': ['12px', { lineHeight: '16px', fontWeight: '500', letterSpacing: '0.01em' }],
        'label-sm': ['11px', { lineHeight: '14px', fontWeight: '600', letterSpacing: '0.02em' }],
      },
      borderRadius: {
        sm: '0.375rem',
        DEFAULT: '0.5rem',
        md: '0.75rem',
        lg: '1.25rem',
        xl: '1.5rem',
        '2xl': '1.875rem',
        full: '9999px',
      },
      spacing: {
        container: '20px',
        gutter: '16px',
      },
      boxShadow: {
        // Layered, neutral shadows: a crisp contact shadow + a soft ambient one.
        card: '0 1px 2px rgba(10,31,68,.05), 0 10px 28px -12px rgba(10,31,68,.18)',
        float: '0 6px 12px -4px rgba(10,31,68,.08), 0 24px 48px -16px rgba(10,31,68,.28)',
        pop: '0 2px 6px rgba(10,31,68,.22), 0 12px 28px -8px rgba(249,115,22,.45)',
        nav: '0 -1px 0 rgba(16, 24, 40, 0.06), 0 -8px 24px -12px rgba(16, 24, 40, 0.12)',
      },
      keyframes: {
        'fade-up': { '0%': { opacity: '0', transform: 'translateY(6px)' }, '100%': { opacity: '1', transform: 'translateY(0)' } },
      },
      animation: {
        'fade-up': 'fade-up .35s ease-out both',
      },
    },
  },
  plugins: [],
};
