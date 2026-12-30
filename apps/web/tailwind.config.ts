/** @type {import('tailwindcss').Config} */
import defaultTheme from 'tailwindcss/defaultTheme'
import plugin from 'tailwindcss/plugin'

// Token colours are CSS variables holding hex values; color-mix lets Tailwind
// opacity modifiers (bg-primary/10, border-destructive/40…) still work.
const withAlpha = (variable: string) =>
  `color-mix(in srgb, var(${variable}) calc(<alpha-value> * 100%), transparent)`

module.exports = {
  darkMode: ['class', 'class'],
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  corePlugins: {
    preflight: false,
  },
  plugins: [
    require('tailwindcss-logical'),
    require('@tailwindcss/typography'),
    plugin(function ({ matchUtilities, theme }) {
      //Implementing text-shadow utility https://www.hyperui.dev/blog/text-shadow-with-tailwindcss
      matchUtilities(
        {
          'text-shadow': value => ({
            textShadow: value,
          }),
        },
        { values: theme('textShadow') },
      )
    }),
    require('tailwindcss-animate'),
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Plus Jakarta Sans', ...defaultTheme.fontFamily.sans],
        serif: ['Lora', ...defaultTheme.fontFamily.serif],
        mono: ['IBM Plex Mono', ...defaultTheme.fontFamily.mono],
        ui: ['var(--font-ui)'],
        'ui-mono': ['var(--font-ui-mono)'],
      },
      fontSize: {
        // Stripe dashboard type scale (size, line-height)
        '2xs': ['11px', '16px'],
        caption: ['12px', '16px'],
        body: ['14px', '20px'],
        lead: ['16px', '24px'],
        heading: ['20px', '28px'],
        display: ['28px', '36px'],
      },
      borderRadius: {
        sm: 'calc(var(--radius) - 4px)',
        md: 'calc(var(--radius) - 2px)',
        lg: 'var(--radius)',
        xl: 'calc(var(--radius) + 4px)',
      },
      colors: {
        background: withAlpha('--background'),
        foreground: withAlpha('--foreground'),
        card: {
          DEFAULT: withAlpha('--card'),
          foreground: withAlpha('--card-foreground'),
        },
        popover: {
          DEFAULT: withAlpha('--popover'),
          foreground: withAlpha('--popover-foreground'),
        },
        primary: {
          DEFAULT: withAlpha('--primary'),
          hover: withAlpha('--primary-hover'),
          foreground: withAlpha('--primary-foreground'),
        },
        ink: withAlpha('--foreground'),
        copy: withAlpha('--text-body'),
        subdued: withAlpha('--text-subdued'),
        'secondary-text': withAlpha('--text-secondary'),
        disabled: withAlpha('--text-disabled'),
        'border-strong': withAlpha('--border-strong'),
        surface: {
          subdued: withAlpha('--surface-subdued'),
          hover: withAlpha('--surface-hover'),
        },
        'brand-navy': withAlpha('--brand-navy'),
        overlay: withAlpha('--overlay'),
        status: {
          'success-fg': withAlpha('--success-fg'),
          'success-bg': withAlpha('--success-bg'),
          'success-border': withAlpha('--success-border'),
          'warning-fg': withAlpha('--warning-fg'),
          'warning-bg': withAlpha('--warning-bg'),
          'warning-border': withAlpha('--warning-border'),
          'danger-fg': withAlpha('--danger-fg'),
          'danger-bg': withAlpha('--danger-bg'),
          'danger-border': withAlpha('--danger-border'),
          'info-fg': withAlpha('--info-fg'),
          'info-bg': withAlpha('--info-bg'),
          'info-border': withAlpha('--info-border'),
          'neutral-fg': withAlpha('--neutral-fg'),
          'neutral-bg': withAlpha('--neutral-bg'),
          'neutral-border': withAlpha('--neutral-border'),
        },
        secondary: {
          DEFAULT: withAlpha('--secondary'),
          foreground: withAlpha('--secondary-foreground'),
        },
        muted: {
          DEFAULT: withAlpha('--muted'),
          foreground: withAlpha('--muted-foreground'),
        },
        accent: {
          DEFAULT: withAlpha('--accent'),
          foreground: withAlpha('--accent-foreground'),
        },
        destructive: {
          DEFAULT: withAlpha('--destructive'),
          foreground: withAlpha('--destructive-foreground'),
        },
        success: {
          DEFAULT: withAlpha('--success-fg'),
          foreground: '#ffffff',
        },
        warning: {
          DEFAULT: withAlpha('--warning-fg'),
          foreground: '#ffffff',
        },
        brand: {
          purple: 'hsl(258 90% 66%)',
          teal: 'hsl(174 100% 40%)',
          pink: 'hsl(316 73% 52%)',
        },
        'dark-blue': {
          DEFAULT: '#0A192F',
          light: '#0F1F3A',
          dark: '#061220',
        },
        border: withAlpha('--border'),
        input: withAlpha('--input'),
        ring: withAlpha('--ring'),
        chart: {
          '1': withAlpha('--chart-1'),
          '2': withAlpha('--chart-2'),
          '3': withAlpha('--chart-3'),
          '4': withAlpha('--chart-4'),
          '5': withAlpha('--chart-5'),
        },
        sidebar: {
          DEFAULT: withAlpha('--sidebar'),
          foreground: withAlpha('--sidebar-foreground'),
          primary: withAlpha('--sidebar-primary'),
          'primary-foreground': withAlpha('--sidebar-primary-foreground'),
          accent: withAlpha('--sidebar-accent'),
          'accent-foreground': withAlpha('--sidebar-accent-foreground'),
          border: withAlpha('--sidebar-border'),
          ring: withAlpha('--sidebar-ring'),
        },
      },
      backgroundImage: {
        'gradient-hero':
          'linear-gradient(135deg, #FF0080 0%, #FF6B35 25%, #8B5CF6 50%, #DC2626 100%)',
        'gradient-card':
          'linear-gradient(145deg, hsl(0, 0%, 100%) 0%, hsl(210, 40%, 98%) 100%)',
        'gradient-pricing': 'linear-gradient(135deg, #0A192F 0%, #0F1F3A 100%)',
        'gradient-pricing-dark':
          'linear-gradient(135deg, #0A192F 0%, #0A192F 100%)',
      },
      boxShadow: {
        '2xs': 'var(--shadow-2xs)',
        xs: 'var(--shadow-xs)',
        sm: 'var(--shadow-sm)',
        DEFAULT: 'var(--shadow)',
        md: 'var(--shadow-md)',
        lg: 'var(--shadow-lg)',
        xl: 'var(--shadow-xl)',
        '2xl': 'var(--shadow-2xl)',
      },
      letterSpacing: {
        tighter: 'var(--tracking-tighter)',
        tight: 'var(--tracking-tight)',
        normal: 'var(--tracking-normal)',
        wide: 'var(--tracking-wide)',
        wider: 'var(--tracking-wider)',
        widest: 'var(--tracking-widest)',
      },
      keyframes: {
        pulse: {
          '50%': {
            opacity: '0.5',
          },
        },
        'fade-in-up': {
          '0%': {
            opacity: '0',
            transform: 'translateY(30px)',
          },
          '100%': {
            opacity: '1',
            transform: 'translateY(0)',
          },
        },
        'blur-in': {
          '0%': {
            opacity: '0',
            filter: 'blur(10px)',
            transform: 'translateY(20px)',
          },
          '100%': {
            opacity: '1',
            filter: 'blur(0)',
            transform: 'translateY(0)',
          },
        },
      },
      animation: {
        'fade-in-up': 'fade-in-up 0.6s ease-out',
        'blur-in': 'blur-in 0.8s ease-out',
      },
    },
    textShadow: {
      xs: '0 1px 1px var(--tw-shadow-color)',
      sm: '0 1px 2px var(--tw-shadow-color)',
      md: '0 2px 4px var(--tw-shadow-color)',
      DEFAULT: '0 2px 4px var(--tw-shadow-color)',
      lg: '0 8px 16px var(--tw-shadow-color)',
    },
  },
}
