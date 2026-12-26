// UI project roots need not sit at the same depth. A source, its reference
// page and its examples share one category even when their directories differ.
function category(
  name,
  label,
  folder,
  { publicName = name, elements = true, extra = [] } = {},
) {
  const root = 'libs/ui/' + folder;
  return {
    name,
    label,
    root,
    elements,
    exampleRoot: 'apps/showcase/src/app/examples/' + name,
    entries: [
      { file: 'index.ts', alias: '@creativo/ui/' + publicName },
      ...extra,
    ],
  };
}
export const CATEGORIES = [
  category('foundations', 'Foundations', 'foundations', {
    extra: [
      {
        file: 'testing/index.ts',
        alias: '@creativo/ui/foundations/testing',
        testing: true,
      },
    ],
  }),
  category('inputs', 'Inputs', 'inputs'),
  category('patterns', 'Patterns', 'patterns'),
  category('content', 'Content', 'components/content'),
  category(
    'layout-and-organization',
    'Layout and organization',
    'components/layout-and-organization',
  ),
  category(
    'menus-and-actions',
    'Menus and actions',
    'components/menus-and-actions',
  ),
  category(
    'navigation-and-search',
    'Navigation and search',
    'components/navigation-and-search',
  ),
  category('presentation', 'Presentation', 'components/presentation'),
  category(
    'selection-and-input',
    'Selection and input',
    'components/selection-and-input',
    {
      extra: [
        {
          file: 'text-editors/index.ts',
          alias: '@creativo/ui/selection-and-input/text-editor',
        },
      ],
    },
  ),
  category('status', 'Status', 'components/status'),
  category('loyalty', 'Loyalty', 'extensions/loyalty'),
  category('formatting', 'Formatting', 'support/formatting', {
    publicName: 'foundations/formatting',
    elements: false,
  }),
  category('tokens', 'Tokens', 'support/tokens', {
    publicName: 'foundations/tokens',
    elements: false,
  }),
  category('docs', 'Documentation', 'support/docs', { elements: false }),
];

// The live generators change over together when the UI projects move.
export const ACTIVE = [
  'button',
  'controls',
  'layout',
  'patterns',
  'modifiers',
  'charts',
  'icons',
  'tokens',
].map((name) =>
  category(name, name, name + (name === 'tokens' ? '' : '/src'), {
    elements: name !== 'tokens',
    extra:
      name === 'controls'
        ? [
            {
              file: 'text-editor.ts',
              alias: '@creativo/ui/controls/text-editor',
            },
          ]
        : [],
  }),
);

export function categoryOf(file, registry = CATEGORIES) {
  const path = file.replaceAll('\\', '/');
  return registry.find((item) => path.startsWith(item.root + '/'));
}
export function uiProject(name, registry = ACTIVE) {
  const item = registry.find((item) => item.name === name);
  if (!item) throw new Error('Unregistered UI category ' + name);
  return item;
}
