import { Email } from '@creativo/domains/foundation/components';
import {
  NoticeEmailOutcome,
  NotificationPayload,
} from '@creativo/domains/notifications/components';
import type { InboxNotification } from '@creativo/domains/notifications/entities';
import { LogEvent } from '@creativo/domains/contracts/primitives';
import { NotificationId } from '@creativo/domains/foundation/primitives';
import type { Log } from '@creativo/domains/contracts/ports';
import {
  FIXTURE_IDS,
  FIXTURE_NOW_UTC_MS,
  FIXTURE_TODAY,
  minute,
} from '@creativo/domains/contracts/testing';
import { postmarkNoticeSender } from './postmark-notice-sender.adapter';

/*
 * The appointment-notice sender over a recorded `fetch`: its own identity,
 * the message it posts, and how each answer ends.
 */

const TO = Email.parse('client@example.test') as Email;

const reminder: InboxNotification = {
  id: NotificationId.of('n-1'),
  sentAtUtcMs: FIXTURE_NOW_UTC_MS,
  readAtUtcMs: null,
  ...NotificationPayload.appointmentReminder(
    FIXTURE_IDS.appointment,
    FIXTURE_TODAY,
    minute(600),
  ),
};

function rig(
  answer: () => Promise<Response>,
  settings: { token?: string; from?: string; origin?: string } = {},
) {
  const sent: { url: string; body: Record<string, unknown> }[] = [];
  const lines: { msg: string; fields: unknown }[] = [];
  const log: Log = (_level, msg, fields) => {
    lines.push({ msg, fields });
  };
  const ports = postmarkNoticeSender({
    serverToken: () => settings.token ?? 'notice-token',
    fromAddress: () => settings.from ?? 'Creativo <visits@notices.example>',
    appOrigin: () => settings.origin ?? 'https://creativo.example/',
    post: async (url, init) => {
      sent.push({
        url: String(url),
        body: JSON.parse(String(init?.body)) as Record<string, unknown>,
      });
      return answer();
    },
    log,
  });
  return { ports, sent, lines };
}

const json = (status: number, body: unknown) => async () =>
  new Response(JSON.stringify(body), { status });

describe('postmarkNoticeSender', () => {
  it('sends one untracked message from the notice identity, linking into the app', async () => {
    const { ports, sent } = rig(json(200, { ErrorCode: 0, MessageID: 'm-1' }));
    expect(await ports.sendNoticeEmail(TO, reminder)).toBe(
      NoticeEmailOutcome.Sent,
    );
    expect(sent).toHaveLength(1);
    expect(sent[0]?.url).toBe('https://api.postmarkapp.com/email');
    expect(sent[0]?.body).toMatchObject({
      From: 'Creativo <visits@notices.example>',
      To: 'client@example.test',
      Subject: 'Напомняне за часа ти · пн, 28 септември · 10:00',
      Tag: 'appointment-notice',
      MessageStream: 'outbound',
      TrackOpens: false,
      TrackLinks: 'None',
    });
    expect(sent[0]?.body['TextBody']).toContain(
      `https://creativo.example/account/appointments?visit=${FIXTURE_IDS.appointment}`,
    );
  });

  it('answers FAILED with one line — the status and Postmark’s code, never the address', async () => {
    const { ports, lines } = rig(json(422, { ErrorCode: 406 }));
    expect(await ports.sendNoticeEmail(TO, reminder)).toBe(
      NoticeEmailOutcome.Failed,
    );
    expect(lines).toEqual([
      {
        msg: LogEvent.NoticeEmailRefused,
        fields: {
          httpStatus: 422,
          providerErrorCode: 406,
          notificationTopic: reminder.notificationTopic,
        },
      },
    ]);
    expect(JSON.stringify(lines)).not.toContain('client@example.test');
  });

  it('answers FAILED when Postmark cannot be reached', async () => {
    const { ports } = rig(async () => {
      throw new TypeError('fetch failed');
    });
    expect(await ports.sendNoticeEmail(TO, reminder)).toBe(
      NoticeEmailOutcome.Failed,
    );
  });

  it.each([
    { token: 'off' },
    { from: '' },
    { origin: 'OFF' },
    { origin: 'http://creativo.example' },
    { origin: 'https://creativo.example/reset' },
    { origin: 'https://creativo.example?continue=' },
    { origin: 'https://account@creativo.example' },
    { origin: 'https://creativo.example:99999' },
  ])(
    'is OFF, sending nothing, when a setting is unset or invalid (%o)',
    async (settings) => {
      const { ports, sent } = rig(json(200, { ErrorCode: 0 }), settings);
      expect(await ports.sendNoticeEmail(TO, reminder)).toBe(
        NoticeEmailOutcome.Off,
      );
      expect(sent).toEqual([]);
    },
  );
});
