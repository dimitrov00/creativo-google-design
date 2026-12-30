import type { PhotoOrigin } from '@creativo/domains/catalog/components';
import type {
  AppointmentId,
  AppointmentPhotoId,
  BarberId,
  CustomerId,
  OtpId,
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';

/** Fields held by both a pending shot and the photo it publishes. */
type PhotoSource = {
  readonly id: AppointmentPhotoId;
  readonly appointmentId: AppointmentId;
  /**
   * The client record the photo shows (D29, flatten-spec §5.4) — the client
   * card's photo strip (`clientCustomerId ==`, `photoOrigin == SHOT`,
   * `takenAtUtcMs desc`, index #22); `null` for a guest seat with no record.
   */
  readonly clientCustomerId: CustomerId | null;
  /** Was `takenByUid` (N11) — who took it, an account. */
  readonly takenByUserId: UserId | null;
  readonly takenAtUtcMs: UtcEpochMs;
};

/** The reservation ties one write to the photographer's signed session. */
export type AppointmentPhotoUpload = PhotoSource & {
  readonly sessionRevision: OtpId | null;
};

/** Every field of the final document except Storage's two answers. */
export type AppointmentPhotoFacts = PhotoSource & {
  readonly barberId: BarberId;
  readonly clientLabel: string;
  readonly width: number | null;
  readonly height: number | null;
  /** Was `origin` (N15). */
  readonly photoOrigin: PhotoOrigin;
  readonly label: string | null;
};

/** Where the photo's bytes live — Storage's answer to the upload. */
export type PhotoObject = {
  /** The Storage key — under `appointmentPhotos/{appointmentId}/…`, or the library object. */
  readonly path: string;
  /** Kept: an adopted library picture carries the library object's URL, not one derived from `path`. */
  readonly url: string;
};

/**
 * A picture on a visit — `appointmentPhotos/{id}`, staff-only, a sibling
 * document per photo (`appointment-photos.adapter.ts:119-133,145-158`).
 * `photoOrigin` is load-bearing: deleting the photo removes the Storage
 * object ONLY for a `SHOT`, so the shop's own library picture is never
 * deleted with a visit.
 */
export type AppointmentPhoto = AppointmentPhotoFacts & PhotoObject;
