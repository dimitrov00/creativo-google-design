import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  computed,
  input,
  output,
} from '@angular/core';
import {
  injectUiEnvironment,
  injectUiLooks,
  uiLookAt,
} from '@creativo/ui/environment';
import {
  VALUE_FIELD_LOOKS,
  resolveValueFieldLook,
  type UiValueFieldSize,
} from './unit-field.context';

let nextUnitId = 0;

/**
 * THE UNIT FIELD — a figure with its unit beside it: `30 мин`, `10,00 €`.
 *
 * The time field's sibling for a value that is TYPED rather than picked
 * (owner, 2026-09-10: "do not hand-roll multiple input fields — one
 * reusable component, with a postfix icon or text"). The unit is NOT part
 * of the value: it sits after the figure as its own quiet word, so the
 * field holds `10,00` and says `€`, a placeholder reads `0,00` rather than a
 * blank, and the figure sizes to itself — a hidden sizer shares the cell
 * with the native input, and `field-sizing: content` keeps it honest while
 * typing where the engine knows it.
 *
 * The value is the consumer's, as a string; the field reports what was typed
 * on every `input` and on `change`, and THEN SHOWS WHAT THE OWNER ACCEPTED:
 * `[value]` rewrites the DOM only when the bound expression changes, so a
 * refused or snapped entry would otherwise sit there looking saved. Writing
 * the bound value straight back after the commit is the honest close — an
 * accepted value arrives through the binding a beat later, a rejected one
 * visibly springs back.
 *
 * Focus is drawn on the whole field, the way the time field draws it, so
 * the three fields of a sheet wear one ring.
 *
 * THE WHOLE FIELD TAKES THE TAP, not the digits alone: the figure and its
 * unit sit in a `<label>` around the native input, so a tap on the unit, or
 * on the pill's padding beside either, lands in the input. Everything the
 * label holds besides the input is `aria-hidden`, so it adds no words to the
 * name: `uiLabel` or the owner's `<label for>` still names the field alone.
 *
 * @uiPurpose A typed figure with its unit beside it, such as 30 min or 10,00
 *   €.
 * @uiSwiftUI `TextField(_:value:format:)`
 * @uiAliases number input, numeric field, suffix, price input, duration, unit
 * @uiNotThis A sum that is the whole screen is `ui-amount-field`; a time of
 *   day is `ui-time-field`; a bounded value is `ui-slider`.
 * @uiCssVar --ui-field-ring The field's focus ring, in place of the accent ring: an owner that draws the surface (a pill) sets it to none and rings itself.
 * @uiCssVar --ui-unit-field-unit-ink The unit's (and the placeholder's) ink, in place of the secondary on-fill rung: a pill that reads the figure and its unit as one sets currentColor.
 */
@Component({
  selector: 'ui-unit-field',
  template: `
    <label class="ui-unit-field__label">
      <span class="ui-unit-field__sizer" aria-hidden="true">{{
        uiValue() || uiPlaceholder()
      }}</span>
      <input
        #native
        class="ui-unit-field__native"
        [type]="uiType()"
        [attr.inputmode]="uiInputMode()"
        [value]="uiValue()"
        [attr.placeholder]="uiPlaceholder() || null"
        [attr.id]="uiId()"
        [attr.min]="uiMin()"
        [attr.step]="uiStep()"
        [attr.aria-label]="uiLabel()"
        [attr.aria-describedby]="uiUnit() ? unitId : null"
        [attr.data-testid]="uiTestId()"
        (input)="uiInput.emit(native.value)"
        (change)="commit(native)"
      />
      @if (uiUnit()) {
        <span class="ui-unit-field__unit" [id]="unitId" aria-hidden="true">{{
          uiUnit()
        }}</span>
      }
    </label>
  `,
  styleUrl: './unit-field.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'ui-unit-field',
    '[attr.data-ui-context]': 'environment().context',
    '[attr.data-control-size]': 'look().controlSize',
  },
})
export class UiUnitField {
  protected readonly unitId = `ui-unit-field-unit-${nextUnitId++}`;

  /** The figure, as the consumer formats it — `30`, `10,00`. Empty shows the placeholder. */
  readonly uiValue = input('');
  /** The unit after the figure — `мин`, `€`. */
  readonly uiUnit = input('');
  /** What an empty field reads — `0,00`, never a blank. */
  readonly uiPlaceholder = input('');
  readonly uiType = input<'text' | 'number'>('text');
  readonly uiInputMode = input<'decimal' | 'numeric'>('decimal');
  readonly uiMin = input<number | string | null>(null);
  readonly uiStep = input<number | string | null>(null);
  /** The accessible name, when no `<label for>` names the field. */
  readonly uiLabel = input<string | null>(null);
  /** The native input's id, for a `<label for>`. */
  readonly uiId = input<string | null>(null);
  readonly uiTestId = input<string | null>(null);
  /**
   * The size rung of the surface the owner draws around the field. The field
   * paints no surface of its own, so both rungs keep the small rung's box (a
   * taller one would grow every pill that holds a field) and both answer a
   * tap across the 44 floor. Unset, the rung where it stands asks for
   * (`unit-field.context.ts`): `small` as a row's trailing value, else
   * `regular`.
   */
  readonly uiControlSize = input<UiValueFieldSize | undefined>(undefined);

  /** Where the field stands: the nearest container's environment. */
  protected readonly environment = injectUiEnvironment();
  private readonly looks = injectUiLooks();

  /** The rung the field says (docs/designs/contextual-styling.md § 3.4). */
  protected readonly look = computed(() => {
    const environment = this.environment();
    return resolveValueFieldLook(
      this.uiControlSize(),
      environment,
      uiLookAt(VALUE_FIELD_LOOKS, this.looks().valueField, environment.context),
    );
  });
  /** Every keystroke, raw — for an owner that wants to be dirty while typing. */
  readonly uiInput = output<string>();
  /** What was typed, raw, when the field is left. */
  readonly uiValueChange = output<string>();

  protected commit(native: HTMLInputElement): void {
    this.uiValueChange.emit(native.value);
    native.value = this.uiValue();
  }
}
