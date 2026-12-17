import type { UtcEpochMs } from '@core/primitives';
import { Tag } from '@core/primitives';

/**
 * Where a gallery photo stands — the ONLY source of these strings, the
 * discriminator `servicePhotoStatus` of {@link ServicePhotoLifecycle}
 * (`docs/designs/catalogue-editor.md` «Gallery»).
 */
export const ServicePhotoStatus = {
  /** Shown to everyone: its bytes are a public copy under the service's `media/` folder. */
  Published: 'PUBLISHED',
  /**
   * Taken from a visit whose client has not agreed to showing photos of
   * their visits: staff-only, pointing at the visit's own picture, with no
   * public copy. Published once the client agrees.
   */
  AwaitingConsent: 'AWAITING_CONSENT',
} as const;
export type ServicePhotoStatus =
  (typeof ServicePhotoStatus)[keyof typeof ServicePhotoStatus];

/**
 * A gallery photo's lifecycle — a union of flat variant slices (Law 6)
 * intersected at the root of `ServicePhoto`, each carrying its own entering
 * stamp (F-20). A photo uploaded by staff is born `PUBLISHED`; one taken
 * from a visit is born `PUBLISHED` when its client has agreed, else
 * `AWAITING_CONSENT`, and moves between the two as the client's answer
 * changes (the transitions are `ServicePhotoSystem`'s write plans,
 * `WriteOp.transition` + `WriteOp.variantFieldsToDelete`).
 */
export type ServicePhotoLifecycle =
  ServicePhotoLifecycle.Published | ServicePhotoLifecycle.AwaitingConsent;

export const ServicePhotoLifecycle = {
  /** Every status, dictionary order — derived, never a second source. */
  STATUSES: Tag.values(ServicePhotoStatus),

  published(publishedAtUtcMs: UtcEpochMs): ServicePhotoLifecycle.Published {
    return {
      servicePhotoStatus: ServicePhotoStatus.Published,
      publishedAtUtcMs,
    };
  },

  awaitingConsent(
    consentAwaitedSinceUtcMs: UtcEpochMs,
  ): ServicePhotoLifecycle.AwaitingConsent {
    return {
      servicePhotoStatus: ServicePhotoStatus.AwaitingConsent,
      consentAwaitedSinceUtcMs,
    };
  },

  isPublished(lifecycle: {
    readonly servicePhotoStatus: ServicePhotoStatus;
  }): boolean {
    return lifecycle.servicePhotoStatus === ServicePhotoStatus.Published;
  },
} as const;

export namespace ServicePhotoLifecycle {
  export type Published = {
    readonly servicePhotoStatus: typeof ServicePhotoStatus.Published;
    /** When it went public — at its addition, or when its client agreed. */
    readonly publishedAtUtcMs: UtcEpochMs;
  };
  export type AwaitingConsent = {
    readonly servicePhotoStatus: typeof ServicePhotoStatus.AwaitingConsent;
    /** When it began waiting — at its addition, or when its client took the agreement back. */
    readonly consentAwaitedSinceUtcMs: UtcEpochMs;
  };
}
