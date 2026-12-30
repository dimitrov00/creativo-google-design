import { DayWindows } from '@creativo/domains/scheduling/components';
import type { E164, Email } from '@creativo/domains/foundation/components';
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

export type WaitlistContact = {
  readonly displayName: string;
  readonly phone: E164 | null;
  readonly email: Email | null;
};

/** One heading per visible date. The time windows belong to that date alone. */
export function scheduleWaitlistRows(
  waitlist: ScheduleWaitlist,
  contacts: ReadonlyMap<UserId, WaitlistContact> | undefined,
  lookup: VisitLookup,
  locale: string,
  now: UtcEpochMs | null,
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
        const barbers = [...new Set(barberIds)].flatMap((id) => {
          const name = lookup.barberName(id);
          return name ? [{ name, src: lookup.barberAvatarSrc(id) }] : [];
        });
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
          now !== null &&
          heldSeat &&
          request.offerLocalDate === localDate &&
          WaitlistOfferSystem.live(request, now)
            ? say('staff.waitlist.held', {
                time: formatMinute(heldSeat.startMinutes, locale),
              })
            : '';
        const contact = contacts?.get(request.ownerUserId);
        return {
          id: request.id,
          name: contact?.displayName || say('staff.waitlist.client'),
          people: [{ name: contact?.displayName ?? '', src: null }, ...barbers],
          phoneHref: contact?.phone ? 'tel:' + contact.phone : null,
          emailHref: contact?.email
            ? 'mailto:' + encodeURIComponent(contact.email).replace('%40', '@')
            : null,
          title: services.join(' · '),
          preference: [
            shop,
            barberIds.length
              ? barbers.map((barber) => barber.name).join(', ') ||
                say('staff.waitlist.unknownBarber')
              : say('staff.waitlist.anyBarber'),
            time,
            ...(offer ? [offer] : []),
          ].join(' · '),
        };
      }),
    };
  });
}
