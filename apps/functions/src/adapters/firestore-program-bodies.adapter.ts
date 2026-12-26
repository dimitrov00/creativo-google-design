import type { Firestore } from 'firebase-admin/firestore';
import type { LocalizedText } from '@creativo/domains/catalog/components';
import { Collections } from '@creativo/domains/contracts/entities';
import { RepositoryError } from '@creativo/domains/contracts/errors';
import type { ProgramBodiesLoadPorts } from '@creativo/domains/marketing/ports';
import { Result } from '@creativo/domains/foundation/primitives';
import { readFailed } from './store-answer';

/**
 * Every description stored under one id — `positionBodies/{id}`,
 * `courseBodies/{id}` and `eventBodies/{id}`, read together (one `getAll`)
 * for the nightly sweep of a pictures folder, which is named after the id
 * alone. The documents that exist are answered as their text; none is
 * `[]`. A stored body whose two languages are not both strings is answered
 * as a failed read (`data-loss`), never as no description: the sweep then
 * leaves that folder's pictures alone. So is a read that throws — a
 * `RepositoryError` value, never a rejection.
 */

const BODY_COLLECTIONS = [
  Collections.PositionBodies,
  Collections.CourseBodies,
  Collections.EventBodies,
] as const;

/** Firestore's canonical name for gRPC 15 — a stored value that cannot be read. */
const DATA_LOSS = 'data-loss';

/** A stored description's text: both languages strings, else `null`. */
function textOf(data: unknown): LocalizedText | null {
  if (typeof data !== 'object' || data === null) return null;
  const body: unknown = (data as { readonly body?: unknown }).body;
  if (typeof body !== 'object' || body === null) return null;
  const { bg, en } = body as { readonly bg?: unknown; readonly en?: unknown };
  return typeof bg === 'string' && typeof en === 'string' ? { bg, en } : null;
}

export const firestoreProgramBodiesPorts = (
  db: Firestore,
): ProgramBodiesLoadPorts => ({
  loadProgramBodies: async (programId) => {
    const refs = BODY_COLLECTIONS.map((name) => db.doc(`${name}/${programId}`));
    try {
      const snaps = await db.getAll(...refs);
      const bodies: LocalizedText[] = [];
      for (const snap of snaps) {
        if (!snap.exists) continue;
        const text = textOf(snap.data());
        if (text === null) {
          return Result.err(
            RepositoryError.readFailed(snap.ref.path, DATA_LOSS),
          );
        }
        bodies.push(text);
      }
      return Result.ok(bodies);
    } catch (error) {
      return Result.err(readFailed(`*Bodies/${programId}`, error));
    }
  },
});
