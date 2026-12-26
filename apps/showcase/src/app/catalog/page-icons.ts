import {
  MATERIAL_VIEW_BOX,
  UiIconAsset,
  type UiIconName,
  type UiIconOverrides,
  hasMaterialGlyph,
} from '@creativo/ui/foundations';
import { PAGE_GLYPHS } from './page-glyphs';
import { PAGE_GLYPH_PATHS } from './page-glyphs.generated';

/**
 * The page marks, as the icon registry takes them. In the design system
 * every `docs.page.*` name is one neutral ring, because the product never
 * draws them and must not carry their artwork. Here each gets its own
 * glyph: by name when the design system's table already has it, as a
 * vector from the showcase's own generated table when it does not.
 *
 * A page mark with no artwork keeps the ring, and the spec beside this
 * file fails.
 */
export function pageIconOverrides(): UiIconOverrides {
  const overrides: Partial<Record<UiIconName, UiIconOverrides[UiIconName]>> =
    {};
  eachEntry(PAGE_GLYPHS, (key, glyph) => {
    if (hasMaterialGlyph(glyph)) {
      overrides[key] = glyph;
      return;
    }
    const path = PAGE_GLYPH_PATHS[glyph];
    if (path === undefined) return;
    overrides[key] = {
      iconAsset: UiIconAsset.Vector,
      viewBox: MATERIAL_VIEW_BOX,
      paths: [{ d: path }],
    };
  });
  overrides['docs.code'] = CODE_GLYPH;
  return overrides;
}

/**
 * The «code» glyph of the preview-or-code pill: two chevrons about a
 * slash, stroked round like the Material Symbols it stands beside, on
 * their viewBox. The design system's table has no such glyph and the
 * product never draws one, so it is the showcase's own artwork.
 */
const CODE_GLYPH = {
  iconAsset: UiIconAsset.Vector,
  viewBox: MATERIAL_VIEW_BOX,
  paths: [
    {
      d: 'M330-690 120-480l210 210M630-690l210 210-210 210M545-790 415-170',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 80,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
    },
  ],
} as const;

/** Visits a table's entries with their keys still typed as its keys. */
function eachEntry<T extends object>(
  table: T,
  visit: (
    key: Extract<keyof T, string>,
    value: T[Extract<keyof T, string>],
  ) => void,
): void {
  for (const key in table) visit(key, table[key]);
}
