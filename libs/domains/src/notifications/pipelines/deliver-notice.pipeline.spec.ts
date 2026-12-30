import { RepositoryError } from '@creativo/domains/contracts/errors';
import { describe, expect, it } from 'vitest';
import { Email } from '@creativo/domains/foundation/components';
import {
  NoticeEmailOutcome,
  NotificationPayload,
  PushOutcome,
} from '@creativo/domains/notifications/components';
import { Placement } from '@creativo/domains/booking/components';
import type { AccountContact } from '@creativo/domains/identity/entities';
import type {
  InboxNotification,
  PushDevice,
} from '@creativo/domains/notifications/entities';
import {
  Locale,
  NotificationId,
  PushDeviceId,
  Result,
  type UserId,
} from '@creativo/domains/foundation/primitives';
import {
  FIXTURE_IDS,
  FIXTURE_NOW_UTC_MS,
  FIXTURE_TODAY,
  minute,
  recordingTelemetry,
} from '@creativo/domains/contracts/testing';
import {
  memoryPushDevicePorts,
  recordingNoticeEmail,
  recordingPushSender,
} from '@creativo/domains/notifications/testing';
import { deliverNotice } from './deliver-notice.pipeline';

const CLIENT = FIXTURE_IDS.client;

const device = (n: number): PushDevice => ({
  id: PushDeviceId.of(`device-${n}`),
  subscribedAtUtcMs: FIXTURE_NOW_UTC_MS,
  pushEndpoint: `https://push.example.test/${n}`,
  pushP256dh: 'p',
  pushAuth: 'a',
  pushLocale: Locale.Bg,
});

const notice = (payload: NotificationPayload): InboxNotification => ({
  id: NotificationId.of('n-1'),
  sentAtUtcMs: FIXTURE_NOW_UTC_MS,
  readAtUtcMs: null,
  ...payload,
});

const reminder = notice(
  NotificationPayload.appointmentReminder(
    FIXTURE_IDS.appointment,
    FIXTURE_TODAY,
    minute(600),
  ),
);

function rig(
  devices: PushDevice[],
  outcomeOf?: (device: PushDevice) => PushOutcome,
  email: string | null = 'client@example.test',
  lookupFails = false,
) {
  const store = new Map<UserId, PushDevice[]>([[CLIENT, devices]]);
  const push = recordingPushSender(outcomeOf);
  const mail = recordingNoticeEmail();
  const contact: AccountContact = {
    phone: null,
    firstName: 'Георги',
    lastName: 'Петров',
    email: email === null ? null : Email.parse(email),
  };
  const run = deliverNotice({
    ...memoryPushDevicePorts(store),
    ...(lookupFails
      ? {
          listPushDevices: async () =>
            Result.err(RepositoryError.unavailable()),
        }
      : {}),
    ...push,
    ...mail,
    loadAccountContacts: async () => Result.ok(new Map([[CLIENT, contact]])),
    log: recordingTelemetry().log,
  });
  return { store, push, mail, run };
}

describe('deliverNotice', () => {
  it("pushes to every device and e-mails a client's own visit", async () => {
    const { push, mail, run } = rig([device(1), device(2)]);
    expect(await run({ userId: CLIENT, notification: reminder })).toEqual(
      Result.ok({
        pushed: 2,
        gone: 0,
        failed: 0,
        noticeEmailOutcome: NoticeEmailOutcome.Sent,
      }),
    );
    expect(push.sent.map((sent) => sent.device.id)).toEqual([
      device(1).id,
      device(2).id,
    ]);
    expect(mail.sent.map((sent) => sent.to)).toEqual(['client@example.test']);
  });

  it('attempts appointment mail even when device lookup fails and preserves the failure', async () => {
    const { mail, push, run } = rig([], undefined, undefined, true);
    expect(await run({ userId: CLIENT, notification: reminder })).toEqual(
      Result.err(RepositoryError.unavailable()),
    );
    expect(push.sent).toHaveLength(0);
    expect(mail.sent).toHaveLength(1);
  });

  it('does not lose mail or delete subscriptions on a temporary provider error', async () => {
    const { mail, store, run } = rig([device(1)], () => PushOutcome.Failed);
    const answer = await run({ userId: CLIENT, notification: reminder });
    expect(answer.ok && answer.value.failed).toBe(1);
    expect(store.get(CLIENT)).toHaveLength(1);
    expect(mail.sent).toHaveLength(1);
  });

  it('deletes a device the push service forgot', async () => {
    const { store, run } = rig([device(1), device(2)], (d) =>
      d.id === device(1).id ? PushOutcome.Gone : PushOutcome.Delivered,
    );
    const answer = await run({ userId: CLIENT, notification: reminder });
    expect(answer.ok && answer.value.gone).toBe(1);
    expect(store.get(CLIENT)?.map((d) => d.id)).toEqual([device(2).id]);
  });

  it('never e-mails a chair notice', async () => {
    const { mail, run } = rig([device(1)]);
    await run({
      userId: CLIENT,
      notification: notice(
        NotificationPayload.chairBooked(
          FIXTURE_IDS.appointment,
          FIXTURE_IDS.barber,
          FIXTURE_TODAY,
          minute(600),
          Placement.Self,
        ),
      ),
    });
    expect(mail.sent).toEqual([]);
  });

  it('sends no e-mail to an account without an address', async () => {
    const { mail, run } = rig([], undefined, null);
    const answer = await run({ userId: CLIENT, notification: reminder });
    expect(answer.ok && answer.value.noticeEmailOutcome).toBeNull();
    expect(mail.sent).toEqual([]);
  });
});
