import { describe, expect, it } from 'vitest';
import { AuditAction } from '@creativo/domains/governance/components';
import {
  CustomerPhotoConsent,
  PhotoConsent,
  PhotoConsentSource,
} from '@creativo/domains/customers/components';
import { Role } from '@creativo/domains/identity/components';
import {
  ServiceGalleryEdit,
  type ServiceGalleryCall,
  ServicePhotoLifecycle,
  ServicePhotoStatus,
} from '@creativo/domains/catalog/components';
import { StoredObjectFacts } from '@creativo/domains/contracts/components';
import {
  AppointmentPhotoId,
  BarberId,
  OperationId,
  Result,
  ServiceId,
  ServicePhotoId,
  UserId,
} from '@creativo/domains/foundation/primitives';
import { LogEvent } from '@creativo/domains/contracts/primitives';
import { AccessErrorCode } from '@creativo/domains/identity/errors';
import {
  CatalogError,
  CatalogErrorCode,
} from '@creativo/domains/catalog/errors';
import { RepositoryError } from '@creativo/domains/contracts/errors';
import { Collections } from '@creativo/domains/contracts/entities';
import type { Customer } from '@creativo/domains/customers/entities';
import type { ServicePhoto } from '@creativo/domains/catalog/entities';
import type { User } from '@creativo/domains/identity/entities';
import type { CommitPlan } from '@creativo/domains/contracts/ports';
import {
  appointmentFixture,
  serviceFixture,
} from '@creativo/domains/booking/testing';
import {
  auditRowsOf,
  bodyOf,
  FIXTURE_IDS,
  FIXTURE_NOW_UTC_MS,
  memoryStore,
  memoryTxPorts,
  unwrapErr,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import {
  customerFixture,
  registeredUserFixture,
} from '@creativo/domains/identity/testing';
import {
  FIXTURE_VISIT_PHOTO_ID,
  servicePhotoFixture,
  visitPhotoFixture,
} from '@creativo/domains/catalog/testing';
import {
  admitGalleryCaller,
  type EditServiceGalleryCommand,
  editServiceGallery,
  galleryQuery,
} from './edit-service-gallery.pipeline';

/*
 * `editServiceGallery`: the token gate, then for an add a commit that only
 * asks, the bytes placed (an upload's copied from the caller's staged
 * file, a visit photo's published bare from the visit's own picture —
 * only with its client's yes), and the commit that writes the photo and
 * its ONE row; a removal and a reorder are one commit each. What an act
 * leaves behind in Storage is deleted after it.
 */

const OWNER = UserId.of('u-owner');
const IVAN_USER = UserId.of('u-ivan');
const NIKO_USER = UserId.of('u-niko');
const CUT = FIXTURE_IDS.service;
const IVAN = FIXTURE_IDS.barber;
const OP = OperationId.of('op-gallery-0002');
const PHOTO_ID = ServicePhotoId.of(OP);

const STAGED_NAME = 'a1b2c3d4-staged';
const STAGED = `pending/${OWNER}/${STAGED_NAME}`;
const PUBLIC = `media/services/${CUT}/gallery/${OP}`;
const VISIT = visitPhotoFixture().path;
const JPEG = StoredObjectFacts.unmeasured(90_000, 'image/jpeg');

const STORED_OWNER: User = registeredUserFixture({
  id: OWNER,
  roles: [Role.Admin],
});
const STORED_IVAN: User = registeredUserFixture({
  id: IVAN_USER,
  roles: [Role.Barber],
  linkedBarberId: IVAN,
});
const STORED_NIKO: User = registeredUserFixture({
  id: NIKO_USER,
  roles: [Role.Barber],
  linkedBarberId: BarberId.of('b-niko'),
});

const GRANTED: Customer = customerFixture(
  CustomerPhotoConsent.recorded(
    PhotoConsent.Granted,
    FIXTURE_NOW_UTC_MS,
    PhotoConsentSource.Client,
  ),
);
const NOT_GIVEN: Customer = customerFixture();

type RigOptions = {
  /** The stored accounts — the owner unless told. */
  readonly users?: readonly User[];
  /** The service's gallery as stored. */
  readonly gallery?: readonly ServicePhoto[];
  /** The visit photo's client record — none unless told. */
  readonly record?: Customer | null;
  /** The objects in Storage, by path; the staged JPEG and the visit's picture unless told. */
  readonly objects?: Readonly<Record<string, StoredObjectFacts>>;
  /** The paths whose copy, publish or delete fails. */
  readonly failing?: readonly string[];
  readonly commit?: (commit: CommitPlan) => CommitPlan;
};

function rig(options: RigOptions = {}) {
  const users = options.users ?? [STORED_OWNER];
  const record = options.record ?? null;
  const store = memoryStore([
    ...users.map((user) => ({
      path: [Collections.Users, user.id],
      body: bodyOf(user),
    })),
    { path: [Collections.Services, CUT], body: bodyOf(serviceFixture()) },
    {
      path: [Collections.Appointments, FIXTURE_IDS.appointment],
      body: bodyOf(appointmentFixture()),
    },
    {
      path: [Collections.AppointmentPhotos, FIXTURE_VISIT_PHOTO_ID],
      body: bodyOf(visitPhotoFixture()),
    },
    ...(record === null
      ? []
      : [{ path: [Collections.Customers, record.id], body: bodyOf(record) }]),
    ...(options.gallery ?? []).map((photo) => ({
      path: [Collections.ServicePhotos, photo.id],
      body: bodyOf(photo),
    })),
  ]);
  const objects = new Map<string, StoredObjectFacts>(
    Object.entries(options.objects ?? { [STAGED]: JPEG, [VISIT]: JPEG }),
  );
  const failing = options.failing ?? [];
  /** Every Storage call, in order: `stat:`, `copy:<from>→<to>`, `publish:<from>→<to>`, `delete:`. */
  const storage: string[] = [];
  const logged: { level: string; msg: string; fields: unknown }[] = [];
  const tx = memoryTxPorts(store);
  const commit = options.commit ? options.commit(tx.commit) : tx.commit;
  const failed = (path: string) =>
    Result.err(RepositoryError.writeFailed(path, 'storage/internal'));
  const place = (fromPath: string, toPath: string) => {
    const source = objects.get(fromPath);
    if (source === undefined || failing.includes(toPath)) {
      return failed(toPath);
    }
    objects.set(toPath, source);
    return Result.ok(undefined);
  };
  return {
    store,
    tx,
    objects,
    storage,
    logged,
    run: editServiceGallery({
      ...tx,
      commit,
      statStoredObject: async (path) => {
        storage.push(`stat:${path}`);
        return Result.ok(objects.get(path) ?? null);
      },
      copyStoredObject: async (fromPath, toPath) => {
        storage.push(`copy:${fromPath}→${toPath}`);
        return place(fromPath, toPath);
      },
      publishStoredObject: async (fromPath, toPath) => {
        storage.push(`publish:${fromPath}→${toPath}`);
        return place(fromPath, toPath);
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

const ADD_UPLOAD: ServiceGalleryCall.Request = {
  serviceGalleryEdit: ServiceGalleryEdit.AddUpload,
  serviceId: CUT,
  stagedName: STAGED_NAME,
  mediaWidth: 1200,
  mediaHeight: 1500,
};

const ADD_VISIT: ServiceGalleryCall.Request = {
  serviceGalleryEdit: ServiceGalleryEdit.AddVisitPhoto,
  serviceId: CUT,
  appointmentPhotoId: FIXTURE_VISIT_PHOTO_ID,
};

const call = (
  request: ServiceGalleryCall.Request,
  extra: Partial<EditServiceGalleryCommand> = {},
): EditServiceGalleryCommand =>
  ({
    callerUserId: OWNER,
    callerRoles: [Role.Admin],
    operationId: OP,
    ...request,
    ...extra,
  }) as EditServiceGalleryCommand;

/** The plans that wrote something: an add's first commit only asks. */
const written = (plans: readonly (readonly unknown[])[]) =>
  plans.filter((plan) => plan.length > 0);

const storedPhoto = (store: ReturnType<typeof rig>['store'], id: string = OP) =>
  store.get(`${Collections.ServicePhotos}/${id}`);

/** A photo of the gallery at place `sortOrder`. */
const photoAt = (id: string, sortOrder: number): ServicePhoto =>
  servicePhotoFixture({ id: ServicePhotoId.of(id), sortOrder });

describe('editServiceGallery — who may', () => {
  it('the token gate: no session, then no staff role — before anything is read', async () => {
    expect(
      unwrapErr(admitGalleryCaller({ callerUserId: null, callerRoles: [] })),
    ).toEqual(CatalogError.editUnauthenticated());
    const anonymous = rig();
    expect(
      unwrapErr(await anonymous.run(call(ADD_UPLOAD, { callerUserId: null }))),
    ).toEqual(CatalogError.editUnauthenticated());
    const client = rig();
    expect(
      unwrapErr(
        await client.run(call(ADD_UPLOAD, { callerRoles: [Role.Client] })),
      ),
    ).toEqual(CatalogError.editForbidden());
    for (const { tx, storage } of [anonymous, client]) {
      expect(tx.transactions).toHaveLength(0);
      expect(storage).toEqual([]);
    }
  });

  it('the STORED account decides: a staff role taken away since the token, or no account — nothing touched', async () => {
    const demoted = rig({
      users: [registeredUserFixture({ id: OWNER, roles: [Role.Client] })],
    });
    expect(unwrapErr(await demoted.run(call(ADD_UPLOAD)))).toEqual({
      errorCode: AccessErrorCode.NotStaff,
    });
    const nobody = rig({ users: [] });
    expect(unwrapErr(await nobody.run(call(ADD_UPLOAD)))).toEqual({
      errorCode: AccessErrorCode.NotStaff,
    });
    for (const { tx, storage } of [demoted, nobody]) {
      expect(written(tx.plans)).toEqual([]);
      expect(storage).toEqual([]);
    }
  });

  it('a barber adds only to a service their record performs — refused before any object is touched', async () => {
    const { tx, storage, run } = rig({ users: [STORED_NIKO] });
    expect(
      unwrapErr(
        await run(
          call(ADD_UPLOAD, {
            callerUserId: NIKO_USER,
            callerRoles: [Role.Barber],
          }),
        ),
      ),
    ).toEqual(CatalogError.servicePhotoForbidden(CUT));
    expect(storage).toEqual([]);
    expect(written(tx.plans)).toEqual([]);
  });

  it('a barber who performs it adds, credited to their record', async () => {
    const stagedByIvan = `pending/${IVAN_USER}/${STAGED_NAME}`;
    const { store, run } = rig({
      users: [STORED_IVAN],
      objects: { [stagedByIvan]: JPEG },
    });
    unwrapOk(
      await run(
        call(ADD_UPLOAD, {
          callerUserId: IVAN_USER,
          callerRoles: [Role.Barber],
        }),
      ),
    );
    expect(storedPhoto(store)).toMatchObject({
      addedByUserId: IVAN_USER,
      addedByBarberId: IVAN,
    });
  });
});

describe('editServiceGallery — an upload', () => {
  it('copies the staged picture to its public path, creates the photo PUBLISHED beside ONE row, and deletes the staged file', async () => {
    const { store, tx, objects, storage, logged, run } = rig();
    expect(await run(call(ADD_UPLOAD))).toEqual(
      Result.ok({
        serviceGalleryEdit: ServiceGalleryEdit.AddUpload,
        servicePhotoStatus: ServicePhotoStatus.Published,
      }),
    );
    expect(storage).toEqual([
      `stat:${PUBLIC}`,
      `stat:${STAGED}`,
      `copy:${STAGED}→${PUBLIC}`,
      `delete:${STAGED}`,
    ]);
    expect(storedPhoto(store)).toEqual({
      serviceId: CUT,
      sortOrder: 0,
      addedByUserId: OWNER,
      addedByBarberId: null,
      addedAtUtcMs: FIXTURE_NOW_UTC_MS,
      photoMediaPath: PUBLIC,
      photoMediaWidth: 1200,
      photoMediaHeight: 1500,
      photoMediaBlurhash: null,
      photoMediaFocalX: 0.5,
      photoMediaFocalY: 0.5,
      sourceAppointmentId: null,
      sourceAppointmentPhotoId: null,
      subjectCustomerId: null,
      ...ServicePhotoLifecycle.published(FIXTURE_NOW_UTC_MS),
    });
    expect(written(tx.plans)).toHaveLength(1);
    expect(auditRowsOf(tx.plans)).toEqual([
      expect.objectContaining({
        auditAction: AuditAction.CatalogServicePhotoAdded,
        actorAdminUserId: OWNER,
        auditOperationId: OP,
      }),
    ]);
    expect([...objects.keys()].sort()).toEqual([PUBLIC, VISIT].sort());
    expect(logged).toEqual([]);
    // The gallery is read through its one query: the cap and one more.
    expect(tx.transactions[0]?.queries).toEqual([galleryQuery(CUT)]);
    expect(galleryQuery(CUT).limit).toBe(13);
  });

  it('a staged upload that is not there, or no picture the shop shows, is refused — nothing copied, nothing written', async () => {
    const missing = rig({ objects: {} });
    expect(unwrapErr(await missing.run(call(ADD_UPLOAD)))).toEqual(
      CatalogError.servicePhotoUploadMissing(),
    );
    expect(missing.storage).toEqual([`stat:${PUBLIC}`, `stat:${STAGED}`]);
    expect(written(missing.tx.plans)).toEqual([]);

    const pdf = rig({
      objects: {
        [STAGED]: StoredObjectFacts.unmeasured(90_000, 'application/pdf'),
      },
    });
    expect(unwrapErr(await pdf.run(call(ADD_UPLOAD)))).toEqual(
      CatalogError.servicePhotoInvalid(),
    );
    expect(pdf.storage).not.toContain(`copy:${STAGED}→${PUBLIC}`);
    expect(written(pdf.tx.plans)).toEqual([]);
  });

  it('a bad staged name or size is refused before any transaction', async () => {
    const { tx, run } = rig();
    expect(
      unwrapErr(await run(call({ ...ADD_UPLOAD, stagedName: '../avatars' }))),
    ).toEqual(CatalogError.editInvalidInput('stagedName'));
    expect(
      unwrapErr(await run(call({ ...ADD_UPLOAD, mediaWidth: 0 }))),
    ).toEqual(CatalogError.editInvalidInput('mediaWidth'));
    expect(tx.transactions).toHaveLength(0);
  });

  it('a replay finds the act’s own photo and answers its status — no object touched, nothing written', async () => {
    const { tx, storage, run } = rig({
      gallery: [servicePhotoFixture({ id: PHOTO_ID, photoMediaPath: PUBLIC })],
    });
    expect(await run(call(ADD_UPLOAD))).toEqual(
      Result.ok({
        serviceGalleryEdit: ServiceGalleryEdit.AddUpload,
        servicePhotoStatus: ServicePhotoStatus.Published,
      }),
    );
    expect(storage).toEqual([]);
    expect(written(tx.plans)).toEqual([]);
  });

  it('a copy an earlier try left is named without the staged upload', async () => {
    const { store, storage, run } = rig({ objects: { [PUBLIC]: JPEG } });
    unwrapOk(await run(call(ADD_UPLOAD)));
    expect(storage).toEqual([`stat:${PUBLIC}`, `delete:${STAGED}`]);
    expect(storedPhoto(store)).toMatchObject({ photoMediaPath: PUBLIC });
  });

  it('a full gallery is refused before any object is touched — waiting photos count', async () => {
    const full = Array.from({ length: 12 }, (_, i) =>
      i % 2 === 0
        ? photoAt(`p-${i}`, i)
        : servicePhotoFixture({
            id: ServicePhotoId.of(`p-${i}`),
            sortOrder: i,
            ...ServicePhotoLifecycle.awaitingConsent(FIXTURE_NOW_UTC_MS),
          }),
    );
    const { tx, storage, run } = rig({ gallery: full });
    expect(unwrapErr(await run(call(ADD_UPLOAD)))).toEqual(
      CatalogError.servicePhotoLimit(CUT, 12),
    );
    expect(storage).toEqual([]);
    expect(written(tx.plans)).toEqual([]);
  });

  it('a commit refused after the copy deletes the copy — the staged upload stays for the next try', async () => {
    let commits = 0;
    const { store, objects, storage, run } = rig({
      commit: (commit) => (read, decide) => {
        commits++;
        // The service is deleted between the question and the write.
        if (commits === 2) store.delete(`${Collections.Services}/${CUT}`);
        return commit(read, decide);
      },
    });
    expect(unwrapErr(await run(call(ADD_UPLOAD)))).toEqual(
      CatalogError.serviceNotFound(CUT),
    );
    expect(storage).toContain(`delete:${PUBLIC}`);
    expect(storage).not.toContain(`delete:${STAGED}`);
    expect(objects.has(PUBLIC)).toBe(false);
    expect(objects.has(STAGED)).toBe(true);
    expect(storedPhoto(store)).toBeUndefined();
  });

  it('a cleanup that fails is logged, never the answer', async () => {
    const { logged, run } = rig({ failing: [STAGED] });
    expect((await run(call(ADD_UPLOAD))).ok).toBe(true);
    expect(logged).toEqual([
      {
        level: 'warn',
        msg: LogEvent.CatalogGalleryCleanupFailed,
        fields: expect.objectContaining({ path: STAGED, operationId: OP }),
      },
    ]);
  });
});

describe('editServiceGallery — a visit’s photo', () => {
  it('with the client’s yes: published BARE from the visit’s picture onto its public path — the visit’s object kept', async () => {
    const { store, objects, storage, run } = rig({ record: GRANTED });
    expect(await run(call(ADD_VISIT))).toEqual(
      Result.ok({
        serviceGalleryEdit: ServiceGalleryEdit.AddVisitPhoto,
        servicePhotoStatus: ServicePhotoStatus.Published,
      }),
    );
    expect(storage).toEqual([
      `stat:${PUBLIC}`,
      `stat:${VISIT}`,
      `publish:${VISIT}→${PUBLIC}`,
    ]);
    expect(storedPhoto(store)).toMatchObject({
      photoMediaPath: PUBLIC,
      photoMediaWidth: 1080,
      photoMediaHeight: 1350,
      sourceAppointmentId: FIXTURE_IDS.appointment,
      sourceAppointmentPhotoId: FIXTURE_VISIT_PHOTO_ID,
      subjectCustomerId: FIXTURE_IDS.customer,
      ...ServicePhotoLifecycle.published(FIXTURE_NOW_UTC_MS),
    });
    expect(objects.has(VISIT)).toBe(true);
  });

  it('without it: created WAITING on the visit’s own picture — no Storage call at all', async () => {
    for (const record of [NOT_GIVEN, null]) {
      const { store, storage, run } = rig({ record });
      expect(await run(call(ADD_VISIT))).toEqual(
        Result.ok({
          serviceGalleryEdit: ServiceGalleryEdit.AddVisitPhoto,
          servicePhotoStatus: ServicePhotoStatus.AwaitingConsent,
        }),
      );
      expect(storage).toEqual([]);
      expect(storedPhoto(store)).toMatchObject({
        photoMediaPath: VISIT,
        ...ServicePhotoLifecycle.awaitingConsent(FIXTURE_NOW_UTC_MS),
      });
    }
  });

  it('a yes taken back between the copy and the commit: the photo lands WAITING and the copy is deleted', async () => {
    let commits = 0;
    const { store, objects, storage, run } = rig({
      record: GRANTED,
      commit: (commit) => (read, decide) => {
        commits++;
        if (commits === 2) {
          store.set(
            `${Collections.Customers}/${GRANTED.id}`,
            bodyOf(NOT_GIVEN),
          );
        }
        return commit(read, decide);
      },
    });
    expect(unwrapOk(await run(call(ADD_VISIT))).servicePhotoStatus).toBe(
      ServicePhotoStatus.AwaitingConsent,
    );
    expect(storage.slice(-1)).toEqual([`delete:${PUBLIC}`]);
    expect(objects.has(PUBLIC)).toBe(false);
    expect(objects.has(VISIT)).toBe(true);
    expect(storedPhoto(store)).toMatchObject({ photoMediaPath: VISIT });
  });

  it('the same visit photo already in the gallery answers its status — no object touched, nothing written', async () => {
    const placed = servicePhotoFixture({
      id: ServicePhotoId.of('op-gallery-0001'),
      sourceAppointmentId: FIXTURE_IDS.appointment,
      sourceAppointmentPhotoId: FIXTURE_VISIT_PHOTO_ID,
      subjectCustomerId: FIXTURE_IDS.customer,
      photoMediaPath: VISIT,
      ...ServicePhotoLifecycle.awaitingConsent(FIXTURE_NOW_UTC_MS),
    });
    const { tx, storage, run } = rig({ record: GRANTED, gallery: [placed] });
    expect(unwrapOk(await run(call(ADD_VISIT))).servicePhotoStatus).toBe(
      ServicePhotoStatus.AwaitingConsent,
    );
    expect(storage).toEqual([]);
    expect(written(tx.plans)).toEqual([]);
  });

  it('a visit picture missing from Storage is refused — nothing written', async () => {
    const { tx, run } = rig({ record: GRANTED, objects: {} });
    expect(unwrapErr(await run(call(ADD_VISIT)))).toEqual(
      CatalogError.servicePhotoVisitPhotoNotFound(),
    );
    expect(written(tx.plans)).toEqual([]);
  });

  it('a visit photo that is not there, or of a visit without the service, is refused before any object is touched', async () => {
    const gone = rig({ record: GRANTED });
    expect(
      unwrapErr(
        await gone.run(
          call({
            ...ADD_VISIT,
            appointmentPhotoId: AppointmentPhotoId.of('photo-gone'),
          }),
        ),
      ),
    ).toEqual(CatalogError.servicePhotoVisitPhotoNotFound());
    expect(gone.storage).toEqual([]);

    const beard = ServiceId.of('svc-beard');
    const other = rig({ record: GRANTED });
    other.store.set(
      `${Collections.Services}/${beard}`,
      bodyOf(serviceFixture({ id: beard })),
    );
    expect(
      unwrapErr(await other.run(call({ ...ADD_VISIT, serviceId: beard }))),
    ).toEqual(CatalogError.servicePhotoVisitMismatch(beard));
    expect(other.storage).toEqual([]);
  });
});

describe('editServiceGallery — a removal', () => {
  it('deletes a published photo beside ONE row, then its public copy', async () => {
    const photo = servicePhotoFixture();
    const { store, tx, storage, run } = rig({
      gallery: [photo],
      objects: { [photo.photoMediaPath]: JPEG },
    });
    const remove: ServiceGalleryCall.Request = {
      serviceGalleryEdit: ServiceGalleryEdit.RemovePhoto,
      servicePhotoId: photo.id,
    };
    expect(await run(call(remove))).toEqual(
      Result.ok({
        serviceGalleryEdit: ServiceGalleryEdit.RemovePhoto,
        servicePhotoStatus: null,
      }),
    );
    expect(storedPhoto(store, photo.id)).toBeUndefined();
    expect(storage).toEqual([`delete:${photo.photoMediaPath}`]);
    expect(auditRowsOf(tx.plans)).toEqual([
      expect.objectContaining({
        auditAction: AuditAction.CatalogServicePhotoRemoved,
      }),
    ]);

    // Again: nothing there, nothing written, nothing deleted.
    unwrapOk(await run(call(remove)));
    expect(storage).toHaveLength(1);
    expect(written(tx.plans)).toHaveLength(1);
  });

  it('a WAITING photo’s object is the visit’s — never deleted', async () => {
    const waiting = servicePhotoFixture({
      photoMediaPath: VISIT,
      sourceAppointmentId: FIXTURE_IDS.appointment,
      sourceAppointmentPhotoId: FIXTURE_VISIT_PHOTO_ID,
      subjectCustomerId: FIXTURE_IDS.customer,
      ...ServicePhotoLifecycle.awaitingConsent(FIXTURE_NOW_UTC_MS),
    });
    const { store, objects, storage, run } = rig({ gallery: [waiting] });
    unwrapOk(
      await run(
        call({
          serviceGalleryEdit: ServiceGalleryEdit.RemovePhoto,
          servicePhotoId: waiting.id,
        }),
      ),
    );
    expect(storedPhoto(store, waiting.id)).toBeUndefined();
    expect(storage).toEqual([]);
    expect(objects.has(VISIT)).toBe(true);
  });

  it('a barber removes only what they added', async () => {
    const owners = servicePhotoFixture();
    const { store, storage, run } = rig({
      users: [STORED_IVAN],
      gallery: [owners],
    });
    expect(
      unwrapErr(
        await run(
          call(
            {
              serviceGalleryEdit: ServiceGalleryEdit.RemovePhoto,
              servicePhotoId: owners.id,
            },
            { callerUserId: IVAN_USER, callerRoles: [Role.Barber] },
          ),
        ),
      ),
    ).toEqual(CatalogError.servicePhotoForbidden(CUT));
    expect(storedPhoto(store, owners.id)).toBeDefined();
    expect(storage).toEqual([]);
  });
});

describe('editServiceGallery — a reorder', () => {
  const a = photoAt('p-a', 0);
  const b = photoAt('p-b', 1);
  const c = photoAt('p-c', 2);
  const order: ServiceGalleryCall.Request = {
    serviceGalleryEdit: ServiceGalleryEdit.OrderPhotos,
    serviceId: CUT,
    servicePhotoIds: [c.id, a.id, b.id],
  };

  it('moves the photos named into the order sent, ONE row each, in one commit', async () => {
    const { store, tx, storage, run } = rig({ gallery: [a, b, c] });
    expect(await run(call(order))).toEqual(
      Result.ok({
        serviceGalleryEdit: ServiceGalleryEdit.OrderPhotos,
        servicePhotoStatus: null,
      }),
    );
    expect(
      [a, b, c].map((photo) => storedPhoto(store, photo.id)?.['sortOrder']),
    ).toEqual([1, 2, 0]);
    expect(written(tx.plans)).toHaveLength(1);
    expect(auditRowsOf(tx.plans)).toHaveLength(3);
    expect(storage).toEqual([]);
  });

  it('a barber may not reorder; an unknown photo is refused — nothing written', async () => {
    const barber = rig({ users: [STORED_IVAN], gallery: [a, b, c] });
    expect(
      unwrapErr(
        await barber.run(
          call(order, { callerUserId: IVAN_USER, callerRoles: [Role.Barber] }),
        ),
      ),
    ).toEqual(CatalogError.servicePhotoForbidden(CUT));
    expect(written(barber.tx.plans)).toEqual([]);

    const gone = rig({ gallery: [a, b] });
    expect(unwrapErr(await gone.run(call(order))).errorCode).toBe(
      CatalogErrorCode.ServicePhotoNotFound,
    );
    expect(written(gone.tx.plans)).toEqual([]);
  });
});
