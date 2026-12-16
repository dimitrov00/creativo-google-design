import {
  ChangeDetectionStrategy,
  Component,
  HostAttributeToken,
  ViewEncapsulation,
  computed,
  inject,
  input,
} from '@angular/core';
import {
  injectUiEnvironment,
  injectUiLooks,
  uiLookAt,
  type UiControlSize,
} from '@creativo/ui/environment';
import {
  TEXT_FIELD_LOOKS,
  resolveTextFieldLook,
  type UiTextFieldStyle,
} from './text-field.context';

/**
 * Native `<input>`/`<textarea>` element — free a11y semantics, zero ARIA hand-
 * rolling.
 *
 * WHERE IT STANDS (≙ `TextFieldStyle.automatic`,
 * docs/designs/contextual-styling.md § 5.4). The style and the size default
 * to `automatic`: the field takes the look the container it stands in asks
 * for (`text-field.context.ts`) — the bordered field almost everywhere, the
 * large rung in a floating bar, and the plain field in a form (`form[uiForm]`).
 * For each, the field's own input wins, then a size a caller set on an
 * ancestor (`[uiControlSize]`), then the theme's looks (`provideUiLooks`),
 * then the table. The resolved look lands on `data-text-field-style` and
 * `data-control-size`, and `data-ui-context` says where it stands. A design-
 * system control that draws its own field (the search field, the phone
 * field's search) names the style, so its anatomy never follows a form.
 *
 * ON A TEXTAREA (≙ `TextField(axis: .vertical)`) the field grows with its
 * text, a line at a time, with no drag handle. The markup's `rows` is the
 * room it keeps while it holds fewer lines (≙ `.lineLimit(n,
 * reservesSpace: true)`); without it, it opens at two rows of its tier.
 *
 * In a bar that content scrolls under, its translucent fill frosts from the
 * bar's `--ui-control-backdrop` (control-backdrop.ts, `@creativo/ui/environment`); none
 * elsewhere. A material of its own (`uiMaterial`, ≙ `.background(_:)` with
 * a material on the one view) replaces its fill and frosts it.
 *
 * @uiPurpose The text field: the look and sizes of a native input or textarea
 *   for free text.
 * @uiSwiftUI `TextField`; on a `<textarea>`, `TextField(axis: .vertical)`
 *   (or a plain-text `TextEditor`)
 * @uiAliases input, text input, textarea, textbox, form field
 * @uiNotThis A search is `ui-search-field`, a figure with a unit
 *   `ui-unit-field`, a code `ui-code-field`, a phone number `ui-phone-field`,
 *   formatted text (headings, lists, links) `ui-text-editor`.
 * @uiCssVar --ui-text-field-edge The frame's hairline at rest and under the pointer, in place of the separator (and the foreground on hover); focus and an invalid field keep their own: a control that draws its own frame around the field (the search field) sets it transparent.
 */
@Component({
  selector: 'input[uiTextField], textarea[uiTextField]',
  template: '',
  styleUrl: './text-field.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Unscoped: bare `.ui-*`/`[data-*]` selectors never match a component's
  // own HOST element under emulated encapsulation (see avatar.ts) — and
  // global `.ui-*` classes are this system's actual styling contract (§3.1).
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'ui-text-field',
    '[attr.data-ui-context]': 'environment().context',
    '[attr.data-text-field-style]': 'look().textFieldStyle',
    '[attr.data-control-size]': 'look().controlSize',
    '[attr.data-invalid]': 'uiInvalid() ? "" : null',
    '[attr.aria-invalid]': 'uiInvalid() || null',
    '[style.--ui-text-field-rows]': 'rows',
  },
})
export class UiTextField {
  /** `.textFieldStyle(_:)` — `roundedBorder` (the bordered field) or
   *  `plain` (the words alone). `automatic` (the default) takes the look
   *  where it stands asks for. */
  readonly uiTextFieldStyle = input<UiTextFieldStyle>('automatic');
  /** `.controlSize(_:)` — the 36 / 44 / 52 tier. Unset, the size where it
   *  stands asks for (`regular` in plain content). */
  readonly uiControlSize = input<UiControlSize | undefined>(undefined);
  readonly uiInvalid = input(false);

  /**
   * The lines a textarea keeps room for, from the markup's `rows`: content
   * sizing ignores the attribute itself (`text-field.css`). `null` on an
   * input and on a textarea that names none.
   */
  protected readonly rows = rowsOf(
    inject(new HostAttributeToken('rows'), { optional: true }),
  );
  /** Where the field stands: the nearest container's environment. */
  protected readonly environment = injectUiEnvironment();
  private readonly looks = injectUiLooks();

  /** The look the field draws (docs/designs/contextual-styling.md § 3.4). */
  protected readonly look = computed(() => {
    const environment = this.environment();
    return resolveTextFieldLook(
      {
        textFieldStyle: this.uiTextFieldStyle(),
        controlSize: this.uiControlSize(),
      },
      environment,
      uiLookAt(TEXT_FIELD_LOOKS, this.looks().textField, environment.context),
    );
  });
}

/** A positive whole `rows` attribute, or `null`. */
function rowsOf(raw: string | null): number | null {
  if (raw === null) return null;
  const rows = Number(raw);
  return Number.isInteger(rows) && rows > 0 ? rows : null;
}
