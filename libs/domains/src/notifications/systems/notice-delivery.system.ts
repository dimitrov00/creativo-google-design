import { NotificationTopic } from '@creativo/domains/notifications/components';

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
