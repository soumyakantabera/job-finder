import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({ root: 'web', base: './', plugins: [react()], // Fixed names: a page loaded while a new version goes online still finds its files.
  build: { outDir: '../dist', emptyOutDir: true, rollupOptions: { output: { entryFileNames: 'assets/app.js', chunkFileNames: 'assets/[name].js', assetFileNames: 'assets/app[extname]' } } } });
