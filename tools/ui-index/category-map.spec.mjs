import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';
import { categoryOf, uiProject, CATEGORIES } from './category-map.mjs';

describe('UI categories', () => {
  it('maps fully qualified roots, including nested groups, to one public category', () => {
    for (const [file, expected] of [
      ['components/menus-and-actions/buttons/button.ts', 'menus-and-actions'],
      ['components/content/avatars/avatar/avatar.ts', 'content'],
      [
        'components/navigation-and-search/search-fields/search-field.ts',
        'navigation-and-search',
      ],
      ['extensions/loyalty/pass-card/pass-card.ts', 'loyalty'],
      ['support/formatting/wall-clock.ts', 'formatting'],
      ['foundations/icons/icon/icon.ts', 'foundations'],
    ]) {
      expect(categoryOf('libs/ui/' + file)?.name).toBe(expected);
    }
    expect(categoryOf('libs/ui/components/unknown/file.ts')).toBeUndefined();
    expect(categoryOf('libs/ui/inputs-extra/form.ts')).toBeUndefined();
  });
  it('keeps distinct project roots, entry paths and aliases', () => {
    const aliases = CATEGORIES.flatMap((c) => c.entries.map((e) => e.alias));
    const sources = CATEGORIES.flatMap((c) =>
      c.entries.map((e) => c.root + '/' + e.file),
    );
    expect(aliases).toHaveLength(16);
    expect(new Set(aliases).size).toBe(aliases.length);
    expect(new Set(sources).size).toBe(aliases.length);
    expect(new Set(CATEGORIES.map((c) => c.root)).size).toBe(14);
    expect(uiProject('selection-and-input', CATEGORIES).entries[1].alias).toBe(
      '@creativo/ui/selection-and-input/text-editor',
    );
    expect(uiProject('foundations', CATEGORIES).entries[1].testing).toBe(true);
  });
  it('resolves every active source to its own project and examples', () => {
    for (const item of CATEGORIES) {
      expect(categoryOf(item.root + '/index.ts', CATEGORIES)).toEqual(item);
      expect(uiProject(item.name).exampleRoot).toBe(
        'apps/showcase/src/app/examples/' + item.name,
      );
    }
    expect(() => uiProject('unknown')).toThrow('Unregistered');
  });
});

it('exposes every UI entry through the compiler at its registered path', () => {
  const file = (path) =>
    fileURLToPath(new URL('../../' + path, import.meta.url));
  const aliases = JSON.parse(readFileSync(file('tsconfig.base.json'), 'utf8'))
    .compilerOptions.paths;
  const ui = Object.fromEntries(
    Object.entries(aliases).filter(([alias]) =>
      alias.startsWith('@creativo/ui/'),
    ),
  );
  const expected = {};
  for (const category of CATEGORIES) {
    const metadata = JSON.parse(
      readFileSync(file(category.root + '/project.json'), 'utf8'),
    );
    expect(metadata.name).toBe('ui-' + category.name);
    expect(metadata.sourceRoot).toBe(category.root);
    for (const entry of category.entries) {
      const path = category.root + '/' + entry.file;
      expect(existsSync(file(path))).toBe(true);
      expected[entry.alias] = ['./' + path];
    }
  }
  expect(ui).toEqual(expected);
});
