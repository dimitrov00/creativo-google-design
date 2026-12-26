import { describe, expect, it } from 'vitest';
import { NotificationTopic } from '@creativo/domains/notifications/components';
import { NoticeDeliverySystem, PushUrgency } from './notice-delivery.system';

const HOUR = 3600;
const TOPICS = Object.values(NotificationTopic);

/** A client's own visit: the only notices e-mail carries. */
const CLIENT_VISIT = [
  NotificationTopic.AppointmentReminder,
  NotificationTopic.AppointmentBooked,
  NotificationTopic.AppointmentChanged,
  NotificationTopic.AppointmentCancelled,
];

/** A barber's chair: pushed, never e-mailed. */
const CHAIR = [
  NotificationTopic.ChairBooked,
  NotificationTopic.ChairMoved,
  NotificationTopic.ChairCancelled,
  NotificationTopic.ChairReleased,
];

describe('NoticeDeliverySystem — the channels beyond the inbox (notifications §4)', () => {
  it('e-mails a client about their own visit only', () => {
    expect(TOPICS.filter(NoticeDeliverySystem.emailed)).toEqual(CLIENT_VISIT);
  });

  it('never e-mails a barber, an offer, a reward or an announcement', () => {
    for (const topic of [
      ...CHAIR,
      NotificationTopic.WaitlistMatch,
      NotificationTopic.RewardGranted,
      NotificationTopic.Announcement,
    ]) {
      expect(NoticeDeliverySystem.emailed(topic)).toBe(false);
    }
  });

  it('wakes the device for a visit, a chair and an offer; not for a reward or an announcement', () => {
    for (const topic of [
      ...CLIENT_VISIT,
      ...CHAIR,
      NotificationTopic.WaitlistMatch,
    ]) {
      expect(NoticeDeliverySystem.urgency(topic)).toBe(PushUrgency.High);
    }
    expect(NoticeDeliverySystem.urgency(NotificationTopic.RewardGranted)).toBe(
      PushUrgency.Normal,
    );
    expect(NoticeDeliverySystem.urgency(NotificationTopic.Announcement)).toBe(
      PushUrgency.Normal,
    );
  });

  it('keeps an offer five minutes, news of a visit a day, a reward or an announcement a week', () => {
    expect(
      NoticeDeliverySystem.ttlSeconds(NotificationTopic.WaitlistMatch),
    ).toBe(5 * 60);
    for (const topic of [...CLIENT_VISIT, ...CHAIR]) {
      expect(NoticeDeliverySystem.ttlSeconds(topic)).toBe(24 * HOUR);
    }
    expect(
      NoticeDeliverySystem.ttlSeconds(NotificationTopic.RewardGranted),
    ).toBe(7 * 24 * HOUR);
    expect(
      NoticeDeliverySystem.ttlSeconds(NotificationTopic.Announcement),
    ).toBe(7 * 24 * HOUR);
  });

  it('answers every topic, and no TTL is zero or past the four weeks a push service keeps', () => {
    for (const topic of TOPICS) {
      const ttl = NoticeDeliverySystem.ttlSeconds(topic);
      expect(ttl).toBeGreaterThan(0);
      expect(ttl).toBeLessThanOrEqual(28 * 24 * HOUR);
      expect(Object.values(PushUrgency)).toContain(
        NoticeDeliverySystem.urgency(topic),
      );
    }
  });

  it('is pure: same input → same output', () => {
    for (const topic of TOPICS) {
      expect(NoticeDeliverySystem.emailed(topic)).toBe(
        NoticeDeliverySystem.emailed(topic),
      );
      expect(NoticeDeliverySystem.urgency(topic)).toBe(
        NoticeDeliverySystem.urgency(topic),
      );
      expect(NoticeDeliverySystem.ttlSeconds(topic)).toBe(
        NoticeDeliverySystem.ttlSeconds(topic),
      );
    }
  });
});
