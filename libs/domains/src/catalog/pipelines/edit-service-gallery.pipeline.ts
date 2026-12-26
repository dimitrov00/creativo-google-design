import { Actor, Roles } from '@creativo/domains/identity/components';
import {
  ServiceGalleryEdit,
  type ServiceGalleryCall,
  ServicePhotoStatus,
} from '@creativo/domains/catalog/components';
import type { WriteOp } from '@creativo/domains/contracts/components';
import {
  type AppointmentPhotoId,
  type OperationId,
  Result,
  type ServiceId,
  ServicePhotoId,
  type UserId,
  type UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { LogEvent } from '@creativo/domains/contracts/primitives';
import type { AccessError } from '@creativo/domains/identity/errors';
import { CatalogError } from '@creativo/domains/catalog/errors';
import type { RepositoryError } from '@creativo/domains/contracts/errors';
import type { Appointment } from '@creativo/domains/booking/entities';
import type {
  AppointmentPhoto,
  Customer,
} from '@creativo/domains/customers/entities';
import { Collections, QueryOp } from '@creativo/domains/contracts/entities';
import type { Service, ServicePhoto } from '@creativo/domains/catalog/entities';
import type { User } from '@creativo/domains/identity/entities';
import type {
  ClockPorts,
  CommitPorts,
  HashPorts,
  LogPorts,
  QuerySpec,
  ReadTx,
  StoredObjectCopyPorts,
  StoredObjectPublishPorts,
} from '@creativo/domains/contracts/ports';
import type { StoredObjectDeletePorts } from '@creativo/domains/governance/ports';
import {
  type ConsentSyncPlan,
  type GalleryAct,
  type GalleryFacts,
  type GalleryPlan,
  ServicePhotoSystem,
} from '@creativo/domains/catalog/systems';
import { StaffAccessSystem } from '@creativo/domains/team/systems';
import type { CatalogCaller } from './edit-catalog.pipeline';

/**
 * `editServiceGallery` — a service's gallery, edited by staff
 * (`docs/designs/catalogue-editor.md` «Gallery»): a photo added from a
 * picture the caller staged, or from a visit's photo; a photo removed; the
 * gallery put in a new order — ONE act per call, on `serviceGalleryEdit`.
 *
 * 1. **Who may**, on the VERIFIED token: a signed-in session
 *    (`CATALOG_EDIT_UNAUTHENTICATED`) holding a staff role
 *    (`CATALOG_EDIT_FORBIDDEN`) — then, inside every transaction, the
 *    STORED account (`StaffAccessSystem.staffOf`, `ACCESS_NOT_STAFF`) and
 *    `ServicePhotoSystem`'s reach: the catalogue's managers anything, a
 *    barber adds to a service they perform and removes what they added
 *    (`CATALOG_SERVICE_PHOTO_FORBIDDEN`).
 * 2. **An add** (Law 4: the transaction is the sandwich) runs its decision
 *    twice: once in a commit that writes nothing — a refusal is answered,
 *    and this act's photo already there (a replay) answers, before any
 *    object is touched — then, the bytes in place, for real. A published
 *    photo's bytes are a PUBLIC copy under the service's gallery folder,
 *    copied before the photo names it: an upload's from the caller's staged
 *    file (`CATALOG_SERVICE_PHOTO_UPLOAD_MISSING`,
 *    `CATALOG_SERVICE_PHOTO_INVALID`), a visit photo's from the visit's own
 *    picture, bare of the metadata that names its client. A visit photo
 *    whose client has not agreed is created waiting, pointing at the
 *    visit's own staff-only picture, and nothing is copied. A commit that
 *    lands no public photo leaves its copy to be deleted.
 * 3. **A removal** deletes the photo and, after the commit, its public
 *    copy — never a visit's picture.
 * 4. **A reorder** moves the photos named.
 *
 * Every write carries ONE audit row per photo, credited to the caller,
 * inside the same commit (`AuditSystem.planCatalog`). After an upload
 * lands, the staged file is deleted; a failed clean-up is logged
 * (`catalog.gallery_cleanup_failed`), never the call's answer.
 *
 * The answer: the act, and the status of a photo it added.
 */

/** The call as the wire decoded it, with the verified caller. */
export type EditServiceGalleryCommand = ServiceGalleryCall.Request &
  CatalogCaller & {
    /** The act's name — REQUIRED: an added photo's id, and the audit rows' key. */
    readonly operationId: OperationId;
  };

export type EditServiceGalleryPorts = CommitPorts &
  ClockPorts &
  HashPorts &
  StoredObjectCopyPorts &
  StoredObjectPublishPorts &
  StoredObjectDeletePorts &
  LogPorts;

type Refusal = CatalogError | AccessError | RepositoryError;

/** A service's photos — at most one past the cap, so a full gallery is known full. */
export function galleryQuery(serviceId: ServiceId): QuerySpec {
  return {
    collection: [Collections.ServicePhotos],
    where: [{ field: 'serviceId', op: QueryOp.Eq, value: serviceId }],
    orderBy: [],
    limit: ServicePhotoSystem.MAX_PER_SERVICE + 1,
  };
}

/**
 * The caller of `editServiceGallery` — a uid whose claims hold a staff
 * role, or the refusal. The wire asks it before it reads the payload; the
 * pipeline asks it again, and the stored account after it.
 */
export function admitGalleryCaller(
  caller: CatalogCaller,
): Result<
  UserId,
  CatalogError.EditUnauthenticated | CatalogError.EditForbidden
> {
  if (caller.callerUserId === null) {
    return Result.err(CatalogError.editUnauthenticated());
  }
  return Roles.isStaff(caller.callerRoles)
    ? Result.ok(caller.callerUserId)
    : Result.err(CatalogError.editForbidden());
}

/** The stored caller, asked again: a staff account, not blocked or erased. */
function actOf(
  caller: User | null,
  callerUserId: UserId,
  operationId: OperationId,
  nowUtcMs: UtcEpochMs,
): Result<GalleryAct, AccessError> {
  const staff = StaffAccessSystem.staffOf(caller, nowUtcMs);
  if (!staff.ok) return staff;
  return Result.ok({
    staff: staff.value,
    actor: Actor.forCaller(callerUserId, staff.value.roles),
    operationId,
    nowUtcMs,
  });
}

/** What an add reads: the caller, the service, its gallery, the act's own photo. */
type AddSnapshot = GalleryFacts & { readonly caller: User | null };

/** A visit photo's add reads the visit, its photo and its client's record too. */
type VisitSnapshot = AddSnapshot & {
  readonly photo: AppointmentPhoto | null;
  readonly appointment: Appointment | null;
  readonly record: Customer | null;
};

function readAdd(
  callerUserId: UserId,
  serviceId: ServiceId,
  photoId: ServicePhotoId,
) {
  return async (tx: ReadTx): Promise<AddSnapshot> => {
    const [caller, service, existing, gallery] = await Promise.all([
      tx.get<User>([Collections.Users, callerUserId]),
      tx.get<Service>([Collections.Services, serviceId]),
      tx.get<ServicePhoto>([Collections.ServicePhotos, photoId]),
      tx.query<ServicePhoto>(galleryQuery(serviceId)),
    ]);
    return { caller, service, existing, gallery };
  };
}

function readVisitAdd(
  callerUserId: UserId,
  serviceId: ServiceId,
  photoId: ServicePhotoId,
  appointmentPhotoId: AppointmentPhotoId,
) {
  const base = readAdd(callerUserId, serviceId, photoId);
  return async (tx: ReadTx): Promise<VisitSnapshot> => {
    const [snapshot, photo] = await Promise.all([
      base(tx),
      tx.get<AppointmentPhoto>([
        Collections.AppointmentPhotos,
        appointmentPhotoId,
      ]),
    ]);
    if (photo === null) {
      return { ...snapshot, photo, appointment: null, record: null };
    }
    const [appointment, record] = await Promise.all([
      tx.get<Appointment>([Collections.Appointments, photo.appointmentId]),
      photo.clientCustomerId === null
        ? Promise.resolve(null)
        : tx.get<Customer>([Collections.Customers, photo.clientCustomerId]),
    ]);
    return { ...snapshot, photo, appointment, record };
  };
}

/** What an add's decision leaves: its writes, the photo's status, and where its bytes go. */
type AddDecided = GalleryPlan & {
  /** Whether the photo is to be public — so its bytes are copied out first. */
  readonly wantsCopy: boolean;
  /** Where its bytes come from — the staged upload, or the visit's picture. */
  readonly fromPath: string;
};

export const editServiceGallery =
  (ports: EditServiceGalleryPorts) =>
  async (
    cmd: EditServiceGalleryCommand,
  ): Promise<Result<ServiceGalleryCall.Saved, Refusal>> => {
    const admitted = admitGalleryCaller(cmd);
    if (!admitted.ok) return admitted;
    const callerUserId = admitted.value;
    const photoId = ServicePhotoId.parse(cmd.operationId);
    if (!photoId.ok) {
      return Result.err(CatalogError.editInvalidInput('operationId'));
    }
    // Read once, before any transaction: a decision may run more than once.
    const nowUtcMs = ports.nowUtcMs();
    const savedOf = (
      servicePhotoStatus: ServicePhotoStatus | null,
    ): Result<ServiceGalleryCall.Saved, never> =>
      Result.ok({
        serviceGalleryEdit: cmd.serviceGalleryEdit,
        servicePhotoStatus,
      });

    if (cmd.serviceGalleryEdit === ServiceGalleryEdit.RemovePhoto) {
      const committed = await ports.commit(
        async (tx) => {
          const [caller, photo] = await Promise.all([
            tx.get<User>([Collections.Users, callerUserId]),
            tx.get<ServicePhoto>([
              Collections.ServicePhotos,
              cmd.servicePhotoId,
            ]),
          ]);
          return { caller, photo };
        },
        ({
          caller,
          photo,
        }): Result<ConsentSyncPlan, CatalogError | AccessError> => {
          const act = actOf(caller, callerUserId, cmd.operationId, nowUtcMs);
          if (!act.ok) return act;
          return ServicePhotoSystem.removePlan(photo, act.value, ports.hash);
        },
      );
      if (!committed.ok) return committed;
      const left = committed.value.leftBehindPath;
      if (left !== null) await discard(ports, left, cmd.operationId);
      return savedOf(null);
    }

    if (cmd.serviceGalleryEdit === ServiceGalleryEdit.OrderPhotos) {
      const committed = await ports.commit(
        async (tx) => {
          const [caller, gallery] = await Promise.all([
            tx.get<User>([Collections.Users, callerUserId]),
            tx.query<ServicePhoto>(galleryQuery(cmd.serviceId)),
          ]);
          return { caller, gallery };
        },
        ({
          caller,
          gallery,
        }): Result<
          { readonly writes: readonly WriteOp[] },
          CatalogError | AccessError
        > => {
          const act = actOf(caller, callerUserId, cmd.operationId, nowUtcMs);
          if (!act.ok) return act;
          const writes = ServicePhotoSystem.orderPlan(
            gallery,
            cmd.serviceId,
            cmd.servicePhotoIds,
            act.value,
            ports.hash,
          );
          return writes.ok ? Result.ok({ writes: writes.value }) : writes;
        },
      );
      return committed.ok ? savedOf(null) : committed;
    }

    // An add: the decision over the stored gallery, the bytes, the commit.
    let read: (tx: ReadTx) => Promise<AddSnapshot>;
    let decide: (
      snapshot: AddSnapshot,
      copied: boolean,
    ) => Result<AddDecided, CatalogError | AccessError>;
    if (cmd.serviceGalleryEdit === ServiceGalleryEdit.AddUpload) {
      const planned = ServicePhotoSystem.uploadPlanOf({
        callerUserId,
        serviceId: cmd.serviceId,
        photoId: photoId.value,
        stagedName: cmd.stagedName,
        mediaWidth: cmd.mediaWidth,
        mediaHeight: cmd.mediaHeight,
      });
      if (!planned.ok) return planned;
      const { stagedPath, media } = planned.value;
      read = readAdd(callerUserId, cmd.serviceId, photoId.value);
      decide = (snapshot) => {
        const act = actOf(
          snapshot.caller,
          callerUserId,
          cmd.operationId,
          nowUtcMs,
        );
        if (!act.ok) return act;
        const plan = ServicePhotoSystem.addPlan(
          snapshot,
          cmd.serviceId,
          photoId.value,
          ServicePhotoSystem.uploadOfGallery(media),
          act.value,
          ports.hash,
        );
        return plan.ok
          ? Result.ok({ ...plan.value, wantsCopy: true, fromPath: stagedPath })
          : plan;
      };
    } else {
      read = readVisitAdd(
        callerUserId,
        cmd.serviceId,
        photoId.value,
        cmd.appointmentPhotoId,
      );
      decide = (snapshot, copied) => {
        const visit = snapshot as VisitSnapshot;
        const act = actOf(
          visit.caller,
          callerUserId,
          cmd.operationId,
          nowUtcMs,
        );
        if (!act.ok) return act;
        const pick = ServicePhotoSystem.visitPhotoOf(
          visit.photo,
          visit.appointment,
          cmd.serviceId,
          ServicePhotoSystem.ownSeatsOf(act.value.staff),
        );
        if (!pick.ok) return pick;
        // Public only with the client's yes — and only once its copy is in
        // place: a yes that arrived after the bytes were judged leaves the
        // photo waiting (`docs/designs/catalogue-editor.md` «Gallery»).
        const consented = ServicePhotoSystem.consentHolds(visit.record);
        const plan = ServicePhotoSystem.addPlan(
          visit,
          cmd.serviceId,
          photoId.value,
          ServicePhotoSystem.visitPhotoOfGallery(
            pick.value,
            cmd.serviceId,
            photoId.value,
            consented && copied,
          ),
          act.value,
          ports.hash,
        );
        return plan.ok
          ? Result.ok({
              ...plan.value,
              wantsCopy: consented,
              fromPath: pick.value.photo.path,
            })
          : plan;
      };
    }

    // 2a. The ask — writes nothing.
    const asked = await ports.commit(
      read,
      (snapshot): Result<AddDecided, CatalogError | AccessError> => {
        const decided = decide(snapshot, false);
        return decided.ok
          ? Result.ok({ ...decided.value, writes: [] })
          : decided;
      },
    );
    if (!asked.ok) return asked;
    if (asked.value.heldPhotoId !== null) {
      return savedOf(asked.value.servicePhotoStatus);
    }

    // 2b. The bytes, in place before the photo names them.
    const publicPath = ServicePhotoSystem.publicPathOf(
      cmd.serviceId,
      photoId.value,
    );
    let copied = false;
    if (asked.value.wantsCopy) {
      const bytes =
        cmd.serviceGalleryEdit === ServiceGalleryEdit.AddUpload
          ? await placeUpload(ports, asked.value.fromPath, publicPath)
          : await placeVisitPhoto(ports, asked.value.fromPath, publicPath);
      if (!bytes.ok) return bytes;
      copied = true;
    }

    // 2c. The act, in one commit.
    const committed = await ports.commit(read, (snapshot) =>
      decide(snapshot, copied),
    );
    // The copy is this act's photo's only when the act's own photo stands
    // published on it; else — a refusal, a photo that landed waiting (its
    // client took the yes back meanwhile), or the same visit photo another
    // act placed — nothing names it.
    const keepsCopy =
      committed.ok &&
      committed.value.servicePhotoStatus === ServicePhotoStatus.Published &&
      (committed.value.heldPhotoId === null ||
        committed.value.heldPhotoId === photoId.value);
    if (copied && !keepsCopy) {
      await discard(ports, publicPath, cmd.operationId);
    }
    if (!committed.ok) return committed;
    if (cmd.serviceGalleryEdit === ServiceGalleryEdit.AddUpload) {
      await discard(ports, asked.value.fromPath, cmd.operationId);
    }
    return savedOf(committed.value.servicePhotoStatus);
  };

/**
 * An upload's public copy in place: there already (a retry that copied
 * before), or copied from the staged upload once that is there and is a
 * picture the shop shows.
 */
async function placeUpload(
  ports: StoredObjectCopyPorts,
  stagedPath: string,
  toPath: string,
): Promise<Result<void, CatalogError | RepositoryError>> {
  const landed = await ports.statStoredObject(toPath);
  if (!landed.ok) return landed;
  if (landed.value !== null) return Result.ok(undefined);
  const staged = await ports.statStoredObject(stagedPath);
  if (!staged.ok) return staged;
  if (staged.value === null) {
    return Result.err(CatalogError.servicePhotoUploadMissing());
  }
  const picture = ServicePhotoSystem.admitUpload(staged.value);
  if (!picture.ok) return picture;
  return ports.copyStoredObject(stagedPath, toPath);
}

/**
 * A visit photo's public copy in place: there already, or copied BARE —
 * bytes and type, none of the metadata that names the client — from the
 * visit's own picture once that is there and is a picture the shop shows.
 */
async function placeVisitPhoto(
  ports: StoredObjectCopyPorts & StoredObjectPublishPorts,
  visitPath: string,
  toPath: string,
): Promise<Result<void, CatalogError | RepositoryError>> {
  const landed = await ports.statStoredObject(toPath);
  if (!landed.ok) return landed;
  if (landed.value !== null) return Result.ok(undefined);
  const source = await ports.statStoredObject(visitPath);
  if (!source.ok) return source;
  if (source.value === null) {
    return Result.err(CatalogError.servicePhotoVisitPhotoNotFound());
  }
  const picture = ServicePhotoSystem.admitVisitObject(source.value);
  if (!picture.ok) return picture;
  return ports.publishStoredObject(visitPath, toPath);
}

/** One object nothing names any more, deleted — a failure is logged, never the call's answer. */
async function discard(
  ports: StoredObjectDeletePorts & LogPorts,
  path: string,
  operationId: OperationId,
): Promise<void> {
  const deleted = await ports.deleteStoredObject(path);
  if (!deleted.ok) {
    ports.log('warn', LogEvent.CatalogGalleryCleanupFailed, {
      path,
      operationId,
      errorCode: deleted.error.errorCode,
    });
  }
}
