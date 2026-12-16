import type {
  UiContext,
  UiControlSize,
  UiEnvironment,
} from '@creativo/ui/environment';

/*
 * THE TEXT FIELD'S CONTEXT TABLE (docs/designs/contextual-styling.md § 5.4):
 * the look `uiTextFieldStyle="automatic"` (the default) and an unset
 * `uiControlSize` take where the field stands. Total over `UiContext`, so a
 * context the environment gains does not compile until the field has
 * decided. A field in a form or a list row is plain: the row draws the
 * segment, as a field in a grouped `Form`'s row.
 *
 * This file imports types only, so the census and the
 * `creativo/contextual-defaults` lint read the table the element does.
 */

/**
 * ≙ SwiftUI `.textFieldStyle(_:)`: `automatic` asks where the field stands;
 * `roundedBorder` is the bordered field on its translucent fill, today's
 * look everywhere; `plain` draws the words alone, no frame and no fill, as
 * a field in a grouped form's row (the row draws the segment).
 */
export type UiTextFieldStyle = 'automatic' | 'roundedBorder' | 'plain';

/** A style a field draws: every `UiTextFieldStyle` but `automatic`. */
export type UiDrawnTextFieldStyle = Exclude<UiTextFieldStyle, 'automatic'>;

/** How a text field looks in one context. */
export type TextFieldLook = {
  readonly textFieldStyle: UiDrawnTextFieldStyle;
  readonly controlSize: UiControlSize;
};

declare module '@creativo/ui/environment' {
  interface UiLooks {
    textField: TextFieldLook;
  }
}

/** The bordered field, today's default. */
const BORDERED: TextFieldLook = {
  textFieldStyle: 'roundedBorder',
  controlSize: 'regular',
};

/**
 * ≙ a `TextField` in a grouped form's row: the words in the row, the label
 * or the prompt as the placeholder, the row's segment as the frame.
 */
const PLAIN: TextFieldLook = {
  textFieldStyle: 'plain',
  controlSize: 'regular',
};

/**
 * The text field's look in each context: the bordered field on its own, the
 * floating bar's large rung beside the bar's other controls, and the plain
 * field where a row already draws the segment (a form, a list row).
 */
export const TEXT_FIELD_LOOKS = {
  content: BORDERED,
  topBar: BORDERED,
  bottomBar: BORDERED,
  floatingBar: { textFieldStyle: 'roundedBorder', controlSize: 'large' },
  sectionHeader: BORDERED,
  card: BORDERED,
  list: BORDERED,
  listRow: PLAIN,
  form: PLAIN,
  notice: BORDERED,
  menu: BORDERED,
  alert: BORDERED,
  tabBar: BORDERED,
} as const satisfies Record<UiContext, TextFieldLook>;

/** What a caller wrote on one field: `automatic` and `undefined` ask. */
export type TextFieldInputs = {
  readonly textFieldStyle: UiTextFieldStyle;
  readonly controlSize: UiControlSize | undefined;
};

/**
 * The look a field takes (§ 3.4): its own input, then a size a caller set
 * on an ancestor (`[uiControlSize]`), then `look`, the theme's entry over
 * the table where the field stands.
 */
export function resolveTextFieldLook(
  inputs: TextFieldInputs,
  environment: UiEnvironment,
  look: TextFieldLook,
): TextFieldLook {
  return {
    textFieldStyle:
      inputs.textFieldStyle === 'automatic'
        ? look.textFieldStyle
        : inputs.textFieldStyle,
    controlSize:
      inputs.controlSize ?? environment.controlSize ?? look.controlSize,
  };
}
