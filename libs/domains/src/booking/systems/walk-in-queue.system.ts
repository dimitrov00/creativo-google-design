import { BookingCall, WalkInCall } from '@creativo/domains/booking/components';
import type { WalkInQueue } from '@creativo/domains/booking/entities';
import { BookingError } from '@creativo/domains/booking/errors';
import { Collections } from '@creativo/domains/contracts/entities';
import { WriteOp } from '@creativo/domains/contracts/components';
import {
  CartLineId,
  Result,
  type LocalDate,
  type LocationId,
  type MinuteOfDay,
  type UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { AccountLifecycle, Roles } from '@creativo/domains/identity/components';
import type { User } from '@creativo/domains/identity/entities';

type Plan = WalkInCall.Answer & { readonly writes: readonly WriteOp[] };
function invalid() {
  return Result.err(BookingError.invalidInput('queue'));
}

function answer(
  locationId: LocationId,
  day: WalkInCall.Day,
  affectedNumber: number | null,
  save: boolean,
): Plan {
  return {
    locationId,
    localDate: day.localDate,
    affectedNumber,
    available: null,
    tickets: day.tickets.map(
      ({ ticketNumber, ticketRevision, joinedAtUtcMs, ticketState }) => ({
        ticketNumber,
        ticketRevision,
        joinedAtUtcMs,
        ticketState,
      }),
    ),
    writes: save
      ? [WriteOp.set([Collections.WalkInQueues, locationId], day)]
      : [],
  };
}

/** Numbers are immutable within a shop day. Each ticket has an independent
 * version so that two desks can serve different people concurrently.
 * The issue digest survives every transition, including a lost Add reply. */
export const WalkInQueueSystem = {
  authorized(user: User | null, at: UtcEpochMs): boolean {
    return (
      !!user &&
      Roles.mayBook(user.roles) &&
      !AccountLifecycle.isBlockedAt(user, at)
    );
  },
  canCall(ticket: WalkInCall.Ticket): boolean {
    return (
      ticket.ticketState === WalkInCall.state.Waiting ||
      ticket.ticketState === WalkInCall.state.Skipped
    );
  },
  canSkip(ticket: WalkInCall.Ticket): boolean {
    return (
      ticket.ticketState === WalkInCall.state.Waiting ||
      ticket.ticketState === WalkInCall.state.Called
    );
  },
  canSeat(ticket: WalkInCall.Ticket): boolean {
    return ticket.ticketState === WalkInCall.state.Called;
  },
  seat(input: WalkInCall.Place, minute: MinuteOfDay): BookingCall.Seat {
    return BookingCall.seat(
      CartLineId.of('walk-in'),
      input.serviceId,
      input.variantId,
      input.barberId,
      null,
      minute,
      BookingCall.staffGuestSubject('№ ' + input.ticketNumber, null),
    );
  },
  decide(
    current: WalkInQueue | null,
    today: LocalDate,
    input: WalkInCall,
    digest: string,
    at: UtcEpochMs,
  ): Result<Plan, BookingError.InvalidInput> {
    const { locationId } = input;
    const { action, state } = WalkInCall;
    if (current && (current.id !== locationId || current.localDate > today))
      return invalid();
    const tickets = current?.localDate === today ? current.tickets : [];
    const day = { localDate: today, tickets };
    if (input.queueAction === action.Read)
      return Result.ok(answer(locationId, day, null, false));
    if (input.localDate !== today) return invalid();
    if (input.queueAction === action.Add) {
      const issued = tickets.find((ticket) => ticket.issueDigest === digest);
      if (issued)
        return Result.ok(answer(locationId, day, issued.ticketNumber, false));
      if (tickets.length >= WalkInCall.cap) return invalid();
      const ticket: WalkInCall.StoredTicket = {
        ticketNumber: tickets.length + 1,
        ticketRevision: 0,
        joinedAtUtcMs: at,
        ticketState: state.Waiting,
        issueDigest: digest,
        lastDigest: digest,
      };
      return Result.ok(
        answer(
          locationId,
          { ...day, tickets: [...tickets, ticket] },
          ticket.ticketNumber,
          true,
        ),
      );
    }
    const number = input.ticketNumber;
    const ticket = tickets.at(number - 1);
    if (!ticket || ticket.ticketNumber !== number) return invalid();
    // A replay belongs to the original ticket and exactly the preceding
    // revision. An operation key from another ticket cannot move this one.
    const previous = tickets.find((row) => row.lastDigest === digest);
    if (previous) {
      if (
        previous !== ticket ||
        ticket.ticketRevision !== input.ticketRevision + 1
      )
        return invalid();
      return Result.ok(answer(locationId, day, number, false));
    }
    if (ticket.ticketRevision !== input.ticketRevision) return invalid();
    const act = input.queueAction;
    if (
      act === action.Call
        ? !WalkInQueueSystem.canCall(ticket)
        : act === action.Skip
          ? !WalkInQueueSystem.canSkip(ticket)
          : !WalkInQueueSystem.canSeat(ticket)
    )
      return invalid();
    if (act === action.Check)
      return Result.ok(answer(locationId, day, number, false));
    const updated = tickets.slice();
    updated.splice(number - 1, 1, {
      ...ticket,
      ticketRevision: ticket.ticketRevision + 1,
      lastDigest: digest,
      ticketState:
        act === action.Call
          ? state.Called
          : act === action.Skip
            ? state.Skipped
            : state.Seated,
    });
    return Result.ok(
      answer(locationId, { ...day, tickets: updated }, number, true),
    );
  },
} as const;
