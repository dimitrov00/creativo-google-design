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
  type UiButtonTint,
} from '@creativo/ui/environment';
import { UiMarkScale, type UiMark } from '@creativo/ui/patterns';

/**
 * A word under a point of the range — «0%», «100%», «14,50 €». The DS's
 * one mark grammar (`UiMark`, shared with `ui-gauge`), narrowed: a slider's
 * point always has its word.
 */
export type UiSliderMark = UiMark & { readonly label: string };

/**
 * THE SLIDER — SwiftUI parity: `Slider(value:in:step:)`.
 *
 * A value picked from a bounded range by dragging, on a RULER: tick marks
 * every `uiTickEvery` across the range, the taller ones every
 * `uiMajorEvery`, the ticks up to the value lit in the tint and the rest
 * quiet (Rocket Money's savings ruler, Google Photos' edit sliders, Acorns'
 * portfolio percent), a round thumb where the value is, and words under
 * the points that matter (`uiMarks`). Without ticks it is the plain rail
 * every platform draws. Snapping is `uiStep`'s: the native range control
 * underneath does it, and gives the free semantics — the slider role, the
 * arrow keys, VoiceOver's adjustable — so nothing is hand-rolled but the
 * drawing. The native control is laid over the track, invisible, its own
 * thumb centred on the drawn one so a finger lands where the eye looks, and
 * the 44 floor across where the drawn one is 28: on an engine that moves the
 * value only from its thumb, the thumb is the whole target.
 *
 * `uiValue` is the owner's number; `uiValueChange` reports every move,
 * live, so a readout above can follow the finger. `uiValueText` is what a
 * screen reader says for the value («−15% · −2,63 €»), the owner's words.
 * The control owns no space around itself but the marks' own line.
 *
 * The tint (≙ SwiftUI, whose Slider draws its filled track in `.tint`, and a
 * container's `.tint` reaches it): its own `uiTint`, then a tint a caller
 * set on an ancestor (`[uiTint]`), then the accent; `neutral` lights the
 * track in the foreground ink, stamped `data-tint`. Nothing else comes from
 * where it stands: `.controlSize` reshapes a Slider only on macOS. A one-off
 * colour is `--ui-slider-tint`, set on the caller's own class.
 *
 * The words are `ui-mark-scale`'s, the grammar the gauge draws with too:
 * each word centres under its point, the end words under the thumb's centre
 * at the range's ends, and stops only at the slider's own edge (the scale's
 * inset is the thumb's half-width), never past it; a word that would
 * overprint its neighbour is dropped — the owner's `uiValueText` still
 * says every value.
 *
 * @uiPurpose A value dragged along a bounded range, on a plain rail or a ruler
 *   of ticks with worded marks.
 * @uiSwiftUI `Slider`
 * @uiAliases slider, range, range input, scrubber, ruler
 * @uiNotThis A count of things is `ui-count-stepper`; a typed figure is
 *   `ui-unit-field`.
 * @uiCssVar --ui-slider-tint The ink of the lit track and ticks, in place of the tint's (the accent, or the foreground ink when `neutral`): a one-off colour, set on the caller's own class.
 */
@Component({
  selector: 'ui-slider',
  template: `
    <span class="ui-slider__track" aria-hidden="true">
      @if (ticks().length > 0) {
        <span class="ui-slider__ticks">
          @for (tick of ticks(); track tick.value) {
            <span
              class="ui-slider__tick"
              [attr.data-major]="tick.major ? '' : null"
            ></span>
          }
        </span>
        <span class="ui-slider__ticks ui-slider__ticks--lit">
          @for (tick of ticks(); track tick.value) {
            <span
              class="ui-slider__tick"
              [attr.data-major]="tick.major ? '' : null"
            ></span>
          }
        </span>
      } @else {
        <span class="ui-slider__rail"></span>
        <span class="ui-slider__rail ui-slider__rail--lit"></span>
      }
      <span class="ui-slider__thumb"></span>
    </span>
    <input
      #native
      type="range"
      class="ui-slider__native"
      [min]="uiMin()"
      [max]="uiMax()"
      [step]="uiStep()"
      [value]="uiValue()"
      [disabled]="uiDisabled()"
      [attr.id]="uiId()"
      [attr.aria-label]="uiLabel()"
      [attr.aria-valuetext]="uiValueText()"
      [attr.data-testid]="uiTestId()"
      (input)="uiValueChange.emit(native.valueAsNumber)"
    />
    @if (uiMarks().length > 0) {
      <ui-mark-scale
        class="ui-slider__marks"
        [uiMarks]="uiMarks()"
        [uiMin]="uiMin()"
        [uiMax]="uiMax()"
      />
    }
  `,
  imports: [UiMarkScale],
  styleUrl: './slider.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Unscoped, like every DS control: `.ui-*` is the styling contract.
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'ui-slider',
    '[style.--ui-slider-fill]': 'fill()',
    '[attr.data-tint]': 'tint()',
    '[attr.data-disabled]': "uiDisabled() ? '' : null",
  },
})
export class UiSlider {
  /** Where the thumb is. */
  readonly uiValue = input.required<number>();
  readonly uiMin = input(0);
  readonly uiMax = input(100);
  /** What one move snaps to. */
  readonly uiStep = input(1);
  /** A tick every so much of the range; none draws the plain rail. */
  readonly uiTickEvery = input<number | null>(null);
  /** The taller ticks, every so much. */
  readonly uiMajorEvery = input<number | null>(null);
  /** Words under the points that matter. */
  readonly uiMarks = input<readonly UiSliderMark[]>([]);
  /** The accessible name. */
  readonly uiLabel = input<string | null>(null);
  /** What a reader hears for the value, in the owner's words. */
  readonly uiValueText = input<string | null>(null);
  readonly uiId = input<string | null>(null);
  readonly uiTestId = input<string | null>(null);
  readonly uiDisabled = input(false);
  /** ≙ `.tint(_:)` on this slider: the lit track's tint. Unset, a tint a
   *  caller set on an ancestor (`[uiTint]`), else the accent. */
  readonly uiTint = input<UiButtonTint | undefined>(undefined);
  /** Every move, live. */
  readonly uiValueChange = output<number>();

  /** What a caller set above it (`[uiTint]`). */
  private readonly environment = injectUiEnvironment();

  /** The tint it lights the track in: its own, then the environment's, then
   *  the accent. */
  protected readonly tint = computed<UiButtonTint>(
    () => this.uiTint() ?? this.environment().tint ?? 'accent',
  );

  /** How far along the range the thumb is, 0 to 1. */
  protected readonly fill = computed(() => this.ratio(this.uiValue()));

  protected readonly ticks = computed<
    readonly { readonly value: number; readonly major: boolean }[]
  >(() => {
    const every = this.uiTickEvery();
    const min = this.uiMin();
    const max = this.uiMax();
    if (every === null || every <= 0 || max <= min) return [];
    const major = this.uiMajorEvery();
    const out: { value: number; major: boolean }[] = [];
    const count = Math.floor((max - min) / every + 1e-9);
    for (let i = 0; i <= count; i += 1) {
      const value = min + i * every;
      out.push({
        value,
        major:
          major !== null &&
          major > 0 &&
          Math.abs((value - min) / major - Math.round((value - min) / major)) <
            1e-9,
      });
    }
    return out;
  });

  protected ratio(value: number): number {
    const span = this.uiMax() - this.uiMin();
    if (span <= 0) return 0;
    return Math.min(1, Math.max(0, (value - this.uiMin()) / span));
  }
}
