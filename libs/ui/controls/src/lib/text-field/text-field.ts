import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  computed,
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
 * @uiPurpose The text field: the look and sizes of a native input or textarea
 *   for free text.
 * @uiSwiftUI `TextField` and `TextEditor`
 * @uiAliases input, text input, textarea, textbox, form field
 * @uiNotThis A search is `ui-search-field`, a figure with a unit
 *   `ui-unit-field`, a code `ui-code-field`, a phone number `ui-phone-field`.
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
