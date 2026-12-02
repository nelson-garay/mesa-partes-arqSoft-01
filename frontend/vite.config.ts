import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// En desarrollo, `/api` se reenvía al backend local; en producción lo hace Caddy (Caddyfile).
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': { target: 'http://localhost:3000', changeOrigin: false },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
