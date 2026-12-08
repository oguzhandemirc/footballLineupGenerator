/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        ink: {
          950: '#070708',
          900: '#0E0E10',
          850: '#131316',
          800: '#18181B',
          700: '#222226',
          600: '#2E2E33',
          500: '#45454C',
          400: '#6B6B73',
          300: '#9A9AA2',
          200: '#C9C9CC',
          100: '#EDEDEA',
        },
        lime: {
          300: '#E2FF7A',
          400: '#D2FF3C',
          500: '#BDF01E',
          600: '#93BD0F',
          900: '#2B3606',
        },
        paper: '#F4F4F0',
        live: '#FF4141',
      },
      fontFamily: {
        display: ['"Barlow Condensed"', 'system-ui', 'sans-serif'],
        sans: ['Barlow', 'system-ui', 'sans-serif'],
      },
      borderRadius: {
        '4xl': '2rem',
      },
      keyframes: {
        'live-pulse': {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.35' },
        },
        'sweep': {
          '0%': { transform: 'translateX(-120%)' },
          '100%': { transform: 'translateX(120%)' },
        },
      },
      animation: {
        'live-pulse': 'live-pulse 1.4s ease-in-out infinite',
        sweep: 'sweep 1.6s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
