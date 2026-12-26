import type { Firestore } from 'firebase-admin/firestore';
import { PositionId } from '@creativo/domains/foundation/primitives';
import { RepositoryErrorCode } from '@creativo/domains/contracts/errors';
import { firestoreProgramBodiesPorts } from './firestore-program-bodies.adapter';

const ID = PositionId.of('thing-1');

/** A Firestore that answers `getAll` from `stored` (path → data). */
function dbOver(stored: Record<string, unknown>): {
  readonly db: Firestore;
  readonly asked: string[][];
} {
  const asked: string[][] = [];
  const db = {
    doc: (path: string) => ({ path }),
    getAll: async (...refs: { readonly path: string }[]) => {
      asked.push(refs.map((ref) => ref.path));
      return refs.map((ref) => ({
        ref,
        exists: Object.hasOwn(stored, ref.path),
        // eslint-disable-next-line security/detect-object-injection -- a test table keyed by its own paths.
        data: () => stored[ref.path],
      }));
    },
  };
  return { db: db as unknown as Firestore, asked };
}

describe('firestoreProgramBodiesPorts — the descriptions under one id', () => {
  it('reads the three sibling documents in one call, and answers the ones that exist', async () => {
    const role = { bg: 'Роля', en: 'Role' };
    const event = { bg: 'Събитие', en: 'Event' };
    const { db, asked } = dbOver({
      'positionBodies/thing-1': { body: role },
      'eventBodies/thing-1': { body: event },
    });

    expect(await firestoreProgramBodiesPorts(db).loadProgramBodies(ID)).toEqual(
      { ok: true, value: [role, event] },
    );
    expect(asked).toEqual([
      ['positionBodies/thing-1', 'courseBodies/thing-1', 'eventBodies/thing-1'],
    ]);
  });

  it('answers no description for an id with none stored — not a failure', async () => {
    expect(
      await firestoreProgramBodiesPorts(dbOver({}).db).loadProgramBodies(ID),
    ).toEqual({ ok: true, value: [] });
  });

  it('answers a stored text it cannot read as a failed read, never as no description', async () => {
    const result = await firestoreProgramBodiesPorts(
      dbOver({ 'courseBodies/thing-1': { body: { bg: 'Само' } } }).db,
    ).loadProgramBodies(ID);
    expect(result).toEqual({
      ok: false,
      error: {
        errorCode: RepositoryErrorCode.ReadFailed,
        path: 'courseBodies/thing-1',
        reason: 'data-loss',
      },
    });
  });

  it('answers a read that throws as a REPOSITORY_READ_FAILED value, never a rejection', async () => {
    const db = {
      doc: (path: string) => ({ path }),
      getAll: async () => {
        throw Object.assign(new Error('down'), { code: 14 });
      },
    } as unknown as Firestore;
    const result = await firestoreProgramBodiesPorts(db).loadProgramBodies(ID);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error.errorCode).toBe(
      RepositoryErrorCode.ReadFailed,
    );
  });
});
