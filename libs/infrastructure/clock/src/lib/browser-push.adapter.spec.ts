import type { SwPush } from '@angular/service-worker';
import { BehaviorSubject } from 'rxjs';
import { PushSupport } from '@creativo/domains/notifications/components';
import { NoticeError } from '@creativo/domains/notifications/errors';
import { Result } from '@creativo/domains/foundation/primitives';
import { browserPushPorts, type PushPlatform } from './browser-push.adapter';

/*
 * This browser's push over a scripted `SwPush` and platform: what the
 * device section is told it can do, and what a subscription answers.
 */

const KEY = `B${'A'.repeat(86)}`;
const ANDROID: PushPlatform = {
  userAgent: 'Mozilla/5.0 (Linux; Android 15) Chrome/140 Mobile',
  maxTouchPoints: 5,
  standalone: false,
  permission: () => 'default',
};

const subscription = {
  toJSON: () => ({
    endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
    keys: { p256dh: KEY, auth: 'A'.repeat(22) },
  }),
} as unknown as PushSubscription;

function swPushOf(
  enabled: boolean,
  request: () => Promise<PushSubscription> = async () => subscription,
) {
  const current = new BehaviorSubject<PushSubscription | null>(null);
  const unsubscribed: string[] = [];
  const sw = {
    isEnabled: enabled,
    subscription: current.asObservable(),
    requestSubscription: async ({
      serverPublicKey,
    }: {
      serverPublicKey: string;
    }) => {
      expect(serverPublicKey).toBe(KEY);
      const answer = await request();
      current.next(answer);
      return answer;
    },
    unsubscribe: async () => {
      if (current.value === null) throw new Error('Not subscribed');
      current.next(null);
      unsubscribed.push('done');
    },
  } as unknown as SwPush;
  return { sw, current, unsubscribed };
}

describe('browserPushPorts.readPushSupport', () => {
  it('is AVAILABLE where the worker runs, the key is set and nothing blocks', () => {
    const ports = browserPushPorts(swPushOf(true).sw, KEY, () => 'bg', ANDROID);
    expect(ports.readPushSupport()).toBe(PushSupport.Available);
  });

  it('is UNSUPPORTED without a server key — push off on this deployment', () => {
    for (const key of ['', 'REPLACE_ME']) {
      expect(
        browserPushPorts(
          swPushOf(true).sw,
          key,
          () => 'bg',
          ANDROID,
        ).readPushSupport(),
      ).toBe(PushSupport.Unsupported);
    }
  });

  it('is UNSUPPORTED where no service worker runs, or the browser has no notifications', () => {
    expect(
      browserPushPorts(
        swPushOf(false).sw,
        KEY,
        () => 'bg',
        ANDROID,
      ).readPushSupport(),
    ).toBe(PushSupport.Unsupported);
    expect(
      browserPushPorts(null, KEY, () => 'bg', ANDROID).readPushSupport(),
    ).toBe(PushSupport.Unsupported);
    expect(
      browserPushPorts(swPushOf(true).sw, KEY, () => 'bg', {
        ...ANDROID,
        permission: () => null,
      }).readPushSupport(),
    ).toBe(PushSupport.Unsupported);
  });

  it('is BLOCKED once the person refused', () => {
    expect(
      browserPushPorts(swPushOf(true).sw, KEY, () => 'bg', {
        ...ANDROID,
        permission: () => 'denied',
      }).readPushSupport(),
    ).toBe(PushSupport.Blocked);
  });

  it('asks an iPhone or iPad in a Safari tab to install first — and not once it is on the Home Screen', () => {
    const iphone = {
      ...ANDROID,
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1',
    };
    const ipad = {
      ...ANDROID,
      userAgent:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15',
      maxTouchPoints: 5,
    };
    for (const tab of [iphone, ipad]) {
      expect(
        browserPushPorts(
          swPushOf(false).sw,
          KEY,
          () => 'bg',
          tab,
        ).readPushSupport(),
      ).toBe(PushSupport.NeedsInstall);
    }
    expect(
      browserPushPorts(swPushOf(true).sw, KEY, () => 'bg', {
        ...iphone,
        standalone: true,
      }).readPushSupport(),
    ).toBe(PushSupport.Available);
    const mac = { ...ipad, maxTouchPoints: 0 };
    expect(
      browserPushPorts(
        swPushOf(true).sw,
        KEY,
        () => 'bg',
        mac,
      ).readPushSupport(),
    ).toBe(PushSupport.Available);
  });
});

describe('browserPushPorts — the subscription', () => {
  it('subscribes with the server key and answers the channel in the app’s language', async () => {
    const { sw } = swPushOf(true);
    const ports = browserPushPorts(sw, KEY, () => 'en', ANDROID);
    expect(await ports.readPushChannel()).toBeNull();
    const channel = {
      endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
      p256dh: KEY,
      auth: 'A'.repeat(22),
      locale: 'en',
    };
    expect(await ports.subscribePush()).toEqual(Result.ok(channel));
    expect(await ports.readPushChannel()).toEqual(channel);
  });

  it('answers BLOCKED when the person says no, FAILED when the browser cannot', async () => {
    let permission: NotificationPermission = 'default';
    const platform = { ...ANDROID, permission: () => permission };
    const refusing = swPushOf(true, async () => {
      permission = 'denied';
      throw new Error('NotAllowedError');
    });
    expect(
      await browserPushPorts(
        refusing.sw,
        KEY,
        () => 'bg',
        platform,
      ).subscribePush(),
    ).toEqual(Result.err(NoticeError.pushBlocked()));
    permission = 'granted';
    const broken = swPushOf(true, async () => {
      throw new Error('AbortError');
    });
    expect(
      await browserPushPorts(
        broken.sw,
        KEY,
        () => 'bg',
        platform,
      ).subscribePush(),
    ).toEqual(Result.err(NoticeError.pushFailed()));
    expect(
      await browserPushPorts(null, KEY, () => 'bg', platform).subscribePush(),
    ).toEqual(Result.err(NoticeError.pushFailed()));
  });

  it('unsubscribes, and an unsubscribed browser is already off', async () => {
    const { sw, unsubscribed } = swPushOf(true);
    const ports = browserPushPorts(sw, KEY, () => 'bg', ANDROID);
    await ports.unsubscribePush();
    expect(unsubscribed).toEqual([]);
    await ports.subscribePush();
    await ports.unsubscribePush();
    expect(unsubscribed).toEqual(['done']);
    expect(await ports.readPushChannel()).toBeNull();
  });
});
