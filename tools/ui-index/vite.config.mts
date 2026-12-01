/// <reference types='vitest' />
import { defineConfig } from 'vite';

export default defineConfig(() => ({
  root: import.meta.dirname,
  cacheDir: '../../node_modules/.vite/tools/ui-index',
  test: {
    name: 'ui-index-tools',
    watch: false,
    globals: true,
    environment: 'node',
    include: ['**/*.spec.mjs'],
    exclude: ['**/node_modules/**'],
    reporters: ['default'],
    // Each generator's «up to date» test writes its whole output again and
    // compares it with the committed file: the demo sources put 362 demos
    // through Prettier. That takes 0.7 s alone and took 5.6 s on a CI runner
    // building the web app beside it (2026-12-01), past the 5 s default.
    testTimeout: 30_000,
  },
}));
