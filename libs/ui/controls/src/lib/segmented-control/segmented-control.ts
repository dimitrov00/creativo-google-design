import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  ViewEncapsulation,
  afterNextRender,
  afterRenderEffect,
  computed,
  inject,
  input,
  output,
} from '@angular/core';
import { UiInteractiveDirective } from '@creativo/ui/modifiers';
import { UiIcon } from '@creativo/ui/icons';
import type { UiIconName } from '@creativo/ui/icons';
import { radioGroupStep, radioGroupTabStop } from '../radio-group/radio-group';
import {
  injectUiEnvironment,
  injectUiLooks,
  uiLookAt,
} from '@creativo/ui/environment';
import {
  SEGMENTED_CONTROL_LOOKS,
  resolveSegmentedControlLook,
  type UiSegmentedControlSize,
} from './segmented-control.context';

/**
 * One segment. `label` is ALWAYS the accessible name — an icon-only segment
 * keeps it as its `aria-label` and hides the words.
 */
export interface UiSegment {
  readonly id: string;
  readonly label: string;
  /** A glyph before the words — or instead of them with `iconOnly`. */
  readonly icon?: UiIconName;
  readonly iconOnly?: boolean;
  /** Shown, not removed, and picks nothing (the menus' own rule). */
  readonly disabled?: boolean;
  /** The segment's `data-testid`, when a test needs to find it. */
  readonly testId?: string;
  /**
   * Something behind this segment is owed (a language with a missing
   * translation): a small accent dot after the words. The string is what
   * the dot MEANS, read after the label by a screen reader — a dot alone
   * says nothing to someone who cannot see it.
   */
  readonly attention?: string;
}

/**
 * ≙ SwiftUI `Picker` with `.pickerStyle(.segmented)` — UISegmentedControl.
 *
 * A filled capsule TRACK holding equal segments; the chosen one is a raised
 * pill that GLIDES between slots. ONE shape, the capsule iOS 26 gives the
 * control everywhere (owner, 2026-11-26: fully rounded, like the buttons
 * beside it) — there is no squarer variant to pick by mistake, and no
 * hairlines: the pill is the only mark. For two to five short, mutually exclusive
 * answers that are all worth seeing at once — a view of a map shown inside
 * a sheet (the icon-only map | list pill), a list's scope. More than that,
 * or anything with a second line, is `ui-choice-tiles`; a long list is
 * `ui-choice-menu`.
 *
 * The control is sized by its surroundings — it hugs its segments unless a
 * consumer stretches it. `uiMaterial` on the host frosts it for riding
 * over a map or a picture (thick reads solid over busy tiles); the
 * track's own quiet film composes over the material, the glass button's
 * recipe.
 *
 * In a bar that content scrolls under, the track's translucent fill frosts
 * from the bar's `--ui-control-backdrop` (control-backdrop.ts, `@creativo/ui/environment`);
 * none elsewhere.
 *
 * A radiogroup to assistive tech: one tab stop, arrows move the choice.
 *
 * @uiPurpose Two to five short, exclusive answers side by side on one track: a
 *   view toggle or a scope.
 * @uiSwiftUI `Picker` with `.pickerStyle(.segmented)`
 * @uiAliases segmented, tabs, view toggle, toggle group, switcher, button
 *   group
 * @uiNotThis Options with a second line are `ui-choice-tiles`; a long list is
 *   `ui-choice-menu`. Never the items themselves (shops, people: rows or
 *   tiles), a filter (`ui-choice-menu` or a `uiChip`) or a direction (two
 *   rows). Picking a place on a full screen is `ui-map` behind
 *   `ui-detent-sheet`, with no map | list toggle.
 */
@Component({
  selector: 'ui-segmented-control',
  imports: [UiIcon, UiInteractiveDirective],
  template: `
    <span class="ui-segmented-control__track">
      <span class="ui-segmented-control__thumb" aria-hidden="true"></span>
      @for (segment of uiSegments(); track segment.id) {
        <button
          type="button"
          role="radio"
          class="ui-segmented-control__segment"
          uiInteractive
          [attr.aria-checked]="segment.id === uiSelectedId()"
          [attr.aria-label]="segment.iconOnly ? segment.label : null"
          [attr.data-selected]="segment.id === uiSelectedId() ? '' : null"
          [attr.data-icon-only]="segment.iconOnly ? '' : null"
          [attr.data-segment-id]="segment.id"
          [attr.data-testid]="segment.testId ?? null"
          [attr.tabindex]="segment.id === tabStop() ? 0 : -1"
          [disabled]="segment.disabled ?? false"
          (click)="pick(segment)"
          (keydown)="onKeydown($event)"
        >
          @if (segment.icon) {
            <ui-icon [uiName]="segment.icon" aria-hidden="true" />
          }
          @if (!segment.iconOnly) {
            <span class="ui-segmented-control__label">{{ segment.label }}</span>
          }
          @if (segment.attention; as owed) {
            <span
              class="ui-segmented-control__attention"
              aria-hidden="true"
            ></span>
            <span data-visually-hidden>, {{ owed }}</span>
          }
        </button>
      }
    </span>
  `,
  styleUrl: './segmented-control.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Unscoped, like every DS composition: `.ui-*` is the styling contract.
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'ui-segmented-control',
    role: 'radiogroup',
    '[attr.aria-label]': 'uiLabel() || null',
    '[attr.data-ui-context]': 'environment().context',
    '[attr.data-control-size]': 'look().controlSize',
    '[attr.data-empty]': "selectedIndex() < 0 ? '' : null",
    '[style.--ui-segmented-count]': 'uiSegments().length',
    '[style.--ui-segmented-index]': 'thumbIndex()',
  },
})
export class UiSegmentedControl {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly uiSegments = input.required<readonly UiSegment[]>();
  readonly uiSelectedId = input<string | null>(null);
  /** The group's accessible name. */
  readonly uiLabel = input('');
  /** `small` is the 36px control, `regular` the 44px one. Unset, the rung
   *  where it stands asks for (`segmented-control.context.ts`): `small`
   *  everywhere it is drawn, a bar included (≙ `UISegmentedControl` in a
   *  navigation bar). */
  readonly uiControlSize = input<UiSegmentedControlSize | undefined>(undefined);

  /** Where the control stands: the nearest container's environment. */
  protected readonly environment = injectUiEnvironment();
  private readonly looks = injectUiLooks();

  /** The rung the control draws (docs/designs/contextual-styling.md § 3.4). */
  protected readonly look = computed(() => {
    const environment = this.environment();
    return resolveSegmentedControlLook(
      { controlSize: this.uiControlSize() },
      environment,
      uiLookAt(
        SEGMENTED_CONTROL_LOOKS,
        this.looks().segmentedControl,
        environment.context,
      ),
    );
  });
  readonly uiPicked = output<string>();

  /** The chosen slot, `-1` for none — the thumb hides off the first slot. */
  protected readonly selectedIndex = computed(() =>
    this.uiSegments().findIndex(
      (segment) => segment.id === this.uiSelectedId(),
    ),
  );
  protected readonly thumbIndex = computed(() =>
    Math.max(0, this.selectedIndex()),
  );

  constructor() {
    this.followsTheChosenSegment();
  }

  /**
   * THE THUMB ON THE CHOSEN SEGMENT'S OWN BOX (≙ UIKit's
   * `apportionsSegmentWidthsByContent`, taken only where it is needed).
   * Segments share the track equally while every word fits its share; a
   * word that would be cut keeps its width and the others give it the
   * room (segmented-control.css, «a word keeps its width») — «МАКС» read
   * «МА…» on a 320px card. So the slots are no longer equal by
   * construction, and the thumb is placed from the chosen segment's
   * measured box: its offset and its width, written on the host as
   * `--ui-segmented-thumb-x` / `--ui-segmented-thumb-size`. Measured after
   * a layout the browser did anyway (a `ResizeObserver` on the track and
   * every segment, and on each change of choice), and the glide waits for
   * the first measure, so the thumb never travels from the equal slot it
   * was drawn in before. Where the API is absent the equal slot stands.
   */
  private followsTheChosenSegment(): void {
    if (typeof ResizeObserver === 'undefined') return;
    const injector = inject(Injector);
    const place = (): void => {
      const host = this.host.nativeElement;
      const track = host.querySelector<HTMLElement>(
        '.ui-segmented-control__track',
      );
      const chosen = host.querySelectorAll<HTMLElement>(
        '.ui-segmented-control__segment',
      )[this.thumbIndex()];
      if (track === null || chosen === undefined) return;
      const style = getComputedStyle(track);
      const inset = parseFloat(style.paddingInlineStart) || 0;
      const x =
        style.direction === 'rtl'
          ? -(
              track.clientWidth -
              inset -
              (chosen.offsetLeft + chosen.offsetWidth)
            )
          : chosen.offsetLeft - inset;
      host.style.setProperty('--ui-segmented-thumb-x', `${x}px`);
      host.style.setProperty(
        '--ui-segmented-thumb-size',
        `${chosen.offsetWidth}px`,
      );
      if (!host.hasAttribute('data-measured'))
        requestAnimationFrame(() => host.setAttribute('data-measured', ''));
    };
    const observer = new ResizeObserver(place);
    afterRenderEffect(
      () => {
        this.thumbIndex();
        this.uiSegments();
        const host = this.host.nativeElement;
        for (const box of host.querySelectorAll<HTMLElement>(
          '.ui-segmented-control__track, .ui-segmented-control__segment',
        ))
          observer.observe(box);
        place();
      },
      { injector },
    );
    afterNextRender(place, { injector });
    inject(DestroyRef).onDestroy(() => observer.disconnect());
  }

  /** One tab stop: the chosen segment, else the first that can be. */
  protected readonly tabStop = computed(() =>
    radioGroupTabStop(this.uiSegments(), this.uiSelectedId()),
  );

  protected pick(segment: UiSegment): void {
    if (segment.disabled) return;
    this.uiPicked.emit(segment.id);
  }

  protected onKeydown(event: KeyboardEvent): void {
    const segments = this.uiSegments().filter((segment) => !segment.disabled);
    const current = segments.findIndex(
      (segment) => segment.id === this.uiSelectedId(),
    );
    const step = radioGroupStep(event.key, current, segments.length);
    if (step === null) return;
    const next = segments[step];
    if (next === undefined) return;
    event.preventDefault();
    this.uiPicked.emit(next.id);
    // Matched by dataset, not by a selector: an id is the consumer's own
    // string and `CSS.escape` is not everywhere a test runs.
    Array.from(
      this.host.nativeElement.querySelectorAll<HTMLElement>(
        '[data-segment-id]',
      ),
    )
      .find((segment) => segment.dataset['segmentId'] === next.id)
      ?.focus();
  }
}
