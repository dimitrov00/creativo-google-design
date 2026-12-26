import {
  type BarberId,
  BarberLinkId,
  PushDeviceId,
  Result,
  type UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import {
  type NoticeError,
  NoticeErrorCode,
} from '@creativo/domains/notifications/errors';
import type { Email } from '@creativo/domains/foundation/components';
import {
  NoticeEmailOutcome,
  type PushChannelInput,
  PushOutcome,
  PushSupport,
} from '@creativo/domains/notifications/components';
import type {
  InboxNotification,
  PushDevice,
} from '@creativo/domains/notifications/entities';
import type {
  BarberLinkReadPorts,
  InboxPorts,
  NoticeEmailPorts,
  PushBrowserPorts,
  PushDeviceListPorts,
  PushDeviceRemovePorts,
  PushDeviceWritePorts,
  PushSenderPorts,
} from '@creativo/domains/notifications/ports';
import { byString, stream } from '@creativo/domains/contracts/testing';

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

/** The barber-to-account links (`barbers/{id}/restricted/link`) — a barber not in the map has none. */
export function memoryBarberLinkPorts(
  links: ReadonlyMap<BarberId, UserId>,
): BarberLinkReadPorts {
  return {
    loadBarberLink: async (barberId) => {
      const linkedUserId = links.get(barberId);
      return Result.ok(
        linkedUserId === undefined
          ? null
          : { id: BarberLinkId.FIXED, linkedUserId },
      );
    },
  };
}

/**
 * Each account's devices (`users/{uid}/pushDevices`) in `devices`, written
 * IN PLACE: listed in stored order, removed by id (an unknown id is a
 * no-op, as Firestore's delete is).
 */
export function memoryPushDevicePorts(
  devices: Map<UserId, PushDevice[]>,
): PushDeviceListPorts & PushDeviceRemovePorts {
  return {
    listPushDevices: async (userId) =>
      Result.ok([...(devices.get(userId) ?? [])]),
    removePushDevice: async (userId, deviceId) => {
      const kept = (devices.get(userId) ?? []).filter(
        (device) => device.id !== deviceId,
      );
      devices.set(userId, kept);
      return Result.ok(undefined);
    },
  };
}

/** One recorded push send. */
export type SentPush = {
  readonly device: PushDevice;
  readonly notification: InboxNotification;
};

/**
 * A push sender that records every send and answers the outcome
 * `outcomeOf` gives for the device (default: delivered).
 */
export function recordingPushSender(
  outcomeOf: (device: PushDevice) => PushOutcome = () => PushOutcome.Delivered,
): PushSenderPorts & { readonly sent: readonly SentPush[] } {
  const sent: SentPush[] = [];
  return {
    sent,
    sendPush: async (device, notification) => {
      sent.push({ device, notification });
      return outcomeOf(device);
    },
  };
}

/** One recorded notice e-mail. */
export type SentNoticeEmail = {
  readonly to: Email;
  readonly notification: InboxNotification;
};

/** A notice e-mail sender that records every send and answers `outcome`. */
export function recordingNoticeEmail(
  outcome: NoticeEmailOutcome = NoticeEmailOutcome.Sent,
): NoticeEmailPorts & { readonly sent: readonly SentNoticeEmail[] } {
  const sent: SentNoticeEmail[] = [];
  return {
    sent,
    sendNoticeEmail: async (to, notification) => {
      sent.push({ to, notification });
      return outcome;
    },
  };
}

/**
 * `PUSH_DEVICE_PORTS` — this device's record per account in `devices`,
 * keyed by endpoint (the adapter's digest is the store's business): a save
 * replaces the device with the same endpoint, a forget removes it.
 */
export function memoryPushDeviceWritePorts(
  devices: Map<UserId, PushDevice[]>,
): PushDeviceWritePorts {
  return {
    savePushDevice: async (userId, channel, subscribedAtUtcMs) => {
      const kept = (devices.get(userId) ?? []).filter(
        (device) => device.pushEndpoint !== channel.pushEndpoint,
      );
      kept.push({
        id: PushDeviceId.of(`device-${kept.length + 1}`),
        subscribedAtUtcMs,
        ...channel,
      });
      devices.set(userId, kept);
      return Result.ok(undefined);
    },
    forgetPushDevice: async (userId, pushEndpoint) => {
      devices.set(
        userId,
        (devices.get(userId) ?? []).filter(
          (device) => device.pushEndpoint !== pushEndpoint,
        ),
      );
      return Result.ok(undefined);
    },
  };
}

/** A browser's push, scripted: what it supports, and what a subscribe answers. */
export type ScriptedPushBrowser = {
  support: PushSupport;
  /** The subscription the browser holds; `null` when none. */
  channel: PushChannelInput | null;
  /** What the next subscribe answers — the channel it creates, or a refusal. */
  subscribeAnswer: Result<PushChannelInput, NoticeError>;
};

/**
 * `PUSH_BROWSER_PORTS` over a mutable script: a subscribe that succeeds
 * makes its channel the browser's (and lifts a `BLOCKED` it never had), a
 * refusal of `NOTICE_PUSH_BLOCKED` blocks the browser; an unsubscribe
 * drops the channel.
 */
export function scriptedPushBrowserPorts(
  script: ScriptedPushBrowser,
): PushBrowserPorts {
  return {
    readPushSupport: () => script.support,
    readPushChannel: async () => script.channel,
    subscribePush: async () => {
      const answer = script.subscribeAnswer;
      if (answer.ok) script.channel = answer.value;
      else if (answer.error.errorCode === NoticeErrorCode.PushBlocked) {
        script.support = PushSupport.Blocked;
      }
      return answer;
    },
    unsubscribePush: async () => {
      script.channel = null;
    },
  };
}

/** A channel the guard accepts — an `https` endpoint and keys of the right sizes. */
export function pushChannelInputFixture(
  endpoint = 'https://push.example.test/send/device-a',
  locale = 'bg',
): PushChannelInput {
  return {
    endpoint,
    p256dh: `B${'A'.repeat(86)}`,
    auth: 'A'.repeat(22),
    locale,
  };
}
