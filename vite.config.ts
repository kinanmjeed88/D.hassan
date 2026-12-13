import { fileURLToPath, URL } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

/**
 * The renderer is shared between three shells:
 *  - browser/dev server (Electron renderer + Capacitor web view in dev)
 *  - Capacitor Android asset bundle  -> relative paths (base: './')
 *  - Electron packaged app           -> file:// protocol (base: './')
 */
export default defineConfig({
  base: './',
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
    // The app is proxied behind the sandbox preview host; allow that origin so
    // the dev server (and any WebSocket HMR connection) is reachable.
    allowedHosts: true,
    cors: true,
    strictPort: false,
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    // Keep asset names deterministic so the Electron/Capacitor bundles resolve reliably.
    assetsDir: 'assets',
    target: 'es2022',
    sourcemap: false,
  },
});
