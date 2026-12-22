import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  plugins: [{
    name: 'fontsource-woff2-only',
    enforce: 'pre',
    transform(css, id) {
      if (!id.includes('/@fontsource/') || !id.endsWith('.css')) return;
      return css.replace(/,\s*url\([^)]*\.woff\)\s*format\(['"]woff['"]\)/g, '');
    },
  }],
  build: {
    rollupOptions: {
      output: { manualChunks: { three: ['three'] } },
    },
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
  },
});
