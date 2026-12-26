import type { Firestore } from 'firebase-admin/firestore';
import { Result } from '@creativo/domains/foundation/primitives';
import {
  BARBER_LINK_DOC,
  Collections,
  Subcollections,
} from '@creativo/domains/contracts/entities';
import type { BarberLink } from '@creativo/domains/team/entities';
import type { PushDevice } from '@creativo/domains/notifications/entities';
import type {
  BarberLinkReadPorts,
  PushDeviceListPorts,
  PushDeviceRemovePorts,
} from '@creativo/domains/notifications/ports';
import { readFailed, writeFailed } from './store-answer';

/**
 * What the notices read beside the transaction (`docs/designs/notifications.md`
 * §2, §4): which account a chair belongs to
 * (`barbers/{barberId}/restricted/link`, written only by `setRoles`), and
 * the devices an account receives push notices on
 * (`users/{uid}/pushDevices`, written by the account's own browser under
 * field-checked rules), with the delivery's one write — forgetting a
 * device the push service no longer knows.
 *
 * Every body is the entity minus its id (Law 5): `{ id, ...data }`. A read
 * or delete that throws answers a `RepositoryError` whose `reason` is the
 * failure's canonical code.
 */

/**
 * The most devices one account's delivery reads — a phone, a tablet, a
 * laptop or two, with room for the stale ones a push service has not
 * answered `410` for yet.
 */
export const PUSH_DEVICES_MAX = 20;

export const firestoreNoticePorts = (
  db: Firestore,
): BarberLinkReadPorts & PushDeviceListPorts & PushDeviceRemovePorts => ({
  loadBarberLink: async (barberId) => {
    const path = `${Collections.Barbers}/${barberId}/${Subcollections.Restricted}/${BARBER_LINK_DOC}`;
    try {
      const snap = await db.doc(path).get();
      return Result.ok(
        snap.exists ? ({ id: snap.id, ...snap.data() } as BarberLink) : null,
      );
    } catch (error) {
      return Result.err(readFailed(path, error));
    }
  },

  listPushDevices: async (userId) => {
    const path = `${Collections.Users}/${userId}/${Subcollections.PushDevices}`;
    try {
      const snap = await db.collection(path).limit(PUSH_DEVICES_MAX).get();
      return Result.ok(
        snap.docs.map((doc) => ({ id: doc.id, ...doc.data() }) as PushDevice),
      );
    } catch (error) {
      return Result.err(readFailed(path, error));
    }
  },

  removePushDevice: async (userId, deviceId) => {
    const path = `${Collections.Users}/${userId}/${Subcollections.PushDevices}/${deviceId}`;
    try {
      await db.doc(path).delete();
      return Result.ok(undefined);
    } catch (error) {
      return Result.err(writeFailed(path, error));
    }
  },
});
