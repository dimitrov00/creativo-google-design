import { ServicePhotoStatus } from '@creativo/domains/catalog/components';
import type { WriteOp } from '@creativo/domains/contracts/components';
import {
  type CustomerId,
  Result,
} from '@creativo/domains/foundation/primitives';
import { LogEvent } from '@creativo/domains/contracts/primitives';
import type { RepositoryError } from '@creativo/domains/contracts/errors';
import type {
  AppointmentPhoto,
  Customer,
} from '@creativo/domains/customers/entities';
import { Collections } from '@creativo/domains/contracts/entities';
import type { ServicePhoto } from '@creativo/domains/catalog/entities';
import type { ClientServicePhotoPorts } from '@creativo/domains/catalog/ports';
import type {
  ClockPorts,
  CommitPorts,
  LogPorts,
  StoredObjectCopyPorts,
  StoredObjectPublishPorts,
} from '@creativo/domains/contracts/ports';
import type { StoredObjectDeletePorts } from '@creativo/domains/governance/ports';
import {
  type ConsentRecord,
  type ConsentSyncPlan,
  ServicePhotoSystem,
} from '@creativo/domains/catalog/systems';

/**
 * `syncServicePhotoConsent` — the trigger on `customers/{id}` that keeps a
 * client's gallery photos on the side of their answer
 * (`docs/designs/catalogue-editor.md` «Gallery»): when whether their photos
 * may be public changes (`ServicePhotoSystem.consentHolds` — a yes, on a
 * record not under erasure), every gallery photo taken from one of their
 * visits that stands on the other side is moved:
 *
 * - **published** — its visit's picture copied BARE (no metadata naming
 *   the client) to its public path, then, in ONE commit that reads the
 *   photo and the record again, turned `PUBLISHED` onto it. A commit that
 *   finds the answer changed back writes nothing, and the copy is deleted.
 *   A visit picture that is gone leaves the photo waiting
 *   (`catalog.gallery_source_missing`).
 * - **taken back** — in ONE commit that reads the photo, the record and
 *   the visit photo again, turned `AWAITING_CONSENT` onto the visit's own
 *   picture (removed when that picture is gone: nothing is left to wait
 *   with); then its public copy is deleted — a waiting photo's leftover
 *   copy too, and a failed deletion fails the pass so the trigger retries
 *   it. (Two answers given within the same seconds can race a copy against
 *   its deletion; the next answer settles it.)
 *
 * Any other write of the record moves nothing. Every step is idempotent,
 * so a retried event finishes what a failed one started. Not audited here:
 * the answer's own act is (`PRIVACY_PHOTO_CONSENT_SET`); one `info` line
 * of counts (`catalog.gallery_consent_synced`).
 */

/** The record's write, as the trigger read it: its id, and its consent before and after. */
export type ServicePhotoConsentEvent = {
  readonly customerId: CustomerId;
  /** The record before the write — `null` when it was created. */
  readonly before: ConsentRecord | null;
  /** The record after it — `null` when it was deleted. */
  readonly after: ConsentRecord | null;
};

/** How many photos the pass moved each way. */
export type ServicePhotoConsentSynced = {
  readonly publishedCount: number;
  readonly withdrawnCount: number;
};

export type SyncServicePhotoConsentPorts = CommitPorts &
  ClockPorts &
  ClientServicePhotoPorts &
  StoredObjectCopyPorts &
  StoredObjectPublishPorts &
  StoredObjectDeletePorts &
  LogPorts;

/**
 * The most gallery photos one client's pass reads: far past any real
 * client (a gallery holds twelve), and a bound on one event's work.
 */
export const CLIENT_GALLERY_LIMIT = 200;

const NOTHING: ServicePhotoConsentSynced = {
  publishedCount: 0,
  withdrawnCount: 0,
};

export const syncServicePhotoConsent =
  (ports: SyncServicePhotoConsentPorts) =>
  async (
    event: ServicePhotoConsentEvent,
  ): Promise<Result<ServicePhotoConsentSynced, RepositoryError>> => {
    const holds = ServicePhotoSystem.consentHolds(event.after);
    if (ServicePhotoSystem.consentHolds(event.before) === holds) {
      return Result.ok(NOTHING);
    }
    const listed = await ports.listServicePhotosOfClient(
      event.customerId,
      CLIENT_GALLERY_LIMIT,
    );
    if (!listed.ok) return listed;
    let publishedCount = 0;
    let withdrawnCount = 0;
    for (const photo of listed.value) {
      if (photo.subjectCustomerId === null) continue;
      if (holds) {
        if (photo.servicePhotoStatus !== ServicePhotoStatus.AwaitingConsent) {
          continue;
        }
        const moved = await publish(ports, photo, event.customerId);
        if (!moved.ok) return moved;
        if (moved.value) publishedCount++;
      } else {
        const moved = await withdraw(ports, photo, event.customerId);
        if (!moved.ok) return moved;
        if (moved.value) withdrawnCount++;
      }
    }
    const synced = { publishedCount, withdrawnCount };
    ports.log('info', LogEvent.CatalogGalleryConsentSynced, {
      customerId: event.customerId,
      ...synced,
      listedCount: listed.value.length,
    });
    return Result.ok(synced);
  };

/** A waiting photo published — `true` when the commit turned it. */
async function publish(
  ports: SyncServicePhotoConsentPorts,
  photo: ServicePhoto,
  customerId: CustomerId,
): Promise<Result<boolean, RepositoryError>> {
  const publicPath = ServicePhotoSystem.publicPathOf(photo.serviceId, photo.id);
  const landed = await ports.statStoredObject(publicPath);
  if (!landed.ok) return landed;
  if (landed.value === null) {
    const source = await ports.statStoredObject(photo.photoMediaPath);
    if (!source.ok) return source;
    if (
      source.value === null ||
      !ServicePhotoSystem.admitVisitObject(source.value).ok
    ) {
      ports.log('warn', LogEvent.CatalogGallerySourceMissing, {
        servicePhotoId: photo.id,
        customerId,
      });
      return Result.ok(false);
    }
    const copied = await ports.publishStoredObject(
      photo.photoMediaPath,
      publicPath,
    );
    if (!copied.ok) return copied;
  }
  const nowUtcMs = ports.nowUtcMs();
  const committed = await ports.commit(
    async (tx) => {
      const [stored, record] = await Promise.all([
        tx.get<ServicePhoto>([Collections.ServicePhotos, photo.id]),
        tx.get<Customer>([Collections.Customers, customerId]),
      ]);
      return { stored, record };
    },
    ({
      stored,
      record,
    }): Result<
      { readonly turned: boolean; readonly writes: readonly WriteOp[] },
      never
    > => {
      const writes = ServicePhotoSystem.publishPlan(stored, record, nowUtcMs);
      return Result.ok({ turned: writes.length > 0, writes });
    },
  );
  if (!committed.ok) return committed;
  if (committed.value.turned) return Result.ok(true);
  // The answer changed back, or the photo went: the copy is nobody's.
  await discard(ports, publicPath, customerId);
  return Result.ok(false);
}

/**
 * A photo taken back — `true` when the commit turned or removed it. Its
 * public copy is deleted whenever the photo no longer stands published on
 * it — a waiting photo's too, so a retried pass finishes a deletion a
 * failed one left; a deletion that fails fails the pass, and the trigger
 * runs it again.
 */
async function withdraw(
  ports: SyncServicePhotoConsentPorts,
  photo: ServicePhoto,
  customerId: CustomerId,
): Promise<Result<boolean, RepositoryError>> {
  const publicPath = ServicePhotoSystem.publicPathOf(photo.serviceId, photo.id);
  let withdrawn = false;
  if (photo.servicePhotoStatus === ServicePhotoStatus.Published) {
    const nowUtcMs = ports.nowUtcMs();
    const visitPhotoId = photo.sourceAppointmentPhotoId;
    const committed = await ports.commit(
      async (tx) => {
        const [stored, record, visitPhoto] = await Promise.all([
          tx.get<ServicePhoto>([Collections.ServicePhotos, photo.id]),
          tx.get<Customer>([Collections.Customers, customerId]),
          visitPhotoId === null
            ? Promise.resolve(null)
            : tx.get<AppointmentPhoto>([
                Collections.AppointmentPhotos,
                visitPhotoId,
              ]),
        ]);
        return { stored, record, visitPhoto };
      },
      ({
        stored,
        record,
        visitPhoto,
      }): Result<
        { readonly turned: boolean; readonly writes: readonly WriteOp[] },
        never
      > => {
        const plan: ConsentSyncPlan = ServicePhotoSystem.unpublishPlan(
          stored,
          record,
          visitPhoto === null ? null : visitPhoto.path,
          nowUtcMs,
        );
        // The commit answers the decision WITHOUT its writes: whether it
        // wrote rides beside them.
        return Result.ok({
          turned: plan.writes.length > 0,
          writes: plan.writes,
        });
      },
    );
    if (!committed.ok) return committed;
    // Written nothing: the photo is gone, or the answer is yes again and
    // the copy is still its picture.
    if (!committed.value.turned) return Result.ok(false);
    withdrawn = true;
  }
  const deleted = await ports.deleteStoredObject(publicPath);
  return deleted.ok ? Result.ok(withdrawn) : deleted;
}

/** One public copy nothing names any more, deleted — a failure is logged, never the pass's answer. */
async function discard(
  ports: StoredObjectDeletePorts & LogPorts,
  path: string,
  customerId: CustomerId,
): Promise<void> {
  const deleted = await ports.deleteStoredObject(path);
  if (!deleted.ok) {
    ports.log('warn', LogEvent.CatalogGalleryCleanupFailed, {
      path,
      customerId,
      errorCode: deleted.error.errorCode,
    });
  }
}
