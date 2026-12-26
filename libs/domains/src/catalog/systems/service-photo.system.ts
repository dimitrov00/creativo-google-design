import { type Actor, Roles } from '@creativo/domains/identity/components';
import {
  AuditAction,
  type ErasureLifecycle,
  ErasureStatus,
} from '@creativo/domains/governance/components';
import {
  type CatalogAction,
  PhotoOrigin,
  ServiceLifecycle,
  ServicePhotoLifecycle,
  ServicePhotoStatus,
} from '@creativo/domains/catalog/components';
import { CustomerPhotoConsent } from '@creativo/domains/customers/components';
import { StaffLink } from '@creativo/domains/team/components';
import {
  type StoredObjectFacts,
  WriteOp,
} from '@creativo/domains/contracts/components';
import {
  AuditResourceId,
  type BarberId,
  type CustomerId,
  type OperationId,
  Result,
  type ServiceId,
  type ServicePhotoId,
  type UserId,
  type UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { CatalogError } from '@creativo/domains/catalog/errors';
import type { Appointment } from '@creativo/domains/booking/entities';
import type { AppointmentPhoto } from '@creativo/domains/customers/entities';
import { Collections } from '@creativo/domains/contracts/entities';
import type {
  Service,
  ServicePhoto,
  ServicePhotoMedia,
  ServicePhotoSource,
} from '@creativo/domains/catalog/entities';
import type { User } from '@creativo/domains/identity/entities';
import {
  type AuditRowPlan,
  AuditSystem,
} from '@creativo/domains/governance/audit';
import { MediaSystem } from '@creativo/domains/contracts/systems';
import { CatalogEditSystem } from './catalog-edit.system';
import { ServiceCoverSystem } from './service-cover.system';

/**
 * The most photos one service's gallery holds, waiting ones included: a
 * gallery read is then at most this many documents, the admin grid fills
 * three rows of four (or four of three), and a client swipes a strip, not
 * an album (`docs/designs/catalogue-editor.md` «Gallery»).
 */
const MAX_PER_SERVICE = 12;

/** The largest visit picture taken: `storage.rules`' own cap on a visit photo. */
const VISIT_MAX_BYTES = 8 * 1024 * 1024;

/** A staged file's name: one path segment the browser minted, nothing that climbs or nests. */
const STAGED_NAME = /^[A-Za-z0-9_-]{8,64}$/;

/** The widest picture a photo describes — as a cover's. */
const MAX_PIXELS = 20_000;

/** A new photo's crop: the centre, `MediaRef.centerFocus`'s. */
const CENTRE = 0.5;

/** No source: a picture staff uploaded. */
const NO_SOURCE: ServicePhotoSource = {
  sourceAppointmentId: null,
  sourceAppointmentPhotoId: null,
  subjectCustomerId: null,
};

/** Whole pixels, more than none and no more than {@link MAX_PIXELS}. */
function isPixelSize(value: number): boolean {
  return Number.isInteger(value) && value > 0 && value <= MAX_PIXELS;
}

/** A visit picture's size as stored: whole pixels, or `null` when the visit kept none. */
function pixelsOrNull(value: number | null): number | null {
  return value !== null && isPixelSize(value) ? value : null;
}

/** The record a consent is read from — any client record by structural typing. */
export type ConsentRecord = CustomerPhotoConsent & ErasureLifecycle;

/** Who acts, and the act's name and clock — the audit row's facts. */
export type GalleryAct = {
  /** The STORED staff account of the caller. */
  readonly staff: User;
  readonly actor: Actor;
  readonly operationId: OperationId;
  readonly nowUtcMs: UtcEpochMs;
};

/** What an add reads: the service, its gallery and the photo this act would add. */
export type GalleryFacts = {
  readonly service: Service | null;
  /** The service's photos — at most `MAX_PER_SERVICE + 1` read. */
  readonly gallery: readonly ServicePhoto[];
  /** `servicePhotos/{operationId}` — the act's own photo when it landed before. */
  readonly existing: ServicePhoto | null;
};

/** A photo about to be added: its picture, where it came from, and whether it shows now. */
export type NewServicePhoto = {
  readonly media: ServicePhotoMedia;
  readonly source: ServicePhotoSource;
  readonly published: boolean;
};

/** An act's writes, and for an added photo the status it holds. */
export type GalleryPlan = {
  readonly writes: readonly WriteOp[];
  readonly servicePhotoStatus: ServicePhotoStatus | null;
  /**
   * The photo that already holds this add, when it writes nothing: the
   * act's own (a replay), or the same visit photo already in the gallery;
   * `null` when the add writes.
   */
  readonly heldPhotoId: ServicePhotoId | null;
};

/** Where an upload's bytes are and where its public copy goes. */
export type GalleryUploadPlan = {
  /** `pending/{caller}/{name}` — the caller's own staged upload. */
  readonly stagedPath: string;
  /** The photo's public copy. */
  readonly media: ServicePhotoMedia;
};

/** A visit's photo, judged: the client it shows and its picture. */
export type VisitPhotoPick = {
  readonly photo: AppointmentPhoto;
  readonly subjectCustomerId: CustomerId;
};

/** A consent sync's plan for one photo: the write, and the object it leaves behind. */
export type ConsentSyncPlan = {
  readonly writes: readonly WriteOp[];
  /** A public copy nothing names after the write — deleted after it commits. */
  readonly leftBehindPath: string | null;
};

/** A stored photo's field names, ascending — what its removal's row names. */
function fieldsOf(photo: ServicePhoto): readonly string[] {
  const fields: string[] = [];
  for (const key of Object.keys(photo)) if (key !== 'id') fields.push(key);
  return fields.sort();
}

/** The writes plus ONE catalogue row per written photo. */
function withRows(
  writes: readonly WriteOp[],
  rows: readonly {
    readonly action: CatalogAction;
    readonly photoId: ServicePhotoId;
    readonly fields: readonly string[];
  }[],
  act: GalleryAct,
  hash: (input: string) => string,
): readonly WriteOp[] {
  const plans: AuditRowPlan[] = [];
  for (const row of rows) {
    plans.push(
      AuditSystem.planCatalog(
        row.action,
        AuditResourceId.forServicePhoto(row.photoId),
        row.fields,
        act.actor,
        act.nowUtcMs,
        act.operationId,
      ),
    );
  }
  return [...writes, ...AuditSystem.createsOf(plans, hash)];
}

/** The gallery's photo taken from the same visit photo as `added`, or `null` — one visit photo, one place. */
function sameVisitPhoto(
  gallery: readonly ServicePhoto[],
  added: NewServicePhoto,
): ServicePhoto | null {
  const source = added.source.sourceAppointmentPhotoId;
  if (source === null) return null;
  for (let i = 0; i < gallery.length; i++) {
    const photo = gallery[i] as ServicePhoto;
    if (photo.sourceAppointmentPhotoId === source) return photo;
  }
  return null;
}

/** The service of `services` named `serviceId`, or `null`. */
function serviceIn(
  services: readonly Service[],
  serviceId: ServiceId,
): Service | null {
  for (let i = 0; i < services.length; i++) {
    const service = services[i] as Service;
    if (service.id === serviceId) return service;
  }
  return null;
}

/** The place after every photo of the gallery — `0` for the first. */
function nextSortOrder(gallery: readonly ServicePhoto[]): number {
  let last = -1;
  for (let i = 0; i < gallery.length; i++) {
    const order = (gallery[i] as ServicePhoto).sortOrder;
    if (order > last) last = order;
  }
  return last + 1;
}

/**
 * ServicePhotoSystem — a service's gallery (`servicePhotos/{id}`,
 * `docs/designs/catalogue-editor.md` «Gallery»): who may add, remove and
 * reorder its photos, what a new photo's status is given its client's
 * consent, what each act writes, and what a change of consent publishes or
 * takes back. Pure: the pipelines read, copy and delete; this decides.
 *
 * - **Who.** The owner and a content editor (`Roles.managesCatalog`) add
 *   to, remove from and reorder any gallery. A barber adds to the gallery
 *   of a service they perform (their linked barber record has an element in
 *   its `offerings`) and removes what they added; the order is the
 *   catalogue's.
 * - **Consent.** A photo staff upload is published at once. A photo taken
 *   from a visit shows its client, so it is published only while their
 *   record says yes and is not being erased ({@link consentHolds}); else it
 *   waits, staff-only, pointing at the visit's own picture.
 */
export const ServicePhotoSystem = {
  MAX_PER_SERVICE,
  VISIT_MAX_BYTES,

  /** The folder a service's gallery copies are kept in — apart from its covers. */
  folderOf(serviceId: ServiceId): string {
    return `${ServiceCoverSystem.folderOf(serviceId)}gallery/`;
  },

  /** The public copy of photo `photoId` of `serviceId`'s gallery. */
  publicPathOf(serviceId: ServiceId, photoId: ServicePhotoId): string {
    return `${ServicePhotoSystem.folderOf(serviceId)}${photoId}`;
  },

  /** Whether a photo's object is one of its gallery's own public copies — never a visit's picture. */
  holdsPublicCopy(photo: ServicePhoto): boolean {
    return photo.photoMediaPath.startsWith(
      ServicePhotoSystem.folderOf(photo.serviceId),
    );
  },

  /**
   * Whether a client's photos may be public: their record says yes and is
   * not being erased. A record that is not there says no.
   */
  consentHolds(record: ConsentRecord | null): boolean {
    return (
      record !== null &&
      CustomerPhotoConsent.isGranted(record) &&
      record.erasureStatus === ErasureStatus.None
    );
  },

  /**
   * Whether the staff account may add to `service`'s gallery — a
   * catalogue manager always; a barber when their linked record performs
   * it — answering the barber record the photo is credited to (`null` for
   * an account linked to none), else `CATALOG_SERVICE_PHOTO_FORBIDDEN`.
   */
  mayAdd(staff: User, service: Service): Result<BarberId | null, CatalogError> {
    const barberId = StaffLink.of(staff).linkedBarberId;
    if (Roles.managesCatalog(staff.roles)) return Result.ok(barberId);
    if (barberId !== null) {
      for (const offering of service.offerings) {
        if (offering.barberId === barberId) return Result.ok(barberId);
      }
    }
    return Result.err(CatalogError.servicePhotoForbidden(service.id));
  },

  /**
   * Whose seats a visit photo must come from for the staff account to add
   * it ({@link visitPhotoOf}'s `ownSeatsOf`): any seat for a catalogue
   * manager (`null`), else the seats of the barber record they are linked
   * to (`null` for one linked to none, whom {@link mayAdd} refuses).
   */
  ownSeatsOf(staff: User): BarberId | null {
    return Roles.managesCatalog(staff.roles)
      ? null
      : StaffLink.of(staff).linkedBarberId;
  },

  /**
   * The services a visit's photo may go into for the staff account, each
   * once, in the order of the visit's seats: every service of a seat
   * {@link visitPhotoOf} admits the photo into (as a barber, a seat of
   * their own) that the account may add to ({@link mayAdd}) — the server's
   * own tests, so an offer is never refused for who or what it is. None
   * for a picture adopted from the library or linked to no client, and
   * none for a service the catalogue no longer holds.
   */
  galleryServicesOf(
    photo: AppointmentPhoto,
    appointment: Appointment,
    services: readonly Service[],
    staff: User,
  ): readonly Service[] {
    const ownSeats = ServicePhotoSystem.ownSeatsOf(staff);
    const offered: Service[] = [];
    for (const seat of appointment.seats) {
      if (serviceIn(offered, seat.serviceId) !== null) continue;
      const service = serviceIn(services, seat.serviceId);
      if (
        service !== null &&
        ServicePhotoSystem.mayAdd(staff, service).ok &&
        ServicePhotoSystem.visitPhotoOf(
          photo,
          appointment,
          service.id,
          ownSeats,
        ).ok
      ) {
        offered.push(service);
      }
    }
    return offered;
  },

  /** Whether the staff account may remove `photo`: a catalogue manager, or whoever added it. */
  mayRemove(staff: User, photo: ServicePhoto): Result<void, CatalogError> {
    return Roles.managesCatalog(staff.roles) || photo.addedByUserId === staff.id
      ? Result.ok(undefined)
      : Result.err(CatalogError.servicePhotoForbidden(photo.serviceId));
  },

  /** Whether the staff account may reorder a gallery: the catalogue's managers only. */
  mayOrder(staff: User, serviceId: ServiceId): Result<void, CatalogError> {
    return Roles.managesCatalog(staff.roles)
      ? Result.ok(undefined)
      : Result.err(CatalogError.servicePhotoForbidden(serviceId));
  },

  /**
   * Where an upload's staged bytes are (under the CALLER'S own folder — a
   * name that is one plain segment, else `CATALOG_EDIT_INVALID_INPUT`
   * naming `stagedName`) and the public copy the photo will hold: named
   * after the act, its size as measured (whole pixels, else
   * `CATALOG_EDIT_INVALID_INPUT` naming the axis), a centred crop.
   */
  uploadPlanOf(input: {
    readonly callerUserId: UserId;
    readonly serviceId: ServiceId;
    readonly photoId: ServicePhotoId;
    readonly stagedName: string;
    readonly mediaWidth: number;
    readonly mediaHeight: number;
  }): Result<GalleryUploadPlan, CatalogError> {
    if (!STAGED_NAME.test(input.stagedName)) {
      return Result.err(CatalogError.editInvalidInput('stagedName'));
    }
    if (!isPixelSize(input.mediaWidth)) {
      return Result.err(CatalogError.editInvalidInput('mediaWidth'));
    }
    if (!isPixelSize(input.mediaHeight)) {
      return Result.err(CatalogError.editInvalidInput('mediaHeight'));
    }
    return Result.ok({
      stagedPath: MediaSystem.stagedPathOf(
        input.callerUserId,
        input.stagedName,
      ),
      media: {
        photoMediaPath: ServicePhotoSystem.publicPathOf(
          input.serviceId,
          input.photoId,
        ),
        photoMediaWidth: input.mediaWidth,
        photoMediaHeight: input.mediaHeight,
        photoMediaBlurhash: null,
        photoMediaFocalX: CENTRE,
        photoMediaFocalY: CENTRE,
      },
    });
  },

  /**
   * Whether a staged upload is a picture the shop shows — the cover's own
   * rule (an image type, something in it, at most 5 MB), else
   * `CATALOG_SERVICE_PHOTO_INVALID`.
   */
  admitUpload(facts: StoredObjectFacts): Result<void, CatalogError> {
    return ServiceCoverSystem.admitObject(facts).ok
      ? Result.ok(undefined)
      : Result.err(CatalogError.servicePhotoInvalid());
  },

  /**
   * Whether a visit's picture may be copied out: an image type, something
   * in it, no more than {@link VISIT_MAX_BYTES} — else
   * `CATALOG_SERVICE_PHOTO_INVALID`.
   */
  admitVisitObject(facts: StoredObjectFacts): Result<void, CatalogError> {
    return facts.contentType !== null &&
      ServiceCoverSystem.CONTENT_TYPES.includes(facts.contentType) &&
      facts.sizeBytes > 0 &&
      facts.sizeBytes <= VISIT_MAX_BYTES
      ? Result.ok(undefined)
      : Result.err(CatalogError.servicePhotoInvalid());
  },

  /**
   * Whether a visit's photo may go into `serviceId`'s gallery, and the
   * client it shows:
   *
   * - the photo and its visit are there, and the photo is that visit's
   *   (`CATALOG_SERVICE_PHOTO_VISIT_PHOTO_NOT_FOUND`);
   * - it was shot at the visit — a picture adopted from the shop's library
   *   shows no visit (`CATALOG_SERVICE_PHOTO_INVALID`);
   * - the visit had a seat of that service — the caller's own seat when
   *   they add as a barber, not as a catalogue manager
   *   (`CATALOG_SERVICE_PHOTO_VISIT_MISMATCH`);
   * - it is linked to a client record, the one person who can agree to it
   *   being shown (`CATALOG_SERVICE_PHOTO_NO_CLIENT`).
   */
  visitPhotoOf(
    photo: AppointmentPhoto | null,
    appointment: Appointment | null,
    serviceId: ServiceId,
    ownSeatsOf: BarberId | null,
  ): Result<VisitPhotoPick, CatalogError> {
    if (
      photo === null ||
      appointment === null ||
      photo.appointmentId !== appointment.id
    ) {
      return Result.err(CatalogError.servicePhotoVisitPhotoNotFound());
    }
    if (photo.photoOrigin !== PhotoOrigin.Shot) {
      return Result.err(CatalogError.servicePhotoInvalid());
    }
    let seated = false;
    for (const seat of appointment.seats) {
      if (
        seat.serviceId === serviceId &&
        (ownSeatsOf === null || seat.barberId === ownSeatsOf)
      ) {
        seated = true;
        break;
      }
    }
    if (!seated) {
      return Result.err(CatalogError.servicePhotoVisitMismatch(serviceId));
    }
    return photo.clientCustomerId === null
      ? Result.err(CatalogError.servicePhotoNoClient())
      : Result.ok({ photo, subjectCustomerId: photo.clientCustomerId });
  },

  /**
   * A visit photo's picture and source: published, the public copy named
   * after the act under the gallery's folder; waiting, the visit's own
   * staff-only object. The size is the visit's, `null` when it kept none;
   * the crop centred.
   */
  visitPhotoOfGallery(
    pick: VisitPhotoPick,
    serviceId: ServiceId,
    photoId: ServicePhotoId,
    published: boolean,
  ): NewServicePhoto {
    return {
      media: {
        photoMediaPath: published
          ? ServicePhotoSystem.publicPathOf(serviceId, photoId)
          : pick.photo.path,
        photoMediaWidth: pixelsOrNull(pick.photo.width),
        photoMediaHeight: pixelsOrNull(pick.photo.height),
        photoMediaBlurhash: null,
        photoMediaFocalX: CENTRE,
        photoMediaFocalY: CENTRE,
      },
      source: {
        sourceAppointmentId: pick.photo.appointmentId,
        sourceAppointmentPhotoId: pick.photo.id,
        subjectCustomerId: pick.subjectCustomerId,
      },
      published,
    };
  },

  /** An upload's new photo: its public copy, no source, published. */
  uploadOfGallery(media: ServicePhotoMedia): NewServicePhoto {
    return { media, source: NO_SOURCE, published: true };
  },

  /**
   * An add's plan, over the stored gallery: the act's photo already there
   * (a replay), or the same visit photo already in this gallery, writes
   * nothing and answers its status; else the service is
   * there (`CATALOG_SERVICE_NOT_FOUND`) and published
   * (`CATALOG_SERVICE_NOT_PUBLISHED`), the caller may add to it
   * ({@link mayAdd}), the gallery has room (`CATALOG_SERVICE_PHOTO_LIMIT`),
   * and the photo is created after every other one — with ONE row,
   * `CATALOG_SERVICE_PHOTO_ADDED`, naming its fields.
   */
  addPlan(
    facts: GalleryFacts,
    serviceId: ServiceId,
    photoId: ServicePhotoId,
    added: NewServicePhoto,
    act: GalleryAct,
    hash: (input: string) => string,
  ): Result<GalleryPlan, CatalogError> {
    const held = facts.existing ?? sameVisitPhoto(facts.gallery, added);
    if (held !== null) {
      return Result.ok({
        writes: [],
        servicePhotoStatus: held.servicePhotoStatus,
        heldPhotoId: held.id,
      });
    }
    const service = facts.service;
    if (service === null) {
      return Result.err(CatalogError.serviceNotFound(serviceId));
    }
    // A gallery photo is a public copy: it waits for the service's first
    // publication (`docs/architecture/decisions/2026-12-18-a-new-service-before-it-is-published.md`).
    if (!ServiceLifecycle.isPublished(service)) {
      return Result.err(CatalogError.serviceNotPublished(serviceId));
    }
    const may = ServicePhotoSystem.mayAdd(act.staff, service);
    if (!may.ok) return may;
    if (facts.gallery.length >= MAX_PER_SERVICE) {
      return Result.err(
        CatalogError.servicePhotoLimit(serviceId, MAX_PER_SERVICE),
      );
    }
    const lifecycle: ServicePhotoLifecycle = added.published
      ? ServicePhotoLifecycle.published(act.nowUtcMs)
      : ServicePhotoLifecycle.awaitingConsent(act.nowUtcMs);
    const body: Omit<ServicePhoto, 'id'> = {
      serviceId,
      sortOrder: nextSortOrder(facts.gallery),
      addedByUserId: act.staff.id,
      addedByBarberId: may.value,
      addedAtUtcMs: act.nowUtcMs,
      ...added.media,
      ...added.source,
      ...lifecycle,
    };
    return Result.ok({
      writes: withRows(
        [WriteOp.create([Collections.ServicePhotos, photoId], body)],
        [
          {
            action: AuditAction.CatalogServicePhotoAdded,
            photoId,
            fields: Object.keys(body).sort(),
          },
        ],
        act,
        hash,
      ),
      servicePhotoStatus: lifecycle.servicePhotoStatus,
      heldPhotoId: null,
    });
  },

  /**
   * A removal's plan: a photo no longer there writes nothing (this act's
   * replay, or another's); else the caller may remove it
   * ({@link mayRemove}) and it is deleted with ONE row,
   * `CATALOG_SERVICE_PHOTO_REMOVED`. The public copy it leaves behind is
   * {@link holdsPublicCopy}'s — a waiting photo's object is the visit's,
   * never the gallery's to delete.
   */
  removePlan(
    photo: ServicePhoto | null,
    act: GalleryAct,
    hash: (input: string) => string,
  ): Result<ConsentSyncPlan, CatalogError> {
    if (photo === null) return Result.ok({ writes: [], leftBehindPath: null });
    const may = ServicePhotoSystem.mayRemove(act.staff, photo);
    if (!may.ok) return may;
    return Result.ok({
      writes: withRows(
        [WriteOp.remove([Collections.ServicePhotos, photo.id])],
        [
          {
            action: AuditAction.CatalogServicePhotoRemoved,
            photoId: photo.id,
            fields: fieldsOf(photo),
          },
        ],
        act,
        hash,
      ),
      leftBehindPath: ServicePhotoSystem.holdsPublicCopy(photo)
        ? photo.photoMediaPath
        : null,
    });
  },

  /**
   * A reorder's plan: the caller may reorder ({@link mayOrder}); the photos
   * named take the places they hold between them, in the order sent
   * (`CatalogEditSystem.permuted` — an id twice is
   * `CATALOG_EDIT_INVALID_INPUT`, one not in the gallery
   * `CATALOG_SERVICE_PHOTO_NOT_FOUND`); each photo that moves is updated
   * with ONE row, `CATALOG_SERVICE_PHOTO_CHANGED` naming `sortOrder`.
   */
  orderPlan(
    gallery: readonly ServicePhoto[],
    serviceId: ServiceId,
    photoIds: readonly ServicePhotoId[],
    act: GalleryAct,
    hash: (input: string) => string,
  ): Result<readonly WriteOp[], CatalogError> {
    const may = ServicePhotoSystem.mayOrder(act.staff, serviceId);
    if (!may.ok) return may;
    const moved = CatalogEditSystem.permuted(
      gallery,
      photoIds,
      CatalogError.servicePhotoNotFound,
      'servicePhotoIds',
    );
    if (!moved.ok) return moved;
    const writes: WriteOp[] = [];
    const rows: {
      readonly action: CatalogAction;
      readonly photoId: ServicePhotoId;
      readonly fields: readonly string[];
    }[] = [];
    for (const { id, sortOrder } of moved.value) {
      writes.push(
        WriteOp.update([Collections.ServicePhotos, id], { sortOrder }),
      );
      rows.push({
        action: AuditAction.CatalogServicePhotoChanged,
        photoId: id,
        fields: ['sortOrder'],
      });
    }
    return Result.ok(withRows(writes, rows, act, hash));
  },

  /**
   * Publishing a waiting photo whose client now agrees — decided over the
   * STORED photo and record inside the transaction: still waiting, and
   * consent still holding, it turns `PUBLISHED` onto its public copy
   * (copied before the commit); anything else writes nothing. Not audited:
   * the consent's own act is (`PRIVACY_PHOTO_CONSENT_SET`); the trigger
   * logs it.
   */
  publishPlan(
    photo: ServicePhoto | null,
    record: ConsentRecord | null,
    nowUtcMs: UtcEpochMs,
  ): readonly WriteOp[] {
    if (
      photo === null ||
      photo.servicePhotoStatus !== ServicePhotoStatus.AwaitingConsent ||
      !ServicePhotoSystem.consentHolds(record)
    ) {
      return [];
    }
    const published = ServicePhotoLifecycle.published(nowUtcMs);
    return [
      WriteOp.transition(
        [Collections.ServicePhotos, photo.id],
        {
          ...published,
          photoMediaPath: ServicePhotoSystem.publicPathOf(
            photo.serviceId,
            photo.id,
          ),
        },
        WriteOp.variantFieldsToDelete(
          ServicePhotoLifecycle.awaitingConsent(photo.consentAwaitedSinceUtcMs),
          published,
        ),
      ),
    ];
  },

  /**
   * Taking back a published photo whose client no longer agrees (or whose
   * record is being erased) — decided over the STORED photo and record:
   * still published and consent not holding, it turns `AWAITING_CONSENT`
   * onto the visit's own picture when that is still there
   * (`visitPath`), and is removed when it is not — a photo with nothing
   * left to wait with. Its public copy is left behind, to delete after the
   * commit.
   */
  unpublishPlan(
    photo: ServicePhoto | null,
    record: ConsentRecord | null,
    visitPath: string | null,
    nowUtcMs: UtcEpochMs,
  ): ConsentSyncPlan {
    if (
      photo === null ||
      photo.servicePhotoStatus !== ServicePhotoStatus.Published ||
      photo.subjectCustomerId === null ||
      ServicePhotoSystem.consentHolds(record)
    ) {
      return { writes: [], leftBehindPath: null };
    }
    const leftBehindPath = ServicePhotoSystem.holdsPublicCopy(photo)
      ? photo.photoMediaPath
      : null;
    if (visitPath === null) {
      return {
        writes: [WriteOp.remove([Collections.ServicePhotos, photo.id])],
        leftBehindPath,
      };
    }
    const waiting = ServicePhotoLifecycle.awaitingConsent(nowUtcMs);
    return {
      writes: [
        WriteOp.transition(
          [Collections.ServicePhotos, photo.id],
          { ...waiting, photoMediaPath: visitPath },
          WriteOp.variantFieldsToDelete(
            ServicePhotoLifecycle.published(photo.publishedAtUtcMs),
            waiting,
          ),
        ),
      ],
      leftBehindPath,
    };
  },

  /**
   * How many more photos `gallery` takes before it holds
   * {@link MAX_PER_SERVICE}, waiting ones counted — none when it is full,
   * or past full after two adds crossed (the staff read answers one
   * more). The admin sheet's picker sends no more pictures than this.
   */
  roomLeft(gallery: readonly ServicePhoto[]): number {
    return Math.max(0, MAX_PER_SERVICE - gallery.length);
  },
} as const;
