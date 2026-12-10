import playwright from 'eslint-plugin-playwright';
import nx from '@nx/eslint-plugin';
import baseConfig from '#eslint-config';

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
