import type { Appointment } from '@creativo/domains/booking/entities';
import { BookingLifecycle } from '@creativo/domains/booking/components';
import { BookingStatus } from '@creativo/domains/booking/primitives';
import {
  AuditResourceId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { AuditAction } from '@creativo/domains/governance/components';
import type { AuditEntry } from '@creativo/domains/governance/entities';
import { Actor, ActorRole } from '@creativo/domains/identity/components';
import {
  NotificationPayload,
  NotificationTopic,
  type VisitNoticeCall,
} from '@creativo/domains/notifications/components';

/** The appointment trigger and a manual inbox check must agree on one id.
 * Do not change any other notice, in particular either barber's notice. */
export const VisitNoticeSystem = {
  identity(
    visit: Appointment | null,
    topic: NotificationTopic,
    fallback: string,
  ): string {
    if (
      !visit?.writeOperationId ||
      (topic !== NotificationTopic.AppointmentChanged &&
        topic !== NotificationTopic.AppointmentCancelled)
    )
      return fallback;
    return JSON.stringify([
      'visit',
      visit.id,
      visit.revision,
      visit.writeOperationId,
    ]);
  },

  /** Recover only a future visit's last, audited change. Its prior and
   * current facts must describe news the original trigger would publish. */
  recover(
    visit: Appointment,
    input: VisitNoticeCall,
    rows: readonly AuditEntry[],
    now: UtcEpochMs,
  ): NotificationPayload | null {
    if (
      !visit.ownerUserId ||
      !visit.writeOperationId ||
      visit.id !== input.appointmentId ||
      visit.revision !== input.revision ||
      visit.attachmentsClosed ||
      UtcEpochMs.compare(visit.utcEpochMs, now) <= 0
    )
      return null;
    const event = rows.find(
      (row) =>
        row.resourceId === AuditResourceId.forAppointment(visit.id) &&
        row.auditOperationId === visit.writeOperationId,
    );
    if (
      !event ||
      (event.actorRole !== ActorRole.Admin &&
        event.actorRole !== ActorRole.Staff) ||
      Actor.apparentUserId(event) === visit.ownerUserId ||
      !UtcEpochMs.is(event.recordedAtUtcMs) ||
      UtcEpochMs.compare(event.recordedAtUtcMs, now) > 0 ||
      UtcEpochMs.compare(UtcEpochMs.plusDays(event.recordedAtUtcMs, 1), now) < 0
    )
      return null;
    if (input.cancelled) {
      return visit.bookingStatus === BookingStatus.Cancelled &&
        event.auditAction === AuditAction.BookingStaffCancelled &&
        (event.transitionFromBookingStatus === BookingStatus.Pending ||
          event.transitionFromBookingStatus === BookingStatus.Confirmed)
        ? NotificationPayload.appointmentCancelled(
            visit.id,
            visit.localDate,
            visit.startMinutes,
          )
        : null;
    }
    if (
      !BookingLifecycle.isLive(visit) ||
      (event.auditAction !== AuditAction.BookingStaffMove &&
        event.auditAction !== AuditAction.BookingStaffRestaff &&
        event.auditAction !== AuditAction.BookingStaffSave) ||
      event.editRevision !== visit.revision
    )
      return null;
    const moved =
      event.editMoveToLocalDate === visit.localDate &&
      event.editMoveToStartMinutes === visit.startMinutes &&
      (event.editMoveFromLocalDate !== visit.localDate ||
        event.editMoveFromStartMinutes !== visit.startMinutes);
    const from = event.editRestaffFromBarberIds;
    const to = event.editRestaffToBarberIds;
    const changed =
      Array.isArray(from) &&
      Array.isArray(to) &&
      (from.some((id) => !to.includes(id)) ||
        to.some((id) => !from.includes(id)));
    return moved || changed
      ? NotificationPayload.appointmentChanged(
          visit.id,
          visit.localDate,
          visit.startMinutes,
        )
      : null;
  },
} as const;
