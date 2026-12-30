import type { Firestore } from 'firebase-admin/firestore';
import { vi } from 'vitest';
import { BarberStatus } from '@creativo/domains/team/components';
import { LocationStatus } from '@creativo/domains/scheduling/components';
import { ServiceStatus } from '@creativo/domains/catalog/components';
import {
  BarberId,
  LocationId,
  ServiceId,
} from '@creativo/domains/foundation/primitives';
import { RepositoryError } from '@creativo/domains/contracts/errors';
import { Collections } from '@creativo/domains/contracts/entities';
import {
  barberFixture,
  locationFixture,
  serviceFixture,
} from '@creativo/domains/booking/testing';
import {
  FIXTURE_IDS,
  FIXTURE_TODAY,
  FIXTURE_NOW_UTC_MS,
} from '@creativo/domains/contracts/testing';
import { createProjectionFirestore } from '../test-support/fake-projection-firestore';
import { firestoreCatalogPorts } from './firestore-catalog.adapter';
import { bodyOf } from './store-answer';

/*
 * The catalogue's server reads, over the in-memory Admin SDK: bodies spread
 * as stored (the document IS the entity minus `id`), positions preserved, an
 * id that could not name a document never read, the listed catalogue on the
 * root status keys, and a failure answered as a value.
 */

const RETIRED = ServiceId.of('svc-retired');
const HIDDEN = LocationId.of('loc-hidden');
const NIKO = BarberId.of('b-niko');

function seeded() {
  return createProjectionFirestore({
    [`${Collections.Services}/${FIXTURE_IDS.service}`]:
      bodyOf(serviceFixture()),
    [`${Collections.Services}/${RETIRED}`]: bodyOf(
      serviceFixture({ id: RETIRED, serviceStatus: ServiceStatus.Archived }),
    ),
    [`${Collections.Locations}/${FIXTURE_IDS.location}`]:
      bodyOf(locationFixture()),
    [`${Collections.Locations}/${HIDDEN}`]: bodyOf(
      locationFixture({ id: HIDDEN, locationStatus: LocationStatus.Hidden }),
    ),
    [`${Collections.Barbers}/${FIXTURE_IDS.barber}`]: bodyOf(barberFixture()),
    [`${Collections.Barbers}/${NIKO}`]: bodyOf(
      barberFixture(
        { id: NIKO },
        {
          barberStatus: BarberStatus.StaffOnly,
          barberStatusChangedAtUtcMs: FIXTURE_NOW_UTC_MS,
        },
      ),
    ),
  });
}

describe('firestoreCatalogPorts.loadCatalog', () => {
  it('reads the named services in ONE getAll, positions preserved, and the named shop — as stored', async () => {
    const fake = seeded();
    const getAll = vi.spyOn(fake.db, 'getAll');
    const ports = firestoreCatalogPorts(fake.db as unknown as Firestore);
    const answer = await ports.loadCatalog(
      [FIXTURE_IDS.service, ServiceId.of('svc-nope'), RETIRED],
      FIXTURE_IDS.location,
    );
    expect(answer).toEqual({
      ok: true,
      value: {
        services: [
          serviceFixture(),
          null,
          serviceFixture({
            id: RETIRED,
            serviceStatus: ServiceStatus.Archived,
          }),
        ],
        location: locationFixture(),
      },
    });
    expect(getAll).toHaveBeenCalledTimes(1);
  });

  it('reads a hidden shop as there, but not active — and a shop that is not there as nothing', async () => {
    const ports = firestoreCatalogPorts(seeded().db as unknown as Firestore);
    const hidden = await ports.loadCatalog([], HIDDEN);
    expect(hidden.ok && hidden.value.location).toEqual(
      locationFixture({ id: HIDDEN, locationStatus: LocationStatus.Hidden }),
    );
    const nowhere = await ports.loadCatalog([], LocationId.of('loc-nowhere'));
    expect(nowhere).toEqual({
      ok: true,
      value: { services: [], location: null },
    });
  });

  it('never reads an id that could not name a document, and answers it absent', async () => {
    const fake = seeded();
    const getAll = vi.spyOn(fake.db, 'getAll');
    const ports = firestoreCatalogPorts(fake.db as unknown as Firestore);
    const answer = await ports.loadCatalog(
      [ServiceId.of('__reserved__'), FIXTURE_IDS.service],
      LocationId.of('..'),
    );
    expect(answer.ok && answer.value.services).toEqual([
      null,
      serviceFixture(),
    ]);
    expect(answer.ok && answer.value.location).toBeNull();
    expect(getAll.mock.calls[0]).toHaveLength(1);
  });

  it('reads nothing when nothing is named', async () => {
    const fake = seeded();
    const getAll = vi.spyOn(fake.db, 'getAll');
    const collection = vi.spyOn(fake.db, 'collection');
    const ports = firestoreCatalogPorts(fake.db as unknown as Firestore);
    expect(await ports.loadCatalog([], null)).toEqual({
      ok: true,
      value: { services: [], location: null },
    });
    expect(getAll).not.toHaveBeenCalled();
    expect(collection).not.toHaveBeenCalled();
  });

  it('answers a read that throws as a value, the canonical code its reason', async () => {
    const fake = seeded();
    vi.spyOn(fake.db, 'getAll').mockRejectedValue(
      Object.assign(new Error('14 UNAVAILABLE'), { code: 14 }),
    );
    const ports = firestoreCatalogPorts(fake.db as unknown as Firestore);
    expect(await ports.loadCatalog([FIXTURE_IDS.service], null)).toEqual({
      ok: false,
      error: RepositoryError.readFailed(Collections.Services, 'unavailable'),
    });
  });
});

describe('firestoreCatalogPorts.listLiveBarberIds', () => {
  it('lists the STAFF_ONLY and PUBLIC barbers — a draft and a leaver are not live (team onboarding D3)', async () => {
    const fake = seeded();
    await fake.db
      .collection(Collections.Barbers)
      .doc('b-draft')
      .set(
        bodyOf(
          barberFixture(
            { id: BarberId.of('b-draft') },
            {
              barberStatus: BarberStatus.Draft,
              barberStatusChangedAtUtcMs: FIXTURE_NOW_UTC_MS,
              barberDraftTargetStatus: BarberStatus.Public,
            },
          ),
        ),
      );
    const ports = firestoreCatalogPorts(fake.db as unknown as Firestore);
    const answer = await ports.listLiveBarberIds();
    expect(answer.ok).toBe(true);
    if (answer.ok) {
      expect([...answer.value].sort()).toEqual(
        [FIXTURE_IDS.barber, NIKO].sort(),
      );
    }
  });
});

describe('firestoreCatalogPorts.loadListedCatalog', () => {
  it('reads every ACTIVE service and shop and every PUBLIC barber on the root status keys', async () => {
    const ports = firestoreCatalogPorts(seeded().db as unknown as Firestore);
    expect(await ports.loadListedCatalog(FIXTURE_TODAY)).toEqual({
      ok: true,
      value: {
        services: [serviceFixture()],
        locations: [locationFixture()],
        barbers: [barberFixture()],
      },
    });
  });

  it('answers a query that throws as a value', async () => {
    const fake = seeded();
    vi.spyOn(fake.db, 'collection').mockImplementation(() => {
      throw Object.assign(new Error('7 PERMISSION_DENIED'), { code: 7 });
    });
    const ports = firestoreCatalogPorts(fake.db as unknown as Firestore);
    const answer = await ports.loadListedCatalog(FIXTURE_TODAY);
    expect(answer).toEqual({
      ok: false,
      error: RepositoryError.readFailed(
        Collections.Services,
        'permission-denied',
      ),
    });
  });
});

describe('firestoreCatalogPorts.loadLocation (Phase 4a 4A-11)', () => {
  it('reads one shop by id as stored — a hidden one too — and a shop that is not there as nothing', async () => {
    const ports = firestoreCatalogPorts(seeded().db as unknown as Firestore);
    expect(await ports.loadLocation(FIXTURE_IDS.location)).toEqual({
      ok: true,
      value: locationFixture(),
    });
    expect(await ports.loadLocation(HIDDEN)).toEqual({
      ok: true,
      value: locationFixture({
        id: HIDDEN,
        locationStatus: LocationStatus.Hidden,
      }),
    });
    expect(await ports.loadLocation(LocationId.of('loc-nowhere'))).toEqual({
      ok: true,
      value: null,
    });
  });

  it('never reads an id that could not name a document, and answers it absent', async () => {
    const fake = seeded();
    const collection = vi.spyOn(fake.db, 'collection');
    const ports = firestoreCatalogPorts(fake.db as unknown as Firestore);
    for (const id of ['', 'a/b', '.', '..', '__reserved__']) {
      expect(await ports.loadLocation(LocationId.of(id))).toEqual({
        ok: true,
        value: null,
      });
    }
    expect(collection).not.toHaveBeenCalled();
  });

  it('answers a read that throws as a value naming the shop’s path, the canonical code its reason', async () => {
    const fake = seeded();
    vi.spyOn(fake.db, 'collection').mockImplementation(() => {
      throw Object.assign(new Error('14 UNAVAILABLE'), { code: 14 });
    });
    const ports = firestoreCatalogPorts(fake.db as unknown as Firestore);
    expect(await ports.loadLocation(FIXTURE_IDS.location)).toEqual({
      ok: false,
      error: RepositoryError.readFailed(
        `${Collections.Locations}/${FIXTURE_IDS.location}`,
        'unavailable',
      ),
    });
  });
});
