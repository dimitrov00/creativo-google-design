import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import {
  BookingCall,
  SeatOccupant,
  SubjectRelationship,
} from '@creativo/domains/booking/components';
import { BookingStatus } from '@creativo/domains/booking/primitives';
import {
  appointmentFixture,
  seatFixture,
} from '@creativo/domains/booking/testing';
import {
  BarberId,
  CustomerId,
  SeatId,
  UserId,
} from '@creativo/domains/foundation/primitives';
import {
  AccessScope,
  StaffCapability,
} from '@creativo/domains/team/primitives';
import { StaffAccessSystem } from '@creativo/domains/team/systems';
import { StaffAccessService } from '@creativo/features/session';
import { ScheduleAccess } from './schedule-access';

const IVAN = BarberId.of('ivan');
const NIKO = BarberId.of('niko');
const { None, Own, All } = AccessScope;

function gates(reach: {
  readonly edit: AccessScope;
  readonly cancel: AccessScope;
}): ScheduleAccess {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      {
        provide: StaffAccessService,
        useValue: {
          mayFor(capability: StaffCapability, barberId: BarberId) {
            const accessScope =
              capability === StaffCapability.AppointmentEdit
                ? reach.edit
                : capability === StaffCapability.AppointmentCancel
                  ? reach.cancel
                  : None;
            return StaffAccessSystem.reaches(
              { accessScope, linkedBarberId: IVAN },
              barberId,
            );
          },
        },
      },
    ],
  });
  return TestBed.inject(ScheduleAccess);
}

describe('visit actions use saved seats and the proposed destination', () => {
  const first = seatFixture({ barberId: IVAN, seatId: SeatId.of('first') });
  const other = seatFixture({
    barberId: NIKO,
    seatId: SeatId.of('other'),
    occupant: SeatOccupant.account(
      UserId.of('guest'),
      CustomerId.of('guest-record'),
      SubjectRelationship.Companion,
    ),
  });
  const shared = appointmentFixture({ seats: [first, other] });
  const move = BookingCall.editMove(shared.localDate, first.startMinutes, [
    first.seatId,
  ]);
  const remove = BookingCall.editRemoveSeat(first.seatId);
  const own = { edit: Own, cancel: Own };

  it('lets barbers edit and cancel their share without opening the whole visit', () => {
    const access = gates(own);
    expect(access.editVisit(shared)).toBe(false);
    expect(access.cancelVisit(shared)).toBe(false);
    expect(access.saveVisit(shared, [move])).toBe(true);
    expect(
      access.saveVisit(shared, [
        move,
        BookingCall.editRestaff(first.seatId, NIKO),
      ]),
    ).toBe(false);
    expect(
      access.saveVisit(shared, [BookingCall.editRemoveSeat(other.seatId)]),
    ).toBe(false);
    expect(access.actOn(shared, BookingStatus.Cancelled, [first.seatId])).toBe(
      true,
    );
    expect(access.actOn(shared, BookingStatus.Cancelled, [other.seatId])).toBe(
      false,
    );
    expect(access.actOn(shared, BookingStatus.Cancelled, [])).toBe(false);
    expect(access.actOn(shared, BookingStatus.Confirmed, [])).toBe(false);
  });

  it('protects the last account seat while allowing a scoped cancellation', () => {
    const access = gates(own);
    const second = seatFixture({ barberId: IVAN, seatId: SeatId.of('second') });
    const party = appointmentFixture({ seats: [first, second, other] });
    expect(access.removeSeats(party, [first.seatId])).toBe(true);
    expect(access.removeSeats(party, [first.seatId, second.seatId])).toBe(
      false,
    );
    expect(access.removeSeats(shared, [first.seatId])).toBe(false);
    expect(access.actOn(shared, BookingStatus.Cancelled, [first.seatId])).toBe(
      true,
    );
    expect(
      gates({ edit: All, cancel: All }).removeSeats(shared, [first.seatId]),
    ).toBe(true);
  });

  it('requires both grants when a saved line is removed in an edit batch', () => {
    const edit = gates({ ...own, cancel: None });
    expect(edit.saveVisit(shared, [move])).toBe(true);
    expect(edit.saveVisit(shared, [move, remove])).toBe(false);
    expect(edit.actOn(shared, BookingStatus.Cancelled, [first.seatId])).toBe(
      false,
    );
    const cancel = gates({ ...own, edit: None });
    expect(cancel.saveVisit(shared, [move])).toBe(false);
    expect(cancel.actOn(shared, BookingStatus.Cancelled, [first.seatId])).toBe(
      true,
    );
    expect(cancel.actOn(shared, BookingStatus.NoShow, [first.seatId])).toBe(
      false,
    );
  });

  it('allows reception to edit the bill, reassign a seat and cancel the whole visit', () => {
    const access = gates({ ...own, edit: All, cancel: All });
    expect(access.editVisit(shared)).toBe(true);
    expect(access.saveVisit(shared, [BookingCall.editDiscounts([])])).toBe(
      true,
    );
    expect(
      access.saveVisit(shared, [BookingCall.editRestaff(first.seatId, NIKO)]),
    ).toBe(true);
    expect(access.actOn(shared, BookingStatus.Cancelled, [])).toBe(true);
  });
});
