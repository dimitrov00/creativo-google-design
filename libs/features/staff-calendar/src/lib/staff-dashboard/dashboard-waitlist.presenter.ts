import { DayWindows } from '@creativo/domains/scheduling/components';
import type {
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import {
  WaitlistOfferSystem,
  type ScheduleWaitlist,
} from '@creativo/domains/waitlist/systems';
import { BookingCartSystem } from '@creativo/domains/booking/systems';
import type { VisitLookup } from '@creativo/features/visit-browser';
import {
  ClockClosing,
  formatClock,
  formatMinute,
  formatWallClock,
} from '@creativo/ui/foundations/formatting';
import type { StaffTranslate } from './staff-day.vm';

/** One heading per visible date. The time windows belong to that date alone. */
export function scheduleWaitlistRows(
  waitlist: ScheduleWaitlist,
  names: ReadonlyMap<UserId, string> | undefined,
  lookup: VisitLookup,
  locale: string,
  now: UtcEpochMs,
  say: StaffTranslate,
) {
  return waitlist.days.map(({ localDate, entries }) => {
    const date = formatWallClock(localDate, null, locale, {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
    });
    return {
      localDate,
      date,
      entries: entries.map(({ request, day }) => {
        const { barberIds } = BookingCartSystem.partyServicesOf(request, []);
        const barbers = [...new Set(barberIds)]
          .map((id) => lookup.barberName(id))
          .filter(Boolean);
        const services = request.cartSeats.flatMap((seat) =>
          seat.lines.map(
            (line) =>
              lookup.serviceName(line.serviceId) ??
              say('staff.waitlist.unknownService'),
          ),
        );
        const shop =
          request.locationId === null
            ? say('staff.waitlist.anyShop')
            : (lookup.locationName(request.locationId) ??
              say('staff.waitlist.unknownShop'));
        const time = DayWindows.isWholeDay(day)
          ? say('staff.waitlist.anyTime')
          : day.windows
              .map((span) =>
                [
                  formatClock(span.startMinutes, ClockClosing.EndOfDay),
                  formatClock(span.endMinutes, ClockClosing.EndOfDay),
                ].join(' – '),
              )
              .join(' · ');
        const heldSeat = request.offerSeats?.[0];
        const offer =
          heldSeat &&
          request.offerLocalDate === localDate &&
          WaitlistOfferSystem.live(request, now)
            ? say('staff.waitlist.held', {
                time: formatMinute(heldSeat.startMinutes, locale),
              })
            : '';
        return {
          id: request.id,
          name: names?.get(request.ownerUserId) || say('staff.waitlist.client'),
          title: services.join(' · '),
          preference: [
            shop,
            barberIds.length
              ? barbers.join(', ') || say('staff.waitlist.unknownBarber')
              : say('staff.waitlist.anyBarber'),
            time,
            ...(offer ? [offer] : []),
          ].join(' · '),
        };
      }),
    };
  });
}
