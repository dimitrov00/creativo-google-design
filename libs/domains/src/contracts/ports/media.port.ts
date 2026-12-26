import type { MediaRef } from '@creativo/domains/contracts/components';
import type { ProgramId } from '@creativo/domains/marketing/components';
import type {
  ProgramImageId,
  Result,
  UserId,
} from '@creativo/domains/foundation/primitives';
import type { MediaError } from '@creativo/domains/contracts/errors';
import type { AppointmentPhotoFacts } from '@creativo/domains/customers/entities';

/**
 * The web's Cloud Storage ports (blueprint §4.2): avatars, catalogue media
 * and visit-photo bytes. Every failure is a `MediaError` — `NotFound` and
 * `Forbidden` are Storage's permanent answers (show the placeholder, stop
 * asking), `Transient` is worth a bounded retry. Byte limits and content
 * types are checked by a pure guard BEFORE an upload, never inside the
 * adapter. Successor of `AvatarUploader`, `MediaReader` and the upload half
 * of `AppointmentPhotos.attach`.
 */

/** An object in Storage: its path and a download URL. */
export type StoredFile = {
  readonly path: string;
  readonly url: string;
};

/** One rendition of a catalogue image. */
export type MediaVariant = {
  /** Pixel width of this rendition. */
  readonly width: number;
  readonly url: string;
};

/** Upload (replace) a person's avatar. */
export type UploadAvatar = (
  userId: UserId,
  image: Blob,
) => Promise<Result<StoredFile, MediaError>>;

/** The person's avatar; `null` when none was uploaded. */
export type FindAvatar = (
  userId: UserId,
) => Promise<Result<StoredFile | null, MediaError>>;

export type RemoveAvatar = (
  userId: UserId,
) => Promise<Result<void, MediaError>>;

/**
 * Every rendition of a catalogue image, narrowest first — of the `MediaRef`
 * the content service's `MediaRef.parse` guard produced (a named component,
 * never loose scalars; a malformed stored ref never reaches Storage). The
 * adapter reads `ref.mediaPath` and answers one rendition, `ref.mediaWidth`
 * wide, as today's reader did.
 */
export type ResolveMedia = (
  ref: MediaRef,
) => Promise<Result<readonly MediaVariant[], MediaError>>;

/**
 * Upload a visit photo's bytes. The photo arrives as its own facts, every
 * field of the document but the two Storage answers (`path`, `url`): the
 * adapter derives today's object path `appointmentPhotos/{appointmentId}/{id}`
 * and the object's custom metadata from those facts (no argument it could
 * mis-order), and answers the stored path and download URL. The document
 * (`SaveAppointmentPhoto`, `notes-photos.port.ts`) is written after, the
 * facts plus that answer.
 */
export type UploadPhotoBytes = (
  photo: AppointmentPhotoFacts,
  image: Blob,
) => Promise<Result<StoredFile, MediaError>>;

/**
 * Stage a picture for a callable to take: the bytes go to the account's own
 * staging folder under `stagedName` (`pending/{userId}/{stagedName}`),
 * which only that account can write and nobody can read. The callable is
 * then told the NAME — never a path — and reads, checks and deletes the
 * object itself (`setBarberPhoto`).
 */
export type StageUpload = (
  userId: UserId,
  stagedName: string,
  image: Blob,
) => Promise<Result<void, MediaError>>;

/**
 * The address a description's picture is fetched from — the object
 * `media/programs/{programId}/{imageId}`, readable by anyone who holds its
 * path.
 */
export type ResolveProgramImage = (
  programId: ProgramId,
  imageId: ProgramImageId,
) => Promise<Result<string, MediaError>>;

// ── Focused bundles (Law 9 — composed with `&`, never sliced) ─────────────

/** A person's avatar — upload, find, remove. */
export type AvatarPorts = {
  readonly uploadAvatar: UploadAvatar;
  readonly findAvatar: FindAvatar;
  readonly removeAvatar: RemoveAvatar;
};

/** A catalogue image's renditions. */
export type MediaResolvePorts = {
  readonly resolveMedia: ResolveMedia;
};

/** A visit photo's bytes — the Storage half of `AppointmentPhotoPorts`. */
export type PhotoUploadPorts = {
  readonly uploadPhotoBytes: UploadPhotoBytes;
};

/** A picture staged for a callable — `STAGED_UPLOAD_PORTS` (web). */
export type StagedUploadPorts = {
  readonly stageUpload: StageUpload;
};

/** A description's pictures, by id — `PROGRAM_IMAGE_RESOLVE_PORTS` (web). */
export type ProgramImageResolvePorts = {
  readonly resolveProgramImage: ResolveProgramImage;
};

/** The Storage bundle the web binds — an intersection of its bundles. */
export type MediaPorts = AvatarPorts &
  MediaResolvePorts &
  PhotoUploadPorts &
  StagedUploadPorts;
