import { describe, expect, it } from 'vitest';
import { WriteOp } from '@creativo/domains/contracts/components';
import {
  Collections,
  Subcollections,
} from '@creativo/domains/contracts/entities';
import {
  memoryStore,
  memoryTxPorts,
} from '@creativo/domains/contracts/testing';
import { Result, UserId } from '@creativo/domains/foundation/primitives';
import { IdentityError } from '@creativo/domains/identity/errors';
import {
  forgetContactDevices,
  readContactDevices,
} from './contact-devices.pipeline';

const uid = UserId.of('owner');
const path = [Collections.Users, uid, Subcollections.PushDevices];

function harness(count: number) {
  const store = memoryStore([]);
  store.set('users/owner', { sessionRevision: null });
  store.set('users/other/pushDevices/one', { pushAuth: 'another-device' });
  for (let i = 0; i < count; i++) {
    store.set(`${path.join('/')}/${i}`, { pushAuth: 'private' });
  }
  const tx = memoryTxPorts(store);
  const transfer = () =>
    tx.commit(
      (read) => readContactDevices(read, uid),
      (devices) => {
        const forgotten = forgetContactDevices(uid, devices);
        if (!forgotten.ok) return forgotten;
        return Result.ok({
          writes: [
            WriteOp.update([Collections.Users, uid], {
              sessionRevision: 'next',
            }),
            ...forgotten.value,
          ],
        });
      },
    );
  return { store, tx, transfer };
}

describe('contact transfer push registrations', () => {
  it('removes this account’s devices in the same commit, including a retry with no devices', async () => {
    const { store, tx, transfer } = harness(100);
    expect((await transfer()).ok).toBe(true);
    expect(tx.plans[0]).toHaveLength(101);
    expect(JSON.stringify(tx.plans)).not.toContain('private');
    expect([...store.keys()]).toEqual([
      'users/owner',
      'users/other/pushDevices/one',
    ]);
    expect((await transfer()).ok).toBe(true);
    expect(tx.plans[1]).toHaveLength(1);
  });

  it('refuses overflow without advancing the revision or removing a partial page', async () => {
    const { store, tx, transfer } = harness(102);
    const before = new Map(store);
    expect(await transfer()).toEqual(
      Result.err(IdentityError.otpAccountConflict()),
    );
    expect(tx.transactions[0]?.queries[0]).toMatchObject({
      collection: path,
      limit: 101,
    });
    expect(tx.plans).toEqual([]);
    expect(store).toEqual(before);
  });
});
