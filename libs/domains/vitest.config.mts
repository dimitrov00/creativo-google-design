import { defineConfig } from 'vitest/config';

export default defineConfig(() => ({
  resolve: {
    tsconfigPaths: true,
  },
  root: __dirname,
  cacheDir: '../../node_modules/.vite/libs/domains',
  plugins: [],
  test: {
    name: 'domains',
    watch: false,
    globals: true,
    environment: 'node',
    include: ['{src,tests}/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
    reporters: ['default'],
    coverage: {
      reportsDirectory: '../../coverage/libs/domains',
      provider: 'v8' as const,
      // Vitest 4 counts only the files a spec loads unless `include` names
      // them, so an untested companion would vanish from the percentage
      // instead of lowering it (blueprint §6 Phase 1 gate). The tier barrels
      // (Law 8), the test support and the ports carry no statements worth
      // counting. The entity files stay IN: the type-only ones compile to no
      // statements (so they count for nothing either way), while the id companions
      // (`XId.of`, the `FIXED` ids, `BackfillJobKind`, `Profile`) are runtime
      // code an untested edit must lower the figure for.
      include: ['src/**/*.ts'],
      exclude: [
        'src/*/*/index.ts',
        'src/*/*/*.api.ts',
        'src/*/testing/**',
        'src/*/ports/**',
        '**/*.spec.ts',
        '**/*.type-spec.ts',
      ],
      // Glob keys resolve against `root` (this project); the global
      // `statements` still counts every file, globbed ones included.
      thresholds: {
        statements: 90,
        'src/*/components/**': { statements: 90 },
        'src/*/systems/**': { statements: 95 },
      },
    },
  },
}));
