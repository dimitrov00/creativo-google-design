import { LogEvent } from '@creativo/domains/contracts/primitives';
import { Result } from '@creativo/domains/foundation/primitives';
import type { RepositoryError } from '@creativo/domains/contracts/errors';
import type {
  ClockPorts,
  LogPorts,
  StoredObjectListPorts,
} from '@creativo/domains/contracts/ports';
import type { ProgramBodiesLoadPorts } from '@creativo/domains/marketing/ports';
import type { StoredObjectDeletePorts } from '@creativo/domains/governance/ports';
import { ProgramImageSystem } from '@creativo/domains/marketing/systems';

/**
 * `sweepOrphanProgramImages` — the nightly sweep of every description's
 * pictures folder
 * (`docs/architecture/decisions/2026-11-27-rich-text-for-programs-and-posts.md`).
 * `sweepProgramImages` runs after a description's WRITE, so it never sees
 * the pictures of a thing that was never saved, nor of an edit that was
 * abandoned. This one starts from the folders instead:
 *
 * 1. **Impure read** — the listing of `media/programs/`, then, per folder,
 *    every description stored under its id (a role's, a course's, an
 *    event's).
 * 2. **Pure compute** — `ProgramImageSystem.foldersOf` names the folders;
 *    `namedIn` reads the pictures each description names; `orphansOf`
 *    answers the objects none of them names that are older than a day.
 * 3. **Impure write** — each deleted.
 *
 * A folder whose descriptions could not be read is skipped, and an object
 * that could not be deleted is left: both are logged
 * (`program.image_cleanup_failed`) and tried again the next night. The run
 * itself fails only when the listing does. Idempotent.
 */
export type SweepOrphanProgramImagesPorts = StoredObjectListPorts &
  StoredObjectDeletePorts &
  ProgramBodiesLoadPorts &
  ClockPorts &
  LogPorts;

export type SweepOrphanProgramImagesAnswer = {
  /** The folders the listing held. */
  readonly folders: number;
  /** The objects deleted. */
  readonly removed: number;
};

export const sweepOrphanProgramImages =
  (ports: SweepOrphanProgramImagesPorts) =>
  async (): Promise<
    Result<SweepOrphanProgramImagesAnswer, RepositoryError>
  > => {
    const listed = await ports.listStoredObjects(ProgramImageSystem.ROOT);
    if (!listed.ok) return listed;
    const folders = ProgramImageSystem.foldersOf(listed.value);
    const nowUtcMs = ports.nowUtcMs();
    let removed = 0;
    for (const programId of folders) {
      const bodies = await ports.loadProgramBodies(programId);
      if (!bodies.ok) {
        ports.log('warn', LogEvent.ProgramImageCleanupFailed, {
          path: ProgramImageSystem.folderOf(programId),
          errorCode: bodies.error.errorCode,
        });
        continue;
      }
      const orphans = ProgramImageSystem.orphansOf(
        programId,
        listed.value,
        bodies.value.flatMap((body) => ProgramImageSystem.namedIn(body)),
        nowUtcMs,
      );
      for (const path of orphans) {
        const deleted = await ports.deleteStoredObject(path);
        if (deleted.ok) {
          removed++;
        } else {
          ports.log('warn', LogEvent.ProgramImageCleanupFailed, {
            path,
            errorCode: deleted.error.errorCode,
          });
        }
      }
    }
    return Result.ok({ folders: folders.length, removed });
  };
