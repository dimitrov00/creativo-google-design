import {
  type BookingCall,
  EditCommand,
  type MarkArrivalAction,
  type Seat,
  SeatSubject,
  SubjectRelationship,
} from '@creativo/domains/booking/components';
import type { Appointment } from '@creativo/domains/booking/entities';
import {
  AttendanceState,
  BookingStatus,
} from '@creativo/domains/booking/primitives';
import type {
  BarberId,
  SeatId,
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import {
  type Actor,
  ActorRole,
  Registration,
  Roles,
} from '@creativo/domains/identity/components';
import type { User } from '@creativo/domains/identity/entities';
import { VoucherRedemption } from '@creativo/domains/loyalty/components';
import {
  type StaffPermissions,
  StaffTarget,
} from '@creativo/domains/team/components';
import { StaffCapability } from '@creativo/domains/team/primitives';
import { StaffAccessSystem } from '@creativo/domains/team/systems';

const EDIT = [StaffCapability.AppointmentEdit] as const;
const CANCEL = [StaffCapability.AppointmentCancel] as const;
const BOTH = [...EDIT, ...CANCEL] as const;

type Visit = {
  readonly bookingStatus: BookingStatus;
  readonly seats: readonly { readonly attendanceState: AttendanceState }[];
};

type ChairAct =
  | { readonly commands: readonly BookingCall.EditCommand[] }
  | { readonly seatId: SeatId | null; readonly to: BookingStatus }
  | { readonly seatId: SeatId | null }
  | { readonly markArrivalAction: MarkArrivalAction };

export type AppointmentStaffAct = ChairAct & { readonly actor: Actor | null };

type Chairs = Pick<Appointment, 'seats' | 'discounts' | 'voucherRedemptions'>;

function belongsToOwner(seat: Seat): boolean {
  return (
    seat.seatSubject === SeatSubject.Account &&
    seat.subjectRelationship === SubjectRelationship.Self
  );
}

/**
 * Resolve targets from the stored seats, never a barber supplied as the source.
 * New guests, the bill, arrival and unscoped commands affect the entire visit.
 * Keep intermediate destinations, even when a later command moves back.
 * A missing seat gives own-only callers no authority.
 */
function resolveChairs(
  visit: Chairs,
  act: ChairAct,
): readonly BarberId[] | null {
  const sources = new Map<SeatId, BarberId>();
  for (const seat of visit.seats) {
    // A corrupt duplicate must never resolve to one barber for access
    // and a different barber when the lifecycle applies the change.
    if (sources.has(seat.seatId)) return null;
    sources.set(seat.seatId, seat.barberId);
  }
  if (!('commands' in act)) {
    if (!('seatId' in act) || act.seatId === null) return [...sources.values()];
    const chair = sources.get(act.seatId);
    return chair ? [chair] : [];
  }
  if (!act.commands.length) return [...sources.values()];
  const chairs = new Set<BarberId>();
  const removed = new Set<SeatId>();
  let whole = false;
  for (const command of act.commands) {
    switch (command.editCommand) {
      case EditCommand.Move:
      case EditCommand.Resize:
        if (command.seatIds === null) whole = true;
        else
          for (const id of command.seatIds) {
            const chair = sources.get(id);
            if (!chair) return [];
            chairs.add(chair);
          }
        break;
      case EditCommand.AddSeat:
        whole = true;
        chairs.add(command.barberId);
        sources.set(command.seatId, command.barberId);
        break;
      case EditCommand.Reprice:
      case EditCommand.Redurate:
      case EditCommand.RemoveSeat:
      case EditCommand.Restaff: {
        const chair = sources.get(command.seatId);
        if (!chair) return [];
        chairs.add(chair);
        if (command.editCommand === EditCommand.Restaff)
          chairs.add(command.barberId);
        if (command.editCommand === EditCommand.RemoveSeat)
          removed.add(command.seatId);
        if (
          (command.editCommand === EditCommand.RemoveSeat ||
            command.editCommand === EditCommand.Reprice) &&
          (visit.discounts.length > 0 ||
            visit.voucherRedemptions.some(VoucherRedemption.isLive))
        ) {
          whole = true;
        }
        break;
      }
      default:
        whole = true;
    }
  }
  // The owner's final SELF seat anchors their account to the entire booking.
  // A cancellation keeps that seat. Destructive removal needs the whole party.
  if (
    removed.size > 0 &&
    visit.seats.some(belongsToOwner) &&
    !visit.seats.some(
      (seat) => belongsToOwner(seat) && !removed.has(seat.seatId),
    )
  ) {
    whole = true;
  }
  if (whole) for (const seat of visit.seats) chairs.add(seat.barberId);
  return [...chairs];
}

/** A party correction resets every settled seat, including any independently cancelled seat. */
function forTransition(
  visit: Visit,
  to: BookingStatus,
): readonly StaffCapability[] {
  if (to === BookingStatus.Cancelled) return CANCEL;
  if (to !== BookingStatus.Confirmed) return EDIT;
  if (visit.bookingStatus === BookingStatus.Cancelled) {
    return visit.seats.some(
      (seat) =>
        seat.attendanceState === AttendanceState.Worked ||
        seat.attendanceState === AttendanceState.NoShow,
    )
      ? BOTH
      : CANCEL;
  }
  return visit.bookingStatus === BookingStatus.Completed &&
    visit.seats.some(
      (seat) => seat.attendanceState === AttendanceState.Cancelled,
    )
    ? BOTH
    : EDIT;
}

/** Commands are authorised as a batch, before folding, including intermediate destinations. */
function forEdit(
  commands: readonly BookingCall.EditCommand[],
): readonly StaffCapability[] {
  let removes = false;
  let edits = false;
  for (const command of commands) {
    if (command.editCommand === EditCommand.RemoveSeat) removes = true;
    else edits = true;
  }
  return removes ? (edits ? BOTH : CANCEL) : EDIT;
}

function callerId(actor: Actor | null): UserId | null {
  if (actor?.actorRole === ActorRole.Admin) return actor.actorAdminUserId;
  return actor?.actorRole === ActorRole.Staff &&
    Roles.mayBook(actor.actorRoles) &&
    !Roles.isSupportOnly(actor.actorRoles)
    ? actor.actorUserId
    : null;
}

export const AppointmentAccessSystem = {
  callerId,
  forEdit,
  forTransition,
  targetChairs(visit: Chairs, act: ChairAct): readonly BarberId[] {
    return resolveChairs(visit, act) ?? [];
  },

  /**
   * Placement rechecks all chairs against today's catalogue. A scoped change
   * must not rewrite a colleague's stored price reference or client identity.
   * Bill mutations and removals that could adjust a shared draw have already
   * been widened to the entire party by resolveChairs.
   */
  preservePeers(visit: Chairs, act: ChairAct, rebuilt: readonly Seat[]) {
    const targets = new Set(resolveChairs(visit, act));
    const peers = new Map<SeatId, Seat>();
    for (const seat of visit.seats) {
      if (!targets.has(seat.barberId)) peers.set(seat.seatId, seat);
    }
    return {
      seats:
        peers.size === 0
          ? rebuilt
          : rebuilt.map((seat) => peers.get(seat.seatId) ?? seat),
      keepSharedDraw: peers.size > 0,
    };
  },

  /** A price exception requires the token and the current account to still handle money. */
  moneyRoles(roles: readonly string[], caller: User): readonly string[] {
    return Roles.seesMoney(caller.roles) ? roles : [];
  },

  /** The verified actor must still work the book. Own scope covers every chair on both sides. */
  admit(
    act: AppointmentStaffAct,
    visit: Appointment,
    facts: {
      readonly caller: User | null;
      readonly permissions: StaffPermissions;
    },
    nowUtcMs: UtcEpochMs,
  ): User | null {
    const { caller } = facts;
    if (
      !caller ||
      caller.id !== callerId(act.actor) ||
      !Registration.isRegistered(caller) ||
      !Array.isArray(caller.roles) ||
      !Roles.mayBook(caller.roles) ||
      Roles.isSupportOnly(caller.roles)
    )
      return null;
    const chairs = resolveChairs(visit, act);
    if (chairs === null) return null;
    const staffTarget = StaffTarget.barbers(chairs);
    const capabilities =
      'to' in act
        ? forTransition(visit, act.to)
        : 'commands' in act
          ? forEdit(act.commands)
          : EDIT;
    for (const staffCapability of capabilities) {
      if (
        !StaffAccessSystem.admit({
          ...facts,
          nowUtcMs,
          staffCapability,
          staffTarget,
        }).ok
      )
        return null;
    }
    return caller;
  },
} as const;
