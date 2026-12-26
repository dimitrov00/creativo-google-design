import {
  type Firestore,
  collection,
  deleteDoc,
  doc,
  limit,
  orderBy,
  query,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  PushDeviceId,
  Result,
  type UserId,
} from '@creativo/domains/foundation/primitives';
import {
  Collections,
  Subcollections,
} from '@creativo/domains/contracts/entities';
import type {
  InboxNotification,
  PushDevice,
} from '@creativo/domains/notifications/entities';
import type {
  InboxPorts,
  PushDeviceWritePorts,
} from '@creativo/domains/notifications/ports';
import { attemptWrite, observeQuery } from '../internal/observe';

/** An inbox is a surface, not an archive: the newest this many. */
const INBOX_SIZE = 50;

/**
 * A person's inbox — `users/{uid}/notifications` (flip 1, plan §3.4), the
 * successor of `FirestoreNotificationReader`. Live, the newest 50 by
 * `sentAtUtcMs`; the owner may stamp only `readAtUtcMs` (the rules'
 * `affectedKeys().hasOnly(['readAtUtcMs'])`), once, never before the
 * message was sent. A notification is created only by the matcher's server
 * plan, never here.
 */
export const inboxPorts = (db: Firestore): InboxPorts => {
  const inboxPath = (userId: UserId): string =>
    `${Collections.Users}/${userId}/${Subcollections.Notifications}`;
  const inbox = (userId: UserId) =>
    collection(db, Collections.Users, userId, Subcollections.Notifications);

  return {
    observeInbox: (userId) =>
      observeQuery<InboxNotification>(
        query(inbox(userId), orderBy('sentAtUtcMs', 'desc'), limit(INBOX_SIZE)),
        inboxPath(userId),
      ),

    // THE READ RECEIPT (OR-19): ONE `writeBatch` of root `readAtUtcMs`
    // updates, every named notification at the same instant — the ids the
    // inbox page found unread, so at most the inbox's 50 (Firestore's batch
    // takes 500). All or nothing: a stamp the rules refuse (a second one,
    // one before its message) fails the batch, and nothing is written. No
    // ids, no commit.
    markNotificationsRead: (userId, ids, readAtUtcMs) => {
      if (ids.length === 0) return Promise.resolve(Result.ok(undefined));
      return attemptWrite(inboxPath(userId), () => {
        const batch = writeBatch(db);
        for (const id of ids) {
          batch.update(
            doc(
              db,
              Collections.Users,
              userId,
              Subcollections.Notifications,
              id,
            ),
            { readAtUtcMs },
          );
        }
        return batch.commit();
      });
    },
  };
};

/**
 * A device's document id — the SHA-256 of its push endpoint, in hex: one
 * device, one document, however often it subscribes, and no endpoint in a
 * path.
 */
export async function pushDeviceIdOf(
  pushEndpoint: string,
): Promise<PushDeviceId> {
  const digest = await globalThis.crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(pushEndpoint),
  );
  let hex = '';
  for (const byte of new Uint8Array(digest)) {
    hex += byte.toString(16).padStart(2, '0');
  }
  return PushDeviceId.of(hex);
}

/**
 * THIS device's push record — `users/{uid}/pushDevices/{sha256(endpoint)}`
 * (`docs/designs/notifications.md` §5). The owner writes the whole body,
 * the five keys the rules name and check; turning the switch off or signing
 * out deletes it. The server reads the list and forgets a device its push
 * service forgot.
 */
export const pushDevicePorts = (db: Firestore): PushDeviceWritePorts => {
  const deviceRef = (userId: UserId, id: PushDeviceId) =>
    doc(db, Collections.Users, userId, Subcollections.PushDevices, id);

  return {
    savePushDevice: async (userId, channel, subscribedAtUtcMs) => {
      const device: PushDevice = {
        id: await pushDeviceIdOf(channel.pushEndpoint),
        ...channel,
        subscribedAtUtcMs,
      };
      // The document is the device minus its id.
      const { id, ...body } = device;
      const ref = deviceRef(userId, id);
      return attemptWrite(ref.path, () => setDoc(ref, body));
    },

    forgetPushDevice: async (userId, pushEndpoint) => {
      const ref = deviceRef(userId, await pushDeviceIdOf(pushEndpoint));
      return attemptWrite(ref.path, () => deleteDoc(ref));
    },
  };
};
