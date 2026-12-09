import { Result, type UserId, UtcEpochMs } from '@core/primitives';
import type { InboxNotification } from '@core/entities';
import type { InboxPorts } from '@core/ports';
import { byString, stream } from './fake-helpers';

/** The newest this many — `orderBy sentAtUtcMs desc limit 50`. */
const INBOX_LIMIT = 50;

/**
 * `INBOX_PORTS` — each account's inbox (`users/{uid}/notifications`) in
 * `inboxes`, written IN PLACE: the newest 50 by `sentAtUtcMs`; the read
 * receipt — one stamp on each named notification still unread, a stamped
 * one keeping its own (the stamp is one-shot), an unknown id skipped.
 */
export function memoryInboxPorts(
  inboxes: Map<UserId, InboxNotification[]>,
): InboxPorts {
  const inboxOf = (userId: UserId): InboxNotification[] => {
    const inbox = inboxes.get(userId);
    if (inbox !== undefined) return inbox;
    const created: InboxNotification[] = [];
    inboxes.set(userId, created);
    return created;
  };
  return {
    observeInbox: (userId) =>
      stream(() =>
        [...(inboxes.get(userId) ?? [])]
          .sort(
            (a, b) =>
              UtcEpochMs.compare(b.sentAtUtcMs, a.sentAtUtcMs) ||
              byString(b.id, a.id),
          )
          .slice(0, INBOX_LIMIT),
      ),
    markNotificationsRead: async (userId, ids, readAtUtcMs) => {
      const inbox = inboxOf(userId);
      inbox.forEach((entry, at) => {
        if (entry.readAtUtcMs === null && ids.includes(entry.id)) {
          inbox.splice(at, 1, { ...entry, readAtUtcMs });
        }
      });
      return Result.ok(undefined);
    },
  };
}
