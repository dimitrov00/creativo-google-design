import { describe, expect, it } from 'vitest';
import {
  ServiceLifecycle,
  ServiceSchedule,
  ServiceStatus,
} from '@creativo/domains/catalog/components';
import { SystemSource } from '@creativo/domains/identity/components';
import {
  LocationId,
  OperationId,
  ServiceId,
} from '@creativo/domains/foundation/primitives';
import { LogEvent } from '@creativo/domains/contracts/primitives';
import { Collections } from '@creativo/domains/contracts/entities';
import type { Service } from '@creativo/domains/catalog/entities';
import type { ShopLocation } from '@creativo/domains/scheduling/entities';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import {
  auditRowsOf,
  bodyOf,
  FIXTURE_NOW_UTC_MS,
  FIXTURE_TODAY,
  localDate,
  memoryStore,
  memoryTxPorts,
  pinnedNowUtcMs,
  sequentialIds,
  unwrapOk,
  utcMs,
} from '@creativo/domains/contracts/testing';
import {
  cents,
  locationFixture,
  serviceFixture,
} from '@creativo/domains/booking/testing';
import {
  foldServiceChanges,
  shopDaysOf,
} from './fold-service-changes.pipeline';

/*
 * The daily fold: every service whose scheduled change has come on every
 * shop's clock is rewritten as it stands that day — the slice emptied, one
 * audit row credited to the job — in ONE commit; nothing due writes
 * nothing.
 */

const CUT = ServiceId.of('cut');
const FADE = ServiceId.of('fade');
const TOMORROW = localDate('2026-09-29');

const stored = serviceFixture({ id: CUT });
const dueToday = (id: ServiceId, from = FIXTURE_TODAY): Service =>
  serviceFixture({
    id,
    ...ServiceSchedule.of(from, { ...stored, priceCents: cents(4200) }),
  });

function rig(
  services: readonly Service[],
  locations: readonly ShopLocation[] = [locationFixture()],
  nowUtcMs = FIXTURE_NOW_UTC_MS,
) {
  const store = memoryStore([
    ...services.map((service) => ({
      path: [Collections.Services, service.id],
      body: bodyOf(service),
    })),
    ...locations.map((location) => ({
      path: [Collections.Locations, location.id],
      body: bodyOf(location),
    })),
  ]);
  const tx = memoryTxPorts(store);
  const logged: { msg: string; fields: unknown }[] = [];
  const run = foldServiceChanges({
    ...tx,
    nowUtcMs: pinnedNowUtcMs(nowUtcMs),
    nextId: sequentialIds('fold'),
    log: (_level, msg, fields) => logged.push({ msg, fields }),
  });
  return { store, tx, logged, run };
}

describe('foldServiceChanges', () => {
  it('folds a change due today into the service, empties the slice, one row by the job', async () => {
    const { store, tx, logged, run } = rig([dueToday(CUT)]);
    expect(unwrapOk(await run())).toEqual({
      foldedServiceIds: [CUT],
      launchedServiceIds: [],
    });
    expect(store.get(`${Collections.Services}/${CUT}`)).toMatchObject({
      priceCents: 4200,
      ...ServiceSchedule.none(),
      writeOperationId: OperationId.of('fold-1'),
    });
    expect(auditRowsOf(tx.plans)).toEqual([
      expect.objectContaining({
        auditAction: 'CATALOG_SERVICE_CHANGED',
        actorSystemSource: SystemSource.ScheduledJob,
        recordedAtUtcMs: FIXTURE_NOW_UTC_MS,
      }),
    ]);
    expect(logged).toEqual([
      {
        msg: LogEvent.CatalogServiceChangesFolded,
        fields: {
          operationId: 'fold-1',
          foldedServiceIds: [CUT],
          launchedServiceIds: [],
        },
      },
    ]);
  });

  it('a change from tomorrow waits; a second run writes nothing', async () => {
    const { store, tx, run } = rig([dueToday(CUT), dueToday(FADE, TOMORROW)]);
    unwrapOk(await run());
    expect(unwrapOk(await run())).toEqual({
      foldedServiceIds: [],
      launchedServiceIds: [],
    });
    expect(store.get(`${Collections.Services}/${FADE}`)).toMatchObject({
      scheduledFromLocalDate: TOMORROW,
    });
    expect(tx.plans.filter((plan) => plan.length > 0)).toHaveLength(1);
  });

  it('waits while one shop is still on the day before (a zone behind)', async () => {
    const west = locationFixture({
      id: LocationId.of('loc-west'),
      timeZone: unwrapOk(ZonedTimeSystem.checkZone('America/New_York')),
    });
    // 01:00 on the 29th in Sofia is 18:00 on the 28th in New York.
    const sofiaPastMidnight = utcMs('2026-09-29T01:00:00.000+03:00');
    expect(shopDaysOf([locationFixture(), west], sofiaPastMidnight)).toEqual([
      TOMORROW,
      FIXTURE_TODAY,
    ]);
    const both = rig(
      [dueToday(CUT, TOMORROW)],
      [locationFixture(), west],
      sofiaPastMidnight,
    );
    expect(unwrapOk(await both.run())).toEqual({
      foldedServiceIds: [],
      launchedServiceIds: [],
    });
    const sofiaAlone = rig(
      [dueToday(CUT, TOMORROW)],
      [locationFixture()],
      sofiaPastMidnight,
    );
    expect(unwrapOk(await sofiaAlone.run())).toEqual({
      foldedServiceIds: [CUT],
      launchedServiceIds: [],
    });
  });

  it('with no shop stored there is no day: nothing folds', async () => {
    const { run } = rig([dueToday(CUT)], []);
    expect(unwrapOk(await run())).toEqual({
      foldedServiceIds: [],
      launchedServiceIds: [],
    });
  });
  it('lists an upcoming service on its launch day, once, by the job', async () => {
    const upcoming = (id: ServiceId, day: typeof FIXTURE_TODAY): Service =>
      serviceFixture({ id, ...ServiceLifecycle.upcoming(day) });
    const { store, tx, logged, run } = rig([
      upcoming(CUT, FIXTURE_TODAY),
      upcoming(FADE, TOMORROW),
    ]);
    expect(unwrapOk(await run())).toEqual({
      foldedServiceIds: [],
      launchedServiceIds: [CUT],
    });
    const launched = store.get(`${Collections.Services}/${CUT}`);
    expect(launched).toMatchObject({
      serviceStatus: ServiceStatus.Active,
      writeOperationId: OperationId.of('fold-1'),
    });
    expect(launched).not.toHaveProperty('launchLocalDate');
    expect(store.get(`${Collections.Services}/${FADE}`)).toMatchObject({
      serviceStatus: ServiceStatus.Upcoming,
      launchLocalDate: TOMORROW,
    });
    expect(auditRowsOf(tx.plans)).toEqual([
      expect.objectContaining({
        auditAction: 'CATALOG_SERVICE_CHANGED',
        actorSystemSource: SystemSource.ScheduledJob,
      }),
    ]);
    expect(logged).toHaveLength(1);
    expect(unwrapOk(await run())).toEqual({
      foldedServiceIds: [],
      launchedServiceIds: [],
    });
  });
});
