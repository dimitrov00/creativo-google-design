import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';

/**
 * The three template guards of the features and the web app —
 * `creativo/ds-controls-only`, `creativo/contextual-defaults` and
 * `creativo/feature-sheets-only`, all at error — scope themselves with
 * repo-root globs (`libs/features/**\/*.html`, `apps/web/**\/*.html`).
 * Under directory lookup (an IDE, or `eslint` run inside a project) ESLint
 * resolves those against the project directory and they match nothing, so
 * the root config pins the workspace root as each block's absolute
 * `basePath` (the note above its import cages). This spec lints one feature
 * template that breaks all three, from either base path, and a showcase
 * template that breaks all three and is out of their scope.
 */

const WORKSPACE = fileURLToPath(new URL('../../', import.meta.url));

const at = (project) => ({
  dir: fileURLToPath(new URL(`../../${project}/`, import.meta.url)),
  config: fileURLToPath(
    new URL(`../../${project}/eslint.config.mjs`, import.meta.url),
  ),
});

/** A native select, a size the floating bar already gives, a button
 *  standing as a list group's row, and a `<style>` that reaches a button
 *  where stylelint never reads it. */
const CANARY = [
  '<select><option>Един</option></select>',
  '<ui-toolbar uiPlacement="bottom"><button uiButton uiPrimaryAction uiControlSize="large">Напред</button></ui-toolbar>',
  '<ui-list-group><button uiButton>Добави</button></ui-list-group>',
  '<style>.canary .ui-button { color: red; }</style>',
].join('\n');

/** A component whose inline template holds a `<style>` and, inside an
 *  `<svg>`, a `:svg:style` — a document-wide sheet with no encapsulation. */
const INLINE_CANARY = [
  "import { ChangeDetectionStrategy, Component } from '@angular/core';",
  '@Component({',
  "  selector: 'lib-canary',",
  '  changeDetection: ChangeDetectionStrategy.OnPush,',
  '  template: `<p class="canary">Канарче</p><style>.canary .ui-button { color: red; }</style><svg viewBox="0 0 1 1"><style>.ui-button &#123; color: red &#125;</style></svg>`,',
  '})',
  'export class Canary {}',
].join('\n');

async function guardMessages(project, file, cwd, code = CANARY) {
  const { dir, config } = at(project);
  const eslint = new ESLint({ cwd: cwd ?? dir, overrideConfigFile: config });
  const [result] = await eslint.lintText(code, { filePath: `${dir}${file}` });
  const of = (ruleId) =>
    (result?.messages ?? []).filter((message) => message.ruleId === ruleId)
      .length;
  return {
    controls: of('creativo/ds-controls-only'),
    contextual: of('creativo/contextual-defaults'),
    sheets: of('creativo/feature-sheets-only'),
    severity: Math.max(
      0,
      ...(result?.messages ?? [])
        .filter((message) => message.ruleId?.startsWith('creativo/'))
        .map((message) => message.severity),
    ),
  };
}

describe('feature templates: the template guards from either base path', () => {
  const bases = [
    ['the project directory', null],
    ['the workspace root', WORKSPACE],
  ];

  it.each(
    ['libs/features/customer-booking', 'apps/web'].flatMap((project) =>
      bases.map(([label, cwd]) => [project, label, cwd]),
    ),
  )(
    'reports the select, the size, the row and the style in %s, linted from %s',
    async (project, _label, cwd) => {
      expect(await guardMessages(project, 'src/__canary__.html', cwd)).toEqual({
        controls: 1,
        contextual: 2,
        sheets: 1,
        severity: 2,
      });
    },
    60_000,
  );

  it.each(bases)(
    "reads an inline template's <style>, inside an <svg> too, linted from %s",
    async (_label, cwd) => {
      expect(
        await guardMessages(
          'libs/features/customer-booking',
          'src/__canary__.ts',
          cwd,
          INLINE_CANARY,
        ),
      ).toMatchObject({ sheets: 2, severity: 2 });
    },
    60_000,
  );

  it.each(bases)(
    'leaves the showcase alone, linted from %s',
    async (_label, cwd) => {
      expect(
        await guardMessages('apps/showcase', 'src/__canary__.html', cwd),
      ).toEqual({ controls: 0, contextual: 0, sheets: 0, severity: 0 });
    },
    60_000,
  );
});
