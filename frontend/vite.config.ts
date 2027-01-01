import fs from 'fs';
import path from 'path';
import { defineConfig, Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/** The fonts, character maps and image decoders PDF.js fetches by address, served at /pdfjs/. */
const pdfjsFiles = (): Plugin => {
  const from = path.resolve(__dirname, 'node_modules/pdfjs-dist');
  const files = ['cmaps', 'standard_fonts', 'wasm', 'iccs'].flatMap(dir => fs.readdirSync(path.join(from, dir)).map(name => `${dir}/${name}`));
  return {
    name: 'pdfjs-files',
    configureServer(server) {
      server.middlewares.use('/pdfjs/', (req, res, next) => {
        const file = (req.url ?? '').split('?')[0].replace(/^\//, '');
        if (!files.includes(file)) return next();
        if (file.endsWith('.wasm')) res.setHeader('Content-Type', 'application/wasm');
        if (file.endsWith('.js')) res.setHeader('Content-Type', 'text/javascript');
        fs.createReadStream(path.join(from, file)).pipe(res);
      });
    },
    generateBundle() {
      for (const file of files) this.emitFile({ type: 'asset', fileName: `pdfjs/${file}`, source: fs.readFileSync(path.join(from, file)) });
    },
  };
};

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
  plugins: [react(), pdfjsFiles()],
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
