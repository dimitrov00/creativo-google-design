import { guardedReads } from '../internal/observe';
import {
  memoryClockPorts,
  recordingTelemetry,
} from '@creativo/domains/contracts/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocs, setDoc } from 'firebase/firestore';
import { firstValueFrom } from 'rxjs';
import { LocationId, Result } from '@creativo/domains/foundation/primitives';
import {
  createEmulatorTestEnv,
  modularFirestore,
} from '../testing/emulator-test-env';
import { catalogReadPorts, locationLoadPorts } from './catalog.adapter';

/** Enough of a stored catalogue body for every query here. */
const service = (
  categoryId: string,
  serviceStatus: string,
  sortOrder: number,
) => ({
  name: { en: 'Haircut', bg: 'Подстригване' },
  categoryId,
  serviceStatus,
  sortOrder,
});

describe('catalogReadPorts (emulator)', () => {
  let testEnv: RulesTestEnvironment;

  const anonymous = () =>
    catalogReadPorts(
      modularFirestore(testEnv.unauthenticatedContext()),
      memoryClockPorts(),
      guardedReads(recordingTelemetry()),
    );

  beforeAll(async () => {
    testEnv = await createEmulatorTestEnv('demo-firestore-catalog');
  });

  afterAll(async () => {
    await testEnv.cleanup();
  });

  beforeEach(async () => {
    await testEnv.clearFirestore();
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = modularFirestore(ctx);
      await setDoc(
        doc(db, 'services', 'svc-active-cat1'),
        service('cat-1', 'ACTIVE', 1),
      );
      await setDoc(
        doc(db, 'services', 'svc-active-cat2'),
        service('cat-2', 'ACTIVE', 0),
      );
      await setDoc(
        doc(db, 'services', 'svc-archived'),
        service('cat-1', 'ARCHIVED', 2),
      );
      await setDoc(doc(db, 'serviceCategories', 'cat-2'), { sortOrder: 2 });
      await setDoc(doc(db, 'serviceCategories', 'cat-1'), { sortOrder: 1 });
      await setDoc(doc(db, 'barbers', 'ivan'), {
        locationIds: ['loc-center'],
        barberStatus: 'PUBLIC',
        sortOrder: 1,
      });
      await setDoc(doc(db, 'barbers', 'niko'), {
        locationIds: ['loc-mladost'],
        barberStatus: 'PUBLIC',
        sortOrder: 2,
      });
      await setDoc(doc(db, 'barbers', 'gone'), {
        locationIds: ['loc-center'],
        barberStatus: 'DEPARTED',
        sortOrder: 0,
      });
      await setDoc(doc(db, 'locations', 'loc-center'), {
        locationStatus: 'ACTIVE',
        sharedResources: [],
        resourceRevision: 0,
        sortOrder: 1,
      });
      await setDoc(doc(db, 'locationClosures', 'loc-center__2026-09-28'), {
        locationId: 'loc-center',
        localDate: '2026-09-28',
        utcEpochMs: 1790542800000,
        writeOperationId: null,
      });
      await setDoc(doc(db, 'locations', 'loc-hidden'), {
        locationStatus: 'HIDDEN',
        sharedResources: [],
        resourceRevision: 0,
        sortOrder: 0,
      });
    });
  });

  it('lets an anonymous (unauthenticated) visitor read the catalogue, the body as stored', async () => {
    const services = await firstValueFrom(anonymous().observeServices());

    expect(services.ok && services.value[0]).toEqual({
      id: 'svc-active-cat2',
      ...service('cat-2', 'ACTIVE', 0),
    });
  });

  it('lists the active services of every category, the archived one left out — index #2', async () => {
    const everything = await firstValueFrom(anonymous().observeServices());

    expect(everything.ok && everything.value.map((s) => s.id)).toEqual([
      'svc-active-cat2',
      'svc-active-cat1',
    ]);
  });

  it('lists the public barbers of every shop — index #4', async () => {
    const everyone = await firstValueFrom(anonymous().observeBarbers());

    expect(everyone.ok && everyone.value.map((b) => b.id)).toEqual([
      'ivan',
      'niko',
    ]);
  });

  it('lists the categories by sortOrder and the listed shops only — index #5', async () => {
    const ports = anonymous();

    const categories = await firstValueFrom(ports.observeCategories());
    const shops = await firstValueFrom(ports.observeLocations());

    expect(categories.ok && categories.value.map((c) => c.id)).toEqual([
      'cat-1',
      'cat-2',
    ]);
    expect(shops.ok && shops.value.map((l) => l.id)).toEqual(['loc-center']);
    expect(shops.ok && shops.value[0]).toMatchObject({
      closedDates: ['2026-09-28'],
    });
  });

  it('loads one shop by id once, the body as stored, a hidden one too — and null for an id naming no shop', async () => {
    const ports = locationLoadPorts(
      modularFirestore(testEnv.unauthenticatedContext()),
      guardedReads(recordingTelemetry()),
    );

    const center = await ports.loadLocation(LocationId.of('loc-center'));
    const hidden = await ports.loadLocation(LocationId.of('loc-hidden'));
    const nowhere = await ports.loadLocation(LocationId.of('loc-nowhere'));

    expect(center).toEqual(
      Result.ok({
        id: 'loc-center',
        locationStatus: 'ACTIVE',
        sharedResources: [],
        resourceRevision: 0,
        sortOrder: 1,
      }),
    );
    expect(hidden).toEqual(
      Result.ok({
        id: 'loc-hidden',
        locationStatus: 'HIDDEN',
        sharedResources: [],
        resourceRevision: 0,
        sortOrder: 0,
      }),
    );
    expect(nowhere).toEqual(Result.ok(null));
  });

  it('denies writes through the rules (public read, no client write)', async () => {
    const clientDb = modularFirestore(
      testEnv.authenticatedContext('client-1', { roles: ['client'] }),
    );

    const owner = modularFirestore(
      testEnv.authenticatedContext('owner', { roles: ['admin'] }),
    );
    const publicDb = modularFirestore(testEnv.unauthenticatedContext());
    const day = 'loc-center__2026-09-28';
    await expect(
      getDoc(doc(publicDb, 'resourceDays', day)),
    ).resolves.toBeTruthy();
    await expect(
      getDocs(collection(publicDb, 'resourceDays')),
    ).rejects.toBeTruthy();
    await expect(
      setDoc(doc(owner, 'resourceDays', day), { blocks: [] }),
    ).rejects.toBeTruthy();
    await expect(
      setDoc(doc(owner, 'locationClosures', 'direct'), {
        locationId: 'loc-center',
      }),
    ).rejects.toBeTruthy();
    await expect(
      setDoc(
        doc(clientDb, 'services', 'svc-hacked'),
        service('cat-1', 'ACTIVE', 9),
      ),
    ).rejects.toBeTruthy();
  });
});
