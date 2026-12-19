/** @type {import('tailwindcss').Config} */
export default {
  content: ['./popup.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
      },
      colors: {
        background: '#F8FAFC',
        surface: '#FFFFFF',
        foreground: '#172033',
        muted: '#64748B',
        border: '#E2E8F0',
        primary: '#465FFF',
        success: '#16A34A',
        warning: '#D97706',
      },
    },
  },
  plugins: [],
};
