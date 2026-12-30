import { describe, expect, it } from 'vitest';
import {
  type BookingCall,
  EditCommand,
  SeatLabel,
  SeatOccupant,
} from '@creativo/domains/booking/components';
import {
  AttendanceState,
  BookingStatus,
} from '@creativo/domains/booking/primitives';
import {
  appointmentFixture,
  seatFixture,
} from '@creativo/domains/booking/testing';
import {
  FIXTURE_IDS,
  FIXTURE_NOW_UTC_MS,
} from '@creativo/domains/contracts/testing';
import {
  BarberId,
  SeatId,
  UserId,
} from '@creativo/domains/foundation/primitives';
import { Actor, Role } from '@creativo/domains/identity/components';
import {
  blockedUserFixture,
  registeredUserFixture,
} from '@creativo/domains/identity/testing';
import { StaffPermissions } from '@creativo/domains/team/components';
import {
  AccessScope,
  StaffCapability,
} from '@creativo/domains/team/primitives';
import { AppointmentAccessSystem as access } from './appointment-access.system';

const id = UserId.of('shop-staff');
const caller = registeredUserFixture({
  id,
  roles: [Role.Barber],
  linkedBarberId: FIXTURE_IDS.barber,
});
const actor = Actor.staff(id, [Role.Barber]);
const facts = { caller, permissions: StaffPermissions.UNSET };
const visit = appointmentFixture();
const other = BarberId.of('other');
const restaff = {
  editCommand: EditCommand.Restaff,
  seatId: FIXTURE_IDS.seat,
  barberId: other,
} as const;
const remove = {
  editCommand: EditCommand.RemoveSeat,
  seatId: FIXTURE_IDS.seat,
} as const;

describe('AppointmentAccessSystem', () => {
  it('checks every current and proposed chair, including intermediate destinations, without mutation', () => {
    const party = appointmentFixture({
      seats: [
        seatFixture(),
        seatFixture({ seatId: SeatId.of('second'), barberId: other }),
      ],
    });
    const commands: readonly BookingCall.EditCommand[] = [
      restaff,
      { ...restaff, barberId: FIXTURE_IDS.barber },
    ];
    const before = JSON.stringify([facts, actor, party, visit, commands]);
    for (let attempt = 0; attempt < 2; attempt++) {
      expect(
        access.admit({ actor, seatId: null }, visit, facts, FIXTURE_NOW_UTC_MS),
      ).toBe(caller);
      expect(
        access.admit({ actor, seatId: null }, party, facts, FIXTURE_NOW_UTC_MS),
      ).toBeNull();
      expect(
        access.admit({ actor, commands }, visit, facts, FIXTURE_NOW_UTC_MS),
      ).toBeNull();
      expect(
        access.admit(
          { actor, seatId: null, to: BookingStatus.Cancelled },
          party,
          facts,
          FIXTURE_NOW_UTC_MS,
        ),
      ).toBeNull();
    }
    expect(JSON.stringify([facts, actor, party, visit, commands])).toBe(before);
  });

  it('lets barbers act on only their share of a party', () => {
    const otherSeat = SeatId.of('second');
    const party = appointmentFixture({
      seats: [
        seatFixture(),
        seatFixture({ seatId: otherSeat, barberId: other }),
      ],
    });
    const mine = { actor, seatId: FIXTURE_IDS.seat };
    const theirs = { actor, seatId: otherSeat };
    for (const action of [
      {},
      { to: BookingStatus.Cancelled },
      { to: BookingStatus.Completed },
    ]) {
      expect(
        access.admit({ ...mine, ...action }, party, facts, FIXTURE_NOW_UTC_MS),
      ).toBe(caller);
      expect(
        access.admit(
          { ...theirs, ...action },
          party,
          facts,
          FIXTURE_NOW_UTC_MS,
        ),
      ).toBeNull();
      expect(
        access.admit(
          { actor, seatId: null, ...action },
          party,
          facts,
          FIXTURE_NOW_UTC_MS,
        ),
      ).toBeNull();
    }
    expect(
      access.targetChairs(party, { seatId: SeatId.of('unknown') }),
    ).toEqual([]);
    expect(access.targetChairs(party, { commands: [remove] })).toEqual([
      FIXTURE_IDS.barber,
    ]);
    expect(access.targetChairs(party, { commands: [restaff] })).toEqual([
      FIXTURE_IDS.barber,
      other,
    ]);
    expect(
      access.targetChairs(party, {
        commands: [{ editCommand: EditCommand.Discounts, discounts: [] }],
      }),
    ).toEqual([FIXTURE_IDS.barber, other]);
  });

  it('keeps the booking owner attached and lets a barber cancel their service instead', () => {
    const party = appointmentFixture({
      seats: [
        seatFixture(),
        seatFixture({
          seatId: SeatId.of('second'),
          barberId: other,
          occupant: SeatOccupant.anonymous(SeatLabel.of('Guest')),
        }),
      ],
    });
    const drop = { actor, commands: [remove] };
    expect(access.admit(drop, party, facts, FIXTURE_NOW_UTC_MS)).toBeNull();
    expect(
      access.admit(
        {
          actor,
          to: BookingStatus.Cancelled,
          seatId: FIXTURE_IDS.seat,
        },
        party,
        facts,
        FIXTURE_NOW_UTC_MS,
      ),
    ).toBe(caller);
    const desk = registeredUserFixture({ id, roles: [Role.Receptionist] });
    expect(
      access.admit(
        { ...drop, actor: Actor.staff(id, desk.roles) },
        party,
        { ...facts, caller: desk },
        FIXTURE_NOW_UTC_MS,
      ),
    ).toBe(desk);
  });

  it('rejects duplicate stored seat identifiers before looking up an individual or whole-party grant', () => {
    const broken = appointmentFixture({
      seats: [seatFixture({ barberId: other }), seatFixture()],
    });
    expect(access.targetChairs(broken, { seatId: FIXTURE_IDS.seat })).toEqual(
      [],
    );
    expect(
      access.admit(
        { actor, seatId: FIXTURE_IDS.seat },
        broken,
        facts,
        FIXTURE_NOW_UTC_MS,
      ),
    ).toBeNull();
    const admin = registeredUserFixture({ id, roles: [Role.Admin] });
    expect(
      access.admit(
        { actor: Actor.admin(id), seatId: null },
        broken,
        { ...facts, caller: admin },
        FIXTURE_NOW_UTC_MS,
      ),
    ).toBeNull();
  });

  it('excludes missing, unlinked, blocked, mismatched and support accounts, even with an active staff token', () => {
    for (const profile of [
      null,
      registeredUserFixture({ id, roles: [Role.Barber] }),
      blockedUserFixture({ id, roles: [Role.Receptionist] }),
      registeredUserFixture({ id: UserId.of('other'), roles: [Role.Admin] }),
      registeredUserFixture({ id, roles: [Role.Client] }),
      registeredUserFixture({ id, roles: [Role.Sysadmin, Role.Receptionist] }),
    ]) {
      expect(
        access.admit(
          { actor, seatId: null },
          visit,
          { ...facts, caller: profile },
          FIXTURE_NOW_UTC_MS,
        ),
      ).toBeNull();
    }
    for (const token of [
      null,
      Actor.user(id),
      Actor.staff(id, [Role.Sysadmin]),
    ]) {
      expect(
        access.admit(
          { actor: token, seatId: null },
          visit,
          facts,
          FIXTURE_NOW_UTC_MS,
        ),
      ).toBeNull();
    }
    expect(access.moneyRoles([Role.Admin], caller)).toEqual([]);
  });

  it('requires cancellation for removing a guest, and both powers for a combined change', () => {
    expect(access.forEdit([remove])).toEqual([
      StaffCapability.AppointmentCancel,
    ]);
    expect(access.forEdit([restaff, remove])).toEqual([
      StaffCapability.AppointmentEdit,
      StaffCapability.AppointmentCancel,
    ]);
    const limited = {
      caller,
      permissions: {
        ...facts.permissions,
        barberAppointmentEditScope: AccessScope.None,
      },
    };
    expect(
      access.admit(
        { actor, commands: [remove] },
        visit,
        limited,
        FIXTURE_NOW_UTC_MS,
      ),
    ).toBe(caller);
    expect(
      access.admit(
        {
          actor,
          commands: [remove, { ...restaff, barberId: FIXTURE_IDS.barber }],
        },
        visit,
        limited,
        FIXTURE_NOW_UTC_MS,
      ),
    ).toBeNull();
  });

  it('guards corrections by the outcomes they undo, including mixed parties', () => {
    const cancelled = { attendanceState: AttendanceState.Cancelled };
    const worked = { attendanceState: AttendanceState.Worked };
    const restore = (
      bookingStatus: BookingStatus,
      seats: readonly { attendanceState: AttendanceState }[],
    ) =>
      access.forTransition({ bookingStatus, seats }, BookingStatus.Confirmed);
    expect(restore(BookingStatus.Cancelled, [cancelled])).toEqual([
      StaffCapability.AppointmentCancel,
    ]);
    expect(restore(BookingStatus.Completed, [worked])).toEqual([
      StaffCapability.AppointmentEdit,
    ]);
    expect(restore(BookingStatus.Completed, [worked, cancelled])).toEqual([
      StaffCapability.AppointmentEdit,
      StaffCapability.AppointmentCancel,
    ]);
    expect(restore(BookingStatus.NoShow, [cancelled])).toEqual([
      StaffCapability.AppointmentEdit,
    ]);
  });
});
