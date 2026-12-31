import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

const page = (path: string) => resolve(import.meta.dirname, path);

export default defineConfig({
  plugins: [react()],
  worker: { format: 'es' },
  build: {
    target: 'es2023',
    assetsInlineLimit: 0,
    rolldownOptions: {
      input: ['index.html', '404.html', 'demos/index.html', 'demos/fetchwise/index.html', 'demos/fetchwise/report/index.html',
        'demos/velocache/index.html', 'demos/backedby/index.html'].map(page),
    },
  },
  test: { include: ['test/**/*.test.ts'] },
});
