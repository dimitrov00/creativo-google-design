/// <reference types='vitest' />
import { defineConfig } from 'vite';
import { nxReadySignal } from '@nx/vite/plugins/nx-ready-signal.plugin';

export default defineConfig(() => ({
  resolve: {
    tsconfigPaths: true,
  },
  root: import.meta.dirname,
  cacheDir: '../../node_modules/.vite/apps/functions',
  plugins: [nxReadySignal()],
  test: {
    name: 'functions',
    watch: false,
    globals: true,
    environment: 'node',
    include: ['{src,tests}/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts}'],
    // Emulator-backed suites run under the separate `test-integration`
    // target (`vitest.integration.config.mts`) so `nx run-many -t test`
    // stays emulator-free.
    exclude: ['**/*.integration.spec.ts', '**/node_modules/**'],
    reporters: ['default'],
    coverage: {
      reportsDirectory: '../../coverage/apps/functions',
      provider: 'v8' as const,
    },
  },
}));
