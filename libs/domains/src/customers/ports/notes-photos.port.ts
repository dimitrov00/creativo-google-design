import type { FeedbackCall } from '@creativo/domains/customers/components';
import type { Observable } from 'rxjs';
import type { ClientImportCall } from '@creativo/domains/customers/components';
import type { Callable } from '@creativo/domains/scheduling/ports';
import type {
  Result,
  AppointmentId,
  CustomerId,
} from '@creativo/domains/foundation/primitives';
import type { RepositoryError } from '@creativo/domains/contracts/errors';
import type {
  AppointmentNote,
  AppointmentPhoto,
  AppointmentPhotoUpload,
} from '@creativo/domains/customers/entities';
import type { PhotoUploadPorts } from '@creativo/domains/contracts/ports';

export type ImportClients = Callable<ClientImportCall, ClientImportCall.Report>;
export type ImportClientsCallPorts = {
  readonly importClients: ImportClients;
};

/**
 * The visit's staff-only notes and photos (blueprint §4.2) —
 * `appointmentNotes/{appointmentId}` and `appointmentPhotos/{id}`, each an
 * entity straight from `snap.data()`. Successor of `AppointmentNotes`,
 * `AppointmentPhotos` and `ClientPhotosReader`. The photo bytes go through
 * `UploadPhotoBytes` (`media.port.ts`) first; the stamps (`takenAtUtcMs`,
 * `writtenAtUtcMs`, the author) are filled by the caller from its injected
 * clock and session, never by the adapter.
 */

// ── Photos ────────────────────────────────────────────────────────────────

/**
 * A visit's photos, live — `appointmentId ==`, single-field — every origin
 * (an adopted library picture included), ascending by `takenAtUtcMs`
 * (stably; the adapter's `byTaken` sort stands in for an `orderBy`, which
 * would need a composite index): the order the visit's strip reads in.
 */
export type ObserveAppointmentPhotos = (
  appointmentId: AppointmentId,
) => Observable<Result<readonly AppointmentPhoto[], RepositoryError>>;

/** A camera upload must leave a durable erasure key before sending bytes. */
export type BeginPhotoUpload = (
  upload: AppointmentPhotoUpload,
) => Promise<Result<void, RepositoryError>>;

/** A shot consumes its upload key atomically. Library adoptions have none. */
export type SaveAppointmentPhoto = (
  photo: AppointmentPhoto,
) => Promise<Result<void, RepositoryError>>;

/**
 * Delete the photo's document and, when the bytes are the visit's own
 * (under its `appointmentPhotos/{appointmentId}/` folder), its Storage
 * object — an adopted reference keeps its original.
 */
export type DeleteAppointmentPhoto = (
  photo: AppointmentPhoto,
) => Promise<Result<void, RepositoryError>>;

/**
 * A client record's newest photos across visits, the visits' own shots
 * only — `clientCustomerId ==` (D29), `photoOrigin == SHOT`,
 * `orderBy takenAtUtcMs desc`, at most `limit` (index #22). The origin
 * filters the query, so a library picture adopted onto a visit never takes
 * one of the `limit` places; no room (`limit` under one) answers nothing.
 */
export type ListClientPhotos = (
  clientCustomerId: CustomerId,
  limit: number,
) => Promise<Result<readonly AppointmentPhoto[], RepositoryError>>;

/**
 * How many of its own shots each visit holds — a library picture adopted
 * onto it never counts; `appointmentId in`, single-field. Positions
 * preserved: `out[i]` counts `appointmentIds[i]`.
 */
export type CountPhotosByAppointment = (
  appointmentIds: readonly AppointmentId[],
) => Promise<Result<readonly number[], RepositoryError>>;

// ── Notes ─────────────────────────────────────────────────────────────────

/**
 * `appointmentNotes/{appointmentId}`, live — `null` when the visit has no
 * note. A stored note that is not its entity (the read-time guard,
 * `StoredDocumentSystem.appointmentNote`, pass E — when the adapter is built
 * guarded) emits `RepositoryError.malformed(path, field)` as a value and
 * the listener stays: a corrected note emits `ok` again.
 */
export type ObserveAppointmentNote = (
  appointmentId: AppointmentId,
) => Observable<Result<AppointmentNote | null, RepositoryError>>;

/**
 * `appointmentNotes/{appointmentId}` — `Set` the note, or DELETE the
 * document when `note` is `null` (a cleared note leaves nothing behind).
 * Whether a typed text is blank is the caller's system decision.
 */
export type SaveAppointmentNote = (
  appointmentId: AppointmentId,
  note: AppointmentNote | null,
) => Promise<Result<void, RepositoryError>>;

/**
 * `appointmentNotes/{appointmentId}` read → decided → written in ONE
 * transaction — the transaction IS the sandwich (Law 4): the note as stored
 * on the server (`null` when the visit has none) is handed to the PURE
 * `decide`, and its answer is `Set` in the same transaction. `decide` may
 * run more than once — a concurrent write to the note re-runs read →
 * decide on the fresher note, so nothing a colleague wrote meanwhile is
 * lost — and must not stamp, read a clock or touch anything outside its
 * argument. `decide` answering `null` writes nothing (this port never
 * deletes). The answer is the note as written, or `null` when nothing was.
 *
 * Every failure — the server unreachable (offline: a transaction never reads
 * the cache, so nothing is ever written over the server's copy), contention
 * past the store's attempts, a rule denial — is
 * `RepositoryError.writeFailed(path, reason)` and nothing is written. A
 * stored note that is not its entity (the read-time guard,
 * `StoredDocumentSystem.appointmentNote`, pass E — when the adapter is built
 * guarded) is `RepositoryError.malformed(path, field)`: `decide` is never
 * handed it, and nothing is written.
 */
export type UpdateAppointmentNote = (
  appointmentId: AppointmentId,
  decide: (stored: AppointmentNote | null) => AppointmentNote | null,
) => Promise<Result<AppointmentNote | null, RepositoryError>>;

// ── Focused bundles (Law 9 — composed with `&`, never sliced) ─────────────

/** A visit's note — the bundle the web's `APPOINTMENT_NOTE_PORTS` token binds. */
export type AppointmentNotePorts = {
  readonly observeAppointmentNote: ObserveAppointmentNote;
  readonly saveAppointmentNote: SaveAppointmentNote;
  readonly updateAppointmentNote: UpdateAppointmentNote;
};

/** Read and save the photo documents. Deletion also requires a decision about object ownership. */
export type AppointmentPhotoReadSavePorts = {
  readonly beginPhotoUpload: BeginPhotoUpload;
  readonly observeAppointmentPhotos: ObserveAppointmentPhotos;
  readonly saveAppointmentPhoto: SaveAppointmentPhoto;
  readonly listClientPhotos: ListClientPhotos;
  readonly countPhotosByAppointment: CountPhotosByAppointment;
};

export type DeletePhotoRecord = (
  photo: AppointmentPhoto,
) => Promise<Result<void, RepositoryError>>;
export type DeletePhotoBytes = (
  photo: AppointmentPhoto,
) => Promise<Result<void, RepositoryError>>;

export type DeletePhotoRecordPorts = {
  readonly deletePhotoRecord: DeletePhotoRecord;
};
export type DeletePhotoBytesPorts = {
  readonly deletePhotoBytes: DeletePhotoBytes;
};
export type DeleteAppointmentPhotoPorts = {
  readonly deleteAppointmentPhoto: DeleteAppointmentPhoto;
};

/** The SDK adapters provide the two halves independently. */
export type AppointmentPhotoDocumentPorts = AppointmentPhotoReadSavePorts &
  DeletePhotoRecordPorts;
export type AppointmentPhotoObjectPorts = PhotoUploadPorts &
  DeletePhotoBytesPorts;

/** The record-facing bundle includes the coordinated delete, never a raw storage operation. */
export type AppointmentPhotoRecordPorts = AppointmentPhotoReadSavePorts &
  DeleteAppointmentPhotoPorts;

/**
 * A visit's photos — the bundle the web's `APPOINTMENT_PHOTO_PORTS` token
 * binds: the documents plus `uploadPhotoBytes` (`media.port.ts`), which the
 * staff camera/attach flow uploads the bytes through before it saves the
 * document.
 */
export type AppointmentPhotoPorts = AppointmentPhotoRecordPorts &
  PhotoUploadPorts;

/** The notes-and-photos whole port suite — an intersection of its bundles. */
export type NotesPhotosPorts = AppointmentNotePorts & AppointmentPhotoPorts;

export type VisitFeedbackCall = Callable<FeedbackCall, FeedbackCall.Panel>;
export type ReadServiceRatings = Callable<
  FeedbackCall.Scope,
  FeedbackCall.Ratings
>;
export type FeedbackCallPorts = {
  readonly visitFeedback: VisitFeedbackCall;
  readonly readServiceRatings: ReadServiceRatings;
};
