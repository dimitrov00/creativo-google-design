import type { Firestore } from 'firebase-admin/firestore';
import {
  BarberId,
  Locale,
  PushDeviceId,
  UserId,
} from '@creativo/domains/foundation/primitives';
import { FIXTURE_NOW_UTC_MS } from '@creativo/domains/contracts/testing';
import { createProjectionFirestore } from '../test-support/fake-projection-firestore';
import { firestoreNoticePorts } from './firestore-notices.adapter';

/*
 * The notices' reads beside the transaction, over the in-memory Admin SDK:
 * a chair's account link, an account's push devices, and forgetting one.
 */

const IVAN = BarberId.of('b-ivan');
const OWNER = UserId.of('u-1');
const DEVICE = {
  subscribedAtUtcMs: FIXTURE_NOW_UTC_MS,
  pushEndpoint: 'https://fcm.googleapis.com/fcm/send/abc',
  pushP256dh: 'B'.padEnd(87, 'A'),
  pushAuth: 'A'.repeat(22),
  pushLocale: Locale.Bg,
};

function seeded() {
  return createProjectionFirestore({
    'barbers/b-ivan/restricted/link': { linkedUserId: 'u-ivan' },
    'users/u-1/pushDevices/d-1': DEVICE,
    'users/u-1/pushDevices/d-2': { ...DEVICE, pushLocale: Locale.En },
    'users/u-2/pushDevices/d-3': DEVICE,
  });
}

const portsOf = (fake: ReturnType<typeof seeded>) =>
  firestoreNoticePorts(fake.db as unknown as Firestore);

describe('firestoreNoticePorts', () => {
  it('reads a chair’s account link, and none for a barber with no account', async () => {
    const ports = portsOf(seeded());
    expect(await ports.loadBarberLink(IVAN)).toEqual({
      ok: true,
      value: { id: 'link', linkedUserId: 'u-ivan' },
    });
    expect(await ports.loadBarberLink(BarberId.of('b-new'))).toEqual({
      ok: true,
      value: null,
    });
  });

  it('lists one account’s devices, and no one else’s', async () => {
    const listed = await portsOf(seeded()).listPushDevices(OWNER);
    expect(listed.ok && listed.value.map((device) => device.id).sort()).toEqual(
      ['d-1', 'd-2'],
    );
    expect(listed.ok && listed.value[0]).toMatchObject(DEVICE);
  });

  it('forgets one device', async () => {
    const fake = seeded();
    const ports = portsOf(fake);
    expect(await ports.removePushDevice(OWNER, PushDeviceId.of('d-1'))).toEqual(
      {
        ok: true,
        value: undefined,
      },
    );
    const listed = await ports.listPushDevices(OWNER);
    expect(listed.ok && listed.value.map((device) => device.id)).toEqual([
      'd-2',
    ]);
  });
});
