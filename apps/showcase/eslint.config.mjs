import playwright from 'eslint-plugin-playwright';
import nx from '@nx/eslint-plugin';
import baseConfig, { LAYER_IMPORT_RESTRICTIONS } from '#eslint-config';

export default [
  {
    ...playwright.configs['flat/recommended'],
    files: ['**/e2e/**/*.{ts,js}'],
  },
  ...nx.configs['flat/angular'],
  ...nx.configs['flat/angular-template'],
  ...baseConfig,
  {
    files: ['**/*.ts'],
    rules: {
      '@angular-eslint/directive-selector': [
        'error',
        {
          type: 'attribute',
          // `sc` is the showcase scaffold's namespace for a directive too
          // (scCaption), as it is for its components below.
          prefix: ['cr', 'sc'],
          style: 'camelCase',
        },
      ],
      '@angular-eslint/component-selector': [
        'error',
        {
          type: 'element',
          // `sc-` is the showcase's own spec-scaffold namespace (sc-page,
          // sc-demo, sc-gap-viz) — visually distinct from both app (`cr-`)
          // and design-system (`ui-`) components.
          prefix: ['cr', 'sc'],
          style: 'kebab-case',
        },
      ],
    },
  },
  {
    // The «Screens» chapter runs the app over an in-memory shop: its port
    // bindings are the `@creativo/domains/<owner>/testing` doubles the specs use. The showcase
    // is never deployed (firebase.json hosts the web app alone), so test
    // support may reach its pages here and nowhere else (decision
    // 2026-12-15-screens-in-the-showcase). A rule's options are replaced,
    // never merged, so this restates the layer half without the testing one.
    // `**/` first: lint runs with this file's folder or the workspace as the
    // base path, and a glob from `src/` matches under one of them only.
    files: ['**/src/app/screens/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', LAYER_IMPORT_RESTRICTIONS],
    },
  },
  {
    files: ['**/*.html'],
    // Override or add rules here
    rules: {},
  },
  {
    files: ['**/*.ts', '**/*.js'],
    // Override or add rules here
    rules: {},
  },
];
