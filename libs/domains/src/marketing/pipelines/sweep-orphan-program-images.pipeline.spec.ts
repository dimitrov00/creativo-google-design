import { describe, expect, it } from 'vitest';
import type { LocalizedText } from '@creativo/domains/catalog/components';
import {
  Result,
  type UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { RepositoryError } from '@creativo/domains/contracts/errors';
import { unwrapErr, unwrapOk } from '@creativo/domains/contracts/testing';
import { sweepOrphanProgramImages } from './sweep-orphan-program-images.pipeline';

/*
 * `sweepOrphanProgramImages` — nightly, from the folders: the pictures no
 * stored description under the folder's id names, older than a day,
 * removed.
 */

const NOW = 1_800_000_000_000 as UtcEpochMs;
const HOUR = 3_600_000;
const ROOT = 'media/programs/';

function rig(
  /** `folder/name` → the object's age. */
  ages: Record<string, number>,
  /** The descriptions stored under each id. */
  bodies: Record<string, readonly LocalizedText[]> = {},
  options: {
    readonly listFails?: boolean;
    readonly unreadable?: string;
    readonly stuck?: string;
  } = {},
) {
  const store = new Map(
    Object.entries(ages).map(([name, age]) => [`${ROOT}${name}`, age]),
  );
  const logged: { msg: string; fields: unknown }[] = [];
  const asked: string[] = [];
  return {
    names: () => [...store.keys()].map((path) => path.slice(ROOT.length)),
    logged,
    asked,
    run: sweepOrphanProgramImages({
      listStoredObjects: async (prefix) =>
        options.listFails === true
          ? Result.err(RepositoryError.writeFailed(prefix, 'unavailable'))
          : Result.ok(
              [...store.entries()]
                .filter(([path]) => path.startsWith(prefix))
                .map(([path, age]) => ({
                  path,
                  createdUtcMs: (NOW - age) as UtcEpochMs,
                })),
            ),
      loadProgramBodies: async (programId) => {
        asked.push(programId);
        return programId === options.unreadable
          ? Result.err(RepositoryError.readFailed(programId, 'unavailable'))
          : // eslint-disable-next-line security/detect-object-injection -- a test table keyed by its own ids.
            Result.ok(bodies[programId] ?? []);
      },
      deleteStoredObject: async (path) => {
        if (path === `${ROOT}${options.stuck ?? ''}`) {
          return Result.err(RepositoryError.writeFailed(path, 'unavailable'));
        }
        store.delete(path);
        return Result.ok(undefined);
      },
      nowUtcMs: () => NOW,
      log: (_level, msg, fields) => logged.push({ msg, fields }),
    }),
  };
}

describe('sweepOrphanProgramImages', () => {
  it('removes the settled pictures of a thing that was never saved', async () => {
    const { run, names } = rig({
      'never-saved/pic-a': 30 * HOUR,
      'never-saved/pic-b': 25 * HOUR,
    });
    expect(unwrapOk(await run())).toEqual({ folders: 1, removed: 2 });
    expect(names()).toEqual([]);
  });

  it('keeps what a stored description names, and what is younger than a day', async () => {
    const { run, names, asked } = rig(
      {
        'role-1/pic-kept': 90 * HOUR,
        'role-1/pic-abandoned': 90 * HOUR,
        'role-1/pic-fresh': 5 * HOUR,
        'course-1/pic-c': 90 * HOUR,
      },
      {
        'role-1': [{ bg: '![Стол](pic-kept)', en: 'Words' }],
        'course-1': [{ bg: 'Думи', en: '![Chair](pic-c)' }],
      },
    );
    expect(unwrapOk(await run())).toEqual({ folders: 2, removed: 1 });
    expect(names()).toEqual([
      'role-1/pic-kept',
      'role-1/pic-fresh',
      'course-1/pic-c',
    ]);
    // Each folder's descriptions are asked once.
    expect(asked).toEqual(['role-1', 'course-1']);
  });

  it('keeps a picture any description under the id names — a role’s or an event’s', async () => {
    const { run, names } = rig(
      { 'shared-id/pic-a': 90 * HOUR, 'shared-id/pic-b': 90 * HOUR },
      {
        'shared-id': [
          { bg: '![а](pic-a)', en: '' },
          { bg: '', en: '![b](pic-b)' },
        ],
      },
    );
    expect(unwrapOk(await run())).toEqual({ folders: 1, removed: 0 });
    expect(names()).toHaveLength(2);
  });

  it('skips a folder whose descriptions could not be read, logs it, and sweeps the rest', async () => {
    const { run, names, logged } = rig(
      { 'role-1/pic-a': 90 * HOUR, 'role-2/pic-b': 90 * HOUR },
      {},
      { unreadable: 'role-1' },
    );
    expect(unwrapOk(await run())).toEqual({ folders: 2, removed: 1 });
    expect(names()).toEqual(['role-1/pic-a']);
    expect(logged).toEqual([
      {
        msg: 'program.image_cleanup_failed',
        fields: {
          path: 'media/programs/role-1/',
          errorCode: 'REPOSITORY_READ_FAILED',
        },
      },
    ]);
  });

  it('leaves an object it could not delete, logs it, and goes on', async () => {
    const { run, names, logged } = rig(
      { 'role-1/pic-a': 90 * HOUR, 'role-1/pic-b': 90 * HOUR },
      {},
      { stuck: 'role-1/pic-a' },
    );
    expect(unwrapOk(await run())).toEqual({ folders: 1, removed: 1 });
    expect(names()).toEqual(['role-1/pic-a']);
    expect(logged).toHaveLength(1);
  });

  it('fails only when the listing does, and then deletes nothing', async () => {
    const { run, names } = rig(
      { 'role-1/pic-a': 90 * HOUR },
      {},
      { listFails: true },
    );
    expect(unwrapErr(await run()).errorCode).toBe('REPOSITORY_WRITE_FAILED');
    expect(names()).toHaveLength(1);
  });

  it('finds nothing to remove on a second run, and nothing in an empty bucket', async () => {
    const { run } = rig({ 'role-1/pic-a': 90 * HOUR });
    await run();
    expect(unwrapOk(await run())).toEqual({ folders: 0, removed: 0 });
  });
});
