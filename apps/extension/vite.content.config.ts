import path from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  // The first build already copied it and set the dashboard's address in the manifest.
  publicDir: false,
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: false,
    lib: {
      entry: path.resolve(__dirname, 'src/content/index.ts'),
      name: 'ContextBridgeContent',
      formats: ['iife'],
      fileName: () => 'content/index.js',
    },
    rollupOptions: {
      output: {
        extend: true,
      },
    },
  },
});
