import { Locale, Result, Tag } from '@creativo/domains/foundation/primitives';
import { NoticeError } from '@creativo/domains/notifications/errors';

/**
 * What this device can do about push notices (`docs/designs/notifications.md`
 * §5) — the ONLY source of these strings, the field `pushSupport`. The
 * device switch shows from it: no switch where push cannot work, a footer
 * where it waits on the person (installing the app, unblocking the site).
 */
export const PushSupport = {
  /** No service worker or Push API at all (an old browser, a private window). */
  Unsupported: 'UNSUPPORTED',
  /**
   * An iPhone or iPad in Safari: push arrives only once the app is on the
   * Home Screen (iOS 16.4+), so the device says how to get there.
   */
  NeedsInstall: 'NEEDS_INSTALL',
  /** The person (or the browser) blocked notifications for this site. */
  Blocked: 'BLOCKED',
  /** The device can subscribe — the switch decides. */
  Available: 'AVAILABLE',
} as const;
export type PushSupport = (typeof PushSupport)[keyof typeof PushSupport];

/**
 * One device's push address (RFC 8030 / RFC 8291): the push service's
 * endpoint and the device's two keys, as the browser's
 * `PushSubscription.toJSON()` spells them (`keys.p256dh`, `keys.auth`,
 * base64url), and the app language the device subscribed in — what the
 * server words a notice in (`pushLocale`). Opaque foreign strings, guarded
 * once at the edge (`PushChannel.parse`).
 */
export type PushChannel = {
  /** The push service's `https` URL for this device. */
  readonly pushEndpoint: string;
  /** The device's P-256 public key, uncompressed (65 bytes), base64url. */
  readonly pushP256dh: string;
  /** The device's authentication secret (16 bytes), base64url. */
  readonly pushAuth: string;
  readonly pushLocale: Locale;
};

/** The raw subscription the browser answered, and the language to word in. */
export type PushChannelInput = {
  readonly endpoint: unknown;
  readonly p256dh: unknown;
  readonly auth: unknown;
  readonly locale: unknown;
};

/** The longest endpoint kept — the push services' URLs are a few hundred characters. */
const ENDPOINT_MAX = 2048;
/** base64url, unpadded. */
const BASE64URL = /^[A-Za-z0-9_-]+$/;
/** 65 bytes, unpadded base64url. */
const P256DH_LENGTH = 87;
/** 16 bytes, unpadded base64url. */
const AUTH_LENGTH = 22;

function isKey(raw: unknown, length: number): raw is string {
  return (
    typeof raw === 'string' && raw.length === length && BASE64URL.test(raw)
  );
}

export const PushChannel = {
  ENDPOINT_MAX,

  /**
   * The edge guard: an `https` endpoint no longer than {@link ENDPOINT_MAX},
   * keys of the sizes RFC 8291 fixes, and one of the app's locales — the
   * first failing field refused as `NOTICE_PUSH_DEVICE_INVALID`.
   */
  parse(raw: PushChannelInput): Result<PushChannel, NoticeError> {
    const endpoint = raw.endpoint;
    if (
      typeof endpoint !== 'string' ||
      !endpoint.startsWith('https://') ||
      endpoint.length > ENDPOINT_MAX
    ) {
      return Result.err(NoticeError.pushDeviceInvalid('pushEndpoint'));
    }
    if (!isKey(raw.p256dh, P256DH_LENGTH)) {
      return Result.err(NoticeError.pushDeviceInvalid('pushP256dh'));
    }
    if (!isKey(raw.auth, AUTH_LENGTH)) {
      return Result.err(NoticeError.pushDeviceInvalid('pushAuth'));
    }
    if (!Tag.has(Locale, raw.locale)) {
      return Result.err(NoticeError.pushDeviceInvalid('pushLocale'));
    }
    return Result.ok({
      pushEndpoint: endpoint,
      pushP256dh: raw.p256dh,
      pushAuth: raw.auth,
      pushLocale: raw.locale,
    });
  },
} as const;

/**
 * How one push send ended — the ONLY source of these strings, the field
 * `pushOutcome`. `GONE` is the push service saying it has forgotten the
 * device (404 / 410): the delivery deletes it. `OFF`: push is not
 * configured on this server (no VAPID keys) — nothing was sent.
 */
export const PushOutcome = {
  Delivered: 'DELIVERED',
  Gone: 'GONE',
  Failed: 'FAILED',
  Off: 'OFF',
  /** The offer expired before its device send could start. */
  Expired: 'EXPIRED',
} as const;
export type PushOutcome = (typeof PushOutcome)[keyof typeof PushOutcome];

/**
 * How one notice e-mail ended — the ONLY source of these strings, the field
 * `noticeEmailOutcome`. `OFF`: the notice sender is not configured (its own
 * Postmark server, never the sign-in code's) — nothing was sent.
 */
export const NoticeEmailOutcome = {
  Sent: 'SENT',
  Failed: 'FAILED',
  Off: 'OFF',
} as const;
export type NoticeEmailOutcome =
  (typeof NoticeEmailOutcome)[keyof typeof NoticeEmailOutcome];
