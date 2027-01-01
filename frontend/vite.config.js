import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

const backend = 'http://127.0.0.1:8000';

export default defineConfig({
  base: "/app/",
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: {
      '/auth': { target: backend, changeOrigin: true },
      '/curriculum': { target: backend, changeOrigin: true },
      '/ai-tutor': { target: backend, changeOrigin: true },
      '/family': { target: backend, changeOrigin: true },
      '/reading': { target: backend, changeOrigin: true },
      '/reading-progress': { target: backend, changeOrigin: true },
      '/bookmarks': { target: backend, changeOrigin: true },
      '/storage': { target: backend, changeOrigin: true },
      '/profiles': { target: backend, changeOrigin: true },
      '/tasks': { target: backend, changeOrigin: true },
      '/users': { target: backend, changeOrigin: true },
      '/admin': { target: backend, changeOrigin: true },
      '/parent': { target: backend, changeOrigin: true },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.js'],
    globals: true,
    css: true,
  },
});
