import { RuleTester } from 'eslint';
import tsParser from '@typescript-eslint/parser';
import { docsDataOnly } from './docs-data-only.mjs';

const tester = new RuleTester({
  languageOptions: { parser: tsParser },
});

const DOCS =
  '/repo/libs/ui/components/menus-and-actions/buttons/button.docs.ts';
const FAMILY = '/repo/libs/ui/components/content/charts/charts.docs.ts';

const RECORD = [
  "import type { ElementPageDocs } from '@creativo/ui/docs';",
  '',
  'export const DOCS: ElementPageDocs = {',
  "  path: '/controls/button',",
  "  title: 'Button',",
  "  elements: ['uiButton'],",
  '  practices: [',
  "    { rule: 'Lead with the verb.', reason: 'A button says what a press does.' },",
  '  ],',
  "  examples: [{ id: 'usage', title: 'Usage', about: 'The plain press, with a glyph.' }],",
  '};',
].join('\n');

tester.run('creativo/docs-data-only', docsDataOnly, {
  valid: [
    // The template: a type import and the typed record.
    { code: RECORD, filename: DOCS },
    // A family page sits at the library's `src/lib`.
    { code: RECORD, filename: FAMILY },
    // An inline `type` specifier is a type import too.
    {
      code: RECORD.replace(
        'import type { ElementPageDocs }',
        'import { type ElementPageDocs }',
      ),
      filename: DOCS,
    },
    // `satisfies` types the record as well as an annotation does.
    {
      code: [
        "import type { ElementPageDocs } from '@creativo/ui/docs';",
        "export const DOCS = { path: '/controls/button' } satisfies ElementPageDocs;",
      ].join('\n'),
      filename: DOCS,
    },
    // A plain template literal is a string; negative numbers are numbers.
    {
      code: [
        "import type { ElementPageDocs } from '@creativo/ui/docs';",
        'export const DOCS: ElementPageDocs = { title: `Button`, anatomy: { zoom: -1 } };',
      ].join('\n'),
      filename: DOCS,
    },
    // Any other file is out of scope: the element itself runs code.
    {
      code: "import { Component } from '@angular/core';\nexport class UiButton { press() { return Date.now(); } }",
      filename: '/repo/libs/ui/components/menus-and-actions/buttons/button.ts',
    },
    // A spec of the docs tooling is not a docs file.
    {
      code: 'const x = load();',
      filename: '/repo/tools/ui-index/build-element-docs.spec.mjs',
    },
  ],
  invalid: [
    // A value import: the generator could not load it, and the library
    // would import the showcase's words.
    {
      code: RECORD.replace(
        'import type { ElementPageDocs }',
        'import { ElementPageDocs }',
      ),
      filename: DOCS,
      errors: [
        { messageId: 'typeImportOnly', data: { from: '@creativo/ui/docs' } },
      ],
    },
    {
      code: `import { UiButton } from './button';\n${RECORD}`,
      filename: DOCS,
      errors: [{ messageId: 'typeImportOnly', data: { from: './button' } }],
    },
    // A side-effect import is a value import.
    {
      code: `import './button.css';\n${RECORD}`,
      filename: DOCS,
      errors: [{ messageId: 'typeImportOnly' }],
    },
    // Nothing beside the record: no helper constant, no second export.
    {
      code: `const SHARED = 'Lead with the verb.';\n${RECORD}`,
      filename: DOCS,
      errors: [{ messageId: 'onlyTheRecord' }],
    },
    {
      code: `${RECORD}\nexport const EXTRA = 1;`,
      filename: DOCS,
      errors: [{ messageId: 'onlyTheRecord' }],
    },
    {
      code: `${RECORD}\nexport default DOCS;`,
      filename: DOCS,
      errors: [{ messageId: 'onlyTheRecord' }],
    },
    // `let` is not the record.
    {
      code: RECORD.replace('export const DOCS', 'export let DOCS'),
      filename: DOCS,
      // Reported in source order: the file (no record), then the statement.
      errors: [{ messageId: 'missingRecord' }, { messageId: 'onlyTheRecord' }],
    },
    // No record at all.
    {
      code: "import type { ElementPageDocs } from '@creativo/ui/docs';",
      filename: DOCS,
      errors: [{ messageId: 'missingRecord' }],
    },
    // An untyped record is checked by nobody.
    {
      code: RECORD.replace('DOCS: ElementPageDocs', 'DOCS'),
      filename: DOCS,
      errors: [{ messageId: 'untyped' }],
    },
    {
      code: RECORD.replace('DOCS: ElementPageDocs', 'DOCS: object'),
      filename: DOCS,
      errors: [{ messageId: 'untyped' }],
    },
    // Nothing that runs.
    {
      code: RECORD.replace(
        "title: 'Button',",
        "title: ['But', 'ton'].join(''),",
      ),
      filename: DOCS,
      errors: [{ messageId: 'noCode', data: { what: 'call' } }],
    },
    {
      code: RECORD.replace("title: 'Button',", 'title: (() => 1) as never,'),
      filename: DOCS,
      errors: [{ messageId: 'noCode', data: { what: 'function' } }],
    },
    {
      code: RECORD.replace("title: 'Button',", 'title: new String("x"),'),
      filename: DOCS,
      errors: [{ messageId: 'noCode', data: { what: '`new`' } }],
    },
    {
      code: RECORD.replace(
        "elements: ['uiButton'],",
        "elements: [...['uiButton']],",
      ),
      filename: DOCS,
      errors: [{ messageId: 'noCode', data: { what: 'spread' } }],
    },
    {
      code: `${RECORD}\nexport class Helper {}`,
      filename: DOCS,
      errors: [
        { messageId: 'onlyTheRecord' },
        { messageId: 'noCode', data: { what: 'class' } },
      ],
    },
    // The home is the path beside the element, not the suffix.
    {
      code: RECORD,
      filename: '/repo/apps/showcase/src/app/pages/button.docs.ts',
      errors: [{ messageId: 'home' }],
    },
    {
      code: RECORD,
      filename: '/repo/libs/features/booking/src/lib/button.docs.ts',
      errors: [{ messageId: 'home' }],
    },
  ],
});
