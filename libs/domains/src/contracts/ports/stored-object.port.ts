import type {
  StoredObjectEntry,
  StoredObjectFacts,
} from '@creativo/domains/contracts/components';
import type { Result } from '@creativo/domains/foundation/primitives';
import type { RepositoryError } from '@creativo/domains/contracts/errors';

/**
 * The server's Cloud Storage reads and copies (the Admin SDK's default
 * bucket, which bypasses `storage.rules`) — what a callable needs to take a
 * staged upload into the shop's media
 * (`docs/architecture/decisions/2026-11-15-one-photo-per-barber.md`).
 * Deleting an object is `StoredObjectDeletePorts` (`privacy.port.ts`), the
 * erasure's own.
 */

/** One object's size and type; `null` when there is no such object. */
export type StatStoredObject = (
  path: string,
) => Promise<Result<StoredObjectFacts | null, RepositoryError>>;

/**
 * Copy one object onto another path, its bytes and its type — replacing
 * what was there. A source that is not there is a failure: the caller
 * stats it first.
 */
export type CopyStoredObject = (
  fromPath: string,
  toPath: string,
) => Promise<Result<void, RepositoryError>>;

/**
 * Copy one object's bytes and type onto a PUBLIC path, and nothing else —
 * no custom metadata rides along (a visit photo's object names its client
 * and its visit beside its bytes; a public copy names nobody). Replaces
 * what was there. A source that is not there is a failure: the caller stats
 * it first.
 */
export type PublishStoredObject = (
  fromPath: string,
  toPath: string,
) => Promise<Result<void, RepositoryError>>;

/**
 * Every object under a prefix, each with when it was written — a folder's
 * listing for a sweep (`sweepProgramImages`). A prefix that holds nothing
 * answers `[]`.
 */
export type ListStoredObjects = (
  prefix: string,
) => Promise<Result<readonly StoredObjectEntry[], RepositoryError>>;

// ── Focused bundles (Law 9 — composed with `&`, never sliced) ─────────────

/** One object read and copied — `storedObjectCopyPorts` (functions). */
export type StoredObjectCopyPorts = {
  readonly statStoredObject: StatStoredObject;
  readonly copyStoredObject: CopyStoredObject;
};

/** One object copied out bare, for everyone to read — `storedObjectPublishPorts` (functions). */
export type StoredObjectPublishPorts = {
  readonly publishStoredObject: PublishStoredObject;
};

/** A folder's listing — `storedObjectListPorts` (functions). */
export type StoredObjectListPorts = {
  readonly listStoredObjects: ListStoredObjects;
};
