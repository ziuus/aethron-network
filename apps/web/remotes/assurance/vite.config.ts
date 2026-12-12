import { defineConfig } from 'vite';

export default defineConfig({
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  resolve: {
    alias: { 'react-native': 'react-native-web' },
    dedupe: ['react', 'react-dom', 'react-native-web'],
  },
  server: { port: 5175, cors: true },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    lib: { entry: 'src/mount.tsx', formats: ['es'], fileName: () => 'remote.js' },
    rollupOptions: { output: { inlineDynamicImports: true } },
    minify: 'esbuild',
  },
});
