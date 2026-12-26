import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  input,
  model,
  output,
  viewChild,
} from '@angular/core';
import type { LocalDate } from '@creativo/domains/foundation/primitives';
import { injectUiEnvironment } from '@creativo/ui/foundations';
import { UiListRow } from '@creativo/ui/layout-and-organization';
import { UiDatePill } from '../date-pill/date-pill';

/**
 * A DATE AS A ROW OF A FORM — Apple's compact `DatePicker` in a `Form`:
 * the row says what the date is, and its value is a capsule at the
 * trailing edge (`ui-date-pill`) that pops the month over the page. The
 * capsule says the value can be changed; the month leaves the form where
 * it is.
 *
 * One answer for every date a form asks for (owner, 2026-11-16: "like
 * Apple does … just input toggle that pops up the calendar as we already
 * have in the appointment details, inside a chip so it's known that it
 * could be changed"): the working period's two days, a new barber's
 * start, a return's start, the analytics' custom period. The visit sheet,
 * a block and the hours wear the same capsule in their own rows.
 *
 * The capsule names the day the one way the app does (`formatDayPill`,
 * «пн, 16.11»), or the placeholder while there is none. The row owns no
 * other words.
 *
 * Its host is one cell of the group: the row inside fills it, and the
 * run's corners reach the row through it (`ui-list-group`), so it goes
 * straight into a group — with `role="listitem"` inside a `ul`.
 *
 * ```html
 * <ui-date-row
 *   uiLabel="Последен ден"
 *   uiPlaceholder="Няма"
 *   uiClearLabel="Без последен ден"
 *   uiMarkedLabel="Дни със записи"
 *   [uiSelected]="last()"
 *   [uiMarked]="bookedDays()"
 *   (uiPicked)="last.set($event)"
 *   (uiCleared)="last.set(null)"
 * />
 * ```
 *
 * @uiPurpose A form row that asks for a date: the label, and a capsule at the
 *   trailing edge that pops the month.
 * @uiSwiftUI `DatePicker` with `.datePickerStyle(.compact)` in a `Form`
 * @uiAliases date row, form date, date input, datepicker row, optional date
 * @uiNotThis Outside a list group the capsule alone is `ui-date-pill`; a date
 *   typed as digits is `ui-date-field`.
 */
@Component({
  selector: 'ui-date-row',
  imports: [UiDatePill, UiListRow],
  template: `
    <ui-list-row uiSize="regular">
      <span>{{ uiLabel() }}</span>
      <ui-date-pill
        uiTrailing
        [uiSelected]="uiSelected()"
        [uiPlaceholder]="uiPlaceholder()"
        [uiOpensOn]="uiOpensOn() ?? uiMin() ?? uiToday()"
        [uiToday]="uiToday()"
        [uiMin]="uiMin()"
        [uiMarked]="uiMarked()"
        [uiMarkedLabel]="uiMarkedLabel()"
        [uiClearLabel]="uiClearLabel()"
        [uiLocale]="uiLocale()"
        [uiPreviousLabel]="uiPreviousLabel()"
        [uiNextLabel]="uiNextLabel()"
        [uiDisabled]="uiDisabled()"
        [uiAccessibleLabel]="uiLabel()"
        [uiTestId]="uiTestId()"
        [(uiPresented)]="uiPresented"
        (uiPicked)="uiPicked.emit($event)"
        (uiCleared)="uiCleared.emit()"
      />
    </ui-list-row>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Unscoped like every control.
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'ui-date-row',
    '[attr.data-ui-context]': 'environment().context',
  },
})
export class UiDateRow {
  /** Where the row stands (`date-row.context.ts`); its pill takes the
   *  row's look from the row it stands in. */
  protected readonly environment = injectUiEnvironment();

  /** What the date is: the row's label, and the month's name. */
  readonly uiLabel = input.required<string>();
  /** The day the row holds; `null` for a date not chosen yet. */
  readonly uiSelected = input.required<LocalDate | null>();
  /** What the capsule says while the row holds no day («Избери», «Няма»). */
  readonly uiPlaceholder = input('');
  /** The month is open over the page. */
  readonly uiPresented = model(false);
  readonly uiToday = input<LocalDate | null>(null);
  /** The earliest day that answers: an end never comes before its start. */
  readonly uiMin = input<LocalDate | null>(null);
  /**
   * The month drawn while no day is chosen. Left out, an empty row opens
   * on its floor's month, else on today's.
   */
  readonly uiOpensOn = input<LocalDate | null>(null);
  /** Days that hold something — the event dot, as every month draws it. */
  readonly uiMarked = input<readonly LocalDate[]>([]);
  /** What the dots mean, said under the month («Дни със записи»). */
  readonly uiMarkedLabel = input<string | null>(null);
  /**
   * The «no day» answer of an optional date, offered inside the month
   * while the row holds a day («Без последен ден»); `null` for a date
   * that is always set.
   */
  readonly uiClearLabel = input<string | null>(null);
  readonly uiLocale = input('en');
  readonly uiPreviousLabel = input('Previous month');
  readonly uiNextLabel = input('Next month');
  readonly uiDisabled = input(false);
  /** The capsule's test id; its words take `-value`, its month `-calendar`. */
  readonly uiTestId = input('ui-date-row');
  /** The day picked in the month. */
  readonly uiPicked = output<LocalDate>();
  /** The «no day» answer was chosen. */
  readonly uiCleared = output<void>();

  private readonly pill = viewChild.required(UiDatePill);

  /** Puts the keyboard on the row's capsule. */
  focus(): void {
    this.pill().focus();
  }
}
