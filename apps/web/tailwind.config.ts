import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        obsidian: '#060A12',
        panel: '#0D1424',
        'panel-2': '#0A1120',
        edge: '#1E293B',
        'edge-2': '#263650',
        cyan: {
          DEFAULT: '#00AEEF',
          soft: '#38C8FF',
          dim: '#0B7FB0',
        },
        crimson: {
          DEFAULT: '#F43F5E',
          soft: '#FB7185',
        },
        emerald: {
          DEFAULT: '#10B981',
          soft: '#34D399',
        },
        amber: {
          DEFAULT: '#F59E0B',
          soft: '#FBBF24',
        },
        violet: {
          DEFAULT: '#8B5CF6',
          soft: '#A78BFA',
        },
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      boxShadow: {
        'glow-cyan': '0 0 0 1px rgba(0,174,239,.35), 0 0 24px rgba(0,174,239,.22)',
        'glow-amber': '0 0 0 1px rgba(245,158,11,.35), 0 0 22px rgba(245,158,11,.18)',
        'glow-crimson': '0 0 0 1px rgba(244,63,94,.35), 0 0 22px rgba(244,63,94,.18)',
        panel: '0 18px 50px rgba(0,0,0,.45), inset 0 1px 0 rgba(255,255,255,.035)',
      },
      keyframes: {
        'pulse-dot': {
          '0%, 100%': { opacity: '1', transform: 'scale(1)' },
          '50%': { opacity: '.45', transform: 'scale(.82)' },
        },
        'fade-up': {
          '0%': { opacity: '0', transform: 'translateY(8px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        'scan-x': {
          '0%': { transform: 'translateX(-100%)' },
          '100%': { transform: 'translateX(400%)' },
        },
        'bounce-dot': {
          '0%, 80%, 100%': { transform: 'scale(.6)', opacity: '.4' },
          '40%': { transform: 'scale(1)', opacity: '1' },
        },
        'dash-flow': {
          to: { strokeDashoffset: '-24' },
        },
        'spin-slow': {
          to: { transform: 'rotate(360deg)' },
        },
      },
      animation: {
        'pulse-dot': 'pulse-dot 2.2s ease-in-out infinite',
        'fade-up': 'fade-up .35s ease-out both',
        'scan-x': 'scan-x 2.4s ease-in-out infinite',
        'bounce-dot': 'bounce-dot 1.2s ease-in-out infinite',
        'spin-slow': 'spin-slow 14s linear infinite',
      },
    },
  },
  plugins: [],
};

export default config;
