import type { Observable } from 'rxjs';
import type { Email } from '@creativo/domains/foundation/components';
import type {
  NoticeEmailOutcome,
  NotificationTopic,
  PushChannel,
  PushChannelInput,
  PushOutcome,
  PushSupport,
} from '@creativo/domains/notifications/components';
import type {
  BarberId,
  Result,
  NotificationId,
  PushDeviceId,
  UserId,
  WaitlistRequestId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import type { NoticeError } from '@creativo/domains/notifications/errors';
import type { RepositoryError } from '@creativo/domains/contracts/errors';
import type { BarberLink } from '@creativo/domains/team/entities';
import type {
  InboxNotification,
  PushDevice,
} from '@creativo/domains/notifications/entities';

/**
 * A person's inbox — `users/{uid}/notifications`, the one owner-scoped
 * subcollection (blueprint §3.1, §4.2): payload facts, never formatted
 * words (§9 D20). The inbox is the ACCOUNT's, keyed by `UserId` for good
 * (D29). The owner may set the read stamp only, and only once; a
 * notification is CREATED only inside the matcher's `CommitPlan`, never
 * through a port.
 */

/** The newest 50 notifications, live — `orderBy sentAtUtcMs desc limit 50`, single-field. */
export type ObserveInbox = (
  userId: UserId,
) => Observable<Result<readonly InboxNotification[], RepositoryError>>;

/**
 * The inbox's read receipt (OR-19) — ONE `writeBatch` of root `readAtUtcMs`
 * updates, every named notification stamped at the same `readAtUtcMs`, at
 * most the inbox's 50. One-shot: the caller names the unread ids only
 * (`NotificationSystem.unreadIds`) at an instant never before the newest of
 * them was sent (`NotificationSystem.receiptAt`), and the rules refuse a
 * second stamp or one that predates its message — so a refused batch writes
 * nothing.
 */
export type MarkNotificationsRead = (
  userId: UserId,
  ids: readonly NotificationId[],
  readAtUtcMs: UtcEpochMs,
) => Promise<Result<void, RepositoryError>>;

/**
 * The waitlist matcher's cross-day cooldown probe (§4.1 `matchWaitlist`):
 * has this person already been told about this request since
 * `sinceUtcMs`? `notificationTopic ==`, `waitlistRequestId ==`,
 * `sentAtUtcMs >=`, `limit 1` (index #15, re-declared by flip (1);
 * `firestore-notification-writer.ts:105-122`). The request's `matched`
 * status is the primary guard; this survives a status write that failed
 * after the notification was written. A cooldown is elapsed real time (T2).
 */
export type HasRecentNotification = (
  userId: UserId,
  topic: NotificationTopic,
  waitlistRequestId: WaitlistRequestId,
  sinceUtcMs: UtcEpochMs,
) => Promise<Result<boolean, RepositoryError>>;

// ── Focused bundles (Law 9 — composed with `&`, never sliced) ─────────────

/** The signed-in account's inbox — the bundle the web's `INBOX_PORTS` token binds. */
export type InboxPorts = {
  readonly observeInbox: ObserveInbox;
  readonly markNotificationsRead: MarkNotificationsRead;
};

/** The notification cooldown check — the waitlist matcher (server). */
export type RecentNotificationPorts = {
  readonly hasRecentNotification: HasRecentNotification;
};

/** The notifications context's whole port suite — an intersection of its bundles. */
export type NotificationsPorts = InboxPorts & RecentNotificationPorts;

// ── Notices: who hears about a chair, the devices, the senders ───────────
// (`docs/designs/notifications.md`)

/**
 * The account a barber record is linked to (`barbers/{id}/restricted/link`,
 * `BarberLink`); `null` when the barber has no account.
 */
export type LoadBarberLink = (
  barberId: BarberId,
) => Promise<Result<BarberLink | null, RepositoryError>>;

/** Every device an account receives push notices on (`users/{uid}/pushDevices`). */
export type ListPushDevices = (
  userId: UserId,
) => Promise<Result<readonly PushDevice[], RepositoryError>>;

/** Forget one device of an account — the push service no longer knows it. */
export type RemovePushDevice = (
  userId: UserId,
  deviceId: PushDeviceId,
) => Promise<Result<void, RepositoryError>>;

/**
 * Store THIS device as one an account receives push notices on — the
 * channel the browser answered, under the digest of its endpoint (one
 * device, one document, however often it subscribes).
 */
export type SavePushDevice = (
  userId: UserId,
  channel: PushChannel,
  subscribedAtUtcMs: UtcEpochMs,
) => Promise<Result<void, RepositoryError>>;

/** Forget THIS device — the one whose push endpoint is `pushEndpoint`. */
export type ForgetPushDevice = (
  userId: UserId,
  pushEndpoint: string,
) => Promise<Result<void, RepositoryError>>;

/**
 * Push one notice to one device, worded in the device's language with its
 * tap's link (`NoticeLink`). Never rejects: every ending is a
 * {@link PushOutcome}.
 */
export type SendPush = (
  device: PushDevice,
  notification: InboxNotification,
) => Promise<PushOutcome>;

/**
 * E-mail one notice to a client, from the notice sender (never the
 * sign-in code's). Never rejects: every ending is a
 * {@link NoticeEmailOutcome}.
 */
export type SendNoticeEmail = (
  to: Email,
  notification: InboxNotification,
) => Promise<NoticeEmailOutcome>;

/** What this browser can do about push (`PushSupport`). */
export type ReadPushSupport = () => PushSupport;

/** This browser's current push subscription, as the browser spells it; `null` when none. */
export type ReadPushChannel = () => Promise<PushChannelInput | null>;

/**
 * Ask permission (if not yet given) and subscribe this browser with the
 * server's public key — `NOTICE_PUSH_BLOCKED` when the person says no,
 * `NOTICE_PUSH_FAILED` when the browser cannot.
 */
export type SubscribePush = () => Promise<
  Result<PushChannelInput, NoticeError>
>;

/** Unsubscribe this browser; a browser with no subscription is already done. */
export type UnsubscribePush = () => Promise<void>;

/** The barber-to-account links — the notices' read (`firestore-notices.adapter.ts`). */
export type BarberLinkReadPorts = {
  readonly loadBarberLink: LoadBarberLink;
};

/** An account's devices, read by the delivery (`firestore-notices.adapter.ts`). */
export type PushDeviceListPorts = {
  readonly listPushDevices: ListPushDevices;
};

/** Forgetting a device the push service forgot. */
export type PushDeviceRemovePorts = {
  readonly removePushDevice: RemovePushDevice;
};

/** The web's own device record — `PUSH_DEVICE_PORTS`. */
export type PushDeviceWritePorts = {
  readonly savePushDevice: SavePushDevice;
  readonly forgetPushDevice: ForgetPushDevice;
};

/** The push sender — Web Push over VAPID (`web-push-sender.adapter.ts`). */
export type PushSenderPorts = {
  readonly sendPush: SendPush;
};

/** The notice e-mail sender (`postmark-notice-sender.adapter.ts`). */
export type NoticeEmailPorts = {
  readonly sendNoticeEmail: SendNoticeEmail;
};

/** This browser's push — `PUSH_BROWSER_PORTS` (the service worker's `SwPush`). */
export type PushBrowserPorts = {
  readonly readPushSupport: ReadPushSupport;
  readonly readPushChannel: ReadPushChannel;
  readonly subscribePush: SubscribePush;
  readonly unsubscribePush: UnsubscribePush;
};
