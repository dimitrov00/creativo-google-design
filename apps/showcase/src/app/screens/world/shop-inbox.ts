import { BookingLifecycle } from '@creativo/domains/booking/components';
import {
  NotificationPayload,
  NotificationTopic,
} from '@creativo/domains/notifications/components';
import {
  Collections,
  Subcollections,
} from '@creativo/domains/contracts/entities';
import type { InboxNotification } from '@creativo/domains/notifications/entities';
import { BookingStatus } from '@creativo/domains/booking/primitives';
import {
  NotificationId,
  type UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { ReminderSystem } from '@creativo/domains/notifications/systems';
import { type MemoryStore, bodyOf } from '@creativo/domains/contracts/testing';
import { PEOPLE } from './people';
import type { Shop } from './shop';
import type { InboxReceipt } from './shop-journal';
import { rowsOf } from './shop-store';
import { SHOWCASE_CLOCK } from './showcase-clock';

export const inboxPath = (uid: UserId) =>
  `${Collections.Users}/${uid}/${Subcollections.Notifications}`;

/** Seed once, before replay. A new booking never acquires an invented
 * change or reminder just because a phone was opened after the booking. */
export function seedInboxes(store: MemoryStore, base: Shop): void {
  const now = SHOWCASE_CLOCK.nowUtcMs;
  const client = PEOPLE.client.user;
  const barber = PEOPLE.barber.user;
  const add = (uid: UserId, message: InboxNotification) =>
    store.set(`${inboxPath(uid)}/${message.id}`, bodyOf(message));

  if (client !== null) {
    add(client.id, {
      id: NotificationId.of('showcase-announcement'),
      sentAtUtcMs: UtcEpochMs.plusHours(now, -72),
      readAtUtcMs: UtcEpochMs.plusHours(now, -70),
      ...NotificationPayload.announcement(
        {
          bg: 'Работим и в неделя през декември',
          en: 'We are open on Sundays in December',
        },
        null,
      ),
    });
    const lead = ReminderSystem.leadMs(base.policy);
    const window = {
      afterUtcMs: now,
      throughUtcMs: UtcEpochMs.plusMs(now, lead),
    };
    const due = base.visits
      .filter(
        (v) =>
          v.ownerUserId === client.id &&
          UtcEpochMs.compare(v.utcEpochMs, window.afterUtcMs) > 0 &&
          UtcEpochMs.compare(v.utcEpochMs, window.throughUtcMs) <= 0,
      )
      .sort((a, b) => UtcEpochMs.compare(a.utcEpochMs, b.utcEpochMs));
    for (const { appointment, payload } of ReminderSystem.run(window, due)
      .reminders) {
      const sentAtUtcMs = UtcEpochMs.plusMs(appointment.utcEpochMs, -lead);
      if (
        appointment.bookedAtUtcMs !== null &&
        UtcEpochMs.compare(appointment.bookedAtUtcMs, sentAtUtcMs) > 0
      )
        continue;
      add(client.id, {
        id: NotificationId.of(`showcase-reminder-${appointment.id}`),
        sentAtUtcMs,
        readAtUtcMs: null,
        ...payload,
      });
    }
  }

  const chair = barber?.linkedBarberId;
  if (barber === null || !chair) return;
  const next = base.visits
    .filter(
      (v) =>
        v.barberIds.includes(chair) &&
        BookingLifecycle.isLive(v) &&
        UtcEpochMs.compare(v.utcEpochMs, now) > 0,
    )
    .sort((a, b) => UtcEpochMs.compare(a.utcEpochMs, b.utcEpochMs))[0];
  if (next) {
    add(barber.id, {
      id: NotificationId.of('showcase-chair-booked'),
      sentAtUtcMs: next.bookedAtUtcMs ?? UtcEpochMs.plusHours(now, -1),
      readAtUtcMs: null,
      ...NotificationPayload.chairBooked(
        next.id,
        chair,
        next.localDate,
        next.startMinutes,
        next.placement,
      ),
    });
  }
}

/** History stays. Suppress only a reminder whose promised time no longer holds. */
export function inboxOf(store: MemoryStore, uid: UserId): InboxNotification[] {
  return rowsOf<InboxNotification>(store, inboxPath(uid)).filter((message) => {
    if (message.notificationTopic !== NotificationTopic.AppointmentReminder)
      return true;
    const current = store.get(
      `${Collections.Appointments}/${message.appointmentId}`,
    );
    return (
      current?.['bookingStatus'] === BookingStatus.Confirmed &&
      current['localDate'] === message.localDate &&
      current['startMinutes'] === message.startMinutes
    );
  });
}

/** Apply a batch once, just as a receipt saved by another phone replays. */
export function applyReceipt(
  store: MemoryStore,
  receipt: InboxReceipt,
): boolean {
  const rows = inboxOf(store, receipt.userId).filter((row) =>
    receipt.notificationIds.includes(row.id),
  );
  if (
    rows.length === 0 ||
    rows.length !== receipt.notificationIds.length ||
    rows.some(
      (row) =>
        row.readAtUtcMs !== null ||
        UtcEpochMs.compare(row.sentAtUtcMs, receipt.readAtUtcMs) > 0,
    )
  )
    return false;
  for (const row of rows) {
    store.set(
      `${inboxPath(receipt.userId)}/${row.id}`,
      bodyOf({ ...row, readAtUtcMs: receipt.readAtUtcMs }),
    );
  }
  return true;
}
