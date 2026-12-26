import type { Appointment } from '@creativo/domains/booking/entities';
import { Callables } from '@creativo/domains/contracts/ports';
import { AttendanceState } from '@creativo/domains/booking/primitives';
import {
  type BarberId,
  LocalDate,
} from '@creativo/domains/foundation/primitives';
import { RosterSystem } from '@creativo/domains/scheduling/systems';
import {
  ANALYTICS_FIXTURE_DEPARTURES,
  ANALYTICS_FIXTURE_LOCATIONS,
  ANALYTICS_FIXTURE_ROSTERS,
  ANALYTICS_FIXTURE_SHOPS,
  ANALYTICS_FIXTURE_VISITS,
} from '@creativo/domains/analytics/testing';
import { FIXTURE_TODAY, deepFreeze } from '@creativo/domains/contracts/testing';
import { serviceFixture } from '@creativo/domains/booking/testing';
import { DataState } from './frame-settings';
import { SHOP_ZONE, SHOWCASE_CLOCK } from './showcase-clock';
import { type Shop, shopOf } from './shop';
import { SHOP_ACTS } from './shop-acts';
import { shopHistory } from './shop-history';

const SHOP = shopOf(DataState.LivedIn);
const TODAY = SHOWCASE_CLOCK.today;
const TOMORROW = LocalDate.addDays(TODAY, 1);
const HISTORY = SHOP.visits.filter((visit) => visit.id.startsWith('h-'));
const PAST = HISTORY.filter((visit) => visit.localDate < TODAY);
/** Today's and tomorrow's book. */
const NEAR = HISTORY.filter(
  (visit) => visit.localDate === TODAY || visit.localDate === TOMORROW,
);
/** Further ahead: only what was booked at the counter. */
const AHEAD = HISTORY.filter((visit) => visit.localDate > TOMORROW);
const OFFERED = SHOP.locations.filter(
  (location) => location.id !== ANALYTICS_FIXTURE_SHOPS.old,
);

function windowsOn(shop: Shop, barberId: BarberId, localDate: LocalDate) {
  return RosterSystem.offeredWindows({
    barberId,
    localDate,
    versions:
      shop.schedules.find((schedule) => schedule.id === barberId)?.versions ??
      [],
    exceptions: shop.exceptions.filter(
      (exception) => exception.barberId === barberId,
    ),
    shopHours: RosterSystem.shopHoursOn(OFFERED, localDate),
  });
}

function overlaps(a: Appointment, b: Appointment): boolean {
  return a.seats.some((one) =>
    b.seats.some(
      (other) =>
        one.barberId === other.barberId &&
        one.startMinutes < other.startMinutes + other.durationMinutes &&
        other.startMinutes < one.startMinutes + one.durationMinutes,
    ),
  );
}

describe('shopHistory', () => {
  it('is pure: the same input gives the same history, the input untouched', () => {
    const input = deepFreeze({
      fromLocalDate: LocalDate.addDays(FIXTURE_TODAY, -14),
      untilLocalDate: FIXTURE_TODAY,
      rosters: ANALYTICS_FIXTURE_ROSTERS,
      departures: ANALYTICS_FIXTURE_DEPARTURES,
      locations: ANALYTICS_FIXTURE_LOCATIONS,
      menu: [serviceFixture()],
      story: ANALYTICS_FIXTURE_VISITS,
      held: [],
      womenPercent: new Map(),
      timeZone: SHOP_ZONE,
    });
    const once = shopHistory(input);
    expect(once.visits.length).toBeGreaterThan(0);
    expect(shopHistory(input)).toEqual(once);
  });

  it('works the past, books today and tomorrow, and books further ahead', () => {
    expect(PAST.length).toBeGreaterThan(2000);
    expect(AHEAD.length).toBeGreaterThan(0);
    for (const [day, least] of [
      [TODAY, 3],
      [TOMORROW, 2],
    ] as const) {
      for (const schedule of SHOP.schedules) {
        if (windowsOn(SHOP, schedule.id, day).length === 0) continue;
        const booked = NEAR.filter(
          (visit) =>
            visit.localDate === day && visit.barberIds.includes(schedule.id),
        );
        expect({
          day,
          barber: schedule.id,
          booked: booked.length >= least,
        }).toEqual({ day, barber: schedule.id, booked: true });
      }
    }
  });

  it('works every past visit or marks it a no-show, and leaves every visit from today scheduled', () => {
    for (const visit of PAST) {
      expect([AttendanceState.Worked, AttendanceState.NoShow]).toContain(
        visit.seats[0]?.attendanceState,
      );
    }
    for (const visit of [...NEAR, ...AHEAD]) {
      expect(visit.seats[0]?.attendanceState).toBe(AttendanceState.Scheduled);
    }
  });

  it('leaves free every chair a journey books', () => {
    const held = Object.values(SHOP_ACTS).flatMap((act) =>
      act.callable === Callables.CommitBooking
        ? act.input.seats.map((seat) => ({
            act: act.operationId,
            seat,
            day: act.input.localDate,
          }))
        : [],
    );
    expect(held.length).toBeGreaterThan(0);
    for (const { act, seat, day } of held) {
      const length =
        SHOP.services.find((service) => service.id === seat.serviceId)
          ?.durationMinutes ?? 0;
      const taken = SHOP.visits.filter(
        (visit) =>
          visit.localDate === day &&
          visit.seats.some(
            (other) =>
              other.barberId === seat.barberId &&
              other.startMinutes < seat.startMinutes + length &&
              seat.startMinutes < other.startMinutes + other.durationMinutes,
          ),
      );
      expect({ act, taken: taken.map((visit) => visit.id) }).toEqual({
        act,
        taken: [],
      });
    }
  });

  it('books nothing after «now»: every visit and client is on the books before 09:00 today', () => {
    const now = SHOWCASE_CLOCK.nowUtcMs;
    const late = HISTORY.filter(
      (visit) => visit.bookedAtUtcMs === null || visit.bookedAtUtcMs > now,
    );
    expect(late.map((visit) => visit.id)).toEqual([]);
    const firstBooked = new Map<string, number>();
    for (const visit of HISTORY) {
      const id = visit.ownerCustomerId ?? '';
      firstBooked.set(
        id,
        Math.min(
          firstBooked.get(id) ?? Infinity,
          visit.bookedAtUtcMs ?? Infinity,
        ),
      );
    }
    const clients = SHOP.customers.filter((customer) =>
      customer.userId?.startsWith('u-regular-'),
    );
    expect(clients.length).toBeGreaterThan(500);
    for (const client of clients) {
      expect({
        id: client.id,
        early:
          client.createdAtUtcMs <= (firstBooked.get(client.id) ?? -Infinity),
      }).toEqual({
        id: client.id,
        early: true,
      });
    }
  });

  it('places every visit inside its barber’s offered hours on its day', () => {
    for (const visit of HISTORY) {
      const seat = visit.seats[0];
      if (seat === undefined)
        throw new Error(`a visit with no seat: ${visit.id}`);
      const inside = windowsOn(SHOP, seat.barberId, visit.localDate).some(
        (window) =>
          window.locationId === visit.locationId &&
          window.startMinutes <= visit.startMinutes &&
          visit.endMinutes <= window.endMinutes,
      );
      expect({ id: visit.id, inside }).toEqual({ id: visit.id, inside: true });
    }
  });

  it('never seats two clients in one chair, nor on a chair of the story', () => {
    const byDay = new Map<string, Appointment[]>();
    for (const visit of SHOP.visits) {
      const day = byDay.get(visit.localDate) ?? [];
      day.push(visit);
      byDay.set(visit.localDate, day);
    }
    for (const visit of HISTORY) {
      const clashes = (byDay.get(visit.localDate) ?? []).filter(
        (other) => other !== visit && overlaps(visit, other),
      );
      expect({
        id: visit.id,
        clashes: clashes.map((other) => other.id),
      }).toEqual({ id: visit.id, clashes: [] });
    }
  });

  it('books each visit ahead at the counter of the client’s last visit', () => {
    const byId = new Map(HISTORY.map((visit) => [visit.id, visit]));
    for (const visit of AHEAD) {
      const from =
        visit.bookedFromAppointmentId === null
          ? undefined
          : byId.get(visit.bookedFromAppointmentId);
      expect(from?.ownerCustomerId).toBe(visit.ownerCustomerId);
      expect(from === undefined ? null : from.localDate < TODAY).toBe(true);
      expect(visit.bookedAtUtcMs).toBeGreaterThan(from?.utcEpochMs ?? Infinity);
    }
  });

  it('keeps regulars: most clients come back at least three times', () => {
    const visitsOf = new Map<string, number>();
    for (const visit of PAST) {
      visitsOf.set(
        visit.ownerCustomerId ?? '',
        (visitsOf.get(visit.ownerCustomerId ?? '') ?? 0) + 1,
      );
    }
    const regulars = [...visitsOf.values()].filter((count) => count >= 3);
    expect(regulars.length / visitsOf.size).toBeGreaterThan(0.5);
  });
});
