/// <reference types='vitest' />
import { defineConfig } from 'vite';
import angular from '@analogjs/vite-plugin-angular';

export default defineConfig(() => ({
  resolve: {
    tsconfigPaths: true,
  },
  root: import.meta.dirname,
  cacheDir:
    '../../../../node_modules/.vite/libs/infrastructure/firebase/firestore',
  plugins: [angular({ tsconfig: 'tsconfig.spec.json' })],
  test: {
    name: 'firestore',
    watch: false,
    globals: true,
    environment: 'jsdom',
    include: ['{src,tests}/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
    // Emulator-backed suites (`*.integration.spec.ts`) run under the
    // separate `test-integration` target (`vitest.integration.config.mts`)
    // so the plain `test` target never needs the Firestore emulator up.
    exclude: ['**/*.integration.spec.ts', '**/node_modules/**'],
    setupFiles: ['src/test-setup.ts'],
    reporters: ['default'],
    coverage: {
      reportsDirectory:
        '../../../../coverage/libs/infrastructure/firebase/firestore',
      provider: 'v8' as const,
    },
  },
}));
