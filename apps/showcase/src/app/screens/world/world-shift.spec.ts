import { OpeningState } from '@creativo/domains/scheduling/components';
import type { Appointment } from '@creativo/domains/booking/entities';
import {
  type BarberId,
  LocalDate,
  Weekday,
} from '@creativo/domains/foundation/primitives';
import { BusyKey } from '@creativo/domains/scheduling/primitives';
import { RosterSystem } from '@creativo/domains/scheduling/systems';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import {
  ANALYTICS_FIXTURE_BARBERS,
  ANALYTICS_FIXTURE_SHOPS,
} from '@creativo/domains/analytics/testing';
import {
  FIXTURE_NOW_UTC_MS,
  FIXTURE_TIME_ZONE,
  utcMs,
} from '@creativo/domains/contracts/testing';
import { DataState } from './frame-settings';
import { type Shop, shopOf } from './shop';
import { rotateWeekday, shiftInstant, shiftWorld } from './world-shift';

/** Monday 28 September 2026 → Tuesday 15 December 2026: a turn of one weekday, and EEST → EET. */
const DAYS = 78;
const SHOP = shopOf(DataState.LivedIn);
const MOVED = shiftWorld(SHOP, DAYS, FIXTURE_TIME_ZONE);

/** The barber's working windows on a day of `shop`: rostered hours, inside the shop's, minus breaks and departures. */
function windowsOn(shop: Shop, barberId: BarberId, localDate: LocalDate) {
  return RosterSystem.buildDayWindows({
    barberId,
    localDate,
    versions:
      shop.schedules.find((schedule) => schedule.id === barberId)?.versions ??
      [],
    exceptions: shop.exceptions.filter(
      (exception) => exception.barberId === barberId,
    ),
    shopHours: RosterSystem.shopHoursOn(shop.locations, localDate),
  });
}

describe('shiftWorld', () => {
  it('answers the world itself for a shift of 0', () => {
    expect(shiftWorld(SHOP, 0, FIXTURE_TIME_ZONE)).toBe(SHOP);
  });

  it('turns a weekday with the days, either way round', () => {
    expect(rotateWeekday(Weekday.Mon, DAYS)).toBe(Weekday.Tue);
    expect(rotateWeekday(Weekday.Sun, 1)).toBe(Weekday.Mon);
    expect(rotateWeekday(Weekday.Mon, -1)).toBe(Weekday.Sun);
    expect(rotateWeekday(Weekday.Wed, 14)).toBe(Weekday.Wed);
  });

  it('keeps an instant’s wall clock across a change of offset', () => {
    expect(shiftInstant(FIXTURE_NOW_UTC_MS, DAYS, FIXTURE_TIME_ZONE)).toBe(
      utcMs('2026-12-15T09:00:00+02:00'),
    );
  });

  it('moves every visit by the days, its keys and instant with it', () => {
    expect(MOVED.visits).toHaveLength(SHOP.visits.length);
    SHOP.visits.forEach((visit, i) => {
      const moved = MOVED.visits.at(i) as Appointment;
      const day = LocalDate.addDays(visit.localDate, DAYS);
      expect(moved.localDate).toBe(day);
      expect(moved.startMinutes).toBe(visit.startMinutes);
      expect(moved.busyKeys).toEqual(
        visit.barberIds.map((barber) => BusyKey.of(barber, day)),
      );
      const start = ZonedTimeSystem.toUtc(
        day,
        moved.startMinutes,
        FIXTURE_TIME_ZONE,
      );
      expect(start.ok && start.value).toBe(moved.utcEpochMs);
    });
  });

  it('moves a departure’s day, its id and its first instant', () => {
    SHOP.exceptions.forEach((exception, i) => {
      const moved = MOVED.exceptions.at(i);
      const day = LocalDate.addDays(exception.localDate, DAYS);
      expect(moved?.localDate).toBe(day);
      expect(moved?.id).toBe(BusyKey.of(exception.barberId, day));
      expect(moved?.utcEpochMs).toBe(
        ZonedTimeSystem.startOfLocalDay(day, FIXTURE_TIME_ZONE),
      );
    });
  });

  it('turns the opening hours: the centre’s closed Sunday is a closed Monday', () => {
    const centre = MOVED.locations.find(
      (location) => location.id === ANALYTICS_FIXTURE_SHOPS.centre,
    );
    expect(
      centre?.openingHours.map((day) => day.openingState === OpeningState.Open),
    ).toEqual([false, true, true, true, true, true, true]);
  });

  it.each([1, 2, 3, 4, 5, 6, DAYS, -DAYS])(
    'keeps each visit on a day its barbers work, the same hours and breaks, moved %i days',
    (days) => {
      const moved = shiftWorld(SHOP, days, FIXTURE_TIME_ZONE);
      for (const visit of SHOP.visits) {
        const day = LocalDate.addDays(visit.localDate, days);
        expect(LocalDate.weekday(day)).toBe(
          rotateWeekday(LocalDate.weekday(visit.localDate), days),
        );
        for (const barberId of visit.barberIds) {
          expect(windowsOn(moved, barberId, day)).toEqual(
            windowsOn(SHOP, barberId, visit.localDate),
          );
        }
      }
    },
  );

  it('keeps today’s visit inside Ivan’s working day', () => {
    const today = MOVED.visits.find((visit) => visit.id === 'an-today');
    if (today === undefined) throw new Error('the month has a visit today');
    expect(today.localDate).toBe('2026-12-15');
    expect(LocalDate.weekday(today.localDate)).toBe(Weekday.Tue);
    const windows = windowsOn(
      MOVED,
      ANALYTICS_FIXTURE_BARBERS.ivan,
      today.localDate,
    );
    expect(
      windows.some(
        (window) =>
          window.locationId === today.locationId &&
          window.startMinutes <= today.startMinutes &&
          today.endMinutes <= window.endMinutes,
      ),
    ).toBe(true);
  });
});
