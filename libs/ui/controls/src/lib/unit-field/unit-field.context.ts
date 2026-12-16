import type {
  UiContext,
  UiControlSize,
  UiEnvironment,
} from '@creativo/ui/environment';

/*
 * THE VALUE FIELDS' CONTEXT TABLE (docs/designs/contextual-styling.md
 * § 5.4): the rung an unset `uiControlSize` takes on `ui-unit-field` and
 * `ui-time-field`, the two fields that are a row's trailing value. Their
 * capsule (`bordered`, the default, `value-field.css`) is the rung's
 * height; plain, both paint no surface and keep the small rung's box at
 * either size, so the rung is what they say to the surface their owner
 * draws round them. Total over
 * `UiContext`, so a context the environment
 * gains does not compile until the fields have decided. Every entry is
 * what the product writes or draws there today: in a row the small rung
 * (seven of the ten unit fields in rows wrote it by hand), elsewhere
 * regular.
 *
 * This file imports types only, so the census and the
 * `creativo/contextual-defaults` lint read the table the elements do.
 */

/** The rungs a value field has. */
export type UiValueFieldSize = 'small' | 'regular';

/**
 * What a value field draws round its value (`uiValueFieldStyle`, one recipe
 * for both fields: `value-field.css`). `bordered`, THE DEFAULT, is the
 * capsule a compact `DatePicker` draws round its value in a `Form` row
 * (the bordered button's neutral face), with its open wash while the field
 * is edited: the capsule is the control's own look, so a field draws it
 * unasked. No context picks it: SwiftUI draws the compact capsule wherever
 * the picker stands. `plain` is the words alone, the opt-out for an owner
 * that draws its own surface round the field.
 */
export type UiValueFieldStyle = 'plain' | 'bordered';

/** How a value field looks in one context. */
export type ValueFieldLook = {
  readonly controlSize: UiValueFieldSize;
};

declare module '@creativo/ui/environment' {
  interface UiLooks {
    valueField: ValueFieldLook;
  }
}

const REGULAR: ValueFieldLook = { controlSize: 'regular' };
/** The row's trailing value, at the row's accessory rung. */
const IN_A_ROW: ValueFieldLook = { controlSize: 'small' };

/**
 * The value fields' look in each context: the row's small rung as a list
 * row's or a form row's trailing value, regular everywhere else.
 */
export const VALUE_FIELD_LOOKS = {
  content: REGULAR,
  topBar: REGULAR,
  bottomBar: REGULAR,
  floatingBar: REGULAR,
  sectionHeader: REGULAR,
  card: REGULAR,
  list: REGULAR,
  listRow: IN_A_ROW,
  form: IN_A_ROW,
  menu: REGULAR,
  alert: REGULAR,
  tabBar: REGULAR,
} as const satisfies Record<UiContext, ValueFieldLook>;

/**
 * The rung a value field takes (§ 3.4): its own input, then a size a
 * caller set on an ancestor (`[uiControlSize]`, its `large` read as the
 * field's top rung, `regular`), then `look`, the theme's entry over the
 * table where the field stands.
 */
export function resolveValueFieldLook(
  controlSize: UiValueFieldSize | undefined,
  environment: UiEnvironment,
  look: ValueFieldLook,
): ValueFieldLook {
  return {
    controlSize:
      controlSize ??
      valueFieldSize(environment.controlSize) ??
      look.controlSize,
  };
}

/** An ancestor's size on the value field's two rungs. */
function valueFieldSize(
  size: UiControlSize | undefined,
): UiValueFieldSize | undefined {
  if (size === undefined) return undefined;
  return size === 'small' ? 'small' : 'regular';
}
