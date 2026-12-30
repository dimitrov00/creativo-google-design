import {
  Locale,
  NotificationId,
  UtcEpochMs,
  WaitlistRequestId,
} from '@creativo/domains/foundation/primitives';
import { describe, expect, it } from 'vitest';
import { FIXTURE_TODAY, minute } from '@creativo/domains/contracts/testing';
import {
  NotificationPayload,
  NotificationTopic,
} from '@creativo/domains/notifications/components';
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
  it('pins the worker action to the inbox request and day, with no other notice fields', () => {
    const offer = Object.freeze({
      id: NotificationId.of('notice-1'),
      sentAtUtcMs: UtcEpochMs.EPOCH,
      readAtUtcMs: null,
      ...NotificationPayload.waitlistMatch(
        WaitlistRequestId.of('offer & 1'),
        FIXTURE_TODAY,
        minute(700),
      ),
    });
    const words = Object.freeze({ title: 'Creativo', body: '11:40' });
    const send = () =>
      NoticeDeliverySystem.pushPayload(offer, Locale.En, words);
    expect(send()).toEqual(send());
    expect(send().notification).toEqual({
      ...words,
      tag: offer.id,
      lang: Locale.En,
      icon: '/icons/icon-192x192.png',
      data: {
        onActionClick: {
          default: {
            operation: 'navigateLastFocusedOrOpen',
            url: '/book?waitlist=offer%20%26%201&day=' + FIXTURE_TODAY,
          },
        },
      },
    });
  });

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

  it('limits every offer to the remainder of its original hold', () => {
    const sent = UtcEpochMs.plusHours(UtcEpochMs.EPOCH, 1);
    const remaining = (age: number) =>
      NoticeDeliverySystem.remainingPushSeconds(
        NotificationTopic.WaitlistMatch,
        sent,
        UtcEpochMs.plusMs(sent, age),
      );
    expect(remaining(-1)).toBe(300);
    expect(remaining(0)).toBe(300);
    expect(remaining(90_001)).toBe(209);
    expect(remaining(299_000)).toBe(1);
    expect(remaining(299_001)).toBe(0);
    expect(remaining(300_000)).toBe(0);
    expect(remaining(600_000)).toBe(0);
    expect(remaining(90_001)).toBe(209);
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
