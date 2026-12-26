import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  CapacityEntry,
  ExceptionEffectRule,
  DayHours,
  type ScheduleVersion,
  ShiftSegment,
} from '@creativo/domains/scheduling/components';
import { MinuteRange } from '@creativo/domains/foundation/components';
import {
  Weekday,
  BarberId,
  MonthKey,
  LocationId,
  LocalDate,
} from '@creativo/domains/foundation/primitives';
import {
  deepFreeze,
  endMinute,
  localDate,
  minute,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import { minuteCount } from '@creativo/domains/booking/testing';
import {
  type CapacityPlan,
  type CapacityPlanInput,
  CapacitySystem,
} from './capacity.system';

/*
 * The cases of apps/functions/src/lib/booking/capacity-plan.spec.ts (14) and
 * the legacy booking application lib's `capacity-document.spec.ts` (5 — shop
 * sums and narrowing, read through `CapacityEntry.freeMinutesOn`; deleted in
 * Phase 4b, ledger `docs/architecture/flips/phase-4b-delete.md` §11.1), COPIED
 * over plain structs while the legacy specs still ran against the shims. Plus
 * the replace-not-merge fold of §3.6 (`applyPlan`) proved against brute-force
 * filter + concat + sort.
 */

const B1 = BarberId.of('b1');
const LOC_A = LocationId.of('loc-a');
const LOC_B = LocationId.of('loc-b');
const k = localDate;
const m = minuteCount;
/** A month document's id — `YYYY-MM`. */
const month = (raw: string) => MonthKey.of(raw);

/** Mon-first: open six days 09:00–17:00, closed Sunday. 2026-08-03 is a Monday. */
function hours(opens = 9 * 60, closes = 17 * 60): readonly DayHours[] {
  return [
    ...Array.from({ length: 6 }, () =>
      DayHours.open(minute(opens), endMinute(closes)),
    ),
    DayHours.closed(),
  ];
}

const WORKDAYS = [
  Weekday.Mon,
  Weekday.Tue,
  Weekday.Wed,
  Weekday.Thu,
  Weekday.Fri,
  Weekday.Sat,
];

function schedule(
  segments: readonly {
    start: number;
    end: number;
    locationId: LocationId;
  }[],
  turnaroundMinutes = 0,
) {
  const version: ScheduleVersion = {
    seq: 1,
    effectiveFromLocalDate: k('2026-01-01'),
    effectiveToLocalDate: null,
    segments: WORKDAYS.flatMap((weekday) =>
      segments.map((segment) =>
        ShiftSegment.of(
          weekday,
          segment.locationId,
          minute(segment.start),
          endMinute(segment.end),
        ),
      ),
    ),
    breaks: [],
  };
  return { versions: [version], turnaroundMinutes: m(turnaroundMinutes) };
}

/** A wall-clock span of a shop day, as the minute ranges the projection stores. */
function busy(fromMinutes: number, toMinutes: number) {
  return MinuteRange.of(minute(fromMinutes), endMinute(toMinutes));
}

function input(overrides: Partial<CapacityPlanInput> = {}): CapacityPlanInput {
  return {
    barberId: B1,
    localDates: [k('2026-08-03')],
    schedule: schedule([{ start: 540, end: 1020, locationId: LOC_A }]),
    shops: [{ id: LOC_A, openingHours: hours() }],
    busy: [],
    exceptions: [],
    ...overrides,
  };
}

const plan = (overrides: Partial<CapacityPlanInput> = {}) =>
  CapacitySystem.planBarberCapacity(input(overrides));

/** The day's free minutes per shop, as the legacy contribution map read. */
function contributionOn(
  planned: CapacityPlan,
  onDay: string,
): Record<string, number> | null {
  const own = planned.entries.filter((entry) => entry.localDate === onDay);
  if (own.length === 0) return null;
  return Object.fromEntries(
    own.map((entry) => [entry.locationId, entry.freeMinutes]),
  );
}

describe('planBarberCapacity', () => {
  it('yields the full rostered minutes on an empty day', () => {
    expect(contributionOn(plan(), '2026-08-03')).toEqual({ 'loc-a': 480 });
  });

  it('pads busy with the turnaround on both sides before subtracting', () => {
    const planned = plan({
      schedule: schedule([{ start: 540, end: 1020, locationId: LOC_A }], 15),
      busy: [{ localDate: k('2026-08-03'), blocks: [busy(600, 660)] }],
    });
    // 480 − (60 busy + 15 either side) = 390.
    expect(contributionOn(planned, '2026-08-03')).toEqual({ 'loc-a': 390 });
  });

  it('clamps rostered time to the shop published hours', () => {
    const planned = plan({
      shops: [{ id: LOC_A, openingHours: hours(540, 780) }],
    });
    expect(contributionOn(planned, '2026-08-03')).toEqual({ 'loc-a': 240 });
  });

  it('splits a two-shop day per location', () => {
    const planned = plan({
      schedule: schedule([
        { start: 540, end: 780, locationId: LOC_A },
        { start: 840, end: 1020, locationId: LOC_B },
      ]),
      shops: [
        { id: LOC_A, openingHours: hours() },
        { id: LOC_B, openingHours: hours() },
      ],
    });
    expect(contributionOn(planned, '2026-08-03')).toEqual({
      'loc-a': 240,
      'loc-b': 180,
    });
  });

  // The archived-shop leak the adversarial review caught: an absent hours
  // entry means "no bound" to the roster, which must not let a retired
  // shop's chair sell unclamped hours into "any shop".
  it('drops segments at locations outside the active set entirely', () => {
    const planned = plan({
      schedule: schedule([
        { start: 540, end: 780, locationId: LOC_A },
        { start: 840, end: 1020, locationId: LocationId.of('loc-archived') },
      ]),
    });
    expect(contributionOn(planned, '2026-08-03')).toEqual({ 'loc-a': 240 });
  });

  it('deletes the entry for a day a published exception closes', () => {
    const planned = plan({
      exceptions: [
        {
          localDate: k('2026-08-03'),
          ...ExceptionEffectRule.closed(),
          dayBreakRanges: null,
        },
      ],
    });
    expect(contributionOn(planned, '2026-08-03')).toBeNull();
    expect(planned.localDates).toEqual(['2026-08-03']);
  });

  it('replaces the roster with an hours exception', () => {
    const planned = plan({
      exceptions: [
        {
          localDate: k('2026-08-03'),
          ...unwrapOk(ExceptionEffectRule.hours([busy(600, 720)])),
          dayBreakRanges: null,
        },
      ],
    });
    expect(contributionOn(planned, '2026-08-03')).toEqual({ 'loc-a': 120 });
  });

  it('deletes every entry when the barber has no roster at all', () => {
    const planned = plan({
      schedule: null,
      localDates: [k('2026-08-03'), k('2026-08-04')],
    });
    expect(contributionOn(planned, '2026-08-03')).toBeNull();
    expect(contributionOn(planned, '2026-08-04')).toBeNull();
    expect(planned.localDates).toEqual(['2026-08-03', '2026-08-04']);
  });

  it('deletes the entry for a fully booked day rather than keeping zeros', () => {
    const planned = plan({
      busy: [{ localDate: k('2026-08-03'), blocks: [busy(540, 1020)] }],
    });
    expect(contributionOn(planned, '2026-08-03')).toBeNull();
  });

  it('deletes the entry on the shop rest day', () => {
    // 2026-08-09 is a Sunday: shop closed, roster has no sunday segments.
    const planned = plan({ localDates: [k('2026-08-09')] });
    expect(contributionOn(planned, '2026-08-09')).toBeNull();
  });

  it('groups a month-straddling span into sorted month plans', () => {
    const months = CapacitySystem.byMonth(
      plan({
        localDates: [k('2026-08-31'), k('2026-09-01'), k('2026-09-02')],
      }),
    );
    expect(months.map((month) => month.month)).toEqual(['2026-08', '2026-09']);
    expect(months[0]?.localDates).toEqual(['2026-08-31']);
    expect(months[1]?.localDates).toEqual(['2026-09-01', '2026-09-02']);
    expect(months[1]?.entries.map((entry) => entry.localDate)).toEqual([
      '2026-09-01',
      '2026-09-02',
    ]);
  });
});

describe('localDatesBetween', () => {
  it('walks the range inclusively', () => {
    expect(
      CapacitySystem.localDatesBetween(k('2026-08-30'), k('2026-09-02')),
    ).toEqual({
      keys: ['2026-08-30', '2026-08-31', '2026-09-01', '2026-09-02'],
      truncated: false,
    });
  });

  it('flags truncation at 500 days instead of walking forever', () => {
    const result = CapacitySystem.localDatesBetween(
      k('2026-01-01'),
      k('2030-01-01'),
    );
    expect(result.keys).toHaveLength(500);
    expect(result.truncated).toBe(true);
  });
});

describe('horizonSpanEnd', () => {
  it('lands on the true last day of the following month', () => {
    // The failure this encodes: setUTCMonth(+1) on Jan 31 rolls THROUGH
    // short February and left its tail unmaterialized.
    expect(CapacitySystem.horizonSpanEnd(k('2026-01-31'))).toBe('2026-02-28');
    expect(CapacitySystem.horizonSpanEnd(k('2024-01-31'))).toBe('2024-02-29'); // leap
    expect(CapacitySystem.horizonSpanEnd(k('2026-12-31'))).toBe('2027-01-31'); // year roll
    expect(CapacitySystem.horizonSpanEnd(k('2026-10-15'))).toBe('2026-11-30'); // mid-month
  });
});

describe('the rollup’s read semantics (capacity-document)', () => {
  const ivan = BarberId.of('ivan');
  const stefan = BarberId.of('stefan');
  const center = LocationId.of('loc-center');
  const mladost = LocationId.of('loc-mladost');
  const day = k('2026-08-14');
  const entries = [
    CapacityEntry.of(day, ivan, center, m(240)),
    CapacityEntry.of(day, stefan, center, m(180)),
    CapacityEntry.of(day, stefan, mladost, m(60)),
  ];

  it('derives the month key from a shop day (LocalDate.monthKey)', () => {
    expect(LocalDate.monthKey(day)).toBe('2026-08');
  });

  it('sums every shop for "any shop"', () => {
    expect(
      CapacityEntry.freeMinutesOn(entries, day, [ivan, stefan], null),
    ).toBe(480);
  });

  it('narrows to one shop when a location is chosen', () => {
    expect(
      CapacityEntry.freeMinutesOn(entries, day, [ivan, stefan], mladost),
    ).toBe(60);
  });

  // The rollup stores per-barber contributions precisely so a barber the
  // catalog no longer lists stops counting immediately, without a sweep.
  it('counts only the barbers the caller names', () => {
    expect(CapacityEntry.freeMinutesOn(entries, day, [stefan], null)).toBe(240);
    expect(
      CapacityEntry.freeMinutesOn(entries, day, [BarberId.of('ghost')], null),
    ).toBe(0);
  });

  it('reads an absent day as zero', () => {
    expect(
      CapacityEntry.freeMinutesOn(entries, k('2026-08-15'), [ivan], null),
    ).toBe(0);
    expect(CapacityEntry.freeMinutesOn([], day, [ivan], null)).toBe(0);
  });
});

describe('applyPlan — the replace-not-merge fold (§3.6)', () => {
  const ivan = BarberId.of('ivan');
  const stefan = BarberId.of('stefan');

  it('drops the scope, merges the plan in place, leaves other barbers alone', () => {
    const stored = {
      month: month('2026-08'),
      entries: [
        CapacityEntry.of(k('2026-08-03'), ivan, LOC_A, m(100)),
        CapacityEntry.of(k('2026-08-03'), stefan, LOC_A, m(50)),
        CapacityEntry.of(k('2026-08-04'), ivan, LOC_B, m(30)),
        CapacityEntry.of(k('2026-08-05'), ivan, LOC_A, m(70)),
      ],
    };
    const replacement: CapacityPlan = {
      barberId: ivan,
      localDates: [k('2026-08-03'), k('2026-08-04')],
      entries: [CapacityEntry.of(k('2026-08-03'), ivan, LOC_B, m(200))],
    };
    expect(CapacitySystem.applyPlan(stored, replacement)).toEqual([
      CapacityEntry.of(k('2026-08-03'), ivan, LOC_B, m(200)),
      CapacityEntry.of(k('2026-08-03'), stefan, LOC_A, m(50)),
      // 2026-08-04 emptied: the ghost entry is gone, not zeroed.
      CapacityEntry.of(k('2026-08-05'), ivan, LOC_A, m(70)),
    ]);
  });

  it('seeds a month that does not exist yet with only its own entries', () => {
    const planned = plan({
      localDates: [k('2026-08-31'), k('2026-09-01')],
    });
    expect(
      CapacitySystem.applyPlan(
        { month: month('2026-09'), entries: [] },
        planned,
      ),
    ).toEqual([CapacityEntry.of(k('2026-09-01'), B1, LOC_A, m(480))]);
  });

  const barberArb = fc.constantFrom('ana', 'ana2', 'ivan', 'stefan');
  const shopArb = fc.constantFrom('loc-a', 'loc-b', 'loc-a2');
  const dayArb = fc.integer({ min: 1, max: 9 }).map((d) => k(`2026-08-0${d}`));
  const entryArb = fc
    .tuple(dayArb, barberArb, shopArb, fc.integer({ min: 1, max: 600 }))
    .map(([day, barber, shop, minutes]) =>
      CapacityEntry.of(
        day,
        BarberId.of(barber),
        LocationId.of(shop),
        m(minutes),
      ),
    );
  /** Sorted, one entry per key — what a stored month or a plan holds. */
  const canonical = (entries: readonly CapacityEntry[]) => {
    const seen = new Set<string>();
    return [...entries]
      .filter((entry) => {
        const key = CapacityEntry.keyOf(entry);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .sort(CapacityEntry.compare);
  };

  it('equals brute-force filter + concat + sort (property)', () => {
    fc.assert(
      fc.property(
        fc.array(entryArb, { maxLength: 20 }),
        barberArb,
        fc.array(dayArb, { maxLength: 5 }),
        fc.array(entryArb, { maxLength: 8 }),
        (stored, barber, scopeDays, planned) => {
          const barberId = BarberId.of(barber);
          const localDates = [...new Set(scopeDays)].sort();
          const doc = { month: month('2026-08'), entries: canonical(stored) };
          const replacement: CapacityPlan = {
            barberId,
            localDates,
            // A plan only ever holds its own barber's in-scope days.
            entries: canonical(
              planned
                .filter((entry) => localDates.includes(entry.localDate))
                .map((entry) => ({ ...entry, barberId })),
            ),
          };
          const brute = [
            ...doc.entries.filter(
              (entry) =>
                !(
                  entry.barberId === barberId &&
                  localDates.includes(entry.localDate)
                ),
            ),
            ...replacement.entries,
          ].sort(CapacityEntry.compare);
          expect(CapacitySystem.applyPlan(doc, replacement)).toEqual(brute);
        },
      ),
    );
  });

  it('is pure: same input → same output, inputs untouched', () => {
    const frozenInput = deepFreeze(
      input({
        localDates: [k('2026-08-04'), k('2026-08-03')],
        busy: [{ localDate: k('2026-08-03'), blocks: [busy(600, 660)] }],
      }),
    );
    const once = CapacitySystem.planBarberCapacity(frozenInput);
    expect(CapacitySystem.planBarberCapacity(frozenInput)).toEqual(once);
    const doc = deepFreeze({
      month: month('2026-08'),
      entries: [CapacityEntry.of(k('2026-08-03'), B1, LOC_B, m(5))],
    });
    expect(CapacitySystem.applyPlan(doc, once)).toEqual(
      CapacitySystem.applyPlan(doc, once),
    );
    expect(frozenInput.localDates).toEqual(['2026-08-04', '2026-08-03']);
    expect(once.localDates).toEqual(['2026-08-03', '2026-08-04']);
  });
});

describe('freeMinutesByDay — the booking calendar’s markers', () => {
  const IVAN = BarberId.of('b-ivan');
  const NIKO = BarberId.of('b-niko');
  const OCTOBER = k('2026-10-01');
  const SECOND = k('2026-10-02');
  // Out of the stored order on purpose: the system sorts a copy first.
  const ENTRIES = [
    CapacityEntry.of(OCTOBER, IVAN, LOC_B, m(30)),
    CapacityEntry.of(OCTOBER, NIKO, LOC_A, m(60)),
    CapacityEntry.of(OCTOBER, IVAN, LOC_A, m(120)),
  ];

  it('sums the free minutes of the barbers asked about, at the one shop asked about', () => {
    expect(
      CapacitySystem.freeMinutesByDay(ENTRIES, OCTOBER, SECOND, [IVAN], LOC_A),
    ).toEqual(
      new Map([
        [OCTOBER, 120],
        [SECOND, 0],
      ]),
    );
    expect(
      CapacitySystem.freeMinutesByDay(
        ENTRIES,
        OCTOBER,
        OCTOBER,
        [IVAN, NIKO],
        null,
      ),
    ).toEqual(new Map([[OCTOBER, 210]]));
  });

  it('holds every day of the run, in order — none for an inverted run, zero for nobody asked about', () => {
    expect([
      ...CapacitySystem.freeMinutesByDay(
        ENTRIES,
        k('2026-09-30'),
        SECOND,
        [IVAN],
        null,
      ),
    ]).toEqual([
      [k('2026-09-30'), 0],
      [OCTOBER, 150],
      [SECOND, 0],
    ]);
    expect(
      CapacitySystem.freeMinutesByDay(ENTRIES, SECOND, OCTOBER, [IVAN], null)
        .size,
    ).toBe(0);
    expect(
      CapacitySystem.freeMinutesByDay(ENTRIES, OCTOBER, OCTOBER, [], null),
    ).toEqual(new Map([[OCTOBER, 0]]));
  });

  it('is pure: same input → same output, inputs untouched', () => {
    const frozen = deepFreeze([...ENTRIES]);
    const barbers = deepFreeze([IVAN, NIKO]);
    const once = CapacitySystem.freeMinutesByDay(
      frozen,
      OCTOBER,
      SECOND,
      barbers,
      LOC_A,
    );
    expect(
      CapacitySystem.freeMinutesByDay(frozen, OCTOBER, SECOND, barbers, LOC_A),
    ).toEqual(once);
    expect(frozen).toEqual(ENTRIES);
  });
});

describe('sameEntries — does a rebuilt month equal the stored one', () => {
  const ivan = BarberId.of('ivan');
  const stefan = BarberId.of('stefan');
  /** Two separate arrays every time: equality is by field, never by reference. */
  const list = () => [
    CapacityEntry.of(k('2026-08-03'), ivan, LOC_A, m(100)),
    CapacityEntry.of(k('2026-08-03'), stefan, LOC_A, m(50)),
    CapacityEntry.of(k('2026-08-04'), ivan, LOC_B, m(30)),
  ];
  const withSecond = (entry: CapacityEntry) => {
    const out = list();
    out[1] = entry;
    return out;
  };

  it('is true for separate arrays whose entries match on all four fields', () => {
    expect(CapacitySystem.sameEntries(list(), list())).toBe(true);
  });

  it('is true for two empty lists', () => {
    expect(CapacitySystem.sameEntries([], [])).toBe(true);
  });

  it('is false when the lengths differ, an empty list against a full one included', () => {
    expect(CapacitySystem.sameEntries(list(), list().slice(0, 2))).toBe(false);
    expect(CapacitySystem.sameEntries([], list())).toBe(false);
    expect(CapacitySystem.sameEntries(list(), [])).toBe(false);
  });

  it('is false when one entry differs in any one field', () => {
    const differing = [
      CapacityEntry.of(k('2026-08-05'), stefan, LOC_A, m(50)),
      CapacityEntry.of(k('2026-08-03'), BarberId.of('petar'), LOC_A, m(50)),
      CapacityEntry.of(k('2026-08-03'), stefan, LOC_B, m(50)),
      CapacityEntry.of(k('2026-08-03'), stefan, LOC_A, m(51)),
    ];
    for (const entry of differing) {
      expect(CapacitySystem.sameEntries(list(), withSecond(entry))).toBe(false);
    }
  });

  it('is false for the same entries in another order — the comparison is by position', () => {
    expect(CapacitySystem.sameEntries(list(), [...list()].reverse())).toBe(
      false,
    );
  });

  it('is pure: same input → same output, inputs untouched', () => {
    const a = deepFreeze(list());
    const b = deepFreeze(list());
    expect(CapacitySystem.sameEntries(a, b)).toBe(true);
    expect(CapacitySystem.sameEntries(a, b)).toBe(true);
  });
});

describe('monthUnchanged — may a rebuild skip writing this month', () => {
  const ivan = BarberId.of('ivan');
  const entries = () => [
    CapacityEntry.of(k('2026-08-03'), ivan, LOC_A, m(100)),
  ];
  const stored = (raw = '2026-08', list = entries()) => ({
    month: month(raw),
    entries: list,
  });

  it('skips a month never stored whose rebuild holds nothing', () => {
    expect(CapacitySystem.monthUnchanged(null, month('2026-08'), [])).toBe(
      true,
    );
  });

  it('writes a month never stored whose rebuild holds entries', () => {
    expect(
      CapacitySystem.monthUnchanged(null, month('2026-08'), entries()),
    ).toBe(false);
  });

  it('skips a stored month of the same id and equal entries', () => {
    expect(
      CapacitySystem.monthUnchanged(stored(), month('2026-08'), entries()),
    ).toBe(true);
  });

  it('writes a stored month whose entries changed', () => {
    expect(
      CapacitySystem.monthUnchanged(stored(), month('2026-08'), [
        CapacityEntry.of(k('2026-08-03'), ivan, LOC_A, m(90)),
      ]),
    ).toBe(false);
  });

  it('writes a stored month whose `month` field is wrong — the TTL is stamped from it', () => {
    expect(
      CapacitySystem.monthUnchanged(
        stored('2026-07'),
        month('2026-08'),
        entries(),
      ),
    ).toBe(false);
  });

  it('writes a stored month that the rebuild empties', () => {
    expect(CapacitySystem.monthUnchanged(stored(), month('2026-08'), [])).toBe(
      false,
    );
  });
});
