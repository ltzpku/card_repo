/** @type {import('tailwindcss').Config} */

// 蓝白主题：indigo 换成主色天蓝，slate 换成带蓝调的灰
const brand = {
  50: '#eff7ff',
  100: '#dcedfe',
  200: '#bfdffd',
  300: '#93cafb',
  400: '#5eaef6',
  500: '#3a92ee',
  600: '#2477dd',
  700: '#1d61c0',
  800: '#1e519b',
  900: '#1e457b',
  950: '#162c4f',
}
const mist = {
  50: '#f4f9fe',
  100: '#e9f2fb',
  200: '#d8e6f5',
  300: '#bad0e7',
  400: '#8ca8c6',
  500: '#6682a1',
  600: '#4c6684',
  700: '#3b506a',
  800: '#263950',
  900: '#182739',
  950: '#0e1a29',
}

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'media',
  theme: {
    extend: {
      colors: { indigo: brand, slate: mist },
      boxShadow: {
        card: '0 1px 2px rgba(30, 81, 155, 0.04), 0 8px 24px -12px rgba(36, 119, 221, 0.22)',
        float: '0 10px 30px -10px rgba(30, 81, 155, 0.35)',
      },
    },
  },
  plugins: [],
}
