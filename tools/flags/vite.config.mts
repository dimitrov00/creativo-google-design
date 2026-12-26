/// <reference types='vitest' />
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

import { readFileSync } from 'node:fs';
const root = resolve(import.meta.dirname, '../..');
const paths = JSON.parse(
  readFileSync(resolve(root, 'tsconfig.base.json'), 'utf8'),
).compilerOptions.paths as Record<string, [string]>;

export default defineConfig(() => ({
  resolve: {
    tsconfigPaths: true,
    // The .mjs fixture plans resolve the same exact entries as TypeScript.
    alias: Object.fromEntries(
      Object.entries(paths)
        .filter(([alias]) => alias.startsWith('@creativo/domains/'))
        .map(([alias, [target]]) => [alias, resolve(root, target)]),
    ),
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
