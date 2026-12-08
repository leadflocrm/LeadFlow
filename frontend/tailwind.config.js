/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
      },
      colors: {
        main: '#0B0F1A',
        secondary: '#111827',
        card: 'rgba(17,24,39,0.85)',
        primary: '#6366F1',
        success: '#22C55E',
        'purple-glow': '#8B5CF6',
      },
      borderColor: {
        subtle: 'rgba(255,255,255,0.06)',
      },
      textColor: {
        primary: '#FFFFFF',
        secondary: 'rgba(255,255,255,0.6)',
        muted: 'rgba(255,255,255,0.4)',
      },
      scale: {
        '97': '0.97',
      }
    },
  },
  plugins: [],
}
