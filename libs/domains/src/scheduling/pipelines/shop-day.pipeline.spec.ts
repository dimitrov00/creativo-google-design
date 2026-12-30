import { describe, expect, it } from 'vitest';
import { firstValueFrom, of } from 'rxjs';
import type { SchedulingReadPorts } from '@creativo/domains/scheduling/ports';
import type {
  BarberSchedule,
  ShopLocation,
} from '@creativo/domains/scheduling/entities';
import {
  CapacityEntry,
  DayHours,
} from '@creativo/domains/scheduling/components';
import {
  BarberId,
  MonthKey,
  LocationId,
  LocationClosureId,
  UtcEpochMs,
  MinuteCount,
  Result,
} from '@creativo/domains/foundation/primitives';
import { RepositoryError } from '@creativo/domains/contracts/errors';
import {
  BookingCartSystem,
  type DayDocsKey,
} from '@creativo/domains/booking/systems';
import {
  barberScheduleFixture,
  barberFixture,
  locationFixture,
} from '@creativo/domains/booking/testing';
import { localDate, unwrapOk } from '@creativo/domains/contracts/testing';
import { memorySchedulingReadPorts } from '@creativo/domains/scheduling/testing';
import { observeCapacityEntries, observeDayDocs } from './shop-day.pipeline';

/*
 * ONE SHOP DAY'S RAW STREAMS — the cases of the booking feature's former
 * `day-availability.spec.ts` (deleted in pass E, E-10) that pin the impure
 * half (which documents a day reads, as streams; the month documents of the
 * calendar's markers), restated on the pipeline they moved to. Which
 * documents is `BookingCartSystem.dayDocsKey`'s decision, pinned by its own
 * spec.
 */

const IVAN = BarberId.of('b-ivan');
const NIKO = BarberId.of('b-niko');
const CENTER = LocationId.of('loc-center');
const MLADOST = LocationId.of('loc-mladost');
const TUESDAY = localDate('2026-09-29');

function key(barberIds: readonly BarberId[]): DayDocsKey {
  return BookingCartSystem.dayDocsKey({
    localDate: TUESDAY,
    barbers: barberIds.map((id) => barberFixture({ id })),
    locationId: null,
    release: [],
    shops: [],
  });
}

/**
 * The scheduling double over these rosters, with the reads of a shop by id
 * counted and, when asked, one barber's roster read failing — the one
 * member a spec wraps.
 */
function ports(
  state: {
    readonly schedules?: readonly BarberSchedule[];
    readonly locations?: readonly ShopLocation[];
    readonly failing?: BarberId;
  } = {},
): SchedulingReadPorts & { readonly locationReads: () => number } {
  const base = memorySchedulingReadPorts({
    schedules: state.schedules ?? [],
    locations: state.locations ?? [],
  });
  let locationReads = 0;
  return {
    ...base,
    observeSchedule: (barberId) =>
      barberId === state.failing
        ? of(Result.err(RepositoryError.unavailable()))
        : base.observeSchedule(barberId),
    observeLocation: (locationId) => {
      locationReads += 1;
      return base.observeLocation(locationId);
    },
    locationReads: () => locationReads,
  };
}

describe('observeDayDocs — which documents a day reads', () => {
  it('reads every barber’s roster, busy day and exception, in the key’s order', async () => {
    const read = await firstValueFrom(
      observeDayDocs(
        ports({ schedules: [barberScheduleFixture()] }),
        key([NIKO, IVAN]),
      ),
    );

    expect(
      read.ok && read.value.barbers.map((barber) => barber.barberId),
    ).toEqual([IVAN, NIKO]);
    expect(read.ok && read.value.barbers[1]?.schedule).toBeNull();
  });

  it('fails the whole day when one barber’s read fails — never a grid that hides someone', async () => {
    const read = await firstValueFrom(
      observeDayDocs(
        ports({ schedules: [barberScheduleFixture()], failing: NIKO }),
        key([IVAN, NIKO]),
      ),
    );

    expect(read.ok).toBe(false);
  });

  it('answers an empty day for no barber, and reads a shop only when the key names one', async () => {
    const reads = ports();
    const read = await firstValueFrom(observeDayDocs(reads, key([])));

    expect(read.ok && read.value.barbers).toEqual([]);
    expect(reads.locationReads()).toBe(0);

    await firstValueFrom(
      observeDayDocs(reads, { ...key([IVAN]), namedLocationId: CENTER }),
    );
    expect(reads.locationReads()).toBe(1);
  });

  it('applies the exact holiday to the named shop on a move even without a listing', async () => {
    const shop = locationFixture({ id: CENTER });
    const read = memorySchedulingReadPorts({
      locations: [shop],
      closures: [
        {
          id: LocationClosureId.forDay(CENTER, TUESDAY),
          localDate: TUESDAY,
          locationId: CENTER,
          utcEpochMs: UtcEpochMs.EPOCH,
          writeOperationId: null,
        },
      ],
    });
    const asked = { ...key([]), namedLocationId: CENTER };
    const closed = unwrapOk(await firstValueFrom(observeDayDocs(read, asked)));
    expect(closed.namedLocation?.openingHours[1]).toEqual(DayHours.closed());
    const next = unwrapOk(
      await firstValueFrom(
        observeDayDocs(read, {
          ...asked,
          localDate: localDate('2026-09-30'),
        }),
      ),
    );
    expect(next.namedLocation).toEqual(shop);
    const failed = await firstValueFrom(
      observeDayDocs(
        {
          ...read,
          observeLocationClosure: () =>
            of(Result.err(RepositoryError.unavailable())),
        },
        asked,
      ),
    );
    expect(failed.ok).toBe(false);
  });

  it('answers the documents for the key it was asked, as read', async () => {
    const asked = key([IVAN]);
    const read = await firstValueFrom(
      observeDayDocs(ports({ schedules: [barberScheduleFixture()] }), asked),
    );
    expect(read.ok && read.value.key).toBe(asked);
    expect(read.ok && read.value.namedLocation).toBeNull();
    expect(read.ok && read.value.barbers[0]?.schedule).toEqual(
      barberScheduleFixture(),
    );
  });
});

describe('observeCapacityEntries — the calendar markers’ month documents', () => {
  const OCTOBER = localDate('2026-10-01');
  const free = (minutes: number) => unwrapOk(MinuteCount.of(minutes));
  const ENTRIES = [
    CapacityEntry.of(OCTOBER, IVAN, CENTER, free(120)),
    CapacityEntry.of(OCTOBER, NIKO, CENTER, free(60)),
    CapacityEntry.of(OCTOBER, IVAN, MLADOST, free(30)),
  ];

  it('collects the months’ entries, a month never rebuilt holding none', async () => {
    const october = MonthKey.of('2026-10');
    const read = await firstValueFrom(
      observeCapacityEntries(
        memorySchedulingReadPorts({
          capacityMonths: [{ id: october, month: october, entries: ENTRIES }],
        }),
        [MonthKey.of('2026-09'), october],
      ),
    );

    expect(read.ok && read.value).toEqual(ENTRIES);
  });

  it('reads nothing for no month', async () => {
    const read = await firstValueFrom(
      observeCapacityEntries(memorySchedulingReadPorts({}), []),
    );
    expect(read).toEqual(Result.ok([]));
  });
});
