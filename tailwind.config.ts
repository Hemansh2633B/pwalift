import type { Config } from 'tailwindcss'

/**
 * Pawlift design tokens.
 * Editorial, warm animal-welfare palette. Restrained radii and shadows.
 */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        cream: {
          DEFAULT: '#F6F1E8',
          soft: '#FBF7EF',
          deep: '#EFE7D9',
          sunk: '#E9DFCC',
        },
        ink: {
          DEFAULT: '#1C1915',
          soft: '#4C463C',
          muted: '#78705F',
          faint: '#A79D8A',
        },
        accent: {
          DEFAULT: '#9C3B2E',
          deep: '#7C2E23',
          soft: '#F2E2DD',
          wash: '#F8EFEA',
        },
        success: {
          DEFAULT: '#336B4E',
          soft: '#E4EFE7',
        },
        warn: {
          DEFAULT: '#8A5A19',
          soft: '#F5EBD7',
        },
        line: {
          DEFAULT: '#E2D9C8',
          strong: '#CFC3AB',
        },
        paper: '#FDFAF3',
      },
      fontFamily: {
        sans: ['"Inter Variable"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        display: ['"Fraunces Variable"', 'Iowan Old Style', 'Georgia', 'serif'],
      },
      fontSize: {
        'display-xl': ['clamp(2.6rem, 5.2vw, 4.1rem)', { lineHeight: '1.05', letterSpacing: '-0.02em' }],
        'display-lg': ['clamp(2rem, 3.6vw, 2.9rem)', { lineHeight: '1.1', letterSpacing: '-0.015em' }],
        'display-md': ['clamp(1.5rem, 2.4vw, 2rem)', { lineHeight: '1.15', letterSpacing: '-0.01em' }],
      },
      maxWidth: {
        shell: '72rem',
        prose: '42rem',
        wide: '82rem',
      },
      boxShadow: {
        card: '0 1px 2px rgba(28, 25, 21, 0.05), 0 10px 28px -14px rgba(28, 25, 21, 0.14)',
        lift: '0 2px 4px rgba(28, 25, 21, 0.06), 0 18px 44px -16px rgba(28, 25, 21, 0.22)',
        inset: 'inset 0 1px 0 rgba(255,255,255,0.5)',
      },
      borderRadius: {
        DEFAULT: '6px',
      },
      keyframes: {
        'pulse-soft': {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.55' },
        },
      },
      animation: {
        'pulse-soft': 'pulse-soft 1.8s ease-in-out infinite',
      },
    },
  },
  plugins: [],
} satisfies Config
