/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        ember: {
          primary: '#0B5226',
          'primary-hover': '#083F1D',
          secondary: '#146B34',
          accent: '#C9972C',
          peach: '#DCE8DF',
          cream: '#EEF3EA',
          bg: '#FAF8F0',
          card: '#FFFFFF',
          text: '#13261A',
          muted: '#5A6D60',
          border: '#DCE3DA',
          success: '#1E7A44',
          warning: '#C9972C',
          error: '#B9433D',
        },
      },
      fontFamily: {
        sans: ['Manrope', 'Noto Sans Tamil', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
