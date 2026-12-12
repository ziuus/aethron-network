import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:4401',
      '/ws': { target: 'ws://localhost:4401', ws: true },
    },
  },
  build: { outDir: 'dist', emptyOutDir: true },
});
