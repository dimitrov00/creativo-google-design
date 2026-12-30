import { BookingCall, WalkInCall } from '@creativo/domains/booking/components';
import type { WalkInQueue } from '@creativo/domains/booking/entities';
import {
  type BookAppointmentError,
  BookingError,
  BookingErrorCode,
  StaffEditError,
} from '@creativo/domains/booking/errors';
import {
  PartyAdmissionSystem,
  WalkInQueueSystem,
} from '@creativo/domains/booking/systems';
import { Collections } from '@creativo/domains/contracts/entities';
import type { WriteOp } from '@creativo/domains/contracts/components';
import {
  AppointmentId,
  OperationId,
  Result,
  type MinuteOfDay,
  type UserId,
} from '@creativo/domains/foundation/primitives';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import { Roles, type Actor } from '@creativo/domains/identity/components';
import type { User } from '@creativo/domains/identity/entities';
import type { ShopLocation } from '@creativo/domains/scheduling/entities';
import {
  placeWalkInTicket,
  type BookAppointmentCommand,
  type BookAppointmentPorts,
} from './book-appointment.pipeline';
import { zoneOf } from './booking-read-set.pipeline';

export type ManageWalkInQueueCommand = {
  readonly input: WalkInCall;
  readonly callerUserId: UserId;
  readonly callerRoles: readonly string[];
  readonly actor: Actor | null;
};

type Prepared = WalkInCall.Answer & {
  readonly minute: MinuteOfDay;
  readonly alreadySeated: boolean;
  readonly writes: readonly WriteOp[];
};
type Refusal =
  BookingError.InvalidInput | ReturnType<typeof StaffEditError.forbidden>;

/** Seat and Check get the server's chair minute here, then verify the exact
 * ticket again in the regular booking transaction alongside all busy days.
 * A dropped reply cannot spend a second ticket or create another visit. */
export const manageWalkInQueue =
  (ports: BookAppointmentPorts) =>
  async ({
    input,
    callerUserId,
    callerRoles,
    actor,
  }: ManageWalkInQueueCommand): Promise<
    Result<WalkInCall.Answer, Refusal | BookAppointmentError>
  > => {
    const { action } = WalkInCall;
    if (!Roles.mayBook(callerRoles))
      return Result.err(StaffEditError.forbidden());
    const locationId = input.locationId;
    const digest = ports.hash(
      JSON.stringify([
        callerUserId,
        input.queueAction,
        input.operationId,
        'barberId' in input
          ? [input.barberId, input.serviceId, input.variantId]
          : null,
      ]),
    );
    const load = (request: WalkInCall) =>
      ports.commit(
        async (tx) => {
          const [caller, location, current] = await Promise.all([
            tx.get<User>([Collections.Users, callerUserId]),
            tx.get<ShopLocation>([Collections.Locations, locationId]),
            tx.get<WalkInQueue>([Collections.WalkInQueues, locationId]),
          ]);
          return { caller, location, current, now: ports.nowUtcMs() };
        },
        ({ caller, location, current, now }): Result<Prepared, Refusal> => {
          if (!WalkInQueueSystem.authorized(caller, now))
            return Result.err(StaffEditError.forbidden());
          const zone =
            location &&
            PartyAdmissionSystem.shopListed(location) &&
            zoneOf(location);
          if (!zone) return Result.err(BookingError.invalidInput('locationId'));
          const clock = ZonedTimeSystem.shopNow(now, zone);
          const plan = WalkInQueueSystem.decide(
            current,
            clock.localDate,
            request,
            digest,
            now,
          );
          if (!plan.ok) return plan;
          const isSeat = request.queueAction === action.Seat;
          return Result.ok({
            ...plan.value,
            minute: clock.currentMinute,
            alreadySeated: isSeat && !plan.value.writes.length,
            writes: isSeat ? [] : plan.value.writes,
          });
        },
      );
    const first = await load(input);
    if (!first.ok) return first;
    const { minute, alreadySeated, ...board } = first.value;
    if (
      alreadySeated ||
      (input.queueAction !== action.Seat && input.queueAction !== action.Check)
    )
      return Result.ok<WalkInCall.Answer>(board);
    const place = placeWalkInTicket(ports, { input, digest, callerUserId });
    const cmd: BookAppointmentCommand = {
      ...BookingCall.single,
      actor,
      locationId,
      localDate: input.localDate,
      staffPlacement: true,
      ownerUserId: null,
      contact: null,
      bookedFromAppointmentId: null,
      waitlistRequestId: null,
      offerExpiresAtUtcMs: null,
      seats: [WalkInQueueSystem.seat(input, minute)],
      attemptId: AppointmentId.of(input.operationId),
      operationId: OperationId.of(input.operationId),
    };
    if (input.queueAction === action.Check) {
      const checked = await place(cmd);
      if (
        !checked.ok &&
        checked.error.errorCode !== BookingErrorCode.SlotUnavailable &&
        checked.error.errorCode !== BookingErrorCode.BarberNotRostered
      )
        return checked;
      return Result.ok<WalkInCall.Answer>({
        ...board,
        available: checked.ok && !checked.value.replayed,
      });
    }
    const saved = await place(cmd);
    if (!saved.ok) return saved;
    const fresh = await load({
      queueAction: action.Read,
      locationId,
      operationId: input.operationId,
    });
    if (!fresh.ok) return fresh;
    const { minute: _minute, alreadySeated: _seated, ...answer } = fresh.value;
    return Result.ok<WalkInCall.Answer>({
      ...answer,
      affectedNumber: input.ticketNumber,
    });
  };
