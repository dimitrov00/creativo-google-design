import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { LocalDate } from '@creativo/domains/foundation/primitives';
import { DayWindows } from '@creativo/domains/scheduling/components';
import { CatalogWording } from '@creativo/features/catalog-browser';
import { ClockClosing, formatClock } from '@creativo/ui/foundations/formatting';
import { UiButton, UiPageActionBar } from '@creativo/ui/menus-and-actions';
import {
  UiIcon,
  UiForegroundStyleDirective,
  UiFrameDirective,
  UiRevealDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import {
  UiSpacer,
  UiStack,
  UiListGroup,
  UiListRow,
} from '@creativo/ui/layout-and-organization';

import { UiDateTile } from '@creativo/ui/content';
import { UiStatusIndicator } from '@creativo/ui/status';
import { BookingFlowStore } from '../booking-flow.store';
import { formatBookingDay } from '../booking-wall-clock';

interface WatchedDayVm {
  readonly key: LocalDate;
  readonly tile: ReturnType<typeof LocalDate.parts>;
  readonly dateLabel: string;
  readonly windowsLabel: string;
}

/**
 * The OTHER terminal step — nothing fitted, so we are watching instead.
 *
 * ### Deliberately not a celebration
 * The confirmed step draws a check and fires confetti once, because a booking
 * is a small commitment that got a yes. This is not that. The design record is
 * explicit — no confetti on the waitlist terminal, because celebrating a
 * non-booking is dishonest and the confetti has to stay rare enough to mean
 * something. What this screen does instead is state the promise precisely:
 * which days, which hours, and what will happen.
 *
 * ### It says out loud that nothing is held
 * The single most important line here. A waitlist notification is an
 * invitation to race for a slot, not a reservation, and a screen that let
 * someone believe otherwise would be setting up the worst possible surprise —
 * arriving for an appointment that never existed.
 *
 * ### The draft is gone by the time this renders
 * `persist()` clears storage on both terminal states, so a reload cannot
 * resurrect a wizard for a request the server already accepted.
 */
@Component({
  selector: 'lib-booking-waitlisted-step',
  imports: [
    RouterLink,
    TranslocoDirective,
    UiButton,
    UiForegroundStyleDirective,
    UiFrameDirective,
    UiIcon,
    UiDateTile,
    UiListGroup,
    UiListRow,
    UiPageActionBar,
    UiRevealDirective,
    UiSpacer,
    UiStack,
    UiStatusIndicator,
    UiTextDirective,
  ],
  templateUrl: './booking-waitlisted-step.html',
  styleUrl: './booking-waitlisted-step.css',
  host: { 'data-testid': 'booking-waitlisted-step' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BookingWaitlistedStep {
  protected readonly content = inject(CatalogWording);
  protected readonly store = inject(BookingFlowStore);

  protected readonly days = computed<readonly WatchedDayVm[]>(() =>
    this.store.when().flexibleDays.map((dayWindows) => ({
      key: dayWindows.localDate,
      tile: LocalDate.parts(dayWindows.localDate),
      // The shop day as it is — a wall-clock reading needs no zone.
      dateLabel: formatBookingDay(dayWindows.localDate, this.content.locale()),
      windowsLabel: DayWindows.isWholeDay(dayWindows)
        ? ''
        : dayWindows.windows
            // «09:30 – 24:00» — the 24-hour face the watched windows have
            // always read, a window closing at midnight closing at «24:00».
            .map(
              (window) =>
                `${formatClock(window.startMinutes, ClockClosing.EndOfDay)} – ${formatClock(window.endMinutes, ClockClosing.EndOfDay)}`,
            )
            .join(' · '),
    })),
  );
}
