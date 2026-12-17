import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  booleanAttribute,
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
  type UiValueFieldStyle,
} from '../unit-field/unit-field.context';
import { UiIcon } from '@creativo/ui/icons';
import { UiForegroundStyleDirective } from '@creativo/ui/modifiers';

/**
 * THE TIME FIELD — the platform's own picker behind a face that is ours.
 *
 * `input[type=time]` renders as the engine pleases: Chrome draws segmented
 * digits and its own picker glyph, iOS a rounded grey box, Firefox a spinner
 * — and none of them can be told what a value looks like in this design
 * system (owner, 2026-09-09: "unstyle the time input for all devices and
 * do our custom style HH:mm + clock"). So the native control STAYS, for the
 * wheel on iOS and the dial on Android, but it is transparent and lies over
 * a FACE the stylesheet owns: the value in tabular figures and the DS clock
 * glyph. A tap anywhere on the face reaches the native input beneath it,
 * and where the engine has `showPicker()` the tap opens the picker outright,
 * so a desktop click is not a hunt for the engine's own indicator.
 *
 * The value is the consumer's, as `HH:mm`; the field only reports what the
 * picker produced — on every `input` as well as `change`, because a field
 * that commits on blur makes the tap reaching for the save button the tap
 * that creates it. Empty draws `––:––`.
 *
 * The clock glyph is a unit on the figure, quieter by a role (the secondary
 * foreground style), and it takes the accent while the field holds the
 * focus — its picker is up — as a compact `DatePicker` tints its value
 * while it is being edited.
 *
 * THE CAPSULE (`uiValueFieldStyle`, `bordered` by default; owner ruling
 * R18; ≙ the grey capsule a compact `DatePicker` draws round its time in a
 * `Form` row, wherever the picker stands): the field draws the value's
 * capsule itself, unasked, because the capsule is the control's own look —
 * the bordered button's neutral face (the date pill's, beside it on a
 * sheet), the small rung's height in a row, the accent's open wash while
 * its picker is up or it is pressed, and its own ring round the capsule.
 * ONE recipe with the unit field's (`value-field.css`), so a start time and
 * a duration read as one pair; no caller draws a pill of its own round
 * either. `plain` draws the face alone, the opt-out for an owner that draws
 * its own surface. `uiDisabled` (≙ `.disabled(_:)`) dims it and keeps the
 * picker shut.
 *
 * @uiPurpose A time of day as HH:mm, picked with the platform's own time
 *   picker behind the design system's face.
 * @uiSwiftUI `DatePicker` with `displayedComponents: .hourAndMinute`
 * @uiAliases time picker, time input, clock, hour, timepicker, value pill,
 *   value capsule
 * @uiNotThis A length of time in minutes is `ui-unit-field`.
 * @uiState data-value-field-style What it draws round the value: `bordered`, the capsule (the default); `plain`, the face alone (`uiValueFieldStyle`).
 * @uiState data-disabled Present while the field is disabled (`uiDisabled`): dimmed, its picker shut.
 * @uiCssVar --ui-field-ring The field's focus ring, in place of the accent ring: a plain field's owner that draws the surface sets it to none and rings itself.
 */
@Component({
  selector: 'ui-time-field',
  imports: [UiIcon, UiForegroundStyleDirective],
  template: `
    <span class="ui-time-field__face" aria-hidden="true">
      <span class="ui-time-field__value">{{ uiValue() || '––:––' }}</span>
      <ui-icon
        class="ui-time-field__glyph"
        uiName="service.duration"
        uiForegroundStyle="secondary"
      />
    </span>
    <input
      #native
      type="time"
      class="ui-time-field__native"
      [value]="uiValue()"
      [attr.id]="uiId()"
      [attr.step]="uiStep()"
      [attr.min]="uiMin()"
      [attr.max]="uiMax()"
      [attr.aria-label]="uiLabel()"
      [attr.data-testid]="uiTestId()"
      [disabled]="uiDisabled()"
      (input)="uiValueChange.emit(native.value)"
      (change)="uiValueChange.emit(native.value)"
      (click)="open(native)"
    />
  `,
  // The capsule is one recipe for both value fields (`value-field.css`).
  styleUrls: ['./time-field.css', '../unit-field/value-field.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'ui-time-field ui-value-field',
    '[attr.data-ui-context]': 'environment().context',
    '[attr.data-control-size]': 'look().controlSize',
    '[attr.data-value-field-style]': 'uiValueFieldStyle()',
    '[attr.data-disabled]': "uiDisabled() ? '' : null",
  },
})
export class UiTimeField {
  /** `HH:mm`, or empty. */
  readonly uiValue = input('');
  /** The picker's grain, in seconds — five minutes by default. */
  readonly uiStep = input(300);
  readonly uiMin = input<string | null>(null);
  readonly uiMax = input<string | null>(null);
  /** The accessible name, when no `<label for>` names the field. */
  readonly uiLabel = input<string | null>(null);
  /** The native input's id, for a `<label for>`. */
  readonly uiId = input<string | null>(null);
  readonly uiTestId = input<string | null>(null);
  /**
   * The size rung. A plain field paints no surface, so both rungs keep the
   * small rung's box (a taller one would grow every surface an owner draws
   * round it); the capsule (`bordered`) is the rung's height. Both answer a
   * tap across the 44 floor. Unset, the rung where it stands asks for
   * (`unit-field.context.ts`): `small` as a row's trailing value, else
   * `regular`.
   */
  readonly uiControlSize = input<UiValueFieldSize | undefined>(undefined);
  /** What it draws round the value: `bordered`, the default, the value's
   *  capsule (≙ a compact `DatePicker`'s); `plain`, the face alone, for an
   *  owner that draws the surface. */
  readonly uiValueFieldStyle = input<UiValueFieldStyle>('bordered');
  /** ≙ `.disabled(_:)`: dimmed, and the picker stays shut. */
  readonly uiDisabled = input(false, { transform: booleanAttribute });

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
  /** What the picker produced — `HH:mm`, or empty when cleared. */
  readonly uiValueChange = output<string>();

  protected open(native: HTMLInputElement): void {
    if (native.disabled || typeof native.showPicker !== 'function') return;
    try {
      native.showPicker();
    } catch {
      /* the engine wants its own gesture — the native tap still opens it */
    }
  }
}
