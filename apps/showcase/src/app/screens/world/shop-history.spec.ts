import type { Appointment } from '@core/entities';
import { AttendanceState, type BarberId, LocalDate } from '@core/primitives';
import { RosterSystem } from '@core/systems';
import {
  ANALYTICS_FIXTURE_DEPARTURES,
  ANALYTICS_FIXTURE_LOCATIONS,
  ANALYTICS_FIXTURE_ROSTERS,
  ANALYTICS_FIXTURE_SHOPS,
  ANALYTICS_FIXTURE_VISITS,
  FIXTURE_TODAY,
  deepFreeze,
  serviceFixture,
} from '@core/testing';
import { DataState } from './frame-settings';
import { SHOP_ZONE, SHOWCASE_CLOCK } from './showcase-clock';
import { type Shop, shopOf } from './shop';
import { shopHistory } from './shop-history';

const SHOP = shopOf(DataState.LivedIn);
const TODAY = SHOWCASE_CLOCK.today;
const HISTORY = SHOP.visits.filter((visit) => visit.id.startsWith('h-'));
const PAST = HISTORY.filter((visit) => visit.localDate < TODAY);
const AHEAD = HISTORY.filter((visit) => visit.localDate >= TODAY);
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
      womenPercent: new Map(),
      timeZone: SHOP_ZONE,
    });
    const once = shopHistory(input);
    expect(once.visits.length).toBeGreaterThan(0);
    expect(shopHistory(input)).toEqual(once);
  });

  it('fills the past before today and books ahead only from the day after tomorrow', () => {
    expect(PAST.length).toBeGreaterThan(2000);
    expect(AHEAD.length).toBeGreaterThan(0);
    const tomorrow = LocalDate.addDays(TODAY, 1);
    for (const visit of AHEAD) expect(visit.localDate > tomorrow).toBe(true);
  });

  it('works every past visit or marks it a no-show, and leaves a booking ahead scheduled', () => {
    for (const visit of PAST) {
      expect([AttendanceState.Worked, AttendanceState.NoShow]).toContain(
        visit.seats[0]?.attendanceState,
      );
    }
    for (const visit of AHEAD) {
      expect(visit.seats[0]?.attendanceState).toBe(AttendanceState.Scheduled);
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
