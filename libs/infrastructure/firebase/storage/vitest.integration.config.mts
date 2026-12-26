/// <reference types='vitest' />
import { defineConfig } from 'vite';
import angular from '@analogjs/vite-plugin-angular';

/**
 * Emulator-backed integration suite. Adapters are constructed via
 * `TestBed.inject(...)` (they resolve their Firebase SDK handle through
 * `inject(FIREBASE_FIRESTORE)`, same as production DI), so this needs the
 * same Angular TestBed bootstrap as the plain `test` target — jsdom +
 * `src/test-setup.ts`. What makes this suite "integration" is the Firestore
 * and Storage emulators on the other end, not the test runtime itself.
 * Requires the Storage and Firestore emulators running (`firebase emulators:exec`, see
 * the root `test:emulator` script) — run via the `test-integration` Nx
 * target, never the plain `test` target, so `nx run-many -t test` stays
 * emulator-free.
 */
export default defineConfig(() => ({
  resolve: {
    tsconfigPaths: true,
  },
  root: import.meta.dirname,
  cacheDir:
    '../../../../node_modules/.vite/libs/infrastructure/firebase/storage-integration',
  plugins: [angular({ tsconfig: 'tsconfig.spec.json' })],
  test: {
    name: 'storage-integration',
    watch: false,
    globals: true,
    environment: 'jsdom',
    include: ['src/**/*.integration.spec.ts'],
    setupFiles: ['src/test-setup.ts'],
    testTimeout: 20_000,
    hookTimeout: 20_000,
    reporters: ['default'],
    coverage: {
      reportsDirectory:
        '../../../../coverage/libs/infrastructure/firebase/storage-integration',
      provider: 'v8' as const,
    },
  },
}));
