import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { port: 5173, proxy: { '/api': 'http://localhost:4000' } },
  // No manualChunks: the lazy route/cinematic boundaries already split
  // framer-motion and the dashboard out of the entry chunk, and forcing
  // vendor chunks made Rolldown preload motion-vendor with the entry.
});
