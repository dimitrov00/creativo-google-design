import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  ViewEncapsulation,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { UiIcon } from '@creativo/ui/foundations';

/** How long the ✓ holds in the box before the count takes over. */
const ADDED_BEAT_MS = 550;

/**
 * THE COUNT STEPPER — add a thing, then have more or fewer of it.
 *
 * At zero it is one square: a `+` in the DS control fill. The first press
 * turns the square accent and the `+` into a ✓ for a beat (owner ruling
 * 2026-09-09: "a box with a plus animating to a check"), then the square
 * opens into `− n +`, the way a cart line does. Back to zero and it folds
 * into the square again. The consumer owns the number; this only asks for
 * the next one.
 *
 * Accessible as what it is: at zero one button that adds; above zero a
 * group with a remove button, the live count, and an add button. Every
 * button names the THING (`uiLabel`), not just its verb.
 *
 * Focus stays with the control through both swaps: the square is never
 * natively disabled (a disabled button drops the keyboard), and when the
 * square opens into the group, or the group folds back, the button that
 * takes the pressed one's place takes its focus too.
 *
 * @uiPurpose A − / + counter for how many of a thing: one + square at zero
 *   that opens into − n +.
 * @uiSwiftUI `Stepper`
 * @uiAliases stepper, counter, quantity, plus minus, number spinner
 * @uiNotThis The steps of a flow are `ui-stepper`; a typed figure is
 *   `ui-unit-field`; a sum of money is `ui-amount-field`.
 */
@Component({
  selector: 'ui-count-stepper',
  imports: [UiIcon],
  template: `
    @if (showsBox()) {
      <button
        type="button"
        class="ui-count-stepper__add"
        [attr.data-added]="justAdded() ? '' : null"
        [attr.aria-label]="uiAddLabel() + ' ' + uiLabel()"
        [attr.aria-disabled]="justAdded() ? true : null"
        (click)="add()"
      >
        <ui-icon uiName="action.add" class="ui-count-stepper__plus" />
        <ui-icon uiName="checklist.done" class="ui-count-stepper__check" />
      </button>
    } @else {
      <span
        class="ui-count-stepper__group"
        role="group"
        [attr.aria-label]="uiLabel()"
      >
        <button
          type="button"
          class="ui-count-stepper__step"
          [attr.aria-label]="uiRemoveLabel() + ' ' + uiLabel()"
          (click)="step(-1)"
        >
          <ui-icon uiName="action.remove" />
        </button>
        <span class="ui-count-stepper__count" aria-live="polite">{{
          uiValue()
        }}</span>
        <button
          type="button"
          class="ui-count-stepper__step"
          [attr.aria-label]="uiAddLabel() + ' ' + uiLabel()"
          [disabled]="atMax()"
          (click)="step(1)"
        >
          <ui-icon uiName="action.add" />
        </button>
      </span>
    }
  `,
  styleUrl: './count-stepper.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'ui-count-stepper',
    '[attr.data-count]': 'uiValue()',
  },
})
export class UiCountStepper {
  readonly uiValue = input.required<number>();
  /** The thing being counted — a service, a seat — for the buttons' names. */
  readonly uiLabel = input('');
  readonly uiAddLabel = input('Add');
  readonly uiRemoveLabel = input('Remove');
  readonly uiMax = input<number | null>(null);
  readonly uiValueChange = output<number>();

  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private beat: ReturnType<typeof setTimeout> | null = null;

  /** The ✓ moment between the first press and the count. */
  protected readonly justAdded = signal(false);
  protected readonly showsBox = computed(
    () => this.uiValue() === 0 || this.justAdded(),
  );
  protected readonly atMax = computed(() => {
    const max = this.uiMax();
    return max !== null && this.uiValue() >= max;
  });

  /** The value last seen, so a 0 → 1 step is recognised whoever made it. */
  private previous: number | null = null;
  /** The face last drawn, so a swap is told from the first render. */
  private drawnBox: boolean | null = null;

  constructor() {
    // THE BEAT FOLLOWS THE VALUE, not this control's own button: the row
    // that holds the stepper may put the thing on the list itself, and the
    // square must still turn to a ✓ for it (found live, 2026-09-09).
    effect(() => {
      const value = this.uiValue();
      const before = this.previous;
      this.previous = value;
      if (before === 0 && value === 1) {
        this.justAdded.set(true);
        if (this.beat !== null) clearTimeout(this.beat);
        this.beat = setTimeout(() => this.justAdded.set(false), ADDED_BEAT_MS);
      } else if (value !== 1) {
        // Any other move ends the beat at once: the numbers are the news now.
        if (this.beat !== null) clearTimeout(this.beat);
        this.beat = null;
        this.justAdded.set(false);
      }
    });
    // FOCUS FOLLOWS THE SWAP. The square and the group are different
    // elements, so the button under the keyboard is destroyed when one
    // replaces the other, and focus would fall to the page. This runs before
    // the template is redrawn, while the old button still stands: when it
    // held the focus, the new face is given it once it is drawn. A swap
    // somebody else caused, with the focus elsewhere, moves nothing.
    effect(() => {
      const box = this.showsBox();
      const before = this.drawnBox;
      this.drawnBox = box;
      if (before === null || before === box) return;
      if (!this.host.nativeElement.contains(document.activeElement)) return;
      afterNextRender(() => this.focusFace(), { injector: this.injector });
    });
    this.destroyRef.onDestroy(() => {
      if (this.beat !== null) clearTimeout(this.beat);
    });
  }

  /**
   * The square's press. It stays focusable through the ✓ beat and only
   * claims `aria-disabled`, so the press is refused here.
   */
  protected add(): void {
    if (this.justAdded()) return;
    this.step(1);
  }

  /**
   * Focus for the face just drawn: the square, or the group's `+`, which
   * stands where the square stood. At the ceiling that `+` is disabled and
   * the `−` takes it.
   */
  private focusFace(): void {
    const host = this.host.nativeElement;
    const target =
      host.querySelector<HTMLElement>('.ui-count-stepper__add') ??
      host.querySelector<HTMLElement>(
        '.ui-count-stepper__step:last-child:not(:disabled)',
      ) ??
      host.querySelector<HTMLElement>('.ui-count-stepper__step');
    target?.focus({ preventScroll: true });
  }

  protected step(delta: number): void {
    const next = Math.max(0, this.uiValue() + delta);
    if (next === this.uiValue()) return;
    this.uiValueChange.emit(next);
  }
}
