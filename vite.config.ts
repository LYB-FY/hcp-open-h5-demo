import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { hcpBffVitePlugin } from './server/bffMiddleware.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [hcpBffVitePlugin(__dirname)],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    host: '127.0.0.1',
    port: Number(process.env.PORT || 5179),
  },
  preview: {
    host: '127.0.0.1',
    port: Number(process.env.PORT || 5179),
  },
});

