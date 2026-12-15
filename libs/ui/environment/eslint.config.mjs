import nx from '@nx/eslint-plugin';
import baseConfig, {
  LAYER_IMPORT_RESTRICTIONS,
  TESTING_ENTRY_POINT_RESTRICTION,
} from '#eslint-config';

/**
 * The environment is the leaf every `libs/ui` element reads, so it imports
 * no library of this workspace (docs/architecture/module-boundaries.md,
 * "dependency budgets"): a value it needed from `@creativo/ui/*` would
 * make that library and every element a cycle. A rule's options replace,
 * never merge, so the root config's layer and testing halves are restated.
 */
const LEAF_RESTRICTION = {
  group: ['@creativo/*', '@creativo/**', '@core/*', '@core/**'],
  message:
    '@creativo/ui/environment is a leaf: it imports no library of this workspace — every libs/ui element imports it, so anything it needs from them would be a cycle. Keep the vocabulary here, or move the code to the element.',
};

export default [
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
          prefix: 'ui',
          style: 'camelCase',
        },
      ],
      '@angular-eslint/component-selector': [
        'error',
        [
          {
            type: 'element',
            prefix: 'ui',
            style: 'kebab-case',
          },
          {
            type: 'attribute',
            prefix: 'ui',
            style: 'camelCase',
          },
        ],
      ],
    },
  },
  {
    files: ['**/*.html'],
    // Override or add rules here
    rules: {},
  },
  {
    files: ['**/*.ts'],
    ignores: ['**/*.spec.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: LAYER_IMPORT_RESTRICTIONS.paths,
          patterns: [
            ...LAYER_IMPORT_RESTRICTIONS.patterns,
            TESTING_ENTRY_POINT_RESTRICTION,
            LEAF_RESTRICTION,
          ],
        },
      ],
    },
  },
];
