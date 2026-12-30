import { LogEvent } from '@creativo/domains/contracts/primitives';
import { Result, type UserId } from '@creativo/domains/foundation/primitives';
import type { RepositoryError } from '@creativo/domains/contracts/errors';
import {
  NoticeEmailOutcome,
  PushOutcome,
} from '@creativo/domains/notifications/components';
import type { InboxNotification } from '@creativo/domains/notifications/entities';
import type { AccountContactPorts } from '@creativo/domains/identity/ports';
import type { LogPorts } from '@creativo/domains/contracts/ports';
import type {
  NoticeEmailPorts,
  PushDeviceListPorts,
  PushDeviceRemovePorts,
  PushSenderPorts,
} from '@creativo/domains/notifications/ports';
import { NoticeDeliverySystem } from '@creativo/domains/notifications/systems';

/** A notice just written to `userId`'s inbox. */
export type DeliverNoticeCommand = {
  readonly userId: UserId;
  readonly notification: InboxNotification;
};

export type DeliverNoticeAnswer = {
  /** Devices the push service accepted the notice for. */
  readonly pushed: number;
  /** Devices the push service had forgotten — deleted. */
  readonly gone: number;
  /** Devices whose send failed otherwise (logged by the sender). */
  readonly failed: number;
  /** How the e-mail ended; `null` when the topic is not e-mailed or the account has no address. */
  readonly noticeEmailOutcome: NoticeEmailOutcome | null;
};

export type DeliverNoticePorts = PushDeviceListPorts &
  PushDeviceRemovePorts &
  PushSenderPorts &
  NoticeEmailPorts &
  AccountContactPorts &
  LogPorts;

/**
 * `deliverNotice` — carry one inbox notice to the reader's devices and, for
 * a client's own visit, to their e-mail (`docs/designs/notifications.md`
 * §4; which topics go by e-mail is `NoticeDeliverySystem.emailed`). Runs on
 * the notice's creation, whoever wrote it — the appointment notices, the
 * reminder sweep, the waitlist matcher.
 *
 * Every device the account subscribed is sent the notice, each on its own;
 * a device the push service has forgotten (`GONE`) is deleted. Best effort,
 * never retried (the trigger deploys `retry: false`): a push that went out
 * must not go out twice, and the inbox keeps the notice whatever happens
 * here. Only a failed read of the devices or the address is answered as an
 * error — logged by the edge, not retried.
 */
export const deliverNotice =
  (ports: DeliverNoticePorts) =>
  async (
    cmd: DeliverNoticeCommand,
  ): Promise<Result<DeliverNoticeAnswer, RepositoryError>> => {
    const devices = await ports.listPushDevices(cmd.userId);
    // A failed device lookup cannot suppress the independent appointment
    // e-mail. Still return the read failure after attempting both channels.
    const subscriptions = devices.ok ? devices.value : [];
    const outcomes = await Promise.all(
      subscriptions.map((device) => ports.sendPush(device, cmd.notification)),
    );
    let pushed = 0;
    let gone = 0;
    let failed = 0;
    for (let i = 0; i < outcomes.length; i++) {
      switch (outcomes[i]) {
        case PushOutcome.Delivered:
          pushed++;
          break;
        case PushOutcome.Gone: {
          gone++;
          const device = subscriptions[i];
          if (device !== undefined) {
            // A failed delete is the next notice's to repeat: the device
            // answers GONE again.
            await ports.removePushDevice(cmd.userId, device.id);
          }
          break;
        }
        case PushOutcome.Failed:
          failed++;
          break;
        case PushOutcome.Expired:
        case PushOutcome.Off:
        case undefined:
          break;
      }
    }

    let noticeEmailOutcome: NoticeEmailOutcome | null = null;
    if (NoticeDeliverySystem.emailed(cmd.notification.notificationTopic)) {
      const contacts = await ports.loadAccountContacts([cmd.userId]);
      if (!contacts.ok) return contacts;
      const email = contacts.value.get(cmd.userId)?.email ?? null;
      if (email !== null) {
        noticeEmailOutcome = await ports.sendNoticeEmail(
          email,
          cmd.notification,
        );
      }
    }

    ports.log('info', LogEvent.NoticeDelivered, {
      topic: cmd.notification.notificationTopic,
      pushed,
      gone,
      failed,
      emailed: noticeEmailOutcome === NoticeEmailOutcome.Sent,
    });
    if (!devices.ok) return devices;
    return Result.ok({ pushed, gone, failed, noticeEmailOutcome });
  };
