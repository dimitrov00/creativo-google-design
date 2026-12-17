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
  model,
  output,
  viewChild,
} from '@angular/core';
import type { LocalDate } from '@core/primitives';
import { UiIcon } from '@creativo/ui/icons';
import { UiMenu, UiMenuTrigger } from '@creativo/ui/patterns';
import {
  injectUiEnvironment,
  injectUiLooks,
  uiLookAt,
} from '@creativo/ui/environment';
import {
  DATE_PILL_LOOKS,
  resolveDatePillLook,
  type UiDatePillAlignment,
  type UiDatePillSize,
} from './date-pill.context';
import { formatDayPill, formatDayPillShort } from '@creativo/ui/wall-clock';
import { UiButton } from '@creativo/ui/button';
import { UiForegroundStyleDirective } from '@creativo/ui/modifiers';
import {
  UiMonthPicker,
  type UiMonthPickerRelative,
} from '../month-picker/month-picker';

/**
 * THE DATE PILL — a tinted capsule that names a day and pops the month
 * over the page: Apple's compact `DatePicker`. The capsule says the value
 * can be changed; the month is `ui-month-picker`, the DS's.
 *
 * One control for every day a person picks (owner, 2026-09-09, then
 * 2026-11-16): the schedule's toolbar, the visit sheet's frame, a block's
 * day and its series' end, the hours' first day, and every date row of a
 * form (`ui-date-row` puts one at a row's trailing edge). Same label, same
 * chevron, same popover, same month. It began as the schedule's own pill
 * and was lifted here when the team's forms asked for the same thing.
 *
 * `uiPresented` is a model: the owner may close it when another popover
 * opens (the page's one-at-a-time rule) and hears when the pill opens
 * itself. Picking a day closes it and gives the keyboard back to the
 * capsule — the day that held it is gone with the month, and left alone
 * focus would fall to the page and a sheet around the pill would stop
 * hearing Escape.
 *
 * The popover is a DIALOG, not a menu (2026-10-06): a month has no
 * menuitems, and announced as `role="menu"` it was an empty menu to a
 * reader. `uiRole="dialog"` names the surface, moves focus onto it as a
 * container, leaves the arrow keys to the month, and still closes on
 * Escape with focus handed back to the capsule.
 *
 * @uiPurpose A capsule that names the chosen day and pops the month over the
 *   page to pick another.
 * @uiSwiftUI `DatePicker` with `.datePickerStyle(.compact)`
 * @uiAliases date picker, datepicker, date chip, calendar popover, day picker
 * @uiNotThis A date that is a row of a form is `ui-date-row`; a date typed as
 *   digits (a birthday) is `ui-date-field`.
 */
@Component({
  selector: 'ui-date-pill',
  imports: [
    UiButton,
    UiForegroundStyleDirective,
    UiIcon,
    UiMenu,
    UiMenuTrigger,
    UiMonthPicker,
  ],
  template: `
    <ui-menu
      class="ui-date-pill__menu"
      uiRole="dialog"
      [uiAlignment]="look().alignment"
      [uiPresented]="uiPresented()"
      [uiLabel]="uiAccessibleLabel() ?? label()"
      (uiDismissed)="uiPresented.set(false)"
    >
      <button
        #trigger
        type="button"
        uiButton
        uiButtonStyle="bordered"
        uiTint="neutral"
        [uiControlSize]="look().controlSize"
        uiMenuTrigger
        class="ui-date-pill__trigger"
        [disabled]="uiDisabled()"
        [attr.aria-label]="accessibleName()"
        [attr.data-testid]="uiTestId()"
        [attr.data-empty]="uiSelected() === null ? '' : null"
        (click)="uiPresented.set(true)"
      >
        <span
          #labelBox
          class="ui-date-pill__label"
          [attr.data-testid]="uiTestId() + '-value'"
          ><span class="ui-date-pill__words">{{ label() }}</span>
          @if (shortLabel(); as short) {
            <span class="ui-date-pill__words" data-rung="short">{{
              short
            }}</span>
          }
        </span>
        <!-- Open, the chevron carries the accent; the label stays ink. -->
        <ui-icon
          uiName="field.expand"
          aria-hidden="true"
          [uiForegroundStyle]="uiPresented() ? 'accent' : undefined"
        />
      </button>
      @if (uiPresented()) {
        <ui-month-picker
          class="ui-date-pill__calendar"
          [attr.data-testid]="uiCalendarTestId() ?? uiTestId() + '-calendar'"
          [uiSelected]="uiSelected()"
          [uiOpensOn]="uiOpensOn()"
          [uiToday]="uiToday()"
          [uiLocale]="uiLocale()"
          [uiRelatives]="uiRelatives()"
          [uiMarked]="uiMarked()"
          [uiMarkedLabel]="uiMarkedLabel()"
          [uiMin]="uiMin()"
          [uiPreviousLabel]="uiPreviousLabel()"
          [uiNextLabel]="uiNextLabel()"
          (uiPicked)="pick($event)"
        />
        @if (legend() !== null || clearable()) {
          <div class="ui-date-pill__footer">
            @if (legend(); as words) {
              <span
                class="ui-date-pill__legend"
                [attr.data-testid]="uiTestId() + '-legend'"
                ><span class="ui-date-pill__dot" aria-hidden="true"></span
                >{{ words }}</span
              >
            }
            @if (clearable()) {
              <button
                type="button"
                uiButton
                uiButtonStyle="bordered"
                uiTint="neutral"
                uiControlSize="small"
                class="ui-date-pill__clear"
                [attr.data-testid]="uiTestId() + '-clear'"
                (click)="clear()"
              >
                {{ uiClearLabel() }}
              </button>
            }
          </div>
        }
      }
    </ui-menu>
  `,
  styleUrl: './date-pill.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Unscoped like every control: `.ui-date-pill__*` is the styling contract.
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'ui-date-pill',
    '[attr.data-ui-context]': 'environment().context',
    '[attr.data-size]': 'look().controlSize',
    '[attr.data-alignment]': 'look().alignment',
  },
})
export class UiDatePill {
  /** The day the pill names; `null` prints the placeholder. */
  readonly uiSelected = input.required<LocalDate | null>();
  /** What the pill says while it holds no day («Няма», «Избери»). */
  readonly uiPlaceholder = input('');
  readonly uiToday = input<LocalDate | null>(null);
  /** The month drawn while no day is chosen. */
  readonly uiOpensOn = input<LocalDate | null>(null);
  readonly uiLocale = input('en');
  /** Shortcuts above the month («Днес», «Утре»). */
  readonly uiRelatives = input<readonly UiMonthPickerRelative[]>([]);
  /** Days with something on them — the month's event dots. */
  readonly uiMarked = input<readonly LocalDate[]>([]);
  /**
   * What the dots MEAN («Дни със записи»), said under the month beside a
   * dot of the same ink — the calendar's own legend. A dot nobody explains
   * is a guess (owner, 2026-11-16: "what is the idea of the dots?"). Said
   * only while some day is marked — and said again in each marked day's
   * own name, for a reader who sees neither the dot nor its key.
   */
  readonly uiMarkedLabel = input<string | null>(null);
  /**
   * The «no day» answer of an OPTIONAL date («Без последен ден»), offered
   * INSIDE the month while a day is chosen — Things' «Clear», Todoist's «No
   * date»: choosing none is one of the choices the picker offers, never a
   * row of its own beside it (owner, 2026-11-16). `null` for a date that
   * is always set. Pressed, it closes the month and says `uiCleared`.
   */
  readonly uiClearLabel = input<string | null>(null);
  /** The earliest day the month offers. */
  readonly uiMin = input<LocalDate | null>(null);
  /**
   * `regular` in a frame's head, beside the 44px step arrows; `small` as a
   * FORM ROW's value, the 36px tier every other pill in a row wears. Unset,
   * the rung where it stands asks for (`date-pill.context.ts`): `small` as
   * a list row's or a form row's value, else `regular`.
   */
  readonly uiControlSize = input<UiDatePillSize | undefined>(undefined);
  /** Which edge of the capsule the month opens from. Unset, where it
   *  stands decides: `trailing` as a row's value, else `leading`. */
  readonly uiAlignment = input<UiDatePillAlignment | undefined>(undefined);

  /** Where the pill stands: the nearest container's environment. */
  protected readonly environment = injectUiEnvironment();
  private readonly looks = injectUiLooks();

  /** The look the pill draws (docs/designs/contextual-styling.md § 3.4). */
  protected readonly look = computed(() => {
    const environment = this.environment();
    return resolveDatePillLook(
      {
        controlSize: this.uiControlSize(),
        alignment: this.uiAlignment(),
      },
      environment,
      uiLookAt(DATE_PILL_LOOKS, this.looks().datePill, environment.context),
    );
  });
  /** A label that is not the day's own — the toolbar's week range. */
  readonly uiLabel = input<string | null>(null);
  /**
   * What the value IS, when a row says it beside the pill («Последен
   * работен ден»): the capsule reads «label: day», and the month is named
   * after it.
   */
  readonly uiAccessibleLabel = input<string | null>(null);
  readonly uiDisabled = input(false);
  readonly uiPreviousLabel = input('Previous month');
  readonly uiNextLabel = input('Next month');
  /** The capsule's test id; its words take `-value`, its month `-calendar`. */
  readonly uiTestId = input('ui-date-pill');
  /** The month's own test id, where a host named it otherwise. */
  readonly uiCalendarTestId = input<string | null>(null);
  readonly uiPresented = model(false);
  /** The day picked in the month — always a real calendar day. */
  readonly uiPicked = output<LocalDate>();
  /** The «no day» answer was chosen (`uiClearLabel`). */
  readonly uiCleared = output<void>();

  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly trigger = viewChild.required<
    string,
    ElementRef<HTMLButtonElement>
  >('trigger', { read: ElementRef });
  private readonly labelBox = viewChild.required<
    string,
    ElementRef<HTMLElement>
  >('labelBox', { read: ElementRef });

  protected readonly label = computed(() => {
    const day = this.uiSelected();
    return (
      this.uiLabel() ??
      (day === null
        ? this.uiPlaceholder()
        : formatDayPill(day, this.uiLocale()))
    );
  });

  /**
   * THE SECOND RUNG (≙ `ViewThatFits { long; short }`): the day without its
   * month («вт, 15»), drawn in the whole name's place only when the row
   * cannot seat the whole name — at 320px the whole one cut to «вт, 1…»,
   * which named no day. A label the caller wrote (a period) has no rung
   * the pill could know, so it keeps its ellipsis.
   */
  protected readonly shortLabel = computed(() => {
    const day = this.uiSelected();
    if (this.uiLabel() !== null || day === null) return null;
    const short = formatDayPillShort(day, this.uiLocale());
    return short === this.label() ? null : short;
  });

  constructor() {
    this.fitsWhereItStands();
  }

  /**
   * WHICH RUNG FITS. The whole name is laid out first and kept when the
   * label is not cut; else the host says `data-fit="short"` and the
   * stylesheet draws the second rung in its place. Asked again when the
   * words change or the room does: the pill's own box, the row it stands
   * in, the window. Read after a frame the browser lays out anyway, and
   * written straight onto the host (no change detection between the two
   * reads), so a row the browser is resizing never sees a third layout.
   */
  private fitsWhereItStands(): void {
    if (typeof ResizeObserver === 'undefined') return;
    let frame = 0;
    const measure = (): void => {
      frame = 0;
      const host = this.host.nativeElement;
      const label = this.labelBox().nativeElement;
      delete host.dataset['fit'];
      if (this.shortLabel() === null) return;
      if (label.scrollWidth > label.clientWidth) host.dataset['fit'] = 'short';
    };
    const ask = (): void => {
      if (frame === 0) frame = requestAnimationFrame(measure);
    };
    const observer = new ResizeObserver(ask);
    afterNextRender(
      () => {
        const host = this.host.nativeElement;
        observer.observe(host);
        if (host.parentElement !== null) observer.observe(host.parentElement);
        addEventListener('resize', ask);
      },
      { injector: this.injector },
    );
    afterRenderEffect(() => {
      this.label();
      this.shortLabel();
      ask();
    });
    inject(DestroyRef).onDestroy(() => {
      observer.disconnect();
      removeEventListener('resize', ask);
      if (frame !== 0) cancelAnimationFrame(frame);
    });
  }

  /** The legend under the month: its words while some day is marked. */
  protected readonly legend = computed(() =>
    this.uiMarked().length > 0 ? this.uiMarkedLabel() : null,
  );

  /** The «no day» answer is offered: an optional date that holds one. */
  protected readonly clearable = computed(
    () => this.uiClearLabel() !== null && this.uiSelected() !== null,
  );

  protected readonly accessibleName = computed(() => {
    const name = this.uiAccessibleLabel();
    return name === null ? null : `${name}: ${this.label()}`;
  });

  /** Puts the keyboard on the capsule. */
  focus(): void {
    this.trigger().nativeElement.focus({ preventScroll: true });
  }

  /**
   * A day picked in the month: it goes up as it is, the month closes, and
   * the keyboard returns to the capsule once the month is gone.
   */
  protected pick(day: LocalDate): void {
    this.uiPresented.set(false);
    this.uiPicked.emit(day);
    afterNextRender(() => this.focus(), { injector: this.injector });
  }

  /** «No day» chosen: the month closes as on a pick, and says so. */
  protected clear(): void {
    this.uiPresented.set(false);
    this.uiCleared.emit();
    afterNextRender(() => this.focus(), { injector: this.injector });
  }
}
