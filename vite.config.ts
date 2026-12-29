import { defineConfig } from 'vite';

export default defineConfig({
  root: '.',
  base: './',
  build: {
    outDir: 'www',
    emptyOutDir: false,
    assetsDir: 'assets',
  },
  server: {
    port: 8173,
    host: true,
  },
});
