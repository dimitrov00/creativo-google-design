import { createECDH } from 'node:crypto';
import { LogEvent } from '@creativo/domains/contracts/primitives';
import {
  Locale,
  NotificationId,
  PushDeviceId,
  WaitlistRequestId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import {
  NotificationPayload,
  PushOutcome,
} from '@creativo/domains/notifications/components';
import { Placement } from '@creativo/domains/booking/components';
import type {
  InboxNotification,
  PushDevice,
} from '@creativo/domains/notifications/entities';
import type { Log } from '@creativo/domains/contracts/ports';
import {
  FIXTURE_IDS,
  FIXTURE_NOW_UTC_MS,
  FIXTURE_TODAY,
  minute,
} from '@creativo/domains/contracts/testing';
import {
  consolePushSender,
  pushPayloadOf,
  webPushSender,
} from './web-push-sender.adapter';
import { base64UrlEncode, pushTopicOf } from './web-push.crypto';

/*
 * The Web Push sender over a recorded `fetch`: what one notice's request
 * carries, and how each push-service answer ends.
 */

const browser = createECDH('prime256v1');
browser.generateKeys();
const server = createECDH('prime256v1');
server.generateKeys();
// Node can omit leading zero bytes. VAPID requires the full 32 bytes.
const VAPID_PRIVATE = base64UrlEncode(
  Buffer.from(server.getPrivateKey('hex').padStart(64, '0'), 'hex'),
);

const device: PushDevice = {
  id: PushDeviceId.of('device-1'),
  subscribedAtUtcMs: FIXTURE_NOW_UTC_MS,
  pushEndpoint: 'https://web.push.apple.com/QGuQyavXutnMp',
  pushP256dh: base64UrlEncode(browser.getPublicKey()),
  pushAuth: base64UrlEncode(Buffer.alloc(16, 3)),
  pushLocale: Locale.En,
};

const notice: InboxNotification = {
  id: NotificationId.of('n-1'),
  sentAtUtcMs: FIXTURE_NOW_UTC_MS,
  readAtUtcMs: null,
  ...NotificationPayload.chairBooked(
    FIXTURE_IDS.appointment,
    FIXTURE_IDS.barber,
    FIXTURE_TODAY,
    minute(600),
    Placement.Self,
  ),
};

type Sent = { readonly url: string; readonly init: RequestInit };

function rig(answer: () => Promise<Response>, privateKey = VAPID_PRIVATE) {
  const sent: Sent[] = [];
  const lines: { msg: string; fields: unknown }[] = [];
  const log: Log = (_level, msg, fields) => {
    lines.push({ msg, fields });
  };
  const ports = webPushSender({
    vapidPrivateKey: () => privateKey,
    subject: () => 'https://creativo.example',
    nowUtcMs: () => FIXTURE_NOW_UTC_MS,
    post: async (url, init) => {
      sent.push({ url: String(url), init: init ?? {} });
      return answer();
    },
    log,
  });
  return { ports, sent, lines };
}

const status = (code: number) => async () =>
  new Response(null, { status: code });

describe('webPushSender', () => {
  it('posts one encrypted, signed message to the device’s endpoint', async () => {
    const { ports, sent } = rig(status(201));
    expect(await ports.sendPush(device, notice)).toBe(PushOutcome.Delivered);
    expect(sent).toHaveLength(1);
    const [request] = sent;
    expect(request?.url).toBe(device.pushEndpoint);
    const headers = request?.init.headers as Record<string, string>;
    expect(headers['Content-Encoding']).toBe('aes128gcm');
    expect(headers['TTL']).toBe(String(24 * 60 * 60));
    expect(headers['Urgency']).toBe('high');
    expect(headers['Topic']).toBe(pushTopicOf(FIXTURE_IDS.appointment));
    expect(headers['Authorization']).toMatch(
      new RegExp(
        `^vapid t=[\\w-]+\\.[\\w-]+\\.[\\w-]+, k=${base64UrlEncode(server.getPublicKey())}$`,
      ),
    );
    const body = request?.init.body as Uint8Array;
    // salt ‖ rs ‖ idlen(65) ‖ the sender's one-time public key ‖ ciphertext
    expect(Buffer.from(body).readUInt8(20)).toBe(65);
    expect(body.length).toBeGreaterThan(86 + 16);
  });

  it('hands the service worker the words, the icon and the link to the spotlit visit', () => {
    expect(JSON.parse(pushPayloadOf(device, notice))).toEqual({
      notification: {
        title: 'New booking',
        body: 'Mon 28 September · 10:00 · booked online',
        icon: '/icons/icon-192x192.png',
        lang: 'en',
        tag: FIXTURE_IDS.appointment,
        data: {
          onActionClick: {
            default: {
              operation: 'navigateLastFocusedOrOpen',
              url: `/staff/schedule?day=${FIXTURE_TODAY}&barber=${FIXTURE_IDS.barber}&visit=${FIXTURE_IDS.appointment}`,
            },
          },
        },
      },
    });
  });

  it('routes a join to the barber and gives the client offer a five-minute push lifetime', async () => {
    const { ports, sent } = rig(status(201));
    const meta = {
      id: notice.id,
      sentAtUtcMs: notice.sentAtUtcMs,
      readAtUtcMs: null,
    };
    const requestId = WaitlistRequestId.of('wl-test');
    const joined = {
      ...meta,
      ...NotificationPayload.waitlistJoined(FIXTURE_IDS.barber, FIXTURE_TODAY),
    };
    const offer = {
      ...meta,
      ...NotificationPayload.waitlistMatch(
        requestId,
        FIXTURE_TODAY,
        minute(600),
      ),
    };
    const url = (entry: InboxNotification) =>
      JSON.parse(pushPayloadOf(device, entry)).notification.data.onActionClick
        .default.url;
    expect(url(joined)).toBe(
      `/staff/schedule?day=${FIXTURE_TODAY}&barber=${FIXTURE_IDS.barber}`,
    );
    expect(url(offer)).toBe(`/book?waitlist=${requestId}&day=${FIXTURE_TODAY}`);
    expect(await ports.sendPush(device, offer)).toBe(PushOutcome.Delivered);
    expect(sent[0]?.init.headers).toMatchObject({
      TTL: '300',
      Urgency: 'high',
    });
  });

  it('shortens a delayed offer and skips a stale one without calling the provider', async () => {
    const { ports, sent } = rig(status(201));
    const offer = (age: number): InboxNotification => ({
      id: notice.id,
      sentAtUtcMs: UtcEpochMs.plusMs(FIXTURE_NOW_UTC_MS, -age),
      readAtUtcMs: null,
      ...NotificationPayload.waitlistMatch(
        WaitlistRequestId.of('wl-late'),
        FIXTURE_TODAY,
        minute(600),
      ),
    });
    expect(await ports.sendPush(device, offer(200_000))).toBe(
      PushOutcome.Delivered,
    );
    expect(sent[0]?.init.headers).toMatchObject({ TTL: '100' });
    expect(await ports.sendPush(device, offer(300_000))).toBe(
      PushOutcome.Expired,
    );
    expect(sent).toHaveLength(1);
  });

  it('answers GONE for a subscription the push service forgot', async () => {
    expect(await rig(status(410)).ports.sendPush(device, notice)).toBe(
      PushOutcome.Gone,
    );
    expect(await rig(status(404)).ports.sendPush(device, notice)).toBe(
      PushOutcome.Gone,
    );
  });

  it('answers FAILED with one line naming the host, never the endpoint, on a refusal or no answer', async () => {
    const refused = rig(status(429));
    expect(await refused.ports.sendPush(device, notice)).toBe(
      PushOutcome.Failed,
    );
    expect(refused.lines).toEqual([
      {
        msg: LogEvent.NoticePushRefused,
        fields: {
          reason: 'PROVIDER',
          httpStatus: 429,
          pushHost: 'web.push.apple.com',
          notificationTopic: notice.notificationTopic,
        },
      },
    ]);
    expect(JSON.stringify(refused.lines)).not.toContain('QGuQyavXutnMp');
    const offline = rig(async () => {
      throw new TypeError('fetch failed');
    });
    expect(await offline.ports.sendPush(device, notice)).toBe(
      PushOutcome.Failed,
    );
  });

  it('is OFF, sending nothing, while no key is set — and FAILED on a key that is no key', async () => {
    const off = rig(status(201), 'off');
    expect(await off.ports.sendPush(device, notice)).toBe(PushOutcome.Off);
    expect(off.sent).toEqual([]);
    const broken = rig(status(201), 'not-a-key');
    expect(await broken.ports.sendPush(device, notice)).toBe(
      PushOutcome.Failed,
    );
    expect(broken.sent).toEqual([]);
  });

  it('refuses a device whose keys cannot be read, before any request', async () => {
    const { ports, sent } = rig(status(201));
    expect(
      await ports.sendPush({ ...device, pushP256dh: 'short' }, notice),
    ).toBe(PushOutcome.Failed);
    expect(sent).toEqual([]);
  });
});

describe('consolePushSender', () => {
  it('writes the push to the log and reaches no device', async () => {
    const lines: unknown[] = [];
    const ports = consolePushSender((_level, _msg, fields) => {
      lines.push(fields);
    });
    expect(await ports.sendPush(device, notice)).toBe(PushOutcome.Off);
    expect(lines).toEqual([
      expect.objectContaining({
        channel: 'console-push',
        title: 'New booking',
      }),
    ]);
  });
});
