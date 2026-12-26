import { describe, expect, it } from 'vitest';
import { Actor, Role } from '@creativo/domains/identity/components';
import {
  AuditAction,
  ErasureLifecycle,
} from '@creativo/domains/governance/components';
import {
  CustomerPhotoConsent,
  PhotoConsent,
  PhotoConsentSource,
} from '@creativo/domains/customers/components';
import {
  PhotoOrigin,
  ServiceLifecycle,
  ServicePhotoLifecycle,
  ServicePhotoStatus,
} from '@creativo/domains/catalog/components';
import {
  StoredObjectFacts,
  WriteAction,
  WriteOp,
} from '@creativo/domains/contracts/components';
import {
  CatalogError,
  CatalogErrorCode,
} from '@creativo/domains/catalog/errors';
import {
  AppointmentId,
  AuditResourceId,
  BarberId,
  OperationId,
  SeatId,
  ServiceId,
  ServicePhotoId,
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import type { Appointment } from '@creativo/domains/booking/entities';
import { Collections } from '@creativo/domains/contracts/entities';
import type { Service, ServicePhoto } from '@creativo/domains/catalog/entities';
import type { User } from '@creativo/domains/identity/entities';
import {
  appointmentFixture,
  seatFixture,
  serviceFixture,
} from '@creativo/domains/booking/testing';
import {
  auditRowsOf,
  bodyOf,
  deepFreeze,
  FIXTURE_IDS,
  FIXTURE_NOW_UTC_MS,
  FIXTURE_TODAY,
  fixtureHash,
  unwrapErr,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import {
  customerFixture,
  registeredUserFixture,
} from '@creativo/domains/identity/testing';
import {
  FIXTURE_GALLERY_OWNER,
  FIXTURE_SERVICE_PHOTO_ID,
  servicePhotoFixture,
  visitPhotoFixture,
} from '@creativo/domains/catalog/testing';
import {
  type GalleryAct,
  type GalleryFacts,
  type NewServicePhoto,
  ServicePhotoSystem,
} from './service-photo.system';

/*
 * A service's gallery (`docs/designs/catalogue-editor.md` «Gallery»): who
 * may add, remove and reorder; the upload's paths and the pictures the
 * shop shows; a visit photo judged and turned into a gallery photo; each
 * act's write plan and its ONE row per photo; and the consent's two
 * transitions, decided over the stored photo and record.
 */

const CUT = FIXTURE_IDS.service;
const BEARD = ServiceId.of('svc-beard');
const IVAN = FIXTURE_IDS.barber;
const NIKO = BarberId.of('b-niko');
const OP = OperationId.of('op-gallery-0002');
const PHOTO_ID = ServicePhotoId.of('op-gallery-0002');
const NOW = FIXTURE_NOW_UTC_MS;
const LATER = UtcEpochMs.plusMs(NOW, 60_000);

const OWNER: User = registeredUserFixture({
  id: FIXTURE_GALLERY_OWNER,
  roles: [Role.Admin],
});
const EDITOR: User = registeredUserFixture({
  id: UserId.of('u-editor'),
  roles: [Role.ContentManager],
});
const IVAN_USER: User = registeredUserFixture({
  id: UserId.of('u-ivan'),
  roles: [Role.Barber],
  linkedBarberId: IVAN,
});
const NIKO_USER: User = registeredUserFixture({
  id: UserId.of('u-niko'),
  roles: [Role.Barber],
  linkedBarberId: NIKO,
});
const UNLINKED_BARBER: User = registeredUserFixture({
  id: UserId.of('u-new-barber'),
  roles: [Role.Barber],
});
const RECEPTIONIST: User = registeredUserFixture({
  id: UserId.of('u-desk'),
  roles: [Role.Receptionist],
});

/** The classic cut — Ivan performs it, Niko does not. */
const SERVICE: Service = serviceFixture();

const actOf = (staff: User, nowUtcMs: UtcEpochMs = NOW): GalleryAct => ({
  staff,
  actor: Actor.forCaller(staff.id, staff.roles),
  operationId: OP,
  nowUtcMs,
});

const GRANTED = customerFixture(
  CustomerPhotoConsent.recorded(
    PhotoConsent.Granted,
    NOW,
    PhotoConsentSource.Client,
  ),
);
const NOT_GIVEN = customerFixture();

/** A photo of the gallery at place `sortOrder`, its id `id`. */
const photoAt = (id: string, sortOrder: number): ServicePhoto =>
  servicePhotoFixture({ id: ServicePhotoId.of(id), sortOrder });

/** An upload's new photo, its public copy named after the act. */
const UPLOAD: NewServicePhoto = ServicePhotoSystem.uploadOfGallery({
  photoMediaPath: `media/services/${CUT}/gallery/${PHOTO_ID}`,
  photoMediaWidth: 1200,
  photoMediaHeight: 1500,
  photoMediaBlurhash: null,
  photoMediaFocalX: 0.5,
  photoMediaFocalY: 0.5,
});

const facts = (over: Partial<GalleryFacts> = {}): GalleryFacts => ({
  service: SERVICE,
  gallery: [],
  existing: null,
  ...over,
});

/** A visit photo of the fixture visit, judged for the classic cut. */
const visitPick = () =>
  unwrapOk(
    ServicePhotoSystem.visitPhotoOf(
      visitPhotoFixture(),
      appointmentFixture(),
      CUT,
      null,
    ),
  );

/** A gallery photo taken from the fixture visit photo, published or waiting. */
const fromVisit = (servicePhotoStatus: ServicePhotoStatus): ServicePhoto => {
  const added = ServicePhotoSystem.visitPhotoOfGallery(
    visitPick(),
    CUT,
    FIXTURE_SERVICE_PHOTO_ID,
    servicePhotoStatus === ServicePhotoStatus.Published,
  );
  return servicePhotoFixture({
    ...added.media,
    ...added.source,
    ...(servicePhotoStatus === ServicePhotoStatus.Published
      ? ServicePhotoLifecycle.published(NOW)
      : ServicePhotoLifecycle.awaitingConsent(NOW)),
  });
};

describe('ServicePhotoSystem — the bounds', () => {
  it('twelve photos a gallery, waiting ones counted; a visit picture up to 8 MiB', () => {
    expect(ServicePhotoSystem.MAX_PER_SERVICE).toBe(12);
    expect(ServicePhotoSystem.VISIT_MAX_BYTES).toBe(8 * 1024 * 1024);
  });
});

describe('ServicePhotoSystem — the gallery’s folder', () => {
  it('sits under the service’s own media folder, apart from its covers', () => {
    expect(ServicePhotoSystem.folderOf(CUT)).toBe(
      `media/services/${CUT}/gallery/`,
    );
    expect(ServicePhotoSystem.publicPathOf(CUT, PHOTO_ID)).toBe(
      `media/services/${CUT}/gallery/${PHOTO_ID}`,
    );
  });

  it('a photo holds a public copy only when its object is under its OWN gallery folder', () => {
    expect(ServicePhotoSystem.holdsPublicCopy(servicePhotoFixture())).toBe(
      true,
    );
    for (const photoMediaPath of [
      // A waiting photo points at the visit's own staff-only picture.
      visitPhotoFixture().path,
      // A cover of the same service is not the gallery's.
      `media/services/${CUT}/op-cover`,
      // Another service's gallery is not this photo's.
      `media/services/${BEARD}/gallery/${FIXTURE_SERVICE_PHOTO_ID}`,
      '',
    ]) {
      expect(
        ServicePhotoSystem.holdsPublicCopy(
          servicePhotoFixture({ photoMediaPath }),
        ),
      ).toBe(false);
    }
  });
});

describe('ServicePhotoSystem.consentHolds', () => {
  it('only a yes on a record that is not under erasure', () => {
    expect(ServicePhotoSystem.consentHolds(GRANTED)).toBe(true);
    expect(ServicePhotoSystem.consentHolds(NOT_GIVEN)).toBe(false);
    expect(ServicePhotoSystem.consentHolds(null)).toBe(false);
    const erasing = { ...GRANTED, ...ErasureLifecycle.begin(NOW) };
    expect(ServicePhotoSystem.consentHolds(erasing)).toBe(false);
    expect(
      ServicePhotoSystem.consentHolds({
        ...GRANTED,
        ...ErasureLifecycle.complete(ErasureLifecycle.begin(NOW), LATER),
      }),
    ).toBe(false);
  });

  it('a withdrawal says no, whoever recorded it', () => {
    expect(
      ServicePhotoSystem.consentHolds(
        customerFixture(
          CustomerPhotoConsent.recorded(
            PhotoConsent.NotGiven,
            NOW,
            PhotoConsentSource.Staff,
          ),
        ),
      ),
    ).toBe(false);
  });
});

describe('ServicePhotoSystem — who may', () => {
  it('mayAdd: a catalogue manager always, credited to the barber record they are linked to (or none)', () => {
    expect(unwrapOk(ServicePhotoSystem.mayAdd(OWNER, SERVICE))).toBeNull();
    expect(unwrapOk(ServicePhotoSystem.mayAdd(EDITOR, SERVICE))).toBeNull();
    const linkedOwner = { ...OWNER, linkedBarberId: NIKO };
    expect(unwrapOk(ServicePhotoSystem.mayAdd(linkedOwner, SERVICE))).toBe(
      NIKO,
    );
    const sysadmin = { ...OWNER, roles: [Role.Sysadmin] };
    expect(ServicePhotoSystem.mayAdd(sysadmin, SERVICE).ok).toBe(true);
  });

  it('mayAdd: a barber only to a service their linked record performs', () => {
    expect(unwrapOk(ServicePhotoSystem.mayAdd(IVAN_USER, SERVICE))).toBe(IVAN);
    for (const staff of [NIKO_USER, UNLINKED_BARBER, RECEPTIONIST]) {
      expect(unwrapErr(ServicePhotoSystem.mayAdd(staff, SERVICE))).toEqual(
        CatalogError.servicePhotoForbidden(CUT),
      );
    }
    // A service with nobody offering it is no barber's.
    expect(
      unwrapErr(
        ServicePhotoSystem.mayAdd(IVAN_USER, serviceFixture({ offerings: [] })),
      ).errorCode,
    ).toBe(CatalogErrorCode.ServicePhotoForbidden);
  });

  it('mayRemove: a catalogue manager any photo; anyone else what they added', () => {
    const ivans = servicePhotoFixture({
      addedByUserId: IVAN_USER.id,
      addedByBarberId: IVAN,
    });
    expect(ServicePhotoSystem.mayRemove(OWNER, ivans).ok).toBe(true);
    expect(ServicePhotoSystem.mayRemove(EDITOR, ivans).ok).toBe(true);
    expect(ServicePhotoSystem.mayRemove(IVAN_USER, ivans).ok).toBe(true);
    expect(unwrapErr(ServicePhotoSystem.mayRemove(NIKO_USER, ivans))).toEqual(
      CatalogError.servicePhotoForbidden(CUT),
    );
    // The owner's photo is not Ivan's, though he performs the service.
    expect(
      ServicePhotoSystem.mayRemove(IVAN_USER, servicePhotoFixture()).ok,
    ).toBe(false);
  });

  it('mayOrder: the catalogue’s managers only — the order is the catalogue’s', () => {
    expect(ServicePhotoSystem.mayOrder(OWNER, CUT).ok).toBe(true);
    expect(ServicePhotoSystem.mayOrder(EDITOR, CUT).ok).toBe(true);
    for (const staff of [IVAN_USER, RECEPTIONIST]) {
      expect(unwrapErr(ServicePhotoSystem.mayOrder(staff, CUT))).toEqual(
        CatalogError.servicePhotoForbidden(CUT),
      );
    }
  });
});

describe('ServicePhotoSystem.uploadPlanOf', () => {
  const input = {
    callerUserId: OWNER.id,
    serviceId: CUT,
    photoId: PHOTO_ID,
    stagedName: 'a1b2c3d4-staged',
    mediaWidth: 1200,
    mediaHeight: 1500,
  };

  it('the caller’s own staged file, and a public copy named after the act: its measured size, a centred crop', () => {
    expect(unwrapOk(ServicePhotoSystem.uploadPlanOf(input))).toEqual({
      stagedPath: `pending/${OWNER.id}/a1b2c3d4-staged`,
      media: {
        photoMediaPath: `media/services/${CUT}/gallery/${PHOTO_ID}`,
        photoMediaWidth: 1200,
        photoMediaHeight: 1500,
        photoMediaBlurhash: null,
        photoMediaFocalX: 0.5,
        photoMediaFocalY: 0.5,
      },
    });
  });

  it('a staged name is ONE plain segment of 8 to 64 characters — nothing that climbs or nests', () => {
    for (const stagedName of ['abcdefgh', 'a'.repeat(64)]) {
      expect(ServicePhotoSystem.uploadPlanOf({ ...input, stagedName }).ok).toBe(
        true,
      );
    }
    for (const stagedName of [
      '../avatars',
      'pending/x/abcdefgh',
      'abcdefg',
      'a'.repeat(65),
      'abc defgh',
      '',
    ]) {
      expect(
        unwrapErr(ServicePhotoSystem.uploadPlanOf({ ...input, stagedName })),
      ).toEqual(CatalogError.editInvalidInput('stagedName'));
    }
  });

  it('a size is whole pixels, more than none and no more than 20 000 — each axis named', () => {
    expect(
      ServicePhotoSystem.uploadPlanOf({
        ...input,
        mediaWidth: 20_000,
        mediaHeight: 1,
      }).ok,
    ).toBe(true);
    for (const bad of [0, -1, 1.5, 20_001, Number.NaN, Infinity]) {
      expect(
        unwrapErr(
          ServicePhotoSystem.uploadPlanOf({ ...input, mediaWidth: bad }),
        ),
      ).toEqual(CatalogError.editInvalidInput('mediaWidth'));
      expect(
        unwrapErr(
          ServicePhotoSystem.uploadPlanOf({ ...input, mediaHeight: bad }),
        ),
      ).toEqual(CatalogError.editInvalidInput('mediaHeight'));
    }
  });
});

describe('ServicePhotoSystem — the pictures the shop shows', () => {
  it('admitUpload: the cover’s rule — an image type, something in it, at most 5 MiB', () => {
    for (const type of ['image/jpeg', 'image/png', 'image/webp']) {
      expect(
        ServicePhotoSystem.admitUpload(StoredObjectFacts.unmeasured(1, type))
          .ok,
      ).toBe(true);
    }
    expect(
      ServicePhotoSystem.admitUpload(
        StoredObjectFacts.unmeasured(5 * 1024 * 1024, 'image/jpeg'),
      ).ok,
    ).toBe(true);
    for (const facts of [
      StoredObjectFacts.unmeasured(90_000, 'application/pdf'),
      StoredObjectFacts.unmeasured(90_000, 'image/gif'),
      StoredObjectFacts.unmeasured(90_000, null),
      StoredObjectFacts.unmeasured(0, 'image/jpeg'),
      StoredObjectFacts.unmeasured(5 * 1024 * 1024 + 1, 'image/jpeg'),
    ]) {
      expect(unwrapErr(ServicePhotoSystem.admitUpload(facts))).toEqual(
        CatalogError.servicePhotoInvalid(),
      );
    }
  });

  it('admitVisitObject: a visit picture may be larger — up to 8 MiB, the visit photo’s own cap', () => {
    const MiB = 1024 * 1024;
    expect(
      ServicePhotoSystem.admitVisitObject(
        StoredObjectFacts.unmeasured(8 * MiB, 'image/jpeg'),
      ).ok,
    ).toBe(true);
    expect(
      ServicePhotoSystem.admitVisitObject(
        StoredObjectFacts.unmeasured(6 * MiB, 'image/webp'),
      ).ok,
    ).toBe(true);
    for (const facts of [
      StoredObjectFacts.unmeasured(8 * MiB + 1, 'image/jpeg'),
      StoredObjectFacts.unmeasured(0, 'image/jpeg'),
      StoredObjectFacts.unmeasured(90_000, 'video/mp4'),
      StoredObjectFacts.unmeasured(90_000, null),
    ]) {
      expect(unwrapErr(ServicePhotoSystem.admitVisitObject(facts))).toEqual(
        CatalogError.servicePhotoInvalid(),
      );
    }
  });
});

describe('ServicePhotoSystem.visitPhotoOf — a visit’s photo, judged', () => {
  const visit = appointmentFixture();
  const shot = visitPhotoFixture();

  it('a photo SHOT at a visit with a seat of the service, linked to a client: the photo and its client', () => {
    expect(
      unwrapOk(ServicePhotoSystem.visitPhotoOf(shot, visit, CUT, null)),
    ).toEqual({ photo: shot, subjectCustomerId: FIXTURE_IDS.customer });
    // As a barber, Ivan's own seat.
    expect(ServicePhotoSystem.visitPhotoOf(shot, visit, CUT, IVAN).ok).toBe(
      true,
    );
  });

  it('a photo or a visit that is not there, or a photo of another visit, is not found', () => {
    const notFound = CatalogError.servicePhotoVisitPhotoNotFound();
    expect(
      unwrapErr(ServicePhotoSystem.visitPhotoOf(null, visit, CUT, null)),
    ).toEqual(notFound);
    expect(
      unwrapErr(ServicePhotoSystem.visitPhotoOf(shot, null, CUT, null)),
    ).toEqual(notFound);
    expect(
      unwrapErr(
        ServicePhotoSystem.visitPhotoOf(
          visitPhotoFixture({ appointmentId: AppointmentId.of('appt-other') }),
          visit,
          CUT,
          null,
        ),
      ),
    ).toEqual(notFound);
  });

  it('a picture adopted from the shop’s library shows no visit', () => {
    expect(
      unwrapErr(
        ServicePhotoSystem.visitPhotoOf(
          visitPhotoFixture({ photoOrigin: PhotoOrigin.Library }),
          visit,
          CUT,
          null,
        ),
      ),
    ).toEqual(CatalogError.servicePhotoInvalid());
  });

  it('a visit with no seat of the service — or, for a barber, none of their own — is a mismatch', () => {
    expect(
      unwrapErr(ServicePhotoSystem.visitPhotoOf(shot, visit, BEARD, null)),
    ).toEqual(CatalogError.servicePhotoVisitMismatch(BEARD));
    expect(
      unwrapErr(ServicePhotoSystem.visitPhotoOf(shot, visit, CUT, NIKO)),
    ).toEqual(CatalogError.servicePhotoVisitMismatch(CUT));
    // A party: Niko's own seat of the cut beside Ivan's.
    const party: Appointment = {
      ...visit,
      seats: [
        ...visit.seats,
        seatFixture({ seatId: SeatId.of('seat-2'), barberId: NIKO }),
      ],
    };
    expect(ServicePhotoSystem.visitPhotoOf(shot, party, CUT, NIKO).ok).toBe(
      true,
    );
  });

  it('a photo linked to no client record has nobody to agree to it', () => {
    expect(
      unwrapErr(
        ServicePhotoSystem.visitPhotoOf(
          visitPhotoFixture({ clientCustomerId: null }),
          visit,
          CUT,
          null,
        ),
      ),
    ).toEqual(CatalogError.servicePhotoNoClient());
  });
});

describe('ServicePhotoSystem.ownSeatsOf / galleryServicesOf — what a staff visit offers', () => {
  /** The beard — Niko performs it, Ivan does not. */
  const BEARD_SERVICE: Service = serviceFixture({
    id: BEARD,
    offerings: [
      {
        ...(SERVICE.offerings[0] as Service['offerings'][number]),
        barberId: NIKO,
      },
    ],
  });
  const CATALOGUE = [SERVICE, BEARD_SERVICE];
  /** Ivan cut, Niko did the beard: one party, two seats, two chairs. */
  const party: Appointment = {
    ...appointmentFixture(),
    seats: [
      seatFixture(),
      seatFixture({
        seatId: SeatId.of('seat-2'),
        serviceId: BEARD,
        barberId: NIKO,
      }),
    ],
  };
  const shot = visitPhotoFixture();
  const offered = (staff: User, visit: Appointment = party) =>
    ServicePhotoSystem.galleryServicesOf(shot, visit, CATALOGUE, staff).map(
      (service) => service.id,
    );

  it('whose seats: any for a catalogue manager; else the linked barber record’s', () => {
    expect(ServicePhotoSystem.ownSeatsOf(OWNER)).toBeNull();
    expect(ServicePhotoSystem.ownSeatsOf(EDITOR)).toBeNull();
    expect(ServicePhotoSystem.ownSeatsOf(IVAN_USER)).toBe(IVAN);
    expect(ServicePhotoSystem.ownSeatsOf(UNLINKED_BARBER)).toBeNull();
  });

  it('a catalogue manager: every service of the visit, each once, in seat order', () => {
    expect(offered(OWNER)).toEqual([CUT, BEARD]);
    expect(offered(EDITOR)).toEqual([CUT, BEARD]);
    const twice: Appointment = {
      ...party,
      seats: [...party.seats, seatFixture({ seatId: SeatId.of('seat-3') })],
    };
    expect(offered(OWNER, twice)).toEqual([CUT, BEARD]);
  });

  it('a barber: only a service they perform, from a seat of their own', () => {
    expect(offered(IVAN_USER)).toEqual([CUT]);
    expect(offered(NIKO_USER)).toEqual([BEARD]);
    // Niko performs the cut too — but the cut’s seat was Ivan’s.
    const nikoCuts: Service = {
      ...SERVICE,
      offerings: [
        ...SERVICE.offerings,
        {
          ...(SERVICE.offerings[0] as Service['offerings'][number]),
          barberId: NIKO,
        },
      ],
    };
    expect(
      ServicePhotoSystem.galleryServicesOf(
        shot,
        party,
        [nikoCuts, BEARD_SERVICE],
        NIKO_USER,
      ).map((service) => service.id),
    ).toEqual([BEARD]);
  });

  it('nobody else may: a receptionist, a barber linked to no record', () => {
    expect(offered(RECEPTIONIST)).toEqual([]);
    expect(offered(UNLINKED_BARBER)).toEqual([]);
  });

  it('nothing for a library picture, a photo with no client, another visit’s photo or a retired service', () => {
    const none = (photo: typeof shot, services = CATALOGUE) =>
      ServicePhotoSystem.galleryServicesOf(photo, party, services, OWNER);
    expect(
      none(visitPhotoFixture({ photoOrigin: PhotoOrigin.Library })),
    ).toEqual([]);
    expect(none(visitPhotoFixture({ clientCustomerId: null }))).toEqual([]);
    expect(
      none(
        visitPhotoFixture({ appointmentId: AppointmentId.of('appt-other') }),
      ),
    ).toEqual([]);
    expect(none(shot, [BEARD_SERVICE]).map((service) => service.id)).toEqual([
      BEARD,
    ]);
  });

  it('is pure: same input → same output, inputs untouched', () => {
    const photo = deepFreeze(visitPhotoFixture());
    const visit = deepFreeze(party);
    const services = deepFreeze(CATALOGUE);
    const staff = deepFreeze(NIKO_USER);
    const once = ServicePhotoSystem.galleryServicesOf(
      photo,
      visit,
      services,
      staff,
    );
    expect(
      ServicePhotoSystem.galleryServicesOf(photo, visit, services, staff),
    ).toEqual(once);
  });
});

describe('ServicePhotoSystem.visitPhotoOfGallery / uploadOfGallery', () => {
  it('published: the public copy named after the act; waiting: the visit’s own picture — the source and client either way', () => {
    const pick = visitPick();
    const published = ServicePhotoSystem.visitPhotoOfGallery(
      pick,
      CUT,
      PHOTO_ID,
      true,
    );
    expect(published).toEqual({
      media: {
        photoMediaPath: `media/services/${CUT}/gallery/${PHOTO_ID}`,
        photoMediaWidth: 1080,
        photoMediaHeight: 1350,
        photoMediaBlurhash: null,
        photoMediaFocalX: 0.5,
        photoMediaFocalY: 0.5,
      },
      source: {
        sourceAppointmentId: FIXTURE_IDS.appointment,
        sourceAppointmentPhotoId: pick.photo.id,
        subjectCustomerId: FIXTURE_IDS.customer,
      },
      published: true,
    });
    const waiting = ServicePhotoSystem.visitPhotoOfGallery(
      pick,
      CUT,
      PHOTO_ID,
      false,
    );
    expect(waiting.media.photoMediaPath).toBe(pick.photo.path);
    expect(waiting.source).toEqual(published.source);
    expect(waiting.published).toBe(false);
  });

  it('a visit that kept no size, or a size no picture has, stores none', () => {
    for (const [width, height] of [
      [null, null],
      [0, -1],
      [1080.5, 20_001],
    ] as const) {
      const pick = unwrapOk(
        ServicePhotoSystem.visitPhotoOf(
          visitPhotoFixture({ width, height }),
          appointmentFixture(),
          CUT,
          null,
        ),
      );
      const { media } = ServicePhotoSystem.visitPhotoOfGallery(
        pick,
        CUT,
        PHOTO_ID,
        true,
      );
      expect([media.photoMediaWidth, media.photoMediaHeight]).toEqual([
        null,
        null,
      ]);
    }
  });

  it('an upload is published, with no visit and no client', () => {
    expect(UPLOAD.published).toBe(true);
    expect(UPLOAD.source).toEqual({
      sourceAppointmentId: null,
      sourceAppointmentPhotoId: null,
      subjectCustomerId: null,
    });
  });
});

describe('ServicePhotoSystem.addPlan', () => {
  it('creates the photo after every other one, credited to the caller, with ONE ADDED row naming its fields', () => {
    const gallery = [photoAt('p-a', 0), photoAt('p-b', 4)];
    const plan = unwrapOk(
      ServicePhotoSystem.addPlan(
        facts({ gallery }),
        CUT,
        PHOTO_ID,
        UPLOAD,
        actOf(OWNER),
        fixtureHash,
      ),
    );
    const body = {
      serviceId: CUT,
      sortOrder: 5,
      addedByUserId: OWNER.id,
      addedByBarberId: null,
      addedAtUtcMs: NOW,
      ...UPLOAD.media,
      ...UPLOAD.source,
      ...ServicePhotoLifecycle.published(NOW),
    };
    expect(plan.servicePhotoStatus).toBe(ServicePhotoStatus.Published);
    expect(plan.heldPhotoId).toBeNull();
    expect(plan.writes[0]).toEqual(
      WriteOp.create([Collections.ServicePhotos, PHOTO_ID], body),
    );
    expect(plan.writes).toHaveLength(2);
    expect(auditRowsOf([plan.writes])).toEqual([
      expect.objectContaining({
        auditAction: AuditAction.CatalogServicePhotoAdded,
        resourceId: AuditResourceId.forServicePhoto(PHOTO_ID),
        auditOperationId: OP,
        recordedAtUtcMs: NOW,
        actorAdminUserId: OWNER.id,
        catalogFields: Object.keys(body).sort(),
      }),
    ]);
  });

  it('the first photo takes place 0; a barber’s is credited to their record', () => {
    const plan = unwrapOk(
      ServicePhotoSystem.addPlan(
        facts(),
        CUT,
        PHOTO_ID,
        UPLOAD,
        actOf(IVAN_USER),
        fixtureHash,
      ),
    );
    expect(plan.writes[0]).toMatchObject({
      writeAction: WriteAction.Create,
      body: {
        sortOrder: 0,
        addedByUserId: IVAN_USER.id,
        addedByBarberId: IVAN,
      },
    });
  });

  it('a visit photo without the client’s yes is created WAITING on the visit’s own picture', () => {
    const waiting = ServicePhotoSystem.visitPhotoOfGallery(
      visitPick(),
      CUT,
      PHOTO_ID,
      false,
    );
    const plan = unwrapOk(
      ServicePhotoSystem.addPlan(
        facts(),
        CUT,
        PHOTO_ID,
        waiting,
        actOf(OWNER),
        fixtureHash,
      ),
    );
    expect(plan.servicePhotoStatus).toBe(ServicePhotoStatus.AwaitingConsent);
    expect(plan.writes[0]).toMatchObject({
      body: {
        photoMediaPath: visitPhotoFixture().path,
        servicePhotoStatus: ServicePhotoStatus.AwaitingConsent,
        consentAwaitedSinceUtcMs: NOW,
        subjectCustomerId: FIXTURE_IDS.customer,
      },
    });
    expect(plan.writes[0]).not.toHaveProperty('body.publishedAtUtcMs');
  });

  it('a replay — the act’s own photo already there — writes nothing and answers its status, before any other check', () => {
    const existing = servicePhotoFixture({
      id: PHOTO_ID,
      ...ServicePhotoLifecycle.awaitingConsent(NOW),
    });
    // Even with the service gone, the gallery full and a caller who may not.
    const plan = unwrapOk(
      ServicePhotoSystem.addPlan(
        {
          service: null,
          gallery: Array.from({ length: 12 }, (_, i) => photoAt(`p-${i}`, i)),
          existing,
        },
        CUT,
        PHOTO_ID,
        UPLOAD,
        actOf(NIKO_USER),
        fixtureHash,
      ),
    );
    expect(plan).toEqual({
      writes: [],
      servicePhotoStatus: ServicePhotoStatus.AwaitingConsent,
      heldPhotoId: PHOTO_ID,
    });
  });

  it('the same visit photo already in the gallery holds the add — one visit photo, one place', () => {
    const placed = fromVisit(ServicePhotoStatus.Published);
    const again = ServicePhotoSystem.visitPhotoOfGallery(
      visitPick(),
      CUT,
      PHOTO_ID,
      true,
    );
    expect(
      unwrapOk(
        ServicePhotoSystem.addPlan(
          facts({ gallery: [placed] }),
          CUT,
          PHOTO_ID,
          again,
          actOf(OWNER),
          fixtureHash,
        ),
      ),
    ).toEqual({
      writes: [],
      servicePhotoStatus: ServicePhotoStatus.Published,
      heldPhotoId: placed.id,
    });
    // Uploads hold nothing of the kind: two uploads are two photos.
    expect(
      unwrapOk(
        ServicePhotoSystem.addPlan(
          facts({ gallery: [servicePhotoFixture()] }),
          CUT,
          PHOTO_ID,
          UPLOAD,
          actOf(OWNER),
          fixtureHash,
        ),
      ).writes,
    ).not.toEqual([]);
  });

  it('refuses a service that is gone, a caller who may not, and a full gallery — in that order', () => {
    expect(
      unwrapErr(
        ServicePhotoSystem.addPlan(
          facts({ service: null }),
          CUT,
          PHOTO_ID,
          UPLOAD,
          actOf(NIKO_USER),
          fixtureHash,
        ),
      ),
    ).toEqual(CatalogError.serviceNotFound(CUT));
    const full = Array.from({ length: 12 }, (_, i) => photoAt(`p-${i}`, i));
    expect(
      unwrapErr(
        ServicePhotoSystem.addPlan(
          facts({ gallery: full }),
          CUT,
          PHOTO_ID,
          UPLOAD,
          actOf(NIKO_USER),
          fixtureHash,
        ),
      ),
    ).toEqual(CatalogError.servicePhotoForbidden(CUT));
    expect(
      unwrapErr(
        ServicePhotoSystem.addPlan(
          facts({ gallery: full }),
          CUT,
          PHOTO_ID,
          UPLOAD,
          actOf(OWNER),
          fixtureHash,
        ),
      ),
    ).toEqual(CatalogError.servicePhotoLimit(CUT, 12));
    // Eleven leave room for the twelfth.
    expect(
      ServicePhotoSystem.addPlan(
        facts({ gallery: full.slice(1) }),
        CUT,
        PHOTO_ID,
        UPLOAD,
        actOf(OWNER),
        fixtureHash,
      ).ok,
    ).toBe(true);
  });

  it('refuses a draft or an upcoming service: a gallery photo waits for the first publication', () => {
    for (const lifecycle of [
      ServiceLifecycle.draft(),
      ServiceLifecycle.upcoming(FIXTURE_TODAY),
    ]) {
      expect(
        unwrapErr(
          ServicePhotoSystem.addPlan(
            facts({ service: { ...SERVICE, ...lifecycle } }),
            CUT,
            PHOTO_ID,
            UPLOAD,
            actOf(OWNER),
            fixtureHash,
          ),
        ),
      ).toEqual(CatalogError.serviceNotPublished(CUT));
    }
  });
});

describe('ServicePhotoSystem.removePlan', () => {
  it('deletes the photo beside ONE REMOVED row naming every stored field, and leaves its public copy to delete', () => {
    const photo = servicePhotoFixture();
    const plan = unwrapOk(
      ServicePhotoSystem.removePlan(photo, actOf(OWNER), fixtureHash),
    );
    expect(plan.writes[0]).toEqual(
      WriteOp.remove([Collections.ServicePhotos, photo.id]),
    );
    expect(plan.leftBehindPath).toBe(photo.photoMediaPath);
    expect(auditRowsOf([plan.writes])).toEqual([
      expect.objectContaining({
        auditAction: AuditAction.CatalogServicePhotoRemoved,
        resourceId: AuditResourceId.forServicePhoto(photo.id),
        catalogFields: Object.keys(bodyOf(photo)).sort(),
      }),
    ]);
  });

  it('a WAITING photo’s object is the visit’s — never the gallery’s to delete', () => {
    const plan = unwrapOk(
      ServicePhotoSystem.removePlan(
        fromVisit(ServicePhotoStatus.AwaitingConsent),
        actOf(OWNER),
        fixtureHash,
      ),
    );
    expect(plan.writes).toHaveLength(2);
    expect(plan.leftBehindPath).toBeNull();
  });

  it('a photo no longer there writes nothing; a caller who may not is refused', () => {
    expect(
      unwrapOk(
        ServicePhotoSystem.removePlan(null, actOf(NIKO_USER), fixtureHash),
      ),
    ).toEqual({ writes: [], leftBehindPath: null });
    expect(
      unwrapErr(
        ServicePhotoSystem.removePlan(
          servicePhotoFixture(),
          actOf(NIKO_USER),
          fixtureHash,
        ),
      ),
    ).toEqual(CatalogError.servicePhotoForbidden(CUT));
  });
});

describe('ServicePhotoSystem.orderPlan', () => {
  const a = photoAt('p-a', 0);
  const b = photoAt('p-b', 1);
  const c = photoAt('p-c', 5);

  it('the photos named take the places they hold between them; each that moves is ONE update and ONE CHANGED row', () => {
    const writes = unwrapOk(
      ServicePhotoSystem.orderPlan(
        [a, b, c],
        CUT,
        [c.id, b.id, a.id],
        actOf(OWNER),
        fixtureHash,
      ),
    );
    const updates = writes.filter(
      (op) => op.path[0] === Collections.ServicePhotos,
    );
    // `b` keeps place 1: only `a` and `c` move — no provenance stamp.
    expect(updates).toEqual([
      WriteOp.update([Collections.ServicePhotos, c.id], { sortOrder: 0 }),
      WriteOp.update([Collections.ServicePhotos, a.id], { sortOrder: 5 }),
    ]);
    expect(
      auditRowsOf([writes]).map((row) => [
        row.resourceId,
        row.auditAction,
        'catalogFields' in row ? row.catalogFields : null,
      ]),
    ).toEqual([
      [
        AuditResourceId.forServicePhoto(c.id),
        AuditAction.CatalogServicePhotoChanged,
        ['sortOrder'],
      ],
      [
        AuditResourceId.forServicePhoto(a.id),
        AuditAction.CatalogServicePhotoChanged,
        ['sortOrder'],
      ],
    ]);
  });

  it('an order that moves nothing writes nothing', () => {
    expect(
      unwrapOk(
        ServicePhotoSystem.orderPlan(
          [a, b, c],
          CUT,
          [a.id, c.id],
          actOf(OWNER),
          fixtureHash,
        ),
      ),
    ).toEqual([]);
  });

  it('refuses a barber, an id named twice and an id not in the gallery', () => {
    expect(
      unwrapErr(
        ServicePhotoSystem.orderPlan(
          [a, b],
          CUT,
          [b.id, a.id],
          actOf(IVAN_USER),
          fixtureHash,
        ),
      ),
    ).toEqual(CatalogError.servicePhotoForbidden(CUT));
    expect(
      unwrapErr(
        ServicePhotoSystem.orderPlan(
          [a, b],
          CUT,
          [a.id, a.id],
          actOf(OWNER),
          fixtureHash,
        ),
      ),
    ).toEqual(CatalogError.editInvalidInput('servicePhotoIds'));
    const gone = ServicePhotoId.of('p-gone');
    expect(
      unwrapErr(
        ServicePhotoSystem.orderPlan(
          [a, b],
          CUT,
          [gone, a.id],
          actOf(OWNER),
          fixtureHash,
        ),
      ),
    ).toEqual(CatalogError.servicePhotoNotFound(gone));
  });
});

describe('ServicePhotoSystem.publishPlan — a waiting photo whose client now agrees', () => {
  it('turns PUBLISHED onto its public copy, deleting the waiting stamp', () => {
    const waiting = fromVisit(ServicePhotoStatus.AwaitingConsent);
    expect(ServicePhotoSystem.publishPlan(waiting, GRANTED, LATER)).toEqual([
      WriteOp.transition(
        [Collections.ServicePhotos, waiting.id],
        {
          servicePhotoStatus: ServicePhotoStatus.Published,
          publishedAtUtcMs: LATER,
          photoMediaPath: ServicePhotoSystem.publicPathOf(CUT, waiting.id),
        },
        ['consentAwaitedSinceUtcMs'],
      ),
    ]);
  });

  it('writes nothing for a photo gone or already published, or a consent that no longer holds', () => {
    const waiting = fromVisit(ServicePhotoStatus.AwaitingConsent);
    expect(ServicePhotoSystem.publishPlan(null, GRANTED, LATER)).toEqual([]);
    expect(
      ServicePhotoSystem.publishPlan(
        fromVisit(ServicePhotoStatus.Published),
        GRANTED,
        LATER,
      ),
    ).toEqual([]);
    for (const record of [
      NOT_GIVEN,
      null,
      { ...GRANTED, ...ErasureLifecycle.begin(NOW) },
    ]) {
      expect(ServicePhotoSystem.publishPlan(waiting, record, LATER)).toEqual(
        [],
      );
    }
  });
});

describe('ServicePhotoSystem.unpublishPlan — a published photo whose client no longer agrees', () => {
  const published = fromVisit(ServicePhotoStatus.Published);
  const visitPath = visitPhotoFixture().path;

  it('turns AWAITING_CONSENT onto the visit’s own picture, deleting the published stamp; the public copy is left to delete', () => {
    expect(
      ServicePhotoSystem.unpublishPlan(published, NOT_GIVEN, visitPath, LATER),
    ).toEqual({
      writes: [
        WriteOp.transition(
          [Collections.ServicePhotos, published.id],
          {
            servicePhotoStatus: ServicePhotoStatus.AwaitingConsent,
            consentAwaitedSinceUtcMs: LATER,
            photoMediaPath: visitPath,
          },
          ['publishedAtUtcMs'],
        ),
      ],
      leftBehindPath: published.photoMediaPath,
    });
  });

  it('a visit picture that is gone leaves nothing to wait with — the photo is removed', () => {
    expect(
      ServicePhotoSystem.unpublishPlan(published, NOT_GIVEN, null, LATER),
    ).toEqual({
      writes: [WriteOp.remove([Collections.ServicePhotos, published.id])],
      leftBehindPath: published.photoMediaPath,
    });
  });

  it('a record under erasure takes the photo back as a no does', () => {
    expect(
      ServicePhotoSystem.unpublishPlan(
        published,
        { ...GRANTED, ...ErasureLifecycle.begin(NOW) },
        visitPath,
        LATER,
      ).writes,
    ).toHaveLength(1);
  });

  it('writes nothing for a photo gone or already waiting, an upload, or a consent holding again', () => {
    const none = { writes: [], leftBehindPath: null };
    expect(
      ServicePhotoSystem.unpublishPlan(null, NOT_GIVEN, visitPath, LATER),
    ).toEqual(none);
    expect(
      ServicePhotoSystem.unpublishPlan(
        fromVisit(ServicePhotoStatus.AwaitingConsent),
        NOT_GIVEN,
        visitPath,
        LATER,
      ),
    ).toEqual(none);
    expect(
      ServicePhotoSystem.unpublishPlan(
        servicePhotoFixture(),
        NOT_GIVEN,
        visitPath,
        LATER,
      ),
    ).toEqual(none);
    expect(
      ServicePhotoSystem.unpublishPlan(published, GRANTED, visitPath, LATER),
    ).toEqual(none);
  });
});

describe('ServicePhotoSystem.roomLeft', () => {
  it('the photos a gallery still takes, waiting ones counted — none at twelve, none past it', () => {
    const gallery = (count: number): readonly ServicePhoto[] =>
      Array.from({ length: count }, (_, index) => photoAt(`p-${index}`, index));
    expect(ServicePhotoSystem.roomLeft([])).toBe(12);
    expect(
      ServicePhotoSystem.roomLeft([
        photoAt('p-a', 0),
        fromVisit(ServicePhotoStatus.AwaitingConsent),
      ]),
    ).toBe(10);
    expect(ServicePhotoSystem.roomLeft(gallery(11))).toBe(1);
    expect(ServicePhotoSystem.roomLeft(gallery(12))).toBe(0);
    expect(ServicePhotoSystem.roomLeft(gallery(13))).toBe(0);
  });
});

describe('ServicePhotoSystem — purity', () => {
  it('is pure: same input → same output, inputs untouched', () => {
    const first = photoAt('p-a', 0);
    const second = photoAt('p-b', 1);
    const gallery = deepFreeze([first, second]);
    const act = deepFreeze(actOf(OWNER));
    const visit = deepFreeze(appointmentFixture());
    const shot = deepFreeze(visitPhotoFixture());
    const waiting = deepFreeze(fromVisit(ServicePhotoStatus.AwaitingConsent));
    const published = deepFreeze(fromVisit(ServicePhotoStatus.Published));
    const granted = deepFreeze(GRANTED);
    const notGiven = deepFreeze(NOT_GIVEN);
    const service = deepFreeze(SERVICE);
    const run = () => ({
      add: ServicePhotoSystem.addPlan(
        { service, gallery, existing: null },
        CUT,
        PHOTO_ID,
        UPLOAD,
        act,
        fixtureHash,
      ),
      remove: ServicePhotoSystem.removePlan(first, act, fixtureHash),
      order: ServicePhotoSystem.orderPlan(
        gallery,
        CUT,
        [second.id, first.id],
        act,
        fixtureHash,
      ),
      visit: ServicePhotoSystem.visitPhotoOf(shot, visit, CUT, IVAN),
      publish: ServicePhotoSystem.publishPlan(waiting, granted, LATER),
      unpublish: ServicePhotoSystem.unpublishPlan(
        published,
        notGiven,
        shot.path,
        LATER,
      ),
      room: ServicePhotoSystem.roomLeft(gallery),
      holds: ServicePhotoSystem.consentHolds(granted),
    });
    const once = run();
    expect(run()).toEqual(once);
    expect(once.add.ok && once.remove.ok && once.order.ok).toBe(true);
  });
});
