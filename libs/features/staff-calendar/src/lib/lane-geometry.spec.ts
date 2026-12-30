import { describe, expect, it } from 'vitest';
import {
  DayHours,
  ExceptionEffectRule,
  ShiftSegment,
} from '@creativo/domains/scheduling/components';
import { MinuteRange } from '@creativo/domains/foundation/components';
import {
  BarberId,
  LocalDate,
  LocationId,
  MinuteCount,
  ScheduleExceptionId,
  Weekday,
} from '@creativo/domains/foundation/primitives';
import {
  at,
  barberBusyDayFixture,
  barberScheduleFixture,
  locationFixture,
  scheduleExceptionFixture,
  until,
} from '@creativo/domains/booking/testing';
import { unwrapOk } from '@creativo/domains/contracts/testing';
import { laneGeometryOf } from './staff-day.store';

const IVAN = BarberId.of('ivan');
const MONDAY = unwrapOk(LocalDate.parse('2026-08-03'));
const CENTER = LocationId.of('loc-center');
/** Ivan's afternoon shop, hidden from the catalogue — no active shop row. */
const MLADOST = LocationId.of('loc-mladost');
/** An evening segment at a shop nobody authored: no document at all. */
const GHOST = LocationId.of('loc-ghost');

/** The day as the clock reads it: `HH:MM–HH:MM`, one per range. */
function asClock(ranges: readonly MinuteRange[]): readonly string[] {
  const clock = (minutes: number): string =>
    `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  return ranges.map(
    (range) => `${clock(range.startMinutes)}–${clock(range.endMinutes)}`,
  );
}

describe('laneGeometryOf', () => {
  // Owner, 2026-11-05: "the free time start is incorrect" — a hole began at
  // 11:45 after a cut ending 11:35, because the busy spans arrived padded by
  // the turnaround. The geometry carries them as stored and the turnaround
  // beside them; a new client's first minute is `bookableFrom`'s answer.
  it('keeps the busy spans unpadded and hands the turnaround over beside them', () => {
    const schedule = barberScheduleFixture({
      id: IVAN,
      turnaroundMinutes: unwrapOk(MinuteCount.of(10)),
      versions: [
        {
          seq: 1,
          effectiveFromLocalDate: unwrapOk(LocalDate.parse('2026-01-01')),
          effectiveToLocalDate: null,
          breaks: [],
          segments: [ShiftSegment.of(Weekday.Mon, CENTER, at(8), until(18))],
        },
      ],
    });
    const listed = [
      locationFixture({
        id: CENTER,
        openingHours: Array.from({ length: 7 }, () =>
          DayHours.open(at(8), until(20)),
        ),
      }),
    ];
    const busyDay = barberBusyDayFixture({ barberId: IVAN, localDate: MONDAY });

    const geometry = laneGeometryOf(
      IVAN,
      MONDAY,
      schedule,
      busyDay,
      null,
      listed,
    );

    expect(asClock(geometry.busy)).toEqual(['10:00–10:30']);
    expect(geometry.turnaround).toBe(10);
  });

  // The staff day draws only the shops the catalogue offers: a segment at a
  // hidden shop, or at one with no document, has no window — and the block
  // an exception carved out of that segment goes with it. A block drawn
  // over a window that is not there would be a rectangle over nothing.
  it('drops what a hidden shop’s day had blocked out too, with its windows', () => {
    const schedule = barberScheduleFixture({
      id: IVAN,
      turnaroundMinutes: MinuteCount.ZERO,
      versions: [
        {
          seq: 1,
          effectiveFromLocalDate: unwrapOk(LocalDate.parse('2026-01-01')),
          effectiveToLocalDate: null,
          breaks: [],
          segments: [
            ShiftSegment.of(Weekday.Mon, CENTER, at(8), until(12)),
            ShiftSegment.of(Weekday.Mon, MLADOST, at(14), until(18)),
            ShiftSegment.of(Weekday.Mon, GHOST, at(18), until(20)),
          ],
        },
      ],
    });
    const exception = scheduleExceptionFixture({
      id: ScheduleExceptionId.of('ivan__2026-08-03'),
      barberId: IVAN,
      localDate: MONDAY,
      locationId: CENTER,
      ...unwrapOk(
        ExceptionEffectRule.blocked([
          MinuteRange.of(at(10), until(10, 30)),
          MinuteRange.of(at(15), until(15, 30)),
        ]),
      ),
    });
    // Only the Center is listed: the hidden shop and the ghost are absent.
    const listed = [
      locationFixture({
        id: CENTER,
        openingHours: Array.from({ length: 7 }, () =>
          DayHours.open(at(8), until(20)),
        ),
      }),
    ];

    const geometry = laneGeometryOf(
      IVAN,
      MONDAY,
      schedule,
      null,
      exception,
      listed,
    );

    expect(asClock(geometry.rostered)).toEqual(['08:00–10:00', '10:30–12:00']);
    expect(asClock(geometry.blocks)).toEqual(['10:00–10:30']);
    expect(geometry.blocks[0]?.locationId).toBe(CENTER);
    expect(geometry.rostered[0]?.locationId).toBe(CENTER);

    // A block covering the entire offered shift still belongs to the
    // previous-diary comparison even when no bookable window remains.
    const blocked = laneGeometryOf(
      IVAN,
      MONDAY,
      schedule,
      null,
      scheduleExceptionFixture({
        id: exception.id,
        barberId: IVAN,
        localDate: MONDAY,
        locationId: CENTER,
        ...unwrapOk(
          ExceptionEffectRule.blocked([MinuteRange.of(at(8), until(12))]),
        ),
      }),
      listed,
    );
    expect(blocked.rostered).toEqual([]);
    expect(blocked.blocks).toEqual([
      {
        barberId: IVAN,
        locationId: CENTER,
        startMinutes: at(8),
        endMinutes: until(12),
      },
    ]);
  });

  // DEP-10: the lane's geometry is the roster's wall clock, and the lane
  // now carries it as it is — a window opening inside Sofia's
  // spring-forward gap (03:00 → 04:00 on 2026-03-29) opens at its own
  // 03:30, where the old instant round trip drew it from the gap's end.
  it('keeps a window opening inside the spring-forward gap at its own minute', () => {
    const sunday = unwrapOk(LocalDate.parse('2026-03-29'));
    const schedule = barberScheduleFixture({
      id: IVAN,
      turnaroundMinutes: MinuteCount.ZERO,
      versions: [
        {
          seq: 1,
          effectiveFromLocalDate: unwrapOk(LocalDate.parse('2026-01-01')),
          effectiveToLocalDate: null,
          breaks: [],
          segments: [
            ShiftSegment.of(Weekday.Sun, CENTER, at(3, 30), until(12)),
          ],
        },
      ],
    });
    const listed = [
      locationFixture({
        id: CENTER,
        openingHours: Array.from({ length: 7 }, () =>
          DayHours.open(at(0), until(24)),
        ),
      }),
    ];

    const geometry = laneGeometryOf(IVAN, sunday, schedule, null, null, listed);

    expect(asClock(geometry.rostered)).toEqual(['03:30–12:00']);
    expect(geometry.blocks).toEqual([]);
  });
});
