import type { Appointment } from '@creativo/domains/booking/entities';
import type { BookingCall } from '@creativo/domains/booking/components';
import { Placement } from '@creativo/domains/booking/components';
import {
  AppointmentId,
  UtcEpochMs,
  type ClientOperationId,
  LocalDate,
} from '@creativo/domains/foundation/primitives';
import { PipelineErrorCode } from '@creativo/domains/contracts/errors';
import { BookingStatus } from '@creativo/domains/booking/primitives';
import type { StaffBookingRequest } from './staff-edit-plan.system';

export const RepeatState = {
  Checking: 'CHECKING',
  Available: 'AVAILABLE',
  Unavailable: 'UNAVAILABLE',
  Unchecked: 'UNCHECKED',
  Saving: 'SAVING',
  Saved: 'SAVED',
  Retry: 'RETRY',
} as const;
export type RepeatState = (typeof RepeatState)[keyof typeof RepeatState];
export type RepeatVisit = BookingCall & RepeatProgress;
type Updated<T> = Omit<T, keyof RepeatProgress> & RepeatProgress;
export type RepeatProgress = {
  readonly repeatState: RepeatState;
  readonly repeatFailure: PipelineErrorCode | null;
  readonly included: boolean;
};

export const RepeatVisitSystem = {
  intervals: [1, 2, 4],
  validCount(count: number): boolean {
    return Number.isInteger(count) && count >= 2 && count <= 12;
  },

  /** The first date counts. Keep each seat's wall minute across clock changes.
   * Each date has its own idempotency key from preview through the last retry. */
  plan(
    request: StaffBookingRequest,
    everyWeeks: number,
    ids: readonly ClientOperationId[],
    today: LocalDate,
  ): readonly RepeatVisit[] {
    if (
      request.placement !== Placement.Staff ||
      request.waitlistRequestId !== null ||
      request.offerExpiresAtUtcMs !== null ||
      request.seats.length === 0 ||
      request.localDate < today ||
      !RepeatVisitSystem.validCount(ids.length) ||
      !RepeatVisitSystem.intervals.some((weeks) => everyWeeks === weeks) ||
      new Set(ids).size !== ids.length
    )
      return [];
    const visits: RepeatVisit[] = [];
    for (const [index, attemptId] of ids.entries()) {
      const localDate = LocalDate.addDays(
        request.localDate,
        index * everyWeeks * 7,
      );
      if (!LocalDate.parse(localDate).ok) return [];
      visits.push({
        ...request,
        localDate,
        attemptId,
        bookedFromAppointmentId:
          index === 0 ? request.bookedFromAppointmentId : null,
        repeatState: RepeatState.Checking,
        repeatFailure: null,
        included: false,
      });
    }
    return visits;
  },

  /** Only send the booking fields to the strict callable decoder. */
  request({
    repeatState: _state,
    repeatFailure: _failure,
    included: _included,
    ...request
  }: RepeatVisit): BookingCall {
    return request;
  },

  checked<T extends RepeatProgress>(
    row: T,
    available: boolean,
    failure: PipelineErrorCode | null,
  ): Updated<T> {
    if (row.repeatState !== RepeatState.Checking) return row;
    const ready = failure === null && available;
    return {
      ...row,
      repeatState: ready
        ? RepeatState.Available
        : failure === PipelineErrorCode.Unavailable ||
            failure === PipelineErrorCode.Unknown
          ? RepeatState.Unchecked
          : RepeatState.Unavailable,
      repeatFailure: failure,
      included: ready,
    };
  },

  selected<T extends RepeatProgress>(row: T, included: boolean): Updated<T> {
    return row.repeatState === RepeatState.Available
      ? { ...row, included }
      : row;
  },

  canSubmit(row: RepeatProgress): boolean {
    return (
      row.included &&
      (row.repeatState === RepeatState.Available ||
        row.repeatState === RepeatState.Retry)
    );
  },

  /** A skipped start is not a follow-up visit. Carry the original reference
   * to the first chosen day, before making any writes. Retries reuse it. */
  forSubmission(rows: readonly RepeatVisit[]): readonly RepeatVisit[] {
    const source = rows[0]?.bookedFromAppointmentId;
    if (
      !source ||
      rows.some(
        (row) =>
          row.repeatState === RepeatState.Saved ||
          row.repeatState === RepeatState.Retry,
      )
    )
      return rows;
    const selected = rows.find(RepeatVisitSystem.canSubmit);
    if (!selected || selected === rows[0]) return rows;
    return rows.map((row) =>
      row === selected || row === rows[0]
        ? { ...row, bookedFromAppointmentId: row === selected ? source : null }
        : row,
    );
  },

  /** The first *successful* date owns the bounded pattern. On a lost
   * anchor response the caller must resolve it before sending siblings. */
  reservation(
    row: RepeatVisit,
    rows: readonly RepeatVisit[],
    weeks: number,
  ): BookingCall {
    const call = RepeatVisitSystem.request(row);
    const members = rows.filter(
      (item) =>
        item.repeatState === RepeatState.Saved ||
        RepeatVisitSystem.canSubmit(item),
    );
    const first = members[0];
    if (!first || members.length < 2) return call;
    const repeatSeriesId = AppointmentId.of(first.attemptId);
    if (row.attemptId !== first.attemptId) return { ...call, repeatSeriesId };
    return {
      ...call,
      repeatSeriesId,
      repeatEveryWeeks: weeks,
      repeatSlots: members.map((item) => ({
        appointmentId: AppointmentId.of(item.attemptId),
        localDate: item.localDate,
      })),
    };
  },

  /** Never attach an unrelated visit to a series, even with a known id.
   * The original date stays immutable when staff move an occurrence. */
  validMember(visit: Appointment, anchor: Appointment | null): boolean {
    const id = visit.repeatSeriesId;
    if (!id) return !visit.repeatSlots && visit.repeatEveryWeeks === null;
    if (visit.placement !== Placement.Staff) return false;
    if (visit.id !== id) {
      return (
        !!anchor &&
        anchor.id === id &&
        anchor.repeatSeriesId === id &&
        !visit.repeatSlots &&
        visit.repeatEveryWeeks === null &&
        !anchor.attachmentsClosed &&
        anchor.locationId === visit.locationId &&
        anchor.ownerUserId === visit.ownerUserId &&
        anchor.contactName === visit.contactName &&
        anchor.contactPhone === visit.contactPhone &&
        anchor.subjectUserIds.length === visit.subjectUserIds.length &&
        anchor.subjectUserIds.every(
          (user, i) => visit.subjectUserIds[i] === user,
        ) &&
        anchor.subjectCustomerIds.length === visit.subjectCustomerIds.length &&
        anchor.subjectCustomerIds.every(
          (customer, i) => visit.subjectCustomerIds[i] === customer,
        ) &&
        anchor.repeatSlots?.some(
          (slot) =>
            slot.appointmentId === visit.id &&
            slot.localDate === visit.localDate,
        ) === true
      );
    }
    const slots = visit.repeatSlots;
    const weeks = visit.repeatEveryWeeks;
    if (
      !slots ||
      !weeks ||
      !RepeatVisitSystem.intervals.some((w) => weeks === w) ||
      !RepeatVisitSystem.validCount(slots.length) ||
      slots[0]?.appointmentId !== visit.id ||
      slots[0]?.localDate !== visit.localDate ||
      new Set(slots.map((slot) => slot.appointmentId)).size !== slots.length
    )
      return false;
    let previous = -1;
    for (const slot of slots) {
      const index =
        LocalDate.daysBetween(visit.localDate, slot.localDate) / (weeks * 7);
      if (!Number.isInteger(index) || index <= previous || index >= 12)
        return false;
      previous = index;
    }
    return true;
  },

  editable(
    visit: Appointment,
    seriesId: AppointmentId,
    now: UtcEpochMs,
  ): boolean {
    return (
      visit.repeatSeriesId === seriesId &&
      visit.arrivedAtUtcMs === null &&
      (visit.bookingStatus === BookingStatus.Confirmed ||
        visit.bookingStatus === BookingStatus.Pending) &&
      !visit.attachmentsClosed &&
      UtcEpochMs.compare(visit.utcEpochMs, now) > 0
    );
  },

  /** A definitive refusal is final for this plan. A lost reply can only be
   * resolved by submitting the exact same request again. */
  settled<T extends RepeatProgress>(
    row: T,
    failure: PipelineErrorCode | null,
  ): Updated<T> {
    if (row.repeatState !== RepeatState.Saving) return row;
    // Even an auth refusal on a retry can precede the idempotency read.
    const retry =
      failure !== null &&
      (row.repeatFailure !== null ||
        failure === PipelineErrorCode.Unavailable ||
        failure === PipelineErrorCode.Unknown);
    return {
      ...row,
      repeatState:
        failure === null
          ? RepeatState.Saved
          : retry
            ? RepeatState.Retry
            : RepeatState.Unavailable,
      repeatFailure: failure,
      included: retry || failure === null,
    };
  },

  summary(rows: readonly RepeatProgress[]) {
    let selected = 0,
      saved = 0,
      retry = 0,
      unavailable = 0,
      skipped = 0;
    for (const row of rows) {
      if (RepeatVisitSystem.canSubmit(row)) selected++;
      if (row.repeatState === RepeatState.Saved) saved++;
      if (row.repeatState === RepeatState.Retry) retry++;
      if (
        row.repeatState === RepeatState.Unavailable ||
        row.repeatState === RepeatState.Unchecked
      )
        unavailable++;
      if (row.repeatState === RepeatState.Available && !row.included) skipped++;
    }
    return { selected, saved, retry, unavailable, skipped };
  },
} as const;
