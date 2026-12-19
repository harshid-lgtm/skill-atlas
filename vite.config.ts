import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Local dev, preview, E2E and axe all run at the root. GitHub Pages uses
// VITE_BASE_PATH=/skill-atlas/ because this is a project site.
const configuredBase = process.env.VITE_BASE_PATH || '/';
const base = configuredBase.endsWith('/') ? configuredBase : `${configuredBase}/`;

export default defineConfig({
  base,
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
  },
  // Main includes the metadata index (about 265 KB) plus React; guide rendering is lazy-loaded.
  build: {
    chunkSizeWarningLimit: 600,
  },
});
