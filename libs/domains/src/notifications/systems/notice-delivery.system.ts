import {
  type Locale,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import {
  NoticeLink,
  NotificationTopic,
} from '@creativo/domains/notifications/components';
import type { InboxNotification } from '@creativo/domains/notifications/entities';

/**
 * How urgently a push service should wake a device (RFC 8030 §5.3, the
 * `Urgency` header) — values: external contract, the protocol's own
 * lower-case words.
 */
export const PushUrgency = {
  Normal: 'normal',
  High: 'high',
} as const;
export type PushUrgency = (typeof PushUrgency)[keyof typeof PushUrgency];

const HOUR_SECONDS = 3600;

/**
 * Which channels carry a notice beyond the inbox, and how
 * (`docs/designs/notifications.md` §4). Every notice is pushed to every
 * device its reader subscribed; email reaches a client about their own
 * visit only — never a barber (the phone is their channel), never an offer
 * or an announcement (the notice sender is not a campaign sender).
 */
export const NoticeDeliverySystem = {
  /** Collapse updates about the same appointment, never unrelated offers. */
  pushTag(notice: InboxNotification): string {
    return 'appointmentId' in notice ? notice.appointmentId : notice.id;
  },

  /** The Angular worker's default tap always follows the inbox's own link.
   * Only the two display strings come from the sender's locale catalogue. */
  pushPayload(
    notice: InboxNotification,
    locale: Locale,
    words: { readonly title: string; readonly body: string },
  ) {
    const link = NoticeLink.of(notice);
    return {
      notification: {
        title: words.title,
        body: words.body,
        icon: '/icons/icon-192x192.png',
        lang: locale,
        tag: NoticeDeliverySystem.pushTag(notice),
        data: {
          onActionClick: {
            default: {
              operation: 'navigateLastFocusedOrOpen',
              url: link ? NoticeLink.href(link) : '/',
            },
          },
        },
      },
    } as const;
  },

  /** A client's own visit — the four `APPOINTMENT_*` topics. */
  emailed(topic: NotificationTopic): boolean {
    switch (topic) {
      case NotificationTopic.AppointmentReminder:
      case NotificationTopic.AppointmentBooked:
      case NotificationTopic.AppointmentChanged:
      case NotificationTopic.AppointmentCancelled:
        return true;
      case NotificationTopic.ChairBooked:
      case NotificationTopic.ChairMoved:
      case NotificationTopic.ChairCancelled:
      case NotificationTopic.WaitlistJoined:
      case NotificationTopic.ChairReleased:
      case NotificationTopic.WaitlistMatch:
      case NotificationTopic.RewardGranted:
      case NotificationTopic.Announcement:
        return false;
    }
  },

  /**
   * A freed slot has a five-minute hold, and a change
   * to a chair or a visit may be within hours: those wake the device; a
   * reward or an announcement waits for its next convenient moment.
   */
  urgency(topic: NotificationTopic): PushUrgency {
    switch (topic) {
      case NotificationTopic.RewardGranted:
      case NotificationTopic.Announcement:
        return PushUrgency.Normal;
      case NotificationTopic.AppointmentReminder:
      case NotificationTopic.AppointmentBooked:
      case NotificationTopic.AppointmentChanged:
      case NotificationTopic.AppointmentCancelled:
      case NotificationTopic.ChairBooked:
      case NotificationTopic.ChairMoved:
      case NotificationTopic.ChairCancelled:
      case NotificationTopic.WaitlistJoined:
      case NotificationTopic.ChairReleased:
      case NotificationTopic.WaitlistMatch:
        return PushUrgency.High;
    }
  },

  /** Offers run from issuance, including trigger delay. Only send whole
   * seconds that remain. A delayed trigger must never restart the hold. */
  remainingPushSeconds(
    topic: NotificationTopic,
    sentAtUtcMs: UtcEpochMs,
    nowUtcMs: UtcEpochMs,
  ): number {
    const ttl = NoticeDeliverySystem.ttlSeconds(topic);
    if (topic !== NotificationTopic.WaitlistMatch) return ttl;
    const age = Math.max(0, UtcEpochMs.elapsedMs(sentAtUtcMs, nowUtcMs));
    return Math.max(0, ttl - Math.ceil(age / 1000));
  },

  /**
   * How long a push service keeps a notice for a device that is off (the
   * `TTL` header, seconds): an offer is stale within minutes, news of a visit
   * within a day, a reward or an announcement within a week. The inbox
   * keeps every notice regardless.
   */
  ttlSeconds(topic: NotificationTopic): number {
    switch (topic) {
      case NotificationTopic.WaitlistMatch:
        return 5 * 60;
      case NotificationTopic.AppointmentReminder:
      case NotificationTopic.AppointmentBooked:
      case NotificationTopic.AppointmentChanged:
      case NotificationTopic.AppointmentCancelled:
      case NotificationTopic.ChairBooked:
      case NotificationTopic.ChairMoved:
      case NotificationTopic.ChairCancelled:
      case NotificationTopic.WaitlistJoined:
      case NotificationTopic.ChairReleased:
        return 24 * HOUR_SECONDS;
      case NotificationTopic.RewardGranted:
      case NotificationTopic.Announcement:
        return 7 * 24 * HOUR_SECONDS;
    }
  },
} as const;
