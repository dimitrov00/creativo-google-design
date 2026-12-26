import { LocalDate } from '@creativo/domains/foundation/primitives';
import { DayWindows } from '@creativo/domains/scheduling/components';
import type { WaitlistRequest } from '@creativo/domains/waitlist/entities';
import { BookingCartSystem } from '@creativo/domains/booking/systems';
import { WaitlistSystem } from '@creativo/domains/waitlist/systems';
import {
  type VisitLookup,
  type WaitlistRowOptions,
  waitlistRowOf,
} from '@creativo/features/visit-browser';
import {
  ClockClosing,
  formatClock,
  formatWallClock,
} from '@creativo/ui/foundations/formatting';

/** Match the shared visit row, with the exact dates and windows for re-entry. */
export function waitingRequestOf(
  request: WaitlistRequest,
  options: WaitlistRowOptions,
  lookup: VisitLookup,
) {
  const row = waitlistRowOf(request, options, lookup);
  const shop =
    request.locationId === null
      ? null
      : lookup.locationName(request.locationId);
  const { barberIds } = BookingCartSystem.partyServicesOf(request, []);
  const faces = [...new Set(barberIds)].map((id) => ({
    id,
    name: lookup.barberName(id) ?? '',
    src: lookup.barberAvatarSrc(id),
  }));
  const barbers = faces.map((face) => face.name);
  const days = WaitlistSystem.daysAhead(request.flexibleDays, options.today);
  return {
    id: row.id,
    faces,
    shop,
    title: row.title,
    waitlistStatus: request.waitlistStatus,
    summary: [row.lines[1]?.text, shop, ...barbers].filter(Boolean).join(' · '),
    barbers: barbers.filter(Boolean).join(' · '),
    days: days.map((day) => ({
      localDate: day.localDate,
      tile: LocalDate.parts(day.localDate),
      date: formatWallClock(day.localDate, null, options.locale, {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      }),
      windows: DayWindows.isWholeDay(day)
        ? ''
        : day.windows
            .map(
              (window) =>
                `${formatClock(window.startMinutes, ClockClosing.EndOfDay)} – ${formatClock(window.endMinutes, ClockClosing.EndOfDay)}`,
            )
            .join(' · '),
    })),
  };
}

export function offerClock(seconds: number): string {
  return Math.floor(seconds / 60) + '∶' + String(seconds % 60).padStart(2, '0');
}
