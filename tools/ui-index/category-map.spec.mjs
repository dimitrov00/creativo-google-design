import { describe, it, expect } from 'vitest';
import { categoryOf, uiProject, ACTIVE, CATEGORIES } from './category-map.mjs';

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
    for (const item of ACTIVE) {
      expect(categoryOf(item.root + '/index.ts', ACTIVE)).toEqual(item);
      expect(uiProject(item.name).exampleRoot).toBe(
        'apps/showcase/src/app/examples/' + item.name,
      );
    }
    expect(() => uiProject('unknown')).toThrow('Unregistered');
  });
});
