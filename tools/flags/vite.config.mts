/// <reference types='vitest' />
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

const ecsCore = resolve(import.meta.dirname, '../../libs/ecs-core/src');

export default defineConfig(() => ({
  resolve: {
    tsconfigPaths: true,
    alias: {
      '@core/primitives': resolve(ecsCore, 'primitives/index.ts'),
      '@core/errors': resolve(ecsCore, 'errors/index.ts'),
      '@core/components': resolve(ecsCore, 'components/index.ts'),
      '@core/entities': resolve(ecsCore, 'entities/index.ts'),
      '@core/ports': resolve(ecsCore, 'ports/index.ts'),
      '@core/systems': resolve(ecsCore, 'systems/index.ts'),
      '@core/pipelines': resolve(ecsCore, 'pipelines/index.ts'),
      '@core/testing': resolve(ecsCore, 'testing/index.ts'),
    },
  },
  root: import.meta.dirname,
  cacheDir: '../../node_modules/.vite/tools/flags',
  // The parity spec imports the domain's flag vocabulary by its alias.
  plugins: [],
  test: {
    name: 'flag-tools',
    watch: false,
    globals: true,
    environment: 'node',
    include: ['**/*.spec.mjs'],
    exclude: ['**/node_modules/**'],
    reporters: ['default'],
  },
}));
