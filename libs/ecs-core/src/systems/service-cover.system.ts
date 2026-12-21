import { MediaRef, type StoredObjectFacts } from '@core/components';
import {
  type OperationId,
  Result,
  type ServiceId,
  type UserId,
} from '@core/primitives';
import { CatalogError } from '@core/errors';
import type { Service, ServiceCover } from '@core/entities';
import { BarberPhotoSystem } from './barber-photo.system';

/** The largest picture taken: the staging rule's own cap (`storage.rules`). */
const MAX_BYTES = 5 * 1024 * 1024;

/** The image types the shop shows. */
const CONTENT_TYPES: readonly string[] = [
  'image/jpeg',
  'image/png',
  'image/webp',
];

/** The widest picture a reference describes: far past any camera, and a bound on what a caller may claim. */
const MAX_PIXELS = 20_000;

/** A staged file's name: one path segment the browser minted, nothing that climbs or nests. */
const STAGED_NAME = /^[A-Za-z0-9_-]{8,64}$/;

/** The seven cover fields, ascending — what a cover act's audit row may name. */
const COVER_FIELDS = [
  'coverMediaBlurhash',
  'coverMediaFocalX',
  'coverMediaFocalY',
  'coverMediaHeight',
  'coverMediaId',
  'coverMediaPath',
  'coverMediaWidth',
] as const;

/** No cover: the seven fields `null` together (N9). */
const NO_COVER: ServiceCover = {
  coverMediaId: null,
  coverMediaPath: null,
  coverMediaWidth: null,
  coverMediaHeight: null,
  coverMediaBlurhash: null,
  coverMediaFocalX: null,
  coverMediaFocalY: null,
};

/** Whole pixels, more than none and no more than {@link MAX_PIXELS}. */
function isPixelSize(value: number): boolean {
  return Number.isInteger(value) && value > 0 && value <= MAX_PIXELS;
}

/** What `SET_SERVICE_COVER` is sent beside the caller and the act's name. */
export type ServiceCoverInput = {
  readonly callerUserId: UserId;
  readonly serviceId: ServiceId;
  /** The act's name — and the new object's, so a replay names the same one. */
  readonly operationId: OperationId;
  /** The staged file's name under the caller's own staging folder. */
  readonly stagedName: string;
  /** The picture's pixel size, as the browser measured it. */
  readonly mediaWidth: number;
  readonly mediaHeight: number;
};

/** Where the bytes are, and the reference the service will hold. */
export type ServiceCoverPlan = {
  /** `pending/{caller}/{name}` — the caller's own staged upload. */
  readonly stagedPath: string;
  /** The service's next cover: its object under `media/`, its size, a centred crop. */
  readonly media: MediaRef;
};

/** A cover change as the act writes it: the fields that differ and their values. */
export type ServiceCoverChange = {
  /** The changed field names, ascending; none for a change that changes nothing. */
  readonly fields: readonly string[];
  readonly values: { readonly [field: string]: unknown };
};

/**
 * ServiceCoverSystem — a service's ONE cover (`coverMedia*`,
 * `docs/designs/catalogue-editor.md` «Cover photos»): where the staged
 * bytes are, what the service will point at, whether an uploaded object is
 * a picture the shop shows, what a change writes, and which object it
 * leaves behind. Pure: the pipeline stats, copies and deletes; this
 * decides. The `setBarberPhoto` precedent, on a service.
 */
export const ServiceCoverSystem = {
  MAX_BYTES,
  CONTENT_TYPES,

  /** The folder a service's covers are kept in. */
  folderOf(serviceId: ServiceId): string {
    return `media/services/${serviceId}/`;
  },

  /** The object a service's cover named `mediaId` is — under its folder. */
  pathOf(serviceId: ServiceId, mediaId: string): string {
    return `${ServiceCoverSystem.folderOf(serviceId)}${mediaId}`;
  },

  /**
   * The reference a service holds for a cover named `mediaId` under its own
   * folder: the size as measured (positive whole pixels, no more than
   * {@link MAX_PIXELS}, else `CATALOG_EDIT_INVALID_INPUT` naming the axis),
   * no blurhash, a centred crop. An id no reference takes is
   * `CATALOG_EDIT_INVALID_INPUT` naming `operationId`.
   */
  mediaOf(
    serviceId: ServiceId,
    mediaId: string,
    mediaWidth: number,
    mediaHeight: number,
  ): Result<MediaRef, CatalogError> {
    if (!isPixelSize(mediaWidth)) {
      return Result.err(CatalogError.editInvalidInput('mediaWidth'));
    }
    if (!isPixelSize(mediaHeight)) {
      return Result.err(CatalogError.editInvalidInput('mediaHeight'));
    }
    const media = MediaRef.parse({
      mediaId,
      mediaPath: ServiceCoverSystem.pathOf(serviceId, mediaId),
      mediaWidth,
      mediaHeight,
      mediaBlurhash: null,
      ...MediaRef.centerFocus(),
    });
    return media.ok
      ? media
      : Result.err(CatalogError.editInvalidInput('operationId'));
  },

  /**
   * The plan of one cover change: the staged path under the CALLER'S own
   * folder (a name that is one plain segment, else
   * `CATALOG_EDIT_INVALID_INPUT` naming `stagedName`), and the reference the
   * service will hold — an object named after the act under the service's
   * folder, so the name cannot be guessed and a replay names the same one.
   */
  planOf(input: ServiceCoverInput): Result<ServiceCoverPlan, CatalogError> {
    if (!STAGED_NAME.test(input.stagedName)) {
      return Result.err(CatalogError.editInvalidInput('stagedName'));
    }
    const media = ServiceCoverSystem.mediaOf(
      input.serviceId,
      input.operationId,
      input.mediaWidth,
      input.mediaHeight,
    );
    if (!media.ok) return media;
    return Result.ok({
      stagedPath: BarberPhotoSystem.stagedPathOf(
        input.callerUserId,
        input.stagedName,
      ),
      media: media.value,
    });
  },

  /**
   * Whether a staged object is a picture the shop shows: one of the image
   * types, holding something, no larger than {@link MAX_BYTES} — else
   * `CATALOG_SERVICE_COVER_INVALID`. The staging rule asks the same of the
   * upload; the call asks again, because a rule is not the last word.
   */
  admitObject(facts: StoredObjectFacts): Result<void, CatalogError> {
    return facts.contentType !== null &&
      CONTENT_TYPES.includes(facts.contentType) &&
      facts.sizeBytes > 0 &&
      facts.sizeBytes <= MAX_BYTES
      ? Result.ok(undefined)
      : Result.err(CatalogError.serviceCoverInvalid());
  },

  /** The cover fields of a reference — or of none, all `null` together. */
  coverOf(media: MediaRef | null): ServiceCover {
    return media === null
      ? NO_COVER
      : {
          coverMediaId: media.mediaId,
          coverMediaPath: media.mediaPath,
          coverMediaWidth: media.mediaWidth,
          coverMediaHeight: media.mediaHeight,
          coverMediaBlurhash: media.mediaBlurhash,
          coverMediaFocalX: media.mediaFocalX,
          coverMediaFocalY: media.mediaFocalY,
        };
  },

  /**
   * The reference the cover fields hold, through the edge guard
   * (`MediaRef.parse`: a malformed stored ref never reaches Storage) —
   * {@link coverOf} read back. `null` with no cover, or one the guard
   * refuses; half a focal point is none, as the stored ref always read.
   */
  refOf(cover: ServiceCover): MediaRef | null {
    if (
      cover.coverMediaId === null ||
      cover.coverMediaPath === null ||
      cover.coverMediaWidth === null ||
      cover.coverMediaHeight === null
    ) {
      return null;
    }
    const focused =
      cover.coverMediaFocalX !== null && cover.coverMediaFocalY !== null;
    const ref = MediaRef.parse({
      mediaId: cover.coverMediaId,
      mediaPath: cover.coverMediaPath,
      mediaWidth: cover.coverMediaWidth,
      mediaHeight: cover.coverMediaHeight,
      mediaBlurhash: cover.coverMediaBlurhash,
      mediaFocalX: focused ? cover.coverMediaFocalX : null,
      mediaFocalY: focused ? cover.coverMediaFocalY : null,
    });
    return ref.ok ? ref.value : null;
  },

  /**
   * What turning `service`'s cover into `next` writes: the fields that
   * differ, ascending, and their values — none when it holds `next`
   * already (a replay, or removing a cover that is not there).
   */
  changeOf(service: ServiceCover, next: ServiceCover): ServiceCoverChange {
    const fields: string[] = [];
    const values: { [field: string]: unknown } = {};
    for (const field of COVER_FIELDS) {
      if (service[field] !== next[field]) {
        fields.push(field);
        values[field] = next[field];
      }
    }
    return { fields, values };
  },

  /**
   * The object a cover change leaves behind: the service's cover before
   * it, when it was one of the service's own (under its folder) and is not
   * the one it holds after. A catalogue picture kept elsewhere — the
   * seed's — is nobody's to delete, and `null` says there is nothing to
   * remove.
   */
  replacedPathOf(before: Service, nextPath: string | null): string | null {
    const path = before.coverMediaPath;
    return path !== null &&
      path !== nextPath &&
      path.startsWith(ServiceCoverSystem.folderOf(before.id))
      ? path
      : null;
  },
} as const;
