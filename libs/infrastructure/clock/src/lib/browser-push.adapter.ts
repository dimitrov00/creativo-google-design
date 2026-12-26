import type { SwPush } from '@angular/service-worker';
import { firstValueFrom } from 'rxjs';
import {
  type PushChannelInput,
  PushSupport,
} from '@creativo/domains/notifications/components';
import { NoticeError } from '@creativo/domains/notifications/errors';
import { Result } from '@creativo/domains/foundation/primitives';
import type { PushBrowserPorts } from '@creativo/domains/notifications/ports';

/**
 * The browser's facts the push adapter reads — the platform's globals in
 * the app, a spec's own values in a test.
 */
export type PushPlatform = {
  /** `navigator.userAgent`. */
  readonly userAgent: string;
  /** `navigator.maxTouchPoints` — an iPad reports a Mac's user agent. */
  readonly maxTouchPoints: number;
  /** Running from the Home Screen (`display-mode: standalone`, or Safari's `navigator.standalone`). */
  readonly standalone: boolean;
  /** `Notification.permission`; `null` where the API is missing. */
  readonly permission: () => NotificationPermission | null;
};

/** The running browser's {@link PushPlatform}. */
export function livePushPlatform(): PushPlatform {
  const nav = globalThis.navigator as
    (Navigator & { readonly standalone?: boolean }) | undefined;
  return {
    userAgent: nav?.userAgent ?? '',
    maxTouchPoints: nav?.maxTouchPoints ?? 0,
    standalone:
      nav?.standalone === true ||
      (typeof matchMedia === 'function' &&
        matchMedia('(display-mode: standalone)').matches),
    permission: () =>
      typeof Notification === 'undefined' ? null : Notification.permission,
  };
}

/** A P-256 public key, uncompressed (65 bytes), as unpadded base64url. */
const VAPID_PUBLIC_KEY = /^[A-Za-z0-9_-]{87}$/;

/**
 * An iPhone or iPad in a browser tab: Web Push reaches it only once the app
 * is on the Home Screen (iOS 16.4+). An iPad asks for the desktop site, so
 * it reads as a Mac with a touch screen.
 */
function isAppleMobileTab(platform: PushPlatform): boolean {
  const apple =
    /iPhone|iPad|iPod/.test(platform.userAgent) ||
    (/Macintosh/.test(platform.userAgent) && platform.maxTouchPoints > 1);
  return apple && !platform.standalone;
}

/**
 * `PUSH_BROWSER_PORTS` — this browser's push, through the Angular service
 * worker's `SwPush` (`docs/designs/notifications.md` §5). The service worker
 * shows a notice and opens its link on a tap (`onActionClick` in the
 * payload), so the app registers no handler of its own.
 *
 * Push is OFF — `UNSUPPORTED`, the device section hidden — while the build
 * carries no server key (`push.vapidPublicKey: ''`, owner configuration),
 * and wherever the service worker is not running (the dev server, the
 * emulators, an old browser, a private window).
 */
export function browserPushPorts(
  swPush: SwPush | null,
  serverPublicKey: string,
  locale: () => string,
  platform: PushPlatform = livePushPlatform(),
): PushBrowserPorts {
  const channelOf = (subscription: PushSubscription): PushChannelInput => {
    const json = subscription.toJSON();
    return {
      endpoint: json.endpoint,
      p256dh: json.keys?.['p256dh'],
      auth: json.keys?.['auth'],
      locale: locale(),
    };
  };

  return {
    readPushSupport: () => {
      if (!VAPID_PUBLIC_KEY.test(serverPublicKey))
        return PushSupport.Unsupported;
      if (isAppleMobileTab(platform)) return PushSupport.NeedsInstall;
      const permission = platform.permission();
      if (swPush === null || !swPush.isEnabled || permission === null) {
        return PushSupport.Unsupported;
      }
      return permission === 'denied'
        ? PushSupport.Blocked
        : PushSupport.Available;
    },

    readPushChannel: async () => {
      if (swPush === null || !swPush.isEnabled) return null;
      const subscription = await firstValueFrom(swPush.subscription);
      return subscription === null ? null : channelOf(subscription);
    },

    subscribePush: async () => {
      if (swPush === null || !swPush.isEnabled) {
        return Result.err(NoticeError.pushFailed());
      }
      try {
        const subscription = await swPush.requestSubscription({
          serverPublicKey,
        });
        return Result.ok(channelOf(subscription));
      } catch {
        // The person said no (or the browser did for them), or the push
        // service could not be reached.
        return Result.err(
          platform.permission() === 'denied'
            ? NoticeError.pushBlocked()
            : NoticeError.pushFailed(),
        );
      }
    },

    unsubscribePush: async () => {
      if (swPush === null || !swPush.isEnabled) return;
      try {
        await swPush.unsubscribe();
      } catch {
        // No subscription to undo: already off.
      }
    },
  };
}
