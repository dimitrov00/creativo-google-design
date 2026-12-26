import { VariantIcon } from '@creativo/domains/catalog/components';
import { Tag } from '@creativo/domains/foundation/primitives';
import { VARIANT_ICON_GLYPHS } from '@creativo/features/catalog-browser';
import type { UiChoiceTile } from '@creativo/ui/selection-and-input';
import type { VariantIconTileVm } from './variant-icon.vm';

/** The «Без икона» tile's id: the grid's answer for `null`. */
export const NO_VARIANT_ICON = 'NONE';

/** A word of the catalogue editor, by its key. */
export type VariantIconWord = (key: string) => string;

/**
 * The variant page's grid of icons, worded (Law 10): «Без икона» first, a
 * tile across the row (a different kind of thing from an icon), then every
 * icon of the curated set in the order the dictionary declares it — the
 * glyph clients will see (`VARIANT_ICON_GLYPHS`), its word its name. The ids
 * are the tags themselves; «Без икона»'s is {@link NO_VARIANT_ICON}.
 */
export function variantIconTiles(
  word: VariantIconWord,
): readonly UiChoiceTile[] {
  return [
    {
      id: NO_VARIANT_ICON,
      label: word('admin.services.variant.iconNone'),
      size: 'wide',
      testId: 'services-variant-icon-none',
    },
    ...Tag.values(VariantIcon).map((icon): UiChoiceTile => ({
      id: icon,
      label: iconWord(icon, word),
      icon: VARIANT_ICON_GLYPHS[icon],
      testId: `services-variant-icon-${icon}`,
    })),
  ];
}

/**
 * The tile beside the variant's name: its icon's glyph, or the plus that
 * asks for one while it has none, named for what it is and what is chosen.
 */
export function variantIconTile(
  icon: VariantIcon | null,
  word: VariantIconWord,
): VariantIconTileVm {
  const chosen =
    icon === null
      ? word('admin.services.variant.iconNone')
      : iconWord(icon, word);
  return {
    glyph: icon === null ? 'action.add' : VARIANT_ICON_GLYPHS[icon],
    name: `${word('admin.services.variant.icon')}: ${chosen}`,
  };
}

/** The grid's answer as the variant's icon: a tag of the set, else none. */
export function pickedVariantIcon(id: string): VariantIcon | null {
  return Tag.has(VariantIcon, id) ? id : null;
}

function iconWord(icon: VariantIcon, word: VariantIconWord): string {
  return word(`admin.services.variant.icons.${icon}`);
}
