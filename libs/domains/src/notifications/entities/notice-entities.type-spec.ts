/**
 * Compile-only proofs over the notices group's archetypes (Laws 2 and 6,
 * `docs/designs/notifications.md` §3 and §5): each entity is a flat
 * struct, or the intersection of FLAT slices that share no field name; the
 * intersection is never `never`; and the ids are brands a raw string or a
 * neighbouring id cannot stand in for. A push device names no owner field
 * (its path does, D29), and the reminder sweep's mark is an instant.
 * `tsc` failing — on a `false` constant or an unused `@ts-expect-error` —
 * IS the test; nothing here runs.
 */
import type { PushChannel } from '@creativo/domains/notifications/components';
import type {
  NotificationId,
  PushDeviceId,
  ReminderSweepId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import type {
  AllTrue,
  Disjoint,
  NoNested,
} from '@creativo/domains/contracts/testing';
import type { PushDevice } from './push-device.entity';
import type { ReminderSweep } from './reminder-sweep.entity';

type IsNever<T> = [T] extends [never] ? true : false;

/** The fields `PushDevice` adds beside its `PushChannel` slice. */
type PushDeviceMeta = {
  readonly id: PushDeviceId;
  readonly subscribedAtUtcMs: UtcEpochMs;
};

/* ── PushDevice = Meta & PushChannel ────────────────────────────────────── */

export const pushDeviceNotNever: IsNever<PushDevice> = false;
export const pushDeviceFlat: AllTrue<NoNested<PushDevice>> = true;
export const pushDeviceDisjoint: Disjoint<PushDeviceMeta, PushChannel> = true;

declare const device: PushDevice;
void device.pushEndpoint;
// @ts-expect-error — the path names the owner; the document holds no userId
void device.userId;

/* ── ReminderSweep: one flat struct ─────────────────────────────────────── */

export const reminderSweepNotNever: IsNever<ReminderSweep> = false;
export const reminderSweepFlat: AllTrue<NoNested<ReminderSweep>> = true;

declare const sweep: ReminderSweep;
// @ts-expect-error — the mark is an instant, never a raw number
export const rawMark: ReminderSweep['remindedThroughUtcMs'] = 0;
void sweep;

/* ── The ids are brands ─────────────────────────────────────────────────── */

declare const notificationId: NotificationId;
declare const deviceId: PushDeviceId;
// @ts-expect-error — a raw string is not a PushDeviceId
export const rawDevice: PushDeviceId = 'device';
// @ts-expect-error — a raw string is not a ReminderSweepId
export const rawSweep: ReminderSweepId = 'appointmentReminders';
// @ts-expect-error — a NotificationId is not a PushDeviceId
export const notificationAsDevice: PushDeviceId = notificationId;
// @ts-expect-error — a PushDeviceId is not a ReminderSweepId
export const deviceAsSweep: ReminderSweepId = deviceId;
