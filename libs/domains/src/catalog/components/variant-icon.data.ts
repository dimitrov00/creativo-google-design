/**
 * The mark a service variant wears where it is chosen — the ONLY source of
 * these strings, named after the field it types (`variantIcon`, Law 1).
 * Optional the way Microsoft Calendar's event icon is: a variant carries one
 * of these or `null`, no icon (owner, 2026-12-18).
 *
 * A short curated set, one mark per way a variant differs: the hair's length
 * (one mark, a ruler, for every length — owner, 2026-12-18), its type, the tool, the colour, the wash, the blow-dry, the care. Declared
 * in the order the picker lists them, after «Без икона» (`Tag.values`).
 * Which glyph draws each is the design system's (`libs/ui/foundations/icons`), never
 * stored (`docs/designs/catalogue-editor.md` «Variants»).
 */
export const VariantIcon = {
  Length: 'LENGTH',
  CurlyHair: 'CURLY_HAIR',
  Clipper: 'CLIPPER',
  Scissors: 'SCISSORS',
  Colour: 'COLOUR',
  Wash: 'WASH',
  BlowDry: 'BLOW_DRY',
  Care: 'CARE',
} as const;
export type VariantIcon = (typeof VariantIcon)[keyof typeof VariantIcon];
