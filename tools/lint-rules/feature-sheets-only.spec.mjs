import { join } from 'node:path';
import { RuleTester } from 'eslint';
import templateParser from '@angular-eslint/template-parser';
import tsParser from '@typescript-eslint/parser';
import { featureSheetsOnly } from './feature-sheets-only.mjs';
import { ROOT } from './stylesheet-paths.mjs';

/**
 * `creativo/feature-sheets-only`: a feature or web component's styles live
 * in a sheet `creativo/feature-sheet-scope` reads. The component files sit
 * at real paths inside the workspace, since a `styleUrl` is resolved from
 * the file that names it.
 */

const FEATURE = join(
  ROOT,
  'libs/features/client/booking/src/lib/bag-sheet/bag-sheet.ts',
);
const WEB = join(ROOT, 'apps/web/src/app/app.ts');
const component = (metadata) =>
  `@Component({ selector: 'lib-bag', template: '', ${metadata} }) export class Bag {}`;

new RuleTester({ languageOptions: { parser: tsParser } }).run(
  'creativo/feature-sheets-only (components)',
  featureSheetsOnly,
  {
    valid: [
      // The component's own sheet, beside it or shared within the scope.
      { code: component("styleUrl: './bag-sheet.css'"), filename: FEATURE },
      {
        code: component("styleUrls: ['../fact-line.css', './bag-sheet.css']"),
        filename: FEATURE,
      },
      { code: component('styleUrl: `./bag-sheet.css`'), filename: FEATURE },
      {
        code: component("styleUrl: '../../../../shared/shell/src/x.css'"),
        filename: FEATURE,
      },
      { code: component("styleUrl: './app.css'"), filename: WEB },
      // No styles at all, and decorators that are not a component's.
      { code: component("host: { class: 'bag' }"), filename: FEATURE },
      {
        code: "@Directive({ selector: '[libX]', styles: 'x' } as never) export class X {}",
        filename: FEATURE,
      },
      // Another `styles` key, not the component's metadata.
      {
        code: "const theme = { styles: ['.x{}'] }; @Component({ selector: 'lib-y', template: '', styleUrl: './y.css' }) export class Y {}",
        filename: FEATURE,
      },
    ],
    invalid: [
      // Inline styles, whatever their spelling.
      {
        code: component("styles: [':host { display: block; }']"),
        filename: FEATURE,
        errors: [{ messageId: 'inlineStyles' }],
      },
      {
        code: component('styles: `.ui-async-image__image { scale: 1.04; }`'),
        filename: FEATURE,
        errors: [{ messageId: 'inlineStyles' }],
      },
      {
        code: `const SHEET = '.x{}'; ${component("'styles': [SHEET]")}`,
        filename: WEB,
        errors: [{ messageId: 'inlineStyles' }],
      },
      {
        code: `@core.Component({ selector: 'lib-z', template: '', styles: [''] }) export class Z {}`,
        filename: FEATURE,
        errors: [{ messageId: 'inlineStyles' }],
      },
      // A sheet the stylelint rule never reads: inline content, another
      // scope's sheet, a package's, a computed path.
      {
        code: component("styleUrl: 'data:text/css,.ui-button{color:red}'"),
        filename: FEATURE,
        errors: [
          {
            messageId: 'sheetOutsideScope',
            data: { url: 'data:text/css,.ui-button{color:red}' },
          },
        ],
      },
      {
        code: component(
          "styleUrls: ['./bag-sheet.css', '../../../../../../ui/patterns/src/lib/list-row/list-row.css']",
        ),
        filename: FEATURE,
        errors: [{ messageId: 'sheetOutsideScope' }],
      },
      {
        code: component("styleUrl: '../../../showcase/src/app/x.css'"),
        filename: WEB,
        errors: [{ messageId: 'sheetOutsideScope' }],
      },
      {
        code: component("styleUrl: './bag-sheet.scss'"),
        filename: FEATURE,
        errors: [{ messageId: 'sheetOutsideScope' }],
      },
      {
        code: `const at = './x.css'; ${component('styleUrl: at, styleUrls: SHEETS')}`,
        filename: FEATURE,
        errors: [
          { messageId: 'computedSheet' },
          { messageId: 'computedSheet' },
        ],
      },
      {
        code: component('styleUrls: [`./${name}.css`]'),
        filename: FEATURE,
        errors: [{ messageId: 'computedSheet' }],
      },
    ],
  },
);

const TEMPLATE = join(
  ROOT,
  'libs/features/client/booking/src/lib/bag-sheet/bag-sheet.html',
);

new RuleTester({ languageOptions: { parser: templateParser } }).run(
  'creativo/feature-sheets-only (templates)',
  featureSheetsOnly,
  {
    valid: [
      { code: '<div class="bag"><ui-list-row /></div>', filename: TEMPLATE },
      // An inline style attribute styles its own element only, and other
      // links name no sheet.
      { code: '<div [style.inline-size.px]="width()"></div>' },
      { code: '<link rel="preload" href="/hero.avif" as="image" />' },
      { code: '<a href="/styles">Стилове</a><p>&lt;style&gt;</p>' },
      // A comment is no element.
      { code: '<!-- <style>.ui-button { color: red; }</style> -->' },
    ],
    invalid: [
      {
        code: '<div class="tile"></div>\n<style>\n  .tile .ui-async-image__image { scale: 1.04; }\n</style>',
        filename: TEMPLATE,
        errors: [{ messageId: 'templateStyle', line: 2, column: 1 }],
      },
      // Inside a control-flow block, an ICU case, any case.
      {
        code: '@if (open()) { <section><STYLE>.x {}</STYLE></section> }',
        errors: [{ messageId: 'templateStyle' }],
      },
      {
        code: '{count, plural, =1 {<style>.x {}</style>} other {}}',
        errors: [{ messageId: 'templateStyle' }],
      },
      {
        code: '<link rel="stylesheet" href="./reach.css" /><link rel="alternate stylesheet" href="./b.css" />',
        errors: [{ messageId: 'templateLink' }, { messageId: 'templateLink' }],
      },
    ],
  },
);
