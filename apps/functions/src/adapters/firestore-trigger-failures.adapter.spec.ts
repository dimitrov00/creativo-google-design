import type { Firestore } from 'firebase-admin/firestore';
import {
  OperationId,
  TriggerEventId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { RepositoryErrorCode } from '@creativo/domains/contracts/errors';
import { AttemptOutcome } from '@creativo/domains/contracts/components';
import { Collections } from '@creativo/domains/contracts/entities';
import type { TriggerFailure } from '@creativo/domains/governance/entities';
import { unwrapOk } from '@creativo/domains/contracts/testing';
import { createProjectionFirestore } from '../test-support/fake-projection-firestore';
import { firestoreTriggerFailurePorts } from './firestore-trigger-failures.adapter';

const AT = unwrapOk(UtcEpochMs.of(1_790_000_000_000));

/** One dead letter, as `TriggerAttemptSystem.triggerFailure` builds it. */
function deadLetter(
  id: string,
  recordedAtUtcMs = AT,
  fn = 'rebuildBusyOnAppointmentChange',
): TriggerFailure {
  return {
    id: TriggerEventId.of(id),
    fn,
    documentPath: 'appointments/apt-1',
    attemptOutcome: AttemptOutcome.Permanent,
    failureCode: 'invalid-argument',
    recordedAtUtcMs,
    writeOperationId: OperationId.of('op-00000000000001'),
  };
}

/** The stored body — the entity minus its id (Law 5). */
const body = (failure: TriggerFailure): Record<string, unknown> =>
  Object.fromEntries(Object.entries(failure).filter(([key]) => key !== 'id'));

/** A db whose every `create()` rejects with `error` — the one call the adapter makes. */
const refusingDb = (error: unknown): Firestore =>
  ({
    collection: () => ({
      doc: () => ({
        create: async () => {
          throw error;
        },
      }),
    }),
  }) as unknown as Firestore;

/** A db whose `create()` answers ALREADY_EXISTS and whose read of the held record rejects with `error`. */
const unreadableHeldDb = (error: unknown): Firestore =>
  ({
    collection: () => ({
      doc: () => ({
        create: async () => {
          throw Object.assign(new Error('6 ALREADY_EXISTS'), { code: 6 });
        },
        get: async () => {
          throw error;
        },
      }),
    }),
  }) as unknown as Firestore;

describe('firestoreTriggerFailurePorts.writeTriggerFailure — the dead letter, created once (WS-6, RU-32)', () => {
  it('creates the dead letter at its event id, the body the flat entity minus its id', async () => {
    const fake = createProjectionFirestore();
    const answer = await firestoreTriggerFailurePorts(
      fake.db as unknown as Firestore,
    ).writeTriggerFailure(deadLetter('evt-1'));
    expect(answer).toEqual({ ok: true, value: undefined });
    expect(fake.docs.get(`${Collections.TriggerFailures}/evt-1`)).toEqual(
      body(deadLetter('evt-1')),
    );
    expect([...fake.docs.keys()]).toEqual(['triggerFailures/evt-1']);
  });

  it('is idempotent by event id: a redelivery answers success and the first record stands', async () => {
    const fake = createProjectionFirestore();
    const ports = firestoreTriggerFailurePorts(fake.db as unknown as Firestore);
    expect((await ports.writeTriggerFailure(deadLetter('evt-1'))).ok).toBe(
      true,
    );
    const later = deadLetter('evt-1', unwrapOk(UtcEpochMs.of(AT + 60_000)));
    expect(await ports.writeTriggerFailure(later)).toEqual({
      ok: true,
      value: undefined,
    });
    expect([...fake.docs.keys()]).toEqual(['triggerFailures/evt-1']);
    expect(fake.docs.get('triggerFailures/evt-1')).toEqual(
      body(deadLetter('evt-1')),
    );
  });

  it('refuses a dead letter another trigger already holds for the same event — the first record stands (review round 2)', async () => {
    const fake = createProjectionFirestore();
    const ports = firestoreTriggerFailurePorts(fake.db as unknown as Firestore);
    const first = deadLetter('evt-1', AT, 'rebuildCapacityOnSettingsChange');
    expect((await ports.writeTriggerFailure(first)).ok).toBe(true);
    const second = deadLetter(
      'evt-1',
      unwrapOk(UtcEpochMs.of(AT + 1_000)),
      'recomputeClientStatsOnPolicyChange',
    );
    expect(await ports.writeTriggerFailure(second)).toEqual({
      ok: false,
      error: {
        errorCode: RepositoryErrorCode.WriteFailed,
        path: 'triggerFailures/evt-1',
        reason: 'already-exists',
      },
    });
    expect([...fake.docs.keys()]).toEqual(['triggerFailures/evt-1']);
    expect(fake.docs.get('triggerFailures/evt-1')).toEqual(body(first));
    expect(await ports.writeTriggerFailure(first)).toEqual({
      ok: true,
      value: undefined,
    });
  });

  it('answers a failed read of the held record as a write refusal with its canonical code — never a throw', async () => {
    const answer = await firestoreTriggerFailurePorts(
      unreadableHeldDb(
        Object.assign(new Error('14 UNAVAILABLE'), { code: 14 }),
      ),
    ).writeTriggerFailure(deadLetter('evt-4'));
    expect(answer).toEqual({
      ok: false,
      error: {
        errorCode: RepositoryErrorCode.WriteFailed,
        path: 'triggerFailures/evt-4',
        reason: 'unavailable',
      },
    });
  });

  it('answers any other failure as a write refusal naming the document and the canonical code — never a throw', async () => {
    const answer = await firestoreTriggerFailurePorts(
      refusingDb(Object.assign(new Error('14 UNAVAILABLE'), { code: 14 })),
    ).writeTriggerFailure(deadLetter('evt-2'));
    expect(answer).toEqual({
      ok: false,
      error: {
        errorCode: RepositoryErrorCode.WriteFailed,
        path: 'triggerFailures/evt-2',
        reason: 'unavailable',
      },
    });
    const denied = await firestoreTriggerFailurePorts(
      refusingDb({ code: 7 }),
    ).writeTriggerFailure(deadLetter('evt-3'));
    expect(denied.ok ? null : denied.error.reason).toBe('permission-denied');
  });
});
