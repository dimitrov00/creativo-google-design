import { describe, expect, it } from 'vitest';
import {
  BlockKind,
  MinuteBlock,
} from '@creativo/domains/foundation/components';
import {
  BookingLifecycle,
  CancellationReason,
  CancellationReasonSet,
  Seat,
  SeatLabel,
  SeatOccupant,
} from '@creativo/domains/booking/components';
import {
  AppointmentId,
  BarberId,
  type LocalDate,
  SeatId,
} from '@creativo/domains/foundation/primitives';
import { BusyKey } from '@creativo/domains/scheduling/primitives';
import type { Appointment } from '@creativo/domains/booking/entities';
import { Collections } from '@creativo/domains/contracts/entities';
import { AppointmentIndexSystem } from '@creativo/domains/booking/indexing';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import {
  appointmentFixture,
  type AppointmentFixtureOverrides,
  seatFixture,
  barberBusyDayFixture,
  barberScheduleFixture,
  minuteCount,
  termsFixture,
} from '@creativo/domains/booking/testing';

import {
  appointmentMirrorFaults,
  busyProjectionFaults,
  chairClashes,
  seatedTwiceFaults,
  storeDelta,
} from './scheduling-invariants';
import {
  bodyOf,
  endMinute,
  FIXTURE_IDS,
  FIXTURE_NOW_UTC_MS,
  FIXTURE_TIME_ZONE,
  FIXTURE_TODAY,
  localDate,
  memoryStore,
  type MemoryStore,
  minute,
  unwrapOk,
} from '@creativo/domains/contracts/testing';

/*
 * The scheduling invariants are what the simulation beside the pipelines
 * leans on, so each one is shown to FAIL here: a check that can only answer
 * "holds" proves nothing about the write paths.
 */

const IVAN = FIXTURE_IDS.barber;
const PETAR = BarberId.of('b-petar');
const TOMORROW = localDate('2026-09-29');
const NO_KEYS: ReadonlySet<BusyKey> = new Set();

/** A 30-minute seat with Ivan at `start`, with optional pads around it — the client's own, or `guest`'s. */
function seat(
  id: string,
  start: number,
  barberId: BarberId = IVAN,
  setupMinutes = 0,
  cleanupMinutes = 0,
  guest: string | null = null,
): Seat {
  return seatFixture({
    seatId: SeatId.of(id),
    barberId,
    startMinutes: minute(start),
    terms: Seat.termsOf(
      termsFixture(2800, 30, setupMinutes, cleanupMinutes),
      null,
    ),
    ...(guest === null
      ? {}
      : { occupant: SeatOccupant.anonymous(unwrapOk(SeatLabel.parse(guest))) }),
  });
}

/** A visit whose mirrors and instant are derived from its seats. */
function visit(
  id: string,
  seats: readonly Seat[],
  overrides: AppointmentFixtureOverrides = {},
): Appointment {
  const day: LocalDate = overrides.localDate ?? FIXTURE_TODAY;
  const draft = AppointmentIndexSystem.withQueryKeys(
    appointmentFixture({
      id: AppointmentId.of(id),
      seats,
      ...overrides,
      localDate: day,
    }),
  );
  return {
    ...draft,
    utcEpochMs: unwrapOk(
      ZonedTimeSystem.toUtc(day, draft.startMinutes, FIXTURE_TIME_ZONE),
    ),
  };
}

function storeOf(
  appointments: readonly Appointment[],
  more: Parameters<typeof memoryStore>[0] = [],
): MemoryStore {
  return memoryStore([
    ...appointments.map((appointment) => ({
      path: [Collections.Appointments, appointment.id],
      body: bodyOf(appointment),
    })),
    ...more,
  ]);
}

function busyDay(blocks: readonly (readonly [number, number])[]) {
  const day = barberBusyDayFixture({
    blocks: blocks.map(([start, end]) =>
      MinuteBlock.of(minute(start), endMinute(end), BlockKind.Busy),
    ),
  });
  return { path: [Collections.BarberBusy, day.id], body: bodyOf(day) };
}

const CANCELLED = BookingLifecycle.cancel(
  FIXTURE_NOW_UTC_MS,
  CancellationReasonSet.of([CancellationReason.ClientUnwell]),
);

describe('chairClashes', () => {
  it('reports two live visits holding one barber at once', () => {
    const store = storeOf([
      visit('appt-a', [seat('seat-a', 600)]),
      visit('appt-b', [seat('seat-b', 615)]),
    ]);

    expect(chairClashes(store)).toEqual([
      {
        barberId: IVAN,
        localDate: FIXTURE_TODAY,
        appointmentId: 'appt-a',
        seatId: 'seat-a',
        chairTime: { startMinutes: 600, endMinutes: 630 },
        otherAppointmentId: 'appt-b',
        otherSeatId: 'seat-b',
        otherChairTime: { startMinutes: 615, endMinutes: 645 },
      },
    ]);
  });

  it('is silent for back-to-back visits, another barber, another day and a cancelled visit', () => {
    const store = storeOf([
      visit('appt-a', [seat('seat-a', 600)]),
      visit('appt-b', [seat('seat-b', 630)]),
      visit('appt-c', [seat('seat-c', 600, PETAR)]),
      visit('appt-d', [seat('seat-d', 600)], { localDate: TOMORROW }),
      visit('appt-e', [seat('seat-e', 600)], { lifecycle: CANCELLED }),
    ]);

    expect(chairClashes(store)).toEqual([]);
  });

  it('keeps unrelated visits the barber’s turnaround apart', () => {
    const turnaround = {
      path: [Collections.BarberSchedules, IVAN],
      body: bodyOf(
        barberScheduleFixture({ turnaroundMinutes: minuteCount(10) }),
      ),
    };
    const fiveApart = storeOf(
      [
        visit('appt-a', [seat('seat-a', 600)]),
        visit('appt-b', [seat('seat-b', 635)]),
      ],
      [turnaround],
    );
    const tenApart = storeOf(
      [
        visit('appt-a', [seat('seat-a', 600)]),
        visit('appt-b', [seat('seat-b', 640)]),
      ],
      [turnaround],
    );

    expect(chairClashes(fiveApart)).toHaveLength(1);
    expect(chairClashes(tenApart)).toEqual([]);
  });

  it('judges visits on chair time — the setup and cleanup around the sold slot', () => {
    const store = storeOf([
      visit('appt-a', [seat('seat-a', 600, IVAN, 0, 10)]),
      visit('appt-b', [seat('seat-b', 635)]),
    ]);

    expect(chairClashes(store)).toMatchObject([
      {
        chairTime: { startMinutes: 600, endMinutes: 640 },
        otherChairTime: { startMinutes: 635, endMinutes: 665 },
      },
    ]);
  });

  it('judges the seats of one visit on their sold slots only', () => {
    const padsTouch = storeOf([
      visit('appt-a', [
        seat('seat-a', 600, IVAN, 0, 10),
        seat('seat-b', 630, IVAN, 0, 10),
      ]),
    ]);
    const soldOverlap = storeOf([
      visit('appt-a', [seat('seat-a', 600), seat('seat-b', 615)]),
    ]);

    expect(chairClashes(padsTouch)).toEqual([]);
    expect(chairClashes(soldOverlap)).toMatchObject([
      { appointmentId: 'appt-a', otherAppointmentId: 'appt-a' },
    ]);
  });
});

describe('seatedTwiceFaults', () => {
  it('reports one person of a visit sold two chairs at once, whoever the barbers are', () => {
    const own = storeOf([
      visit('appt-a', [seat('seat-a', 600), seat('seat-b', 615, PETAR)]),
    ]);
    const guest = storeOf([
      visit('appt-a', [
        seat('seat-a', 600, IVAN, 0, 0, 'Kid'),
        seat('seat-b', 615, PETAR, 0, 0, 'Kid'),
      ]),
    ]);

    expect(seatedTwiceFaults(own)).toEqual([
      `appointments/appt-a: account:${FIXTURE_IDS.client} sits in two chairs at once — seat-a 600–630 and seat-b 615–645`,
    ]);
    expect(seatedTwiceFaults(guest)).toEqual([
      'appointments/appt-a: guest:Kid sits in two chairs at once — seat-a 600–630 and seat-b 615–645',
    ]);
  });

  it('is silent for one person one after another, two people side by side, pads that overlap and a cancelled visit', () => {
    const store = storeOf([
      visit('appt-a', [seat('seat-a', 600), seat('seat-b', 630, PETAR)]),
      visit('appt-b', [
        seat('seat-c', 700, IVAN, 0, 0, 'Kid'),
        seat('seat-d', 700, PETAR, 0, 0, 'Dad'),
        seat('seat-e', 700, BarberId.of('b-maria')),
      ]),
      visit('appt-c', [
        seat('seat-f', 800, IVAN, 0, 10),
        seat('seat-g', 830, PETAR, 10, 0),
      ]),
      visit('appt-d', [seat('seat-h', 900), seat('seat-i', 900, PETAR)], {
        lifecycle: CANCELLED,
      }),
    ]);

    expect(seatedTwiceFaults(store)).toEqual([]);
  });

  it('judges a visit alone — one account’s two visits are not held against each other', () => {
    const store = storeOf([
      visit('appt-a', [seat('seat-a', 600)]),
      visit('appt-b', [seat('seat-b', 600, PETAR)]),
    ]);

    expect(seatedTwiceFaults(store)).toEqual([]);
  });
});

describe('busyProjectionFaults', () => {
  const key = BusyKey.of(IVAN, FIXTURE_TODAY);
  const awaiting: ReadonlySet<BusyKey> = new Set([key]);
  const booked = [visit('appt-a', [seat('seat-a', 600)])];

  it('holds for a projection equal to the rebuild, and for no document on an empty day', () => {
    expect(
      busyProjectionFaults(
        storeOf(booked, [busyDay([[600, 630]])]),
        FIXTURE_TIME_ZONE,
        NO_KEYS,
      ),
    ).toEqual([]);
    expect(
      busyProjectionFaults(storeOf([]), FIXTURE_TIME_ZONE, NO_KEYS),
    ).toEqual([]);
  });

  it('reports live chair time the projection does not show — awaited rebuild or not', () => {
    const missing = storeOf(booked);
    const short = storeOf(booked, [busyDay([[600, 615]])]);

    for (const store of [missing, short]) {
      expect(
        busyProjectionFaults(store, FIXTURE_TIME_ZONE, NO_KEYS),
      ).toHaveLength(1);
      expect(
        busyProjectionFaults(store, FIXTURE_TIME_ZONE, awaiting),
      ).toHaveLength(1);
    }
    expect(
      busyProjectionFaults(short, FIXTURE_TIME_ZONE, NO_KEYS)[0],
    ).toContain('live chair time [615–630]');
  });

  it('allows time a cancel or a move handed back only while its rebuild is awaited', () => {
    const stale = storeOf(booked, [
      busyDay([
        [600, 630],
        [700, 730],
      ]),
    ]);
    const orphan = storeOf(
      [visit('appt-a', [seat('seat-a', 600)], { lifecycle: CANCELLED })],
      [busyDay([[600, 630]])],
    );

    for (const store of [stale, orphan]) {
      expect(busyProjectionFaults(store, FIXTURE_TIME_ZONE, awaiting)).toEqual(
        [],
      );
      expect(
        busyProjectionFaults(store, FIXTURE_TIME_ZONE, NO_KEYS),
      ).toHaveLength(1);
    }
  });

  it('reports a day off its key, off its first instant or with untidy blocks', () => {
    const day = barberBusyDayFixture();
    const at = [Collections.BarberBusy, day.id];
    const wrongBarber = storeOf(booked, [
      { path: at, body: bodyOf({ ...day, barberId: PETAR }) },
    ]);
    const wrongInstant = storeOf(booked, [
      { path: at, body: bodyOf({ ...day, utcEpochMs: FIXTURE_NOW_UTC_MS }) },
    ]);
    const touching = storeOf(
      [
        visit('appt-a', [seat('seat-a', 600)]),
        visit('appt-b', [seat('seat-b', 630)]),
      ],
      [
        busyDay([
          [600, 630],
          [630, 660],
        ]),
      ],
    );

    for (const store of [wrongBarber, wrongInstant, touching]) {
      expect(
        busyProjectionFaults(store, FIXTURE_TIME_ZONE, awaiting),
      ).toHaveLength(1);
    }
  });
});

describe('appointmentMirrorFaults', () => {
  const consistent = visit('appt-a', [
    seat('seat-a', 600),
    seat('seat-b', 630, PETAR),
  ]);

  it('holds for a visit whose mirrors are what its seats derive', () => {
    expect(
      appointmentMirrorFaults(storeOf([consistent]), FIXTURE_TIME_ZONE),
    ).toEqual([]);
  });

  it.each([
    ['no seats', { ...consistent, seats: [] }],
    ['a busy key left on the old day', { ...consistent, localDate: TOMORROW }],
    ['a barber missing from the mirror', { ...consistent, barberIds: [IVAN] }],
    [
      'an envelope that is not the seats’',
      { ...consistent, endMinutes: endMinute(630) },
    ],
    [
      'an instant that is not the start',
      { ...consistent, utcEpochMs: FIXTURE_NOW_UTC_MS },
    ],
  ])('reports %s', (_what, broken) => {
    expect(
      appointmentMirrorFaults(storeOf([broken]), FIXTURE_TIME_ZONE).length,
    ).toBeGreaterThan(0);
  });
});

describe('storeDelta', () => {
  it('names what a step created, rewrote and deleted, and nothing for an untouched store', () => {
    const store = storeOf([
      visit('appt-a', [seat('seat-a', 600)]),
      visit('appt-b', [seat('seat-b', 700)]),
    ]);
    const before = new Map(store);

    expect(storeDelta(before, store)).toEqual({
      created: [],
      rewritten: [],
      deleted: [],
    });

    store.set('appointments/appt-c', bodyOf(visit('appt-c', [seat('s', 800)])));
    store.set('appointments/appt-a', { ...store.get('appointments/appt-a') });
    store.delete('appointments/appt-b');

    expect(storeDelta(before, store)).toEqual({
      created: ['appointments/appt-c'],
      rewritten: ['appointments/appt-a'],
      deleted: ['appointments/appt-b'],
    });
  });
});
