import {
  type UiIconOverrides,
  hasMaterialGlyph,
} from '@creativo/ui/foundations';
import { CATALOG_ENTRIES } from './navigation';
import { PAGE_GLYPHS } from './page-glyphs';
import { PAGE_GLYPH_PATHS } from './page-glyphs.generated';
import { pageIconOverrides } from './page-icons';

describe('the page marks', () => {
  let overrides: UiIconOverrides;

  beforeEach(() => {
    overrides = pageIconOverrides();
  });

  it('gives every page mark the catalogue uses its own artwork', () => {
    const marks = CATALOG_ENTRIES.flatMap((entry) =>
      entry.icon === undefined ? [] : [entry.icon],
    );
    expect(marks.length).toBeGreaterThan(40);
    expect(marks.filter((mark) => overrides[mark] === undefined)).toEqual([]);
  });

  it('draws a glyph the design system carries from its table, the rest from the showcase', () => {
    for (const glyph of Object.values(PAGE_GLYPHS)) {
      expect(
        hasMaterialGlyph(glyph) || PAGE_GLYPH_PATHS[glyph] !== undefined,
        glyph,
      ).toBe(true);
    }
  });

  it('carries no artwork the design system already has, and none nobody names', () => {
    const named = new Set<string>(Object.values(PAGE_GLYPHS));
    for (const glyph of Object.keys(PAGE_GLYPH_PATHS)) {
      expect(named.has(glyph), glyph).toBe(true);
      expect(hasMaterialGlyph(glyph), glyph).toBe(false);
    }
  });
});
