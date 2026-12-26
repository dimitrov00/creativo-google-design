import { BookingStatus } from '@creativo/domains/booking/primitives';
import {
  type BarberId,
  UtcEpochMs,
  type UserId,
} from '@creativo/domains/foundation/primitives';
import { Actor } from '@creativo/domains/identity/components';
import { BookingLifecycle } from '@creativo/domains/booking/components';
import { NotificationPayload } from '@creativo/domains/notifications/components';
import type { TimeCoordinate } from '@creativo/domains/foundation/components';
import type { Appointment } from '@creativo/domains/booking/entities';

/** The account a barber record is linked to — the person who hears about that chair. */
export type ChairAccount = {
  readonly barberId: BarberId;
  readonly linkedUserId: UserId;
};

/** One notice to write: who reads it and what it says (facts only). */
export type NoticePlan = {
  readonly recipientUserId: UserId;
  readonly payload: NotificationPayload;
};

/** What one appointment write is, as far as anybody needs telling. */
export type AppointmentNoticeInput = {
  /** The document before the write; `null` when it was created. */
  readonly before: Appointment | null;
  /** The document after the write; `null` when it was deleted. */
  readonly after: Appointment | null;
  /**
   * Who made the write — the operation's audit row's actor; `null` when the
   * server cannot tell (no operation id, no row). An unknown actor still
   * lets the barbers be told, never the client (who may have acted).
   */
  readonly actor: Actor | null;
  /** The accounts of the barbers {@link AppointmentNoticeSystem.chairsTouched} named. */
  readonly chairAccounts: readonly ChairAccount[];
  readonly nowUtcMs: UtcEpochMs;
};

/** `PENDING` or `CONFIRMED` (`BookingLifecycle.isLive`): a visit that holds, or asks for, a chair. */
function isLive(appointment: Appointment | null): appointment is Appointment {
  return appointment !== null && BookingLifecycle.isLive(appointment);
}

/** The visit starts after `now` — a notice about the past is bookkeeping, not news. */
function ahead(at: TimeCoordinate, nowUtcMs: UtcEpochMs): boolean {
  return UtcEpochMs.compare(at.utcEpochMs, nowUtcMs) > 0;
}

function moved(before: TimeCoordinate, after: TimeCoordinate): boolean {
  return (
    before.localDate !== after.localDate ||
    before.startMinutes !== after.startMinutes
  );
}

/** The barbers of `of` that `other` does not hold, in `of`'s order. */
function without(
  of: readonly BarberId[],
  other: readonly BarberId[],
): BarberId[] {
  const out: BarberId[] = [];
  for (let i = 0; i < of.length; i++) {
    const barberId = of[i] as BarberId;
    if (!other.includes(barberId) && !out.includes(barberId)) {
      out.push(barberId);
    }
  }
  return out;
}

/** What one write did to a live visit — the tags of {@link Change}'s `noticeChange`. */
const NoticeChange = {
  Booked: 'BOOKED',
  Cancelled: 'CANCELLED',
  Changed: 'CHANGED',
} as const;

/** What one write changed, as the decision reads it. */
type Change =
  | {
      readonly noticeChange: typeof NoticeChange.Booked;
      readonly after: Appointment;
    }
  | {
      readonly noticeChange: typeof NoticeChange.Cancelled;
      readonly before: Appointment;
    }
  | {
      readonly noticeChange: typeof NoticeChange.Changed;
      readonly before: Appointment;
      readonly after: Appointment;
    };

function changeOf(
  before: Appointment | null,
  after: Appointment | null,
): Change | null {
  if (before === null) {
    return isLive(after) ? { noticeChange: NoticeChange.Booked, after } : null;
  }
  if (!isLive(before) || after === null) return null;
  if (after.bookingStatus === BookingStatus.Cancelled) {
    return { noticeChange: NoticeChange.Cancelled, before };
  }
  // A live visit that stays live is news only when it moved or its chairs
  // changed — an arrival, a tip or a note names no chair and reads nothing.
  return isLive(after) &&
    (moved(before, after) ||
      without(before.barberIds, after.barberIds).length > 0 ||
      without(after.barberIds, before.barberIds).length > 0)
    ? { noticeChange: NoticeChange.Changed, before, after }
    : null;
}

/**
 * Who is told about one appointment write, and what
 * (`docs/designs/notifications.md` §2). The person who acted already knows;
 * everyone else the visit concerns hears once:
 *
 * - a live visit (`PENDING`/`CONFIRMED`) appearing: every barber on it
 *   `CHAIR_BOOKED`, the client `APPOINTMENT_BOOKED`;
 * - a live visit moving (day or start): every barber who stays on it
 *   `CHAIR_MOVED`; a barber added `CHAIR_BOOKED`, a barber taken off
 *   `CHAIR_RELEASED`; the client `APPOINTMENT_CHANGED` for any of these;
 * - a live visit cancelled: every barber on it `CHAIR_CANCELLED`, the client
 *   `APPOINTMENT_CANCELLED`;
 * - anything else (arrival, completion, no-show and its correction, tips,
 *   notes, a deletion): nobody.
 *
 * Then: the actor is never told (`Actor.apparentUserId` — an
 * impersonator's target); a notice about a visit's new place needs that
 * start ahead of now, one about a place it left (a cancellation, a release)
 * the old start; only accounts are told — a barber with no linked account,
 * a walk-in with no client account, have nobody to tell. An unknown actor
 * tells the barbers but not the client.
 */
export const AppointmentNoticeSystem = {
  /**
   * The barbers whose accounts the decision needs — every barber on either
   * side of a write that is news, none for one that is not (so the pipeline
   * reads no link and no audit row for an arrival or a tip).
   */
  chairsTouched(
    before: Appointment | null,
    after: Appointment | null,
  ): readonly BarberId[] {
    const found = changeOf(before, after);
    if (found === null) return [];
    switch (found.noticeChange) {
      case NoticeChange.Booked:
        return without(found.after.barberIds, []);
      case NoticeChange.Cancelled:
        return without(found.before.barberIds, []);
      case NoticeChange.Changed: {
        const all = without(found.before.barberIds, []);
        for (const barberId of found.after.barberIds) {
          if (!all.includes(barberId)) all.push(barberId);
        }
        return all;
      }
    }
  },

  /** The notices one write sends — in chair order, the client's last. */
  notices(input: AppointmentNoticeInput): readonly NoticePlan[] {
    const found = changeOf(input.before, input.after);
    if (found === null) return [];
    const actorUserId =
      input.actor === null ? null : Actor.apparentUserId(input.actor);
    const plans: NoticePlan[] = [];
    const tell = (
      recipientUserId: UserId | null,
      payload: NotificationPayload,
    ): void => {
      if (recipientUserId === null || recipientUserId === actorUserId) return;
      for (const plan of plans) {
        if (
          plan.recipientUserId === recipientUserId &&
          plan.payload.notificationTopic === payload.notificationTopic
        ) {
          return;
        }
      }
      plans.push({ recipientUserId, payload });
    };
    const accountOf = (barberId: BarberId): UserId | null => {
      for (const account of input.chairAccounts) {
        if (account.barberId === barberId) return account.linkedUserId;
      }
      return null;
    };
    // The client hears only from the shop's side, and only when the server
    // knows the client did not act.
    const clientOf = (visit: Appointment): UserId | null =>
      input.actor === null ? null : visit.ownerUserId;

    switch (found.noticeChange) {
      case NoticeChange.Booked: {
        const { after } = found;
        if (!ahead(after, input.nowUtcMs)) return [];
        for (const barberId of without(after.barberIds, [])) {
          tell(
            accountOf(barberId),
            NotificationPayload.chairBooked(
              after.id,
              barberId,
              after.localDate,
              after.startMinutes,
              after.placement,
            ),
          );
        }
        tell(
          clientOf(after),
          NotificationPayload.appointmentBooked(
            after.id,
            after.localDate,
            after.startMinutes,
          ),
        );
        return plans;
      }
      case NoticeChange.Cancelled: {
        const { before } = found;
        if (!ahead(before, input.nowUtcMs)) return [];
        for (const barberId of without(before.barberIds, [])) {
          tell(
            accountOf(barberId),
            NotificationPayload.chairCancelled(
              before.id,
              barberId,
              before.localDate,
              before.startMinutes,
            ),
          );
        }
        tell(
          clientOf(before),
          NotificationPayload.appointmentCancelled(
            before.id,
            before.localDate,
            before.startMinutes,
          ),
        );
        return plans;
      }
      case NoticeChange.Changed: {
        const { before, after } = found;
        const wasMoved = moved(before, after);
        const added = without(after.barberIds, before.barberIds);
        const removed = without(before.barberIds, after.barberIds);
        const newPlaceAhead = ahead(after, input.nowUtcMs);
        if (newPlaceAhead) {
          if (wasMoved) {
            for (const barberId of without(after.barberIds, added)) {
              tell(
                accountOf(barberId),
                NotificationPayload.chairMoved(
                  after.id,
                  barberId,
                  after.localDate,
                  after.startMinutes,
                  before.localDate,
                  before.startMinutes,
                ),
              );
            }
          }
          for (const barberId of added) {
            tell(
              accountOf(barberId),
              NotificationPayload.chairBooked(
                after.id,
                barberId,
                after.localDate,
                after.startMinutes,
                after.placement,
              ),
            );
          }
        }
        if (ahead(before, input.nowUtcMs)) {
          for (const barberId of removed) {
            tell(
              accountOf(barberId),
              NotificationPayload.chairReleased(
                before.id,
                barberId,
                before.localDate,
                before.startMinutes,
              ),
            );
          }
        }
        if (
          newPlaceAhead &&
          (wasMoved || added.length > 0 || removed.length > 0)
        ) {
          tell(
            clientOf(after),
            NotificationPayload.appointmentChanged(
              after.id,
              after.localDate,
              after.startMinutes,
            ),
          );
        }
        return plans;
      }
    }
  },
} as const;
