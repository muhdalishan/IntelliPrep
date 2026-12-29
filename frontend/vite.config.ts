import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  server: {
    port: 3001,
    strictPort: true,
    host: 'localhost',
    // Without this, a file read halfway through being saved is served empty until its next change.
    watch: { awaitWriteFinish: { stabilityThreshold: 120, pollInterval: 30 } },
    // While developing, the site and the API share one address, so no CORS setup is needed.
    proxy: { '/api': { target: process.env.API_PROXY ?? 'http://127.0.0.1:8000', changeOrigin: true, ws: true } },
  },
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        // Libraries change less often than the app, so browsers keep them cached between releases.
        manualChunks: { react: ['react', 'react-dom', 'react-router-dom'] },
      },
    },
  },
  resolve: { alias: { '@': path.resolve(__dirname, '.') } },
});
