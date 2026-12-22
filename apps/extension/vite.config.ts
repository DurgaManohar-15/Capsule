import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/** Lets the extension run on the dashboard's address, and on no other site of that host. */
function dashboardInManifest(dashboardUrl: string): Plugin {
  return {
    name: 'dashboard-in-manifest',
    closeBundle() {
      const file = path.resolve(__dirname, 'dist/manifest.json');
      const { origin } = new URL(dashboardUrl);
      writeFileSync(file, readFileSync(file, 'utf8').replace('http://localhost:5173', origin));
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    dashboardInManifest(
      loadEnv(mode, __dirname, 'VITE_').VITE_DASHBOARD_URL || 'http://localhost:5173',
    ),
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        popup: path.resolve(__dirname, 'popup.html'),
        'background/service-worker': path.resolve(
          __dirname,
          'src/background/service-worker.ts',
        ),
      },
      output: {
        entryFileNames: '[name].js',
        chunkFileNames: 'chunks/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]',
      },
    },
  },
}));
