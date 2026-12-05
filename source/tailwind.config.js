export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: { extend: {
    fontFamily: { sans: ['"Sarabun"', '"IBM Plex Sans Thai"', 'Inter', 'system-ui', 'sans-serif'] },
    colors: { ink: { 900:'#0f1f1c', 800:'#16302b', 700:'#1f3f38' }, brand: { 50:'#ecfdf7', 100:'#d1fae9', 500:'#14a37f', 600:'#0e8a6b', 700:'#0b6e56' } }
  } },
  plugins: [],
}
