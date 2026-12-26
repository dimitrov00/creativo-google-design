import { LogEvent } from '@creativo/domains/contracts/primitives';
import { PushOutcome } from '@creativo/domains/notifications/components';
import type {
  InboxNotification,
  PushDevice,
} from '@creativo/domains/notifications/entities';
import type { Log } from '@creativo/domains/contracts/ports';
import type { PushSenderPorts } from '@creativo/domains/notifications/ports';
import { NoticeDeliverySystem } from '@creativo/domains/notifications/systems';
import { noticeMessageOf } from './notice-message.words';
import {
  base64UrlDecode,
  encryptWebPush,
  pushTopicOf,
  vapidAuthorization,
  vapidKeysOf,
} from './web-push.crypto';

/**
 * The `PushSenderPorts` bundle over Web Push (`docs/designs/notifications.md`
 * §4): one encrypted, VAPID-signed `POST` to the device's push endpoint per
 * notice — Apple's, Google's or Mozilla's push service, whichever issued
 * the subscription. No SDK and no third party between: the browser's push
 * service is the only hop, and it carries bytes it cannot read.
 *
 * The message is what Angular's service worker (`ngsw-worker.js`) shows
 * without a line of app code: `{ notification: { title, body, icon, tag,
 * lang, data: { onActionClick: { default: { operation:
 * 'navigateLastFocusedOrOpen', url } } } } }` — the tap focuses an open
 * window of the app and navigates it to the notice's link, or opens one
 * there. Words in the device's language (`notice-message.words.ts`),
 * facts only, never a name.
 *
 * The notification's `tag` and the request's `Topic` are the visit's (the
 * notice's id for a notice with no visit), so a later notice about the
 * same visit replaces the earlier one on the screen, and in the push
 * service while the device is offline. `Urgency` and `TTL` are the topic's
 * (`NoticeDeliverySystem`).
 *
 * Outcomes: `201`/`200`/`202` → DELIVERED; `404`/`410` — the subscription
 * is gone (unsubscribed, uninstalled, expired) → GONE, and the delivery
 * forgets the device; any other answer, no answer within
 * {@link SEND_TIMEOUT_MS} or a key that cannot be read → FAILED, one
 * `notice.push_refused` line (the status and the push service's host —
 * never the endpoint, which is a bearer capability). No VAPID key
 * configured (empty, or `off`) → OFF, silently: push is the owner's to
 * switch on.
 */

/** How long one push may take before it counts as failed. */
export const SEND_TIMEOUT_MS = 8_000;

/** The installed app's icon (`apps/web/public/icons`, the manifest's 192). */
const ICON_PATH = '/icons/icon-192x192.png';

/** Why a push failed, as the log line names it. */
const PushRefusal = {
  BadVapidKey: 'BAD_VAPID_KEY',
  BadDevice: 'BAD_DEVICE',
  Transport: 'TRANSPORT',
  Provider: 'PROVIDER',
} as const;

export type WebPushSenderConfig = {
  /** The VAPID private key (base64url), read at each send (`PUSH_VAPID_PRIVATE_KEY`). */
  readonly vapidPrivateKey: () => string;
  /** The operator's contact the push services see — the app's origin (`APP_ORIGIN`). */
  readonly subject: () => string;
  /** Seconds since the epoch, for the token's expiry. */
  readonly nowSeconds: () => number;
  /** The HTTP client — the runtime's `fetch`; a spec hands its own. */
  readonly post: typeof fetch;
  readonly log: Log;
};

/** The service worker's payload for one notice, in the device's language. */
export function pushPayloadOf(
  device: PushDevice,
  notification: InboxNotification,
): string {
  const message = noticeMessageOf(notification, device.pushLocale);
  return JSON.stringify({
    notification: {
      title: message.title,
      body: message.body,
      icon: ICON_PATH,
      lang: device.pushLocale,
      tag: tagOf(notification),
      data: {
        onActionClick: {
          default: {
            operation: 'navigateLastFocusedOrOpen',
            url: message.href ?? '/',
          },
        },
      },
    },
  });
}

/** The visit a notice is about, else the notice itself. */
function tagOf(notification: InboxNotification): string {
  return 'appointmentId' in notification
    ? notification.appointmentId
    : notification.id;
}

/** A setting the owner left unset — empty, or `off` (a secret cannot be empty). */
export function isOff(setting: string): boolean {
  return setting === '' || setting.toLowerCase() === 'off';
}

/** The push service's host, for a log line — never the endpoint's path. */
function hostOf(endpoint: string): string | null {
  try {
    return new URL(endpoint).host;
  } catch {
    return null;
  }
}

export const webPushSender = (
  config: WebPushSenderConfig,
): PushSenderPorts => ({
  sendPush: async (device, notification) => {
    const privateKey = config.vapidPrivateKey().trim();
    if (isOff(privateKey)) return PushOutcome.Off;
    const refused = (
      reason: string,
      httpStatus: number | null,
    ): PushOutcome => {
      config.log('warn', LogEvent.NoticePushRefused, {
        reason,
        httpStatus,
        pushHost: hostOf(device.pushEndpoint),
        notificationTopic: notification.notificationTopic,
      });
      return PushOutcome.Failed;
    };

    let keys: ReturnType<typeof vapidKeysOf>;
    try {
      keys = vapidKeysOf(privateKey);
    } catch {
      return refused(PushRefusal.BadVapidKey, null);
    }
    let body: Buffer;
    let authorization: string;
    try {
      body = encryptWebPush(
        Buffer.from(pushPayloadOf(device, notification), 'utf8'),
        base64UrlDecode(device.pushP256dh),
        base64UrlDecode(device.pushAuth),
      );
      authorization = vapidAuthorization(
        device.pushEndpoint,
        keys,
        config.subject(),
        config.nowSeconds(),
      );
    } catch {
      return refused(PushRefusal.BadDevice, null);
    }

    let response: Response;
    try {
      response = await config.post(device.pushEndpoint, {
        method: 'POST',
        headers: {
          Authorization: authorization,
          'Content-Encoding': 'aes128gcm',
          'Content-Type': 'application/octet-stream',
          TTL: String(
            NoticeDeliverySystem.ttlSeconds(notification.notificationTopic),
          ),
          Urgency: NoticeDeliverySystem.urgency(notification.notificationTopic),
          Topic: pushTopicOf(tagOf(notification)),
        },
        body: new Uint8Array(body),
        signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      });
    } catch {
      return refused(PushRefusal.Transport, null);
    }
    if (response.status === 404 || response.status === 410) {
      return PushOutcome.Gone;
    }
    if (response.ok) return PushOutcome.Delivered;
    return refused(PushRefusal.Provider, response.status);
  },
});

/**
 * The emulator's sender: the push goes to the log, as the sign-in code
 * does (`console-otp-sender.adapter.ts`) — a local service worker is off
 * under the emulators, so no device subscribes there.
 */
export const consolePushSender = (log: Log): PushSenderPorts => ({
  sendPush: async (device, notification) => {
    const message = noticeMessageOf(notification, device.pushLocale);
    log('info', LogEvent.NoticeDelivered, {
      channel: 'console-push',
      title: message.title,
      body: message.body,
      href: message.href,
    });
    return PushOutcome.Off;
  },
});
