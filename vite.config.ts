import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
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
