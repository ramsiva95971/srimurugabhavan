/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        ember: {
          primary: '#A64F3C',
          'primary-hover': '#8E4032',
          secondary: '#8E4032',
          accent: '#D49A53',
          peach: '#E9E0D7',
          cream: '#F3ECE2',
          bg: '#FAF7F2',
          card: '#FFFFFF',
          text: '#29211E',
          muted: '#756B66',
          border: '#E9E0D7',
          success: '#3F7658',
          warning: '#C58A36',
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
