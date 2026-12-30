import { describe, expect, it } from 'vitest';
import {
  AppointmentId,
  BarberId,
  LocalDate,
  LocationId,
} from '@creativo/domains/foundation/primitives';
import { MinuteRange } from '@creativo/domains/foundation/components';
import { SeatOutcome } from '@creativo/domains/booking/components';
import { BookingStatus } from '@creativo/domains/booking/primitives';
import {
  deepFreeze,
  endMinute,
  FIXTURE_NOW_UTC_MS,
  FIXTURE_TODAY,
  minute,
} from '@creativo/domains/contracts/testing';
import { ScheduleFilterSystem } from './schedule-filter.system';

const visit = (id: string, bookingStatus: BookingStatus) => ({
  id,
  appointmentId: AppointmentId.of(id),
  bookingStatus,
});

describe('ScheduleFilterSystem.disrupted', () => {
  const ivan = BarberId.of('ivan');
  const niko = BarberId.of('niko');
  const first = { barberId: ivan, ...SeatOutcome.scheduled() };
  const second = { barberId: niko, ...SeatOutcome.scheduled() };
  const party = {
    id: AppointmentId.of('party'),
    locationId: LocationId.of('paused'),
    localDate: FIXTURE_TODAY,
    bookingStatus: BookingStatus.Confirmed,
    startMinutes: minute(660),
    seats: [first, second],
  };
  const closed = {
    barberId: ivan,
    appointments: [party],
    rostered: [],
    failed: false,
    rosterRead: true,
  };

  it('lists live bookings once in time order and never changes the read', () => {
    const early = {
      ...party,
      id: AppointmentId.of('early'),
      bookingStatus: BookingStatus.Pending,
      startMinutes: minute(590),
      seats: [second],
    };
    const lanes = deepFreeze([
      closed,
      { ...closed, barberId: niko, appointments: [party, early] },
    ]);
    const expected = [
      { ...early, disruptedBarberId: niko },
      { ...party, disruptedBarberId: ivan },
    ];
    expect(ScheduleFilterSystem.disrupted(lanes)).toEqual(expected);
    expect(ScheduleFilterSystem.disrupted(lanes)).toEqual(expected);
  });

  it('skips working chairs, failed and pending reads', () => {
    expect(
      ScheduleFilterSystem.disrupted([
        { ...closed, failed: true },
        { ...closed, rosterRead: false },
        { ...closed, rostered: [MinuteRange.of(minute(540), endMinute(960))] },
      ]),
    ).toEqual([]);
  });

  it('flags only the paused location and day, once per party, until the shop reopens', () => {
    const shop = {
      id: party.locationId,
      openingHours: [],
      closedDates: [party.localDate],
    };
    const working = {
      ...closed,
      rostered: [MinuteRange.of(minute(540), endMinute(960))],
      appointments: [
        party,
        {
          ...party,
          id: AppointmentId.of('elsewhere'),
          locationId: LocationId.of('open'),
        },
        {
          ...party,
          id: AppointmentId.of('tomorrow'),
          localDate: LocalDate.addDays(FIXTURE_TODAY, 1),
        },
        {
          ...party,
          id: AppointmentId.of('done'),
          bookingStatus: BookingStatus.Completed,
        },
      ],
    };
    const lanes = deepFreeze([working, { ...working, barberId: niko }]);
    const flagged = [{ ...party, disruptedBarberId: ivan }];
    expect(ScheduleFilterSystem.disrupted(lanes, [shop])).toEqual(flagged);
    expect(ScheduleFilterSystem.disrupted(lanes, [shop])).toEqual(flagged);
    expect(
      ScheduleFilterSystem.disrupted(lanes, [{ ...shop, closedDates: [] }]),
    ).toEqual([]);
  });

  it('drops finished, cancelled, reassigned and individually resolved seats', () => {
    const worked = {
      barberId: ivan,
      ...SeatOutcome.worked(FIXTURE_NOW_UTC_MS),
    };
    const appointments = [
      { ...party, bookingStatus: BookingStatus.Cancelled },
      { ...party, bookingStatus: BookingStatus.NoShow },
      { ...party, bookingStatus: BookingStatus.Completed },
      { ...party, seats: [second] },
      { ...party, seats: [worked, second] },
    ];
    expect(
      ScheduleFilterSystem.disrupted([{ ...closed, appointments }]),
    ).toEqual([]);
    const remaining = { ...party, seats: [worked, second] };
    expect(
      ScheduleFilterSystem.disrupted([
        { ...closed, appointments: [remaining] },
        { ...closed, barberId: niko, appointments: [remaining] },
      ]),
    ).toEqual([{ ...remaining, disruptedBarberId: niko }]);
  });
});

describe('ScheduleFilterSystem.shown — which visits the schedule draws', () => {
  const day = [
    visit('a', BookingStatus.Confirmed),
    visit('b', BookingStatus.Cancelled),
    visit('c', BookingStatus.Completed),
    visit('d', BookingStatus.NoShow),
    visit('e', BookingStatus.Cancelled),
  ];

  it('draws every visit, as the same array, while nothing is hidden', () => {
    expect(ScheduleFilterSystem.shown(day, [])).toBe(day);
  });

  it('leaves out the hidden states and keeps the rest in their order', () => {
    expect(
      ScheduleFilterSystem.shown(day, [
        BookingStatus.Cancelled,
        BookingStatus.NoShow,
      ]).map((v) => v.id),
    ).toEqual(['a', 'c']);
  });

  it('draws nothing when every state on the day is hidden', () => {
    expect(
      ScheduleFilterSystem.shown(day, [
        BookingStatus.Confirmed,
        BookingStatus.Cancelled,
        BookingStatus.Completed,
        BookingStatus.NoShow,
      ]),
    ).toEqual([]);
  });

  it('draws the kept visit whatever its state, in its place — and only it', () => {
    expect(
      ScheduleFilterSystem.shown(
        day,
        [BookingStatus.Cancelled, BookingStatus.NoShow],
        AppointmentId.of('b'),
      ).map((v) => v.id),
    ).toEqual(['a', 'b', 'c']);
  });

  it('keeps nothing extra when the kept visit is not on the day', () => {
    expect(
      ScheduleFilterSystem.shown(
        day,
        [BookingStatus.Cancelled],
        AppointmentId.of('zz'),
      ).map((v) => v.id),
    ).toEqual(['a', 'c', 'd']);
  });

  it('is pure: same input → same output, inputs untouched', () => {
    const visits = deepFreeze(day);
    const hidden = deepFreeze([BookingStatus.Cancelled]);
    const kept = AppointmentId.of('b');
    expect(ScheduleFilterSystem.shown(visits, hidden, kept)).toEqual(
      ScheduleFilterSystem.shown(visits, hidden, kept),
    );
  });
});
