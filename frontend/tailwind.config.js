/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        display: ['Space Grotesk', 'sans-serif'],
        body: ['Manrope', 'sans-serif'],
      },
      colors: {
        circuit: {
          ink: '#10212f',
          wire: '#0a8f6a',
          alert: '#bf2a2a',
          soft: '#f3f7fb',
          brass: '#d8a62a',
        },
      },
    },
  },
  plugins: [],
};
