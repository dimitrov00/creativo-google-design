import type { UiIconName } from '@creativo/ui/foundations';

/**
 * The variant's icon tile, beside its name (owner, 2026-12-18: «a squircle
 * square, inside of it the icon itself»): the glyph it shows — the chosen
 * icon, or the plus that asks for one — and its name, what it is and what
 * is chosen («Икона: Ножица»).
 */
export type VariantIconTileVm = {
  readonly glyph: UiIconName;
  readonly name: string;
};
