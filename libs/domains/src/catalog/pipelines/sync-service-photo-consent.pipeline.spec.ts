import { describe, expect, it } from 'vitest';
import {
  CustomerPhotoConsent,
  PhotoConsent,
  PhotoConsentSource,
} from '@creativo/domains/customers/components';
import { ErasureLifecycle } from '@creativo/domains/governance/components';
import { ServicePhotoLifecycle } from '@creativo/domains/catalog/components';
import { StoredObjectFacts } from '@creativo/domains/contracts/components';
import { RepositoryError } from '@creativo/domains/contracts/errors';
import {
  CustomerId,
  Result,
  ServicePhotoId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { LogEvent } from '@creativo/domains/contracts/primitives';
import { Collections } from '@creativo/domains/contracts/entities';
import type { Customer } from '@creativo/domains/customers/entities';
import type { ServicePhoto } from '@creativo/domains/catalog/entities';
import {
  bodyOf,
  FIXTURE_IDS,
  FIXTURE_NOW_UTC_MS,
  memoryStore,
  memoryTxPorts,
  unwrapErr,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import { customerFixture } from '@creativo/domains/identity/testing';
import {
  FIXTURE_VISIT_PHOTO_ID,
  servicePhotoFixture,
  storeClientServicePhotoPorts,
  visitPhotoFixture,
} from '@creativo/domains/catalog/testing';
import {
  CLIENT_GALLERY_LIMIT,
  type ServicePhotoConsentEvent,
  syncServicePhotoConsent,
} from './sync-service-photo-consent.pipeline';

/*
 * `syncServicePhotoConsent`: the trigger on a client record. When whether
 * the client's photos may be public changes, each gallery photo of theirs
 * on the other side moves — published from the visit's picture copied bare
 * to its public path, or taken back onto the visit's picture with its
 * public copy deleted. Any other write moves nothing.
 */

const RECORD = FIXTURE_IDS.customer;
const CUT = FIXTURE_IDS.service;
const EARLIER = UtcEpochMs.plusMs(FIXTURE_NOW_UTC_MS, -86_400_000);
const VISIT = visitPhotoFixture().path;
const JPEG = StoredObjectFacts.unmeasured(900_000, 'image/jpeg');

const NOT_GIVEN: Customer = customerFixture();
const GRANTED: Customer = customerFixture(
  CustomerPhotoConsent.recorded(
    PhotoConsent.Granted,
    EARLIER,
    PhotoConsentSource.Client,
  ),
);
const WITHDRAWN: Customer = customerFixture(
  CustomerPhotoConsent.recorded(
    PhotoConsent.NotGiven,
    FIXTURE_NOW_UTC_MS,
    PhotoConsentSource.Client,
  ),
);

const publicOf = (id: string) => `media/services/${CUT}/gallery/${id}`;

/** A gallery photo taken from the fixture visit, showing the client. */
const fromVisit = (id: string, published: boolean): ServicePhoto =>
  servicePhotoFixture({
    id: ServicePhotoId.of(id),
    photoMediaPath: published ? publicOf(id) : VISIT,
    sourceAppointmentId: FIXTURE_IDS.appointment,
    sourceAppointmentPhotoId: FIXTURE_VISIT_PHOTO_ID,
    subjectCustomerId: RECORD,
    ...(published
      ? ServicePhotoLifecycle.published(EARLIER)
      : ServicePhotoLifecycle.awaitingConsent(EARLIER)),
  });

const WAITING = fromVisit('sp-waiting', false);
const PUBLISHED = fromVisit('sp-published', true);

type RigOptions = {
  /** The record as stored now — what the commits read. */
  readonly record?: Customer | null;
  readonly photos?: readonly ServicePhoto[];
  /** Whether the visit's photo document is still there. */
  readonly visitPhoto?: boolean;
  readonly objects?: Readonly<Record<string, StoredObjectFacts>>;
  readonly failing?: readonly string[];
};

function rig(options: RigOptions = {}) {
  const record = options.record === undefined ? GRANTED : options.record;
  const store = memoryStore([
    ...(record === null
      ? []
      : [{ path: [Collections.Customers, record.id], body: bodyOf(record) }]),
    ...(options.visitPhoto === false
      ? []
      : [
          {
            path: [Collections.AppointmentPhotos, FIXTURE_VISIT_PHOTO_ID],
            body: bodyOf(visitPhotoFixture()),
          },
        ]),
    ...(options.photos ?? []).map((photo) => ({
      path: [Collections.ServicePhotos, photo.id],
      body: bodyOf(photo),
    })),
  ]);
  const objects = new Map<string, StoredObjectFacts>(
    Object.entries(options.objects ?? { [VISIT]: JPEG }),
  );
  const failing = options.failing ?? [];
  const storage: string[] = [];
  const listed: { customerId: CustomerId; limit: number }[] = [];
  const logged: { level: string; msg: string; fields: unknown }[] = [];
  const tx = memoryTxPorts(store);
  const list = storeClientServicePhotoPorts(store);
  const failed = (path: string) =>
    Result.err(RepositoryError.writeFailed(path, 'storage/internal'));
  return {
    store,
    tx,
    objects,
    storage,
    listed,
    logged,
    run: syncServicePhotoConsent({
      ...tx,
      listServicePhotosOfClient: async (customerId, limit) => {
        listed.push({ customerId, limit });
        return list.listServicePhotosOfClient(customerId, limit);
      },
      statStoredObject: async (path) => {
        storage.push(`stat:${path}`);
        return Result.ok(objects.get(path) ?? null);
      },
      copyStoredObject: async (fromPath, toPath) => {
        storage.push(`copy:${fromPath}→${toPath}`);
        return failed(toPath);
      },
      publishStoredObject: async (fromPath, toPath) => {
        storage.push(`publish:${fromPath}→${toPath}`);
        const source = objects.get(fromPath);
        if (source === undefined || failing.includes(toPath)) {
          return failed(toPath);
        }
        objects.set(toPath, source);
        return Result.ok(undefined);
      },
      deleteStoredObject: async (path) => {
        storage.push(`delete:${path}`);
        if (failing.includes(path)) return failed(path);
        objects.delete(path);
        return Result.ok(undefined);
      },
      log: (level, msg, fields) => logged.push({ level, msg, fields }),
    }),
  };
}

const event = (
  before: Customer | null,
  after: Customer | null,
): ServicePhotoConsentEvent => ({ customerId: RECORD, before, after });

const storedPhoto = (store: ReturnType<typeof rig>['store'], id: string) =>
  store.get(`${Collections.ServicePhotos}/${id}`);

describe('syncServicePhotoConsent — nothing changed', () => {
  it('a write that leaves whether the photos may be public as it was lists nothing and moves nothing', async () => {
    const cases: readonly [Customer | null, Customer | null][] = [
      [NOT_GIVEN, WITHDRAWN],
      [GRANTED, { ...GRANTED, displayName: 'Maria P.' }],
      [null, NOT_GIVEN],
      [NOT_GIVEN, null],
      // Erasing a record that never said yes.
      [NOT_GIVEN, { ...NOT_GIVEN, ...ErasureLifecycle.begin(EARLIER) }],
    ];
    for (const [before, after] of cases) {
      const { listed, storage, logged, run } = rig({
        photos: [WAITING, PUBLISHED],
      });
      expect(unwrapOk(await run(event(before, after)))).toEqual({
        publishedCount: 0,
        withdrawnCount: 0,
      });
      expect(listed).toEqual([]);
      expect(storage).toEqual([]);
      expect(logged).toEqual([]);
    }
  });
});

describe('syncServicePhotoConsent — a yes', () => {
  it('publishes each waiting photo: the visit’s picture copied bare to its public path, then turned PUBLISHED onto it', async () => {
    const other = servicePhotoFixture({
      id: ServicePhotoId.of('sp-other'),
      photoMediaPath: VISIT,
      subjectCustomerId: CustomerId.of('cus_other'),
      ...ServicePhotoLifecycle.awaitingConsent(EARLIER),
    });
    const { store, objects, storage, listed, logged, run } = rig({
      photos: [WAITING, PUBLISHED, other],
    });
    expect(unwrapOk(await run(event(NOT_GIVEN, GRANTED)))).toEqual({
      publishedCount: 1,
      withdrawnCount: 0,
    });
    expect(listed).toEqual([
      { customerId: RECORD, limit: CLIENT_GALLERY_LIMIT },
    ]);
    expect(storage).toEqual([
      `stat:${publicOf(WAITING.id)}`,
      `stat:${VISIT}`,
      `publish:${VISIT}→${publicOf(WAITING.id)}`,
    ]);
    expect(storedPhoto(store, WAITING.id)).toMatchObject({
      photoMediaPath: publicOf(WAITING.id),
      ...ServicePhotoLifecycle.published(FIXTURE_NOW_UTC_MS),
    });
    expect(storedPhoto(store, WAITING.id)).not.toHaveProperty(
      'consentAwaitedSinceUtcMs',
    );
    // The already-public photo and another client's are left as they are.
    expect(storedPhoto(store, PUBLISHED.id)).toEqual(bodyOf(PUBLISHED));
    expect(storedPhoto(store, other.id)).toEqual(bodyOf(other));
    expect(objects.has(VISIT)).toBe(true);
    expect(logged).toEqual([
      {
        level: 'info',
        msg: LogEvent.CatalogGalleryConsentSynced,
        fields: {
          customerId: RECORD,
          publishedCount: 1,
          withdrawnCount: 0,
          listedCount: 2,
        },
      },
    ]);
  });

  it('a record created with a yes publishes as well', async () => {
    const { run } = rig({ photos: [WAITING] });
    expect(unwrapOk(await run(event(null, GRANTED))).publishedCount).toBe(1);
  });

  it('a public copy an earlier pass left is turned without copying again', async () => {
    const { store, storage, run } = rig({
      photos: [WAITING],
      objects: { [VISIT]: JPEG, [publicOf(WAITING.id)]: JPEG },
    });
    expect(unwrapOk(await run(event(NOT_GIVEN, GRANTED))).publishedCount).toBe(
      1,
    );
    expect(storage).toEqual([`stat:${publicOf(WAITING.id)}`]);
    expect(storedPhoto(store, WAITING.id)).toMatchObject({
      photoMediaPath: publicOf(WAITING.id),
    });
  });

  it('a visit picture that is gone, or no picture the shop shows, leaves the photo waiting — warned, nothing copied', async () => {
    for (const objects of [
      {},
      { [VISIT]: StoredObjectFacts.unmeasured(900_000, 'video/mp4') },
    ]) {
      const { store, storage, logged, run } = rig({
        photos: [WAITING],
        objects,
      });
      expect(unwrapOk(await run(event(NOT_GIVEN, GRANTED)))).toEqual({
        publishedCount: 0,
        withdrawnCount: 0,
      });
      expect(storage).toEqual([
        `stat:${publicOf(WAITING.id)}`,
        `stat:${VISIT}`,
      ]);
      expect(storedPhoto(store, WAITING.id)).toEqual(bodyOf(WAITING));
      expect(logged[0]).toEqual({
        level: 'warn',
        msg: LogEvent.CatalogGallerySourceMissing,
        fields: { servicePhotoId: WAITING.id, customerId: RECORD },
      });
    }
  });

  it('a yes taken back before the commit writes nothing, and the copy is deleted', async () => {
    // The event says yes; the record as the commit reads it says no again.
    const { store, objects, storage, run } = rig({
      record: WITHDRAWN,
      photos: [WAITING],
    });
    expect(unwrapOk(await run(event(NOT_GIVEN, GRANTED))).publishedCount).toBe(
      0,
    );
    expect(storage.slice(-1)).toEqual([`delete:${publicOf(WAITING.id)}`]);
    expect(objects.has(publicOf(WAITING.id))).toBe(false);
    expect(storedPhoto(store, WAITING.id)).toEqual(bodyOf(WAITING));
  });

  it('a copy that fails fails the pass — the trigger runs it again', async () => {
    const { store, run } = rig({
      photos: [WAITING],
      failing: [publicOf(WAITING.id)],
    });
    expect(unwrapErr(await run(event(NOT_GIVEN, GRANTED)))).toEqual(
      RepositoryError.writeFailed(publicOf(WAITING.id), 'storage/internal'),
    );
    expect(storedPhoto(store, WAITING.id)).toEqual(bodyOf(WAITING));
  });
});

describe('syncServicePhotoConsent — a no', () => {
  it('takes each published photo back onto the visit’s picture, then deletes its public copy', async () => {
    const { store, objects, storage, run } = rig({
      record: WITHDRAWN,
      photos: [PUBLISHED],
      objects: { [VISIT]: JPEG, [publicOf(PUBLISHED.id)]: JPEG },
    });
    expect(unwrapOk(await run(event(GRANTED, WITHDRAWN)))).toEqual({
      publishedCount: 0,
      withdrawnCount: 1,
    });
    expect(storedPhoto(store, PUBLISHED.id)).toMatchObject({
      photoMediaPath: VISIT,
      ...ServicePhotoLifecycle.awaitingConsent(FIXTURE_NOW_UTC_MS),
    });
    expect(storedPhoto(store, PUBLISHED.id)).not.toHaveProperty(
      'publishedAtUtcMs',
    );
    expect(storage).toEqual([`delete:${publicOf(PUBLISHED.id)}`]);
    expect(objects.has(VISIT)).toBe(true);
  });

  it('a visit photo that is gone leaves nothing to wait with — the photo is removed, its copy deleted', async () => {
    const { store, storage, run } = rig({
      record: WITHDRAWN,
      photos: [PUBLISHED],
      visitPhoto: false,
    });
    expect(unwrapOk(await run(event(GRANTED, WITHDRAWN))).withdrawnCount).toBe(
      1,
    );
    expect(storedPhoto(store, PUBLISHED.id)).toBeUndefined();
    expect(storage).toEqual([`delete:${publicOf(PUBLISHED.id)}`]);
  });

  it('a record being erased, or deleted, takes the photos back as a no does', async () => {
    const erasing = {
      ...GRANTED,
      ...ErasureLifecycle.begin(FIXTURE_NOW_UTC_MS),
    };
    const begun = rig({ record: erasing, photos: [PUBLISHED] });
    expect(
      unwrapOk(await begun.run(event(GRANTED, erasing))).withdrawnCount,
    ).toBe(1);

    const deleted = rig({ record: null, photos: [PUBLISHED] });
    expect(
      unwrapOk(await deleted.run(event(GRANTED, null))).withdrawnCount,
    ).toBe(1);
  });

  it('a waiting photo is not turned, but a copy a failed pass left is deleted', async () => {
    const { tx, storage, run } = rig({
      record: WITHDRAWN,
      photos: [WAITING],
    });
    expect(unwrapOk(await run(event(GRANTED, WITHDRAWN))).withdrawnCount).toBe(
      0,
    );
    expect(tx.transactions).toHaveLength(0);
    expect(storage).toEqual([`delete:${publicOf(WAITING.id)}`]);
  });

  it('a yes again by the commit keeps the photo published on its copy', async () => {
    const { store, storage, run } = rig({
      record: GRANTED,
      photos: [PUBLISHED],
    });
    expect(unwrapOk(await run(event(GRANTED, WITHDRAWN))).withdrawnCount).toBe(
      0,
    );
    expect(storedPhoto(store, PUBLISHED.id)).toEqual(bodyOf(PUBLISHED));
    expect(storage).toEqual([]);
  });

  it('a deletion that fails fails the pass — the photo already waits, and the retry deletes the copy', async () => {
    const { store, run } = rig({
      record: WITHDRAWN,
      photos: [PUBLISHED],
      failing: [publicOf(PUBLISHED.id)],
    });
    expect(unwrapErr(await run(event(GRANTED, WITHDRAWN)))).toEqual(
      RepositoryError.writeFailed(publicOf(PUBLISHED.id), 'storage/internal'),
    );
    expect(storedPhoto(store, PUBLISHED.id)).toMatchObject({
      photoMediaPath: VISIT,
    });
  });
});
