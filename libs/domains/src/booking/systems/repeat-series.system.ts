import {
  BookingCall,
  BookingContact,
  CancellationReason,
  EditCommand,
  Placement,
  SeatSubject,
  SubjectRelationship,
} from '@creativo/domains/booking/components';
import type { Appointment } from '@creativo/domains/booking/entities';
import { BookingStatus } from '@creativo/domains/booking/primitives';
import {
  type AppointmentId,
  CartLineId,
  type ClientOperationId,
  LocalDate,
  MinuteOfDay,
  type UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { RepeatVisitSystem } from './repeat-visit.system';
import type { StaffBookingRequest } from './staff-edit-plan.system';

export type RepeatTarget = {
  readonly repeatSeriesId: AppointmentId;
  readonly appointmentId: AppointmentId;
};

export const RepeatSeriesSystem = {
  /** Ignore missing/refused reservations. A moved occurrence retains its
   * original position in the series, but its actual day drives the move. */
  members(
    anchor: Appointment,
    found: readonly (Appointment | null)[],
  ): readonly Appointment[] {
    if (
      anchor.id !== anchor.repeatSeriesId ||
      !anchor.repeatSlots ||
      !RepeatVisitSystem.validCount(anchor.repeatSlots.length)
    )
      return [];
    const members: Appointment[] = [];
    for (const slot of anchor.repeatSlots) {
      const row = found.find((item) => item?.id === slot.appointmentId);
      if (
        row &&
        row.repeatSeriesId === anchor.id &&
        row.locationId === anchor.locationId &&
        row.ownerUserId === anchor.ownerUserId
      )
        members.push(row);
    }
    return members;
  },

  upcoming(
    members: readonly Appointment[],
    target: RepeatTarget,
    now: UtcEpochMs,
  ) {
    const from = members.findIndex((row) => row.id === target.appointmentId);
    if (from < 0) return [];
    return members
      .slice(from)
      .filter((row) =>
        RepeatVisitSystem.editable(row, target.repeatSeriesId, now),
      );
  },

  move(
    visit: Appointment,
    days: number,
    time: string,
    operationId: ClientOperationId,
  ): BookingCall.StaffEdit | null {
    const minute = MinuteOfDay.parseClock(time);
    if (
      !minute.ok ||
      !Number.isInteger(days) ||
      Math.abs(days) > 6 ||
      !visit.repeatSeriesId ||
      (days === 0 && minute.value === visit.startMinutes)
    )
      return null;
    const localDate = LocalDate.addDays(visit.localDate, days);
    if (!LocalDate.is(localDate)) return null;
    return {
      appointmentId: visit.id,
      repeatSeriesId: visit.repeatSeriesId,
      operationId,
      expectedVersion: visit.revision,
      acknowledgedOverlap: false,
      commands: [
        {
          editCommand: EditCommand.Move,
          localDate,
          startMinutes: minute.value,
          seatIds: null,
        },
      ],
    };
  },

  cancel(
    visit: Appointment,
    reason: CancellationReason,
    operationId: ClientOperationId,
  ): BookingCall.Transition | null {
    if (!visit.repeatSeriesId) return null;
    return {
      appointmentId: visit.id,
      repeatSeriesId: visit.repeatSeriesId,
      expectedVersion: visit.revision,
      toBookingStatus: BookingStatus.Cancelled,
      cancellationReason: reason,
      seatId: null,
      operationId,
    };
  },

  /** Continue with a fresh bounded review. Advance by whole shop weeks,
   * never by elapsed hours. Do not copy a private note, charge or discount. */
  continuation(
    members: readonly Appointment[],
    today: LocalDate,
  ): StaffBookingRequest | null {
    const anchor = members[0];
    const weeks = anchor?.repeatEveryWeeks;
    if (
      !anchor ||
      !weeks ||
      !RepeatVisitSystem.intervals.some((w) => weeks === w)
    )
      return null;
    const source = [...members]
      .reverse()
      .find(
        (row) =>
          !row.attachmentsClosed &&
          row.bookingStatus !== BookingStatus.Cancelled &&
          row.repeatSeriesId === anchor.id,
      );
    if (!source || !source.seats.length) return null;
    const step = weeks * 7;
    const advance = Math.max(
      1,
      Math.floor(LocalDate.daysBetween(source.localDate, today) / step) + 1,
    );
    const localDate = LocalDate.addDays(source.localDate, advance * step);
    if (!LocalDate.is(localDate)) return null;
    const seats: BookingCall.Seat[] = [];
    for (const seat of source.seats) {
      let subject: BookingCall.Subject;
      if (seat.seatSubject === SeatSubject.Account) {
        if (
          seat.subjectRelationship === SubjectRelationship.Self &&
          seat.subjectUserId === source.ownerUserId
        )
          subject = BookingCall.selfSubject();
        else if (seat.subjectRelationship === SubjectRelationship.Companion)
          subject = BookingCall.companionSubject(seat.subjectUserId);
        else return null;
      } else {
        const walkIn = seat.seatSubject === SeatSubject.WalkIn;
        // Never attach the booker's contact to a different guest.
        if (
          walkIn &&
          (source.ownerUserId !== null ||
            source.subjectCustomerIds.length !== 1 ||
            !BookingContact.isPresent(source))
        )
          return null;
        subject = BookingCall.staffGuestSubject(
          seat.guestLabel,
          walkIn
            ? BookingCall.guestContact(source.contactPhone, source.contactEmail)
            : null,
        );
      }
      seats.push(
        BookingCall.seat(
          CartLineId.of(seat.seatId),
          seat.serviceId,
          seat.variantId,
          seat.barberId,
          null,
          seat.startMinutes,
          subject,
        ),
      );
    }
    return {
      locationId: source.locationId,
      localDate,
      seats,
      placement: Placement.Staff,
      onBehalfOfUserId: source.ownerUserId,
      ...BookingCall.single,
      bookedFromAppointmentId: source.id,
      waitlistRequestId: null,
      offerExpiresAtUtcMs: null,
      contact: BookingContact.isPresent(source)
        ? { ...BookingContact.inputOf(source), note: null }
        : null,
    };
  },
} as const;
