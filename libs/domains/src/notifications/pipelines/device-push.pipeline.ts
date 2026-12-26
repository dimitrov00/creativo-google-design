import {
  PushChannel,
  type PushChannelInput,
} from '@creativo/domains/notifications/components';
import type { NoticeError } from '@creativo/domains/notifications/errors';
import type { RepositoryError } from '@creativo/domains/contracts/errors';
import { Result, type UserId } from '@creativo/domains/foundation/primitives';
import type { ClockPorts } from '@creativo/domains/contracts/ports';
import type {
  PushBrowserPorts,
  PushDeviceWritePorts,
} from '@creativo/domains/notifications/ports';

/*
 * THIS DEVICE'S NOTICES (`docs/designs/notifications.md` §5) — the browser's
 * side of the push channel: the switch on `/account/notifications` turns it
 * on and off, the page's entry keeps a subscribed device's record current,
 * and signing out forgets it. A subscription is a device's, so a barber with
 * a phone and a counter tablet decides for each.
 */

/** What the device's push needs: the browser's subscription, the device's record, the clock. */
export type DevicePushPorts = PushBrowserPorts &
  PushDeviceWritePorts &
  ClockPorts;

/** Why switching a device on failed: the browser's refusal, or the record's. */
export type DevicePushError = NoticeError | RepositoryError;

/**
 * Store the channel the browser answered under the account — guarded once
 * here (`PushChannel.parse`), so the record holds exactly the keys the
 * rules check.
 */
async function saveChannel(
  ports: DevicePushPorts,
  userId: UserId,
  raw: PushChannelInput,
): Promise<Result<void, DevicePushError>> {
  const channel = PushChannel.parse(raw);
  if (!channel.ok) return channel;
  return ports.savePushDevice(userId, channel.value, ports.nowUtcMs());
}

/**
 * Switch this device on: ask the browser (its permission prompt, on the
 * person's tap), then store what it answered. A subscription whose record
 * cannot be stored is undone, so the switch never shows on for a device
 * the server cannot reach.
 */
export const turnDevicePushOn =
  (ports: DevicePushPorts) =>
  async (userId: UserId): Promise<Result<void, DevicePushError>> => {
    const subscribed = await ports.subscribePush();
    if (!subscribed.ok) return subscribed;
    const saved = await saveChannel(ports, userId, subscribed.value);
    if (!saved.ok) await ports.unsubscribePush();
    return saved;
  };

/**
 * Switch this device off — and what signing out does: forget its record,
 * then unsubscribe the browser. A record that could not be deleted (offline)
 * is harmless: the push service answers the next send `410 Gone`, and the
 * delivery forgets the device then.
 */
export const turnDevicePushOff =
  (ports: DevicePushPorts) =>
  async (userId: UserId): Promise<void> => {
    const current = await ports.readPushChannel();
    if (current !== null) {
      const channel = PushChannel.parse(current);
      if (channel.ok) {
        await ports.forgetPushDevice(userId, channel.value.pushEndpoint);
      }
    }
    await ports.unsubscribePush();
  };

/**
 * On the device page's entry: whether this device is on, and — when it is —
 * its record stored afresh, so a rotated subscription or a changed app
 * language reaches the server. `false` when the browser holds no
 * subscription.
 */
export const refreshDevicePush =
  (ports: DevicePushPorts) =>
  async (userId: UserId): Promise<Result<boolean, DevicePushError>> => {
    const current = await ports.readPushChannel();
    if (current === null) return Result.ok(false);
    const saved = await saveChannel(ports, userId, current);
    return saved.ok ? Result.ok(true) : saved;
  };
