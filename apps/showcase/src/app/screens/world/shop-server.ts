import { Actor, type Role, Roles } from '@creativo/domains/identity/components';
import {
  type BookingPolicy,
  MarkArrivalAction,
  Placement,
} from '@creativo/domains/booking/components';
import { CapacityTrigger } from '@creativo/domains/scheduling/components';
import { CustomerPhotoConsent } from '@creativo/domains/customers/components';
import { ErasureLifecycle } from '@creativo/domains/governance/components';
import {
  CompanionCall,
  ReferralProgress,
  ReferralReward,
  ReferralStep,
} from '@creativo/domains/loyalty/components';
import {
  BookingError,
  BookingErrorCode,
  CancellationRefusal,
  StaffEditError,
  StaffEditErrorCode,
} from '@creativo/domains/booking/errors';
import {
  HttpsStatus,
  PipelineError,
  PipelineErrorCode,
} from '@creativo/domains/contracts/errors';
import { SchedulingError } from '@creativo/domains/scheduling/errors';
import { AccessError, AccountsError } from '@creativo/domains/identity/errors';
import { PrivacyError } from '@creativo/domains/governance/errors';
import { EngagementError } from '@creativo/domains/loyalty/errors';
import { WaitlistError } from '@creativo/domains/waitlist/errors';
import type { AccountContact, User } from '@creativo/domains/identity/entities';
import type { Appointment } from '@creativo/domains/booking/entities';
import type { Service } from '@creativo/domains/catalog/entities';
import type { Barber } from '@creativo/domains/team/entities';
import type {
  BarberSchedule,
  BarberBusyDay,
  ScheduleException,
  ShopLocation,
} from '@creativo/domains/scheduling/entities';
import type { WaitlistRequest } from '@creativo/domains/waitlist/entities';
import {
  loadRewardWallet,
  manageCompanion,
} from '@creativo/domains/loyalty/pipelines';
import { FlagName } from '@creativo/domains/contracts/components';
import { Collections } from '@creativo/domains/contracts/entities';
import { checkVisitNotice } from '@creativo/domains/notifications/pipelines';
import {
  activateBarber,
  addBarber,
  admitPermissionsCaller,
  admitTeamCaller,
  deleteDraftBarber,
  editBarber,
  listTeam,
  setLocationHours,
  setBookingPolicy,
  setStaffPermissions,
} from '@creativo/domains/team/pipelines';
import {
  admitCatalogCaller,
  admitGalleryCaller,
  editCatalog,
  editServiceGallery,
  setBarberOfferings,
  syncServicePhotoConsent,
} from '@creativo/domains/catalog/pipelines';
import {
  amendRosterBreaks,
  rebuildBusy,
  rebuildCapacity,
  setDayExceptions,
  setRosterWeek,
} from '@creativo/domains/scheduling/pipelines';
import {
  bookAppointment,
  previewStaffBooking,
  manageWalkInQueue,
  manageRetail,
  cancelAppointment,
  editAppointment,
  previewStaffEdit,
  markArrival,
  recordSeatTip,
  managePrepaid,
  reviewTill,
  rescheduleAppointment,
  transitionAppointment,
} from '@creativo/domains/booking/pipelines';
import {
  cancelWaitlist,
  requestWaitlist,
  matchWaitlist,
  expireWaitlistOffers,
  type MatchWaitlistPorts,
} from '@creativo/domains/waitlist/pipelines';
import { noticeAppointmentWrite } from '@creativo/domains/notifications/pipelines';
import {
  importClients,
  setPhotoConsent,
} from '@creativo/domains/customers/pipelines';
import {
  visitFeedback,
  readServiceRatings,
} from '@creativo/domains/customers/pipelines';
import { updateProfile } from '@creativo/domains/identity/pipelines';
import {
  Callables,
  type CallableName,
  type CallableWire,
  OPERATION_ID_FIELD,
} from '@creativo/domains/contracts/ports';
import type { LoadCatalog } from '@creativo/domains/catalog/ports';
import {
  AppointmentId,
  BarberId,
  ClientOperationId,
  CustomerId,
  type LocationId,
  OperationId,
  Result,
  type UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { WaitlistStatus } from '@creativo/domains/waitlist/primitives';
import { BusyKey } from '@creativo/domains/scheduling/primitives';
import {
  type MemoryStore,
  fixtureWalkInHash,
  memoryFlagsPorts,
  memoryTxPorts,
  pinnedNowUtcMs,
  sequentialIds,
} from '@creativo/domains/contracts/testing';
import { memoryAuditReadPorts } from '@creativo/domains/governance/testing';
import { memoryBarberLinkPorts } from '@creativo/domains/notifications/testing';
import {
  memoryDefaultLocationPorts,
  storeClientServicePhotoPorts,
} from '@creativo/domains/catalog/testing';
import { WaitlistOfferSystem } from '@creativo/domains/waitlist/systems';
import type { ConsentRecord } from '@creativo/domains/catalog/systems';
import { ShopBucket } from './shop-bucket';
import { inboxOf } from './shop-inbox';
import { rowsOf } from './shop-store';
import { SHOWCASE_CLOCK } from './showcase-clock';

/**
 * THE SHOP'S SERVER — the app's callables answered by the server's own
 * pipelines (`@creativo/domains/<owner>/pipelines`) over the shop's in-memory store
 * (`shop-store.ts`), the store their specs run on. A booking is decided by
 * `bookAppointment` as in production, refused for a taken chair as in
 * production, and written where the next screen reads it.
 *
 * What it leaves to `apps/functions`: decoding raw JSON (the app sends the
 * typed call, so the call is taken as it is), App Check, and external
 * delivery of notices. The gate each callable's wire keeps (who may work
 * the book, who is staff) is kept here too, so a person the server would
 * turn away is turned away.
 *
 * {@link SHOP_SERVER} is total over the callables: each is answered, or
 * says why the showcase does not keep it — a new callable is a compile
 * error here until it is one or the other.
 */

/** Who calls: the session's account and its roles, as the verified token carries them. */
export type ShopCaller = {
  readonly userId: UserId | null;
  readonly roles: readonly Role[];
};

/**
 * Every port the kept pipelines take, over one store. One bundle per act:
 * its ids come from the act's own name (`<operation>-1`, …), so the same
 * act replayed on another phone mints the same seat ids. The server's "now"
 * is the screens' own: 09:00 on the showcase's day (`showcase-clock.ts`).
 * Its Cloud Storage is the tab's pictures (`shop-bucket.ts`), which every
 * phone shares.
 */
function serverPorts(
  store: MemoryStore,
  policy: BookingPolicy,
  operationId: string,
) {
  const tx = memoryTxPorts(store, {
    nextId: sequentialIds(operationId),
    nowUtcMs: pinnedNowUtcMs(SHOWCASE_CLOCK.nowUtcMs),
  });
  const usersById = (id: UserId): User | null => {
    const body = store.get(`${Collections.Users}/${id}`);
    return body === undefined ? null : ({ id, ...body } as User);
  };
  const locationOf = (id: LocationId): ShopLocation | null => {
    const body = store.get(`${Collections.Locations}/${id}`);
    return body === undefined ? null : ({ id, ...body } as ShopLocation);
  };
  const loadCatalog: LoadCatalog = async (ids, locationId) =>
    Result.ok({
      services: ids.map((id) => {
        const body = store.get(`${Collections.Services}/${id}`);
        return body === undefined ? null : ({ id, ...body } as Service);
      }),
      location: locationId === null ? null : locationOf(locationId),
    });
  return {
    ...tx,
    ...ShopBucket.serverPorts(sessionStorage),
    ...storeClientServicePhotoPorts(store),
    ...memoryDefaultLocationPorts(),
    log: () => undefined,
    trackError: (error: unknown) => console.error(error),
    loadPolicy: async () => Result.ok(policy),
    walkInHash: fixtureWalkInHash,
    findCouponByCode: async () => Result.ok(null),
    loadAccountContacts: async (ids: readonly UserId[]) =>
      Result.ok(
        new Map(
          ids.flatMap((id): [UserId, AccountContact][] => {
            const user = usersById(id);
            return user === null
              ? []
              : [
                  [
                    id,
                    {
                      phone: user.phone,
                      firstName: user.firstName,
                      lastName: user.lastName,
                      email: user.email,
                    },
                  ],
                ];
          }),
        ),
      ),
    loadCatalog,
    loadLocation: async (id: LocationId) => Result.ok(locationOf(id)),
    revokeRefreshTokens: async () => Result.ok(undefined),
    // The sweep's population, as production lists it: one id per roster.
    listBarbers: async () => Result.ok(rosteredBarbers(store)),
  };
}

/** Every barber with a roster document: production's `listBarbers`. */
function rosteredBarbers(store: MemoryStore): readonly BarberId[] {
  const prefix = `${Collections.BarberSchedules}/`;
  const ids: BarberId[] = [];
  for (const key of store.keys()) {
    const id = key.slice(prefix.length);
    if (key.startsWith(prefix) && !id.includes('/')) ids.push(BarberId.of(id));
  }
  return ids;
}

export type ServerPorts = ReturnType<typeof serverPorts>;

/** A refusal as the callable edge words it: the domain's struct rides as the wire's details. */
function refused(error: { readonly errorCode: string }): PipelineError {
  return PipelineError.fromWire(HttpsStatus.FailedPrecondition, error);
}

/** A pipeline's answer on the wire: its value projected, its refusal worded. */
function answered<T, A>(
  result: Result<T, { readonly errorCode: string }>,
  project: (value: T) => A,
): Result<A, PipelineError> {
  return result.ok
    ? Result.ok(project(result.value))
    : Result.err(refused(result.error));
}

const same = <T>(value: T): T => value;

/** The act's name as the server reads it: the operation id it carries. */
function opOf(text: string): OperationId {
  const parsed = OperationId.parse(text);
  if (!parsed.ok) throw new Error(`an act named ${text}`);
  return parsed.value;
}

/** One callable, answered over the store for `caller`. */
type Handler<N extends CallableName> = (
  input: CallableWire[N]['input'],
  caller: ShopCaller,
  ports: ServerPorts,
  operationId: OperationId,
) => Promise<Result<CallableWire[N]['answer'], PipelineError>>;

/** A callable the showcase does not perform, and why. */
export type NotKept = { readonly notKept: string };

export type ShopServer = {
  readonly [N in CallableName]: Handler<N> | NotKept;
};

const actorOf = (caller: ShopCaller): Actor | null =>
  caller.userId === null ? null : Actor.forCaller(caller.userId, caller.roles);

const teamCaller = (caller: ShopCaller) => ({
  callerUserId: caller.userId,
  callerRoles: caller.roles,
});

/**
 * The wire's gate on the book's staff acts: a signed-in token, then one
 * that may work the book — each refused in the callable's own code.
 */
function worksTheBook(
  caller: ShopCaller,
  unauthenticated: { readonly errorCode: string },
  forbidden: { readonly errorCode: string },
): Result.Err<PipelineError> | null {
  if (caller.userId === null) return Result.err(refused(unauthenticated));
  return Roles.mayBook(caller.roles) ? null : Result.err(refused(forbidden));
}

/** The roster's gate: a staff token. */
function rosterCaller(caller: ShopCaller): Result<UserId, PipelineError> {
  if (caller.userId === null) {
    return Result.err(refused(SchedulingError.rosterUnauthenticated()));
  }
  return Roles.isStaff(caller.roles)
    ? Result.ok(caller.userId)
    : Result.err(refused(AccessError.notStaff()));
}

export const SHOP_SERVER: ShopServer = {
  // ── The way in: the frame's persona IS the session ──
  [Callables.RequestOtpChallenge]: {
    notKept: 'Signing in is the persona switch; the code is never sent.',
  },
  [Callables.VerifyOtpChallenge]: {
    notKept: 'Signing in is the persona switch; the code is never sent.',
  },
  [Callables.RequestContactChange]: {
    notKept: 'Showcase personas have no inboxes for a two-address check.',
  },
  [Callables.ConfirmContactChange]: {
    notKept: 'Showcase personas keep their original sign-in address.',
  },
  [Callables.CompleteRegistration]: {
    notKept:
      'A new account would change who is signed in; pick Client instead.',
  },
  [Callables.UpdateProfile]: async (input, caller, ports, operationId) => {
    if (caller.userId === null) {
      return Result.err(refused(AccountsError.updateProfileUnauthenticated()));
    }
    return answered(
      await updateProfile(ports)({
        callerUserId: caller.userId,
        edits: input,
        operationId,
      }),
      same,
    );
  },

  // ── The book ──
  [Callables.ManageWalkInQueue]: async (input, caller, ports) => {
    if (!caller.userId)
      return Result.err(refused(BookingError.unauthenticated()));
    return answered(
      await manageWalkInQueue(ports)({
        input,
        callerUserId: caller.userId,
        callerRoles: caller.roles,
        actor: actorOf(caller),
      }),
      same,
    );
  },
  [Callables.PreviewStaffBooking]: async (
    input,
    caller,
    ports,
    operationId,
  ) => {
    const gate = worksTheBook(
      caller,
      BookingError.unauthenticated(),
      BookingError.bare(BookingErrorCode.CommitForbidden),
    );
    if (gate !== null) return gate;
    return answered(
      await previewStaffBooking(ports)({
        ...input,
        attemptId: AppointmentId.of(input.attemptId),
        operationId,
        ownerUserId: input.onBehalfOfUserId,
        staffPlacement: input.placement === Placement.Staff,
        actor: actorOf(caller),
      }),
      (answer) => answer,
    );
  },
  [Callables.CommitBooking]: async (input, caller, ports, operationId) => {
    const staffPlacement =
      input.placement === Placement.Staff || input.onBehalfOfUserId !== null;
    if (staffPlacement) {
      const gate = worksTheBook(
        caller,
        BookingError.unauthenticated(),
        BookingError.bare(BookingErrorCode.CommitForbidden),
      );
      if (gate !== null) return gate;
    } else if (caller.userId === null) {
      return Result.err(refused(BookingError.unauthenticated()));
    }
    return answered(
      await bookAppointment(ports)({
        ...input,
        attemptId: AppointmentId.of(input.attemptId),
        operationId,
        waitlistRequestId: input.waitlistRequestId,
        offerExpiresAtUtcMs: input.offerExpiresAtUtcMs,
        bookedFromAppointmentId: input.bookedFromAppointmentId,
        contact: input.contact,
        ownerUserId: staffPlacement ? input.onBehalfOfUserId : caller.userId,
        staffPlacement,
        actor: actorOf(caller),
      }),
      (answer) => ({ appointmentId: answer.appointmentId }),
    );
  },
  [Callables.CancelAppointment]: async (input, caller, ports, operationId) => {
    if (caller.userId === null) {
      return Result.err(refused(CancellationRefusal.unauthenticated()));
    }
    return answered(
      await cancelAppointment(ports)({
        appointmentId: input.appointmentId,
        callerUserId: caller.userId,
        reason: input.reason,
        operationId,
        actor: actorOf(caller),
      }),
      same,
    );
  },
  [Callables.RescheduleAppointment]: async (
    input,
    caller,
    ports,
    operationId,
  ) => {
    if (caller.userId === null) {
      return Result.err(refused(BookingError.unauthenticated()));
    }
    return answered(
      await rescheduleAppointment(ports)({
        appointmentId: input.appointmentId,
        contact: input.contact,
        callerUserId: caller.userId,
        locationId: input.locationId,
        localDate: input.localDate,
        seats: input.seats,
        attemptId: input.attemptId,
        operationId,
        actor: actorOf(caller),
      }),
      (answer) => ({ appointmentId: answer.appointmentId }),
    );
  },
  [Callables.TransitionAppointment]: async (
    input,
    caller,
    ports,
    operationId,
  ) => {
    const gate = worksTheBook(
      caller,
      BookingError.bare(BookingErrorCode.TransitionUnauthenticated),
      BookingError.bare(BookingErrorCode.TransitionForbidden),
    );
    if (gate !== null) return gate;
    return answered(
      await transitionAppointment(ports)({
        repeatSeriesId: input.repeatSeriesId,
        expectedVersion: input.expectedVersion,
        appointmentId: input.appointmentId,
        to: input.toBookingStatus,
        seatId: input.seatId,
        reason: input.cancellationReason,
        operationId,
        actor: actorOf(caller),
      }),
      same,
    );
  },
  [Callables.MarkArrived]: async (input, caller, ports, operationId) => {
    const gate = worksTheBook(
      caller,
      BookingError.bare(BookingErrorCode.ArrivedUnauthenticated),
      BookingError.bare(BookingErrorCode.ArrivedForbidden),
    );
    if (gate !== null) return gate;
    return answered(
      await markArrival(ports)({
        markArrivalAction: MarkArrivalAction.Arrive,
        appointmentId: input.appointmentId,
        operationId,
        actor: actorOf(caller),
      }),
      (answer) => ({
        appointmentId: answer.appointmentId,
        alreadyArrived: answer.unchanged,
      }),
    );
  },
  [Callables.ClearArrival]: async (input, caller, ports, operationId) => {
    const gate = worksTheBook(
      caller,
      BookingError.bare(BookingErrorCode.ArrivedUnauthenticated),
      BookingError.bare(BookingErrorCode.ArrivedForbidden),
    );
    if (gate !== null) return gate;
    return answered(
      await markArrival(ports)({
        markArrivalAction: MarkArrivalAction.Clear,
        appointmentId: input.appointmentId,
        operationId,
        actor: actorOf(caller),
      }),
      (answer) => ({
        appointmentId: answer.appointmentId,
        alreadyClear: answer.unchanged,
      }),
    );
  },
  [Callables.ReviewTill]: async (input, caller, ports) =>
    answered(await reviewTill(ports)({ input, ...teamCaller(caller) }), same),
  [Callables.ManageRetail]: async (input, caller, ports) =>
    answered(await manageRetail(ports)({ input, ...teamCaller(caller) }), same),
  [Callables.CheckVisitNotice]: async (input, caller, ports) =>
    answered(
      await checkVisitNotice(ports)({ input, ...teamCaller(caller) }),
      same,
    ),
  [Callables.RecordSeatTip]: async (input, caller, ports, operationId) => {
    const gate = worksTheBook(
      caller,
      BookingError.bare(BookingErrorCode.TipUnauthenticated),
      BookingError.bare(BookingErrorCode.TipForbidden),
    );
    if (gate !== null) return gate;
    return answered(
      await recordSeatTip(ports)({
        appointmentId: input.appointmentId,
        seatId: input.seatId,
        tipCents: input.amountCents,
        operationId,
        actor: actorOf(caller),
      }),
      same,
    );
  },
  [Callables.PreviewStaffEdit]: async (input, caller, ports, operationId) => {
    const gate = worksTheBook(
      caller,
      { errorCode: StaffEditErrorCode.Unauthenticated },
      StaffEditError.forbidden(),
    );
    if (gate !== null) return gate;
    return answered(
      await previewStaffEdit(ports)({
        ...input,
        actorRoles: caller.roles,
        acknowledgedOverlap: input.acknowledgedOverlap,
        expectedVersion: input.expectedVersion,
        operationId,
        actor: actorOf(caller),
      }),
      same,
    );
  },
  [Callables.StaffEditAppointment]: async (
    input,
    caller,
    ports,
    operationId,
  ) => {
    const gate = worksTheBook(
      caller,
      { errorCode: StaffEditErrorCode.Unauthenticated },
      StaffEditError.forbidden(),
    );
    if (gate !== null) return gate;
    return answered(
      await editAppointment(ports)({
        ...input,
        actorRoles: caller.roles,
        acknowledgedOverlap: input.acknowledgedOverlap,
        expectedVersion: input.expectedVersion,
        operationId,
        actor: actorOf(caller),
      }),
      (answer) => ({
        appointmentId: answer.appointmentId,
        revision: answer.revision,
      }),
    );
  },
  [Callables.RequestWaitlist]: async (input, caller, ports) =>
    answered(
      await requestWaitlist(ports)({ ownerUserId: caller.userId, ask: input }),
      same,
    ),
  [Callables.CancelWaitlist]: async (input, caller, ports) => {
    if (caller.userId === null)
      return Result.err(refused(WaitlistError.unauthenticated()));
    return answered(
      await cancelWaitlist(ports)({
        ownerUserId: caller.userId,
        requestId: input.requestId,
      }),
      same,
    );
  },

  // ── The chairs' hours ──
  [Callables.AmendRosterBreaks]: async (input, caller, ports, operationId) => {
    const admitted = rosterCaller(caller);
    if (!admitted.ok) return admitted;
    return answered(
      await amendRosterBreaks(ports)({
        ...input,
        callerUserId: admitted.value,
        operationId,
      }),
      same,
    );
  },
  [Callables.SetRosterWeek]: async (input, caller, ports, operationId) => {
    const admitted = rosterCaller(caller);
    if (!admitted.ok) return admitted;
    return answered(
      await setRosterWeek(ports)({
        ...input,
        callerUserId: admitted.value,
        operationId,
      }),
      same,
    );
  },
  [Callables.SetDayExceptions]: async (input, caller, ports, operationId) => {
    const admitted = rosterCaller(caller);
    if (!admitted.ok) return admitted;
    return answered(
      await setDayExceptions(ports)({
        ...input,
        callerUserId: admitted.value,
        operationId,
      }),
      same,
    );
  },

  // ── The team ──
  [Callables.ListTeam]: async (_input, caller, ports) => {
    const admitted = admitTeamCaller(teamCaller(caller));
    if (!admitted.ok) return Result.err(refused(admitted.error));
    return answered(await listTeam(ports)(teamCaller(caller)), same);
  },
  [Callables.AddBarber]: async (input, caller, ports, operationId) => {
    const admitted = admitTeamCaller(teamCaller(caller));
    if (!admitted.ok) return Result.err(refused(admitted.error));
    return answered(
      await addBarber(ports)({ ...input, ...teamCaller(caller), operationId }),
      same,
    );
  },
  [Callables.EditBarber]: async (input, caller, ports, operationId) => {
    const admitted = admitTeamCaller(teamCaller(caller));
    if (!admitted.ok) return Result.err(refused(admitted.error));
    return answered(
      await editBarber(ports)({ ...input, ...teamCaller(caller), operationId }),
      same,
    );
  },
  [Callables.SetBarberOfferings]: async (input, caller, ports, operationId) => {
    const admitted = admitTeamCaller(teamCaller(caller));
    if (!admitted.ok) return Result.err(refused(admitted.error));
    return answered(
      await setBarberOfferings(ports)({
        ...input,
        ...teamCaller(caller),
        operationId,
      }),
      same,
    );
  },
  [Callables.EditCatalog]: async (input, caller, ports, operationId) => {
    const admitted = admitCatalogCaller(teamCaller(caller));
    if (!admitted.ok) return Result.err(refused(admitted.error));
    return answered(
      await editCatalog(ports)({
        ...input,
        ...teamCaller(caller),
        operationId,
      }),
      same,
    );
  },
  [Callables.EditServiceGallery]: async (input, caller, ports, operationId) => {
    const admitted = admitGalleryCaller(teamCaller(caller));
    if (!admitted.ok) return Result.err(refused(admitted.error));
    return answered(
      await editServiceGallery(ports)({
        ...input,
        ...teamCaller(caller),
        operationId,
      }),
      same,
    );
  },
  [Callables.ImportClients]: async (input, caller, ports, operationId) => {
    if (caller.userId === null) {
      return Result.err(refused(PrivacyError.unauthenticated()));
    }
    return answered(
      await importClients(ports)({
        ...input,
        callerUserId: caller.userId,
        callerRoles: caller.roles,
        operationId,
      }),
      same,
    );
  },
  [Callables.SetPhotoConsent]: async (input, caller, ports, operationId) => {
    if (caller.userId === null) {
      return Result.err(refused(PrivacyError.unauthenticated()));
    }
    return answered(
      await setPhotoConsent(ports)({
        callerUserId: caller.userId,
        callerRoles: caller.roles,
        customerId: input.customerId,
        photoConsent: input.photoConsent,
        operationId,
      }),
      same,
    );
  },
  [Callables.ActivateBarber]: async (input, caller, ports, operationId) => {
    const admitted = admitTeamCaller(teamCaller(caller));
    if (!admitted.ok) return Result.err(refused(admitted.error));
    return answered(
      await activateBarber(ports)({
        barberId: input.barberId,
        ...teamCaller(caller),
        operationId,
      }),
      same,
    );
  },
  [Callables.DeleteDraftBarber]: async (input, caller, ports, operationId) => {
    const admitted = admitTeamCaller(teamCaller(caller));
    if (!admitted.ok) return Result.err(refused(admitted.error));
    return answered(
      await deleteDraftBarber(ports)({
        barberId: input.barberId,
        ...teamCaller(caller),
        operationId,
      }),
      same,
    );
  },
  [Callables.SetBarberPhoto]: {
    notKept: 'A photo is an upload; the showcase keeps only service covers.',
  },
  [Callables.SetLocationHours]: async (input, caller, ports, operationId) =>
    answered(
      await setLocationHours(ports)({
        ...input,
        adminUserId: caller.userId,
        adminRoles: caller.roles,
        operationId,
      }),
      same,
    ),
  [Callables.SetBookingPolicy]: async (input, caller, ports, operationId) =>
    answered(
      await setBookingPolicy(ports)({
        ...input,
        adminUserId: caller.userId,
        adminRoles: caller.roles,
        operationId,
      }),
      same,
    ),
  [Callables.SetStaffPermissions]: async (
    input,
    caller,
    ports,
    operationId,
  ) => {
    const admitted = admitPermissionsCaller(caller.userId, caller.roles);
    if (!admitted.ok) return Result.err(refused(admitted.error));
    return answered(
      await setStaffPermissions(ports)({
        ...input,
        adminUserId: admitted.value,
        adminRoles: caller.roles,
        operationId,
      }),
      same,
    );
  },
  [Callables.SetRoles]: {
    notKept: 'Roles are the personas; change who is looking instead.',
  },
  [Callables.StaffInvite]: {
    notKept: 'The showcase sends no invitations and never changes sign-in.',
  },

  // ── The figures: `ANALYTICS_CALL_PORTS` answers them over the shop's month ──
  [Callables.RebookReminder]: {
    notKept:
      'Reminder trials require a linked customer and real visit history.',
  },
  [Callables.ReadRebookReport]: {
    notKept: 'No trial participants in the showcase.',
  },
  [Callables.ManageDeposit]: {
    notKept: 'Test deposits require a private emulator and checkout provider.',
  },
  [Callables.ManagePrepaid]: async (input, caller, ports) => {
    if (caller.userId === null)
      return Result.err(refused(PrivacyError.unauthenticated()));
    return answered(
      await managePrepaid(ports)({
        input,
        callerUserId: caller.userId,
        callerRoles: caller.roles,
      }),
      same,
    );
  },
  [Callables.VisitFeedback]: async (input, caller, ports) => {
    if (caller.userId === null)
      return Result.err(refused(PrivacyError.unauthenticated()));
    return answered(
      await visitFeedback(ports)({
        ...input,
        callerUserId: caller.userId,
        callerRoles: caller.roles,
      }),
      same,
    );
  },
  [Callables.ReadServiceRatings]: async (input, _caller, ports) =>
    answered(await readServiceRatings(ports)(input), same),
  [Callables.TrackBookingLink]: {
    notKept: 'The showcase records no booking conversions.',
  },
  [Callables.ReadBookingLinkReport]: {
    notKept: 'Only the shop can report measured booking conversions.',
  },
  [Callables.ReadTillMonth]: {
    notKept: 'The showcase does not reconcile a live register.',
  },
  [Callables.StaffAnalytics]: {
    notKept: 'Answered by the analytics port over the shop’s month.',
  },
  [Callables.SetAnalyticsGoal]: {
    notKept:
      'A goal is not kept yet; the figures read the shop’s month as it is.',
  },

  // ── Support, privacy and the vendor's tools ──
  [Callables.StartImpersonation]: {
    notKept: 'Reading as someone is the persona switch here.',
  },
  [Callables.EndImpersonation]: {
    notKept: 'Reading as someone is the persona switch here.',
  },
  [Callables.CreateInvitation]: {
    notKept: 'Inviting a friend sends a real link; the showcase makes none.',
  },
  // Any code is good and nothing is written: the shop's people have all been
  // here before, and an invitation is for somebody who has not.
  [Callables.RedeemInvitation]: async (input, caller) =>
    caller.userId === null
      ? Result.err(refused(EngagementError.invitationUnauthenticated()))
      : Result.ok({
          invitationId: input.invitationId,
          inviterName: 'Иван',
          friendRewardPoints: ReferralReward.IN_FORCE.friendRewardPoints,
          ...ReferralProgress.open(ReferralStep.Joined),
        }),
  [Callables.ExportClientData]: {
    notKept: 'An export downloads a file; the showcase makes none.',
  },
  [Callables.PreviewClientErasure]: {
    notKept: 'Erasure is not rehearsed in the showcase.',
  },
  [Callables.EraseClient]: {
    notKept: 'Erasure is not rehearsed in the showcase.',
  },
  [Callables.ReportClientIssues]: {
    notKept: 'The app’s error reports go nowhere in the showcase.',
  },
  [Callables.RunBackfill]: {
    notKept: 'A backfill is an operator’s job, not a screen’s.',
  },
  [Callables.ReverseReward]: {
    notKept:
      'Coupon returns require a shop administrator and an immutable purchase receipt.',
  },
  [Callables.RedeemReward]: {
    notKept:
      'Coupon purchases require a funded account and the transactional journal.',
  },
  [Callables.ManageCompanion]: async (input, caller, ports) => {
    if (!caller.userId)
      return Result.err(PipelineError.bare(PipelineErrorCode.Unauthenticated));
    if (!CompanionCall.is(input))
      return Result.err(PipelineError.bare(PipelineErrorCode.InvalidRequest));
    return answered(
      await manageCompanion({
        ...ports,
        ...memoryFlagsPorts([FlagName.LoyaltyPoints, FlagName.LoyaltySelfView]),
      })({ ...input, callerUserId: caller.userId, callerRoles: caller.roles }),
      same,
    );
  },
  [Callables.ManageTiers]: {
    notKept:
      'Tier changes and worked visits require a shop calendar and stored revisions.',
  },
  [Callables.LoadRewardWallet]: async (input, caller, ports) => {
    if (!caller.userId)
      return Result.err(PipelineError.bare(PipelineErrorCode.Unauthenticated));
    return answered(
      await loadRewardWallet({
        ...ports,
        ...memoryFlagsPorts([
          FlagName.LoyaltyPoints,
          FlagName.LoyaltySelfView,
          FlagName.DiscountsGrants,
        ]),
      })({ ...input, callerUserId: caller.userId }),
      same,
    );
  },
  [Callables.PublishStreakDefinition]: {
    notKept: 'The rhythm editor publishes through its own in-memory port.',
  },
  [Callables.AddProgramImage]: {
    notKept: 'A picture is an upload; the showcase keeps only service covers.',
  },
};

/** Whether `entry` performs its callable. */
function isKept<N extends CallableName>(
  entry: Handler<N> | NotKept,
): entry is Handler<N> {
  return typeof entry === 'function';
}

/** Whether the showcase performs `callable` — else it answers `PIPELINE_UNKNOWN`. */
export function keeps(callable: CallableName): boolean {
  return typeof SHOP_SERVER[callable] === 'function';
}

/**
 * The name an act goes by: the operation id its call carries
 * (`OPERATION_ID_FIELD`), else a fresh one — the app's callable client
 * adds one where the call names none.
 */
export function operationIdOf(
  callable: CallableName,
  input: unknown,
  mint: () => string,
): string {
  const field = OPERATION_ID_FIELD[callable];
  const carried =
    field === null ? null : ClientOperationId.inPayload(input, field);
  return carried ?? mint();
}

/** What one act did to the appointments: each one written, as it was and as it is. */
function appointmentChanges(
  before: ReadonlyMap<string, unknown>,
  after: MemoryStore,
): readonly {
  readonly before: Appointment | null;
  readonly after: Appointment | null;
}[] {
  const prefix = `${Collections.Appointments}/`;
  const keys = new Set<string>();
  for (const [key, body] of after) {
    if (key.startsWith(prefix) && before.get(key) !== body) keys.add(key);
  }
  for (const key of before.keys()) {
    if (key.startsWith(prefix) && !after.has(key)) keys.add(key);
  }
  const entity = (key: string, body: unknown): Appointment | null =>
    body === undefined
      ? null
      : ({ id: key.slice(prefix.length), ...(body as object) } as Appointment);
  return [...keys].map((key) => ({
    before: entity(key, before.get(key)),
    after: entity(key, after.get(key)),
  }));
}

/**
 * Book's calendar months (`capacity/{YYYY-MM}`) rebuilt over the whole
 * booking horizon from what `store` holds, by production's own sweep
 * (`rebuildCapacity`, `CapacityTrigger.Sweep`). Production runs it at
 * 03:00 and its write triggers rebuild what a write touched; the showcase
 * runs it when a shop opens and after every act that wrote, which leaves
 * the same months. Without them every day but today is grey: the calendar
 * asks the live day query for today only.
 */
export async function sweepCapacity(
  store: MemoryStore,
  policy: BookingPolicy,
): Promise<void> {
  const swept = await rebuildCapacity(
    serverPorts(store, policy, 'capacity-sweep'),
  )({ capacityTrigger: CapacityTrigger.Sweep });
  if (!swept.ok) console.warn('showcase: capacity sweep refused', swept.error);
}

/**
 * Performs one act over `store`: its callable's pipeline, then what the
 * store's triggers would run on the write — each changed visit's busy days
 * rebuilt (`rebuildBusy`), notices written to the recipients' inboxes,
 * and Book's calendar months swept again (`sweepCapacity`).
 * A callable the showcase does not keep answers `PIPELINE_UNKNOWN`.
 */
export async function perform<N extends CallableName>(
  store: MemoryStore,
  policy: BookingPolicy,
  act: {
    readonly callable: N;
    readonly input: CallableWire[N]['input'];
    readonly operationId: string;
  },
  caller: ShopCaller,
  journalIndex = 0,
  at = SHOWCASE_CLOCK.nowUtcMs,
): Promise<Result<CallableWire[N]['answer'], PipelineError>> {
  const entry = SHOP_SERVER[act.callable] as Handler<N> | NotKept;
  if (!isKept(entry)) {
    return Result.err(PipelineError.bare(PipelineErrorCode.Unknown));
  }
  const ports = {
    ...serverPorts(store, policy, act.operationId),
    nowUtcMs: pinnedNowUtcMs(at),
  };
  const before = new Map(store);
  const answer = await entry(act.input, caller, ports, opOf(act.operationId));
  for (const change of appointmentChanges(before, store)) {
    await rebuildBusy(ports)({
      ...change,
      salvagedKeys: [],
      salvagedLocationId: null,
      refusal: null,
    });
    // Read the actor from the audit entry in this very commit, as the
    // Functions trigger does. The demo accounts carry the chair links.
    const visit = change.after ?? change.before;
    if (visit === null) continue;
    const links = new Map<BarberId, UserId>();
    for (const user of rowsOf<User>(store, Collections.Users)) {
      if (user.linkedBarberId !== null) links.set(user.linkedBarberId, user.id);
    }
    const notices = await noticeAppointmentWrite({
      ...ports,
      // The fixture clock is pinned. Break inbox ties in replay order so a
      // cancellation always appears above the booking that preceded it.
      nowUtcMs: pinnedNowUtcMs(
        UtcEpochMs.plusMs(SHOWCASE_CLOCK.nowUtcMs, journalIndex),
      ),
      ...memoryBarberLinkPorts(links),
      ...memoryAuditReadPorts(rowsOf(store, Collections.AuditLog)),
    })({ ...change, eventId: `${act.operationId}:${visit.id}` });
    if (!notices.ok)
      console.warn('showcase: appointment notice', notices.error);
  }
  for (const change of consentChanges(before, store)) {
    const synced = await syncServicePhotoConsent(ports)(change);
    if (!synced.ok)
      console.warn('showcase: gallery consent pass', synced.error);
  }
  if (wroteAny(before, store)) {
    await offerOnChanges(store, before, policy, at);
    await sweepCapacity(store, policy);
  }
  return answer;
}

/**
 * Every client record the act wrote, read as the gallery's consent
 * trigger reads it (`syncServicePhotoConsent`): its consent on both sides,
 * a side whose fields do not read as no consent.
 */
function consentChanges(
  before: ReadonlyMap<string, unknown>,
  after: MemoryStore,
): readonly {
  readonly customerId: CustomerId;
  readonly before: ConsentRecord | null;
  readonly after: ConsentRecord | null;
}[] {
  const prefix = `${Collections.Customers}/`;
  const record = (body: unknown): ConsentRecord | null => {
    if (typeof body !== 'object' || body === null) return null;
    const fields = body as Readonly<Record<string, unknown>>;
    return CustomerPhotoConsent.fieldFault(fields) === null &&
      ErasureLifecycle.fieldFault(fields) === null
      ? (fields as unknown as ConsentRecord)
      : null;
  };
  const changes: {
    customerId: CustomerId;
    before: ConsentRecord | null;
    after: ConsentRecord | null;
  }[] = [];
  for (const [key, body] of after) {
    const id = key.slice(prefix.length);
    if (!key.startsWith(prefix) || id.includes('/')) continue;
    if (before.get(key) === body) continue;
    changes.push({
      customerId: CustomerId.of(id),
      before: record(before.get(key)),
      after: record(body),
    });
  }
  return changes;
}

/** Whether `after` differs from `before` by any document. */
function wroteAny(
  before: ReadonlyMap<string, unknown>,
  after: MemoryStore,
): boolean {
  if (before.size !== after.size) return true;
  for (const [key, body] of after) if (before.get(key) !== body) return true;
  return false;
}

/** Mirror the Firestore busy-day trigger over THIS phone's commit log. */
async function offerOnChanges(
  store: MemoryStore,
  before: MemoryStore,
  policy: BookingPolicy,
  at: UtcEpochMs,
) {
  const openings = [];
  const prefix = Collections.BarberBusy + '/';
  for (const [path, body] of before) {
    if (!path.startsWith(prefix) || store.get(path) === body) continue;
    const key = BusyKey.parse(path.slice(prefix.length));
    const opening = key
      ? WaitlistOfferSystem.freed(key, body, store.get(path))
      : null;
    if (opening) openings.push(opening);
  }
  if (!openings.length) return;
  const ports: MatchWaitlistPorts = {
    ...serverPorts(store, policy, 'journey-availability'),
    nowUtcMs: pinnedNowUtcMs(at),
    loadListedCatalog: async () =>
      Result.ok({
        barbers: rowsOf<Barber>(store, Collections.Barbers),
        services: rowsOf<Service>(store, Collections.Services),
        locations: rowsOf<ShopLocation>(store, Collections.Locations),
      }),
    loadOpenWaitlist: async (date) =>
      Result.ok(
        rowsOf<WaitlistRequest>(store, Collections.WaitlistRequests).filter(
          (r) =>
            r.waitlistStatus === WaitlistStatus.Open &&
            r.localDates.includes(date),
        ),
      ),
    loadSchedule: async (id) =>
      Result.ok(
        rowsOf<BarberSchedule>(store, Collections.BarberSchedules).find(
          (s) => s.id === id,
        ) ?? null,
      ),
    loadScheduleException: async (id) =>
      Result.ok(
        rowsOf<ScheduleException>(store, Collections.ScheduleExceptions).find(
          (e) => String(e.id) === id,
        ) ?? null,
      ),
    loadBusyDay: async (id) =>
      Result.ok(
        rowsOf<BarberBusyDay>(store, Collections.BarberBusy).find(
          (d) => String(d.id) === id,
        ) ?? null,
      ),
    hasRecentNotification: async (uid, topic, id, since) =>
      Result.ok(
        inboxOf(store, uid).some(
          (message) =>
            message.notificationTopic === topic &&
            'waitlistRequestId' in message &&
            message.waitlistRequestId === id &&
            UtcEpochMs.compare(message.sentAtUtcMs, since) >= 0,
        ),
      ),
  };
  for (const opening of openings) {
    const matched = await matchWaitlist(ports)(opening);
    if (!matched.ok || matched.value.failures.length)
      console.warn('showcase: offer failed', matched);
  }
}

export async function expireOffers(
  store: MemoryStore,
  policy: BookingPolicy,
  at: UtcEpochMs,
) {
  const before = new Map(store);
  const expired = await expireWaitlistOffers({
    ...serverPorts(store, policy, 'journey-expiry'),
    nowUtcMs: pinnedNowUtcMs(at),
  })();
  if (!expired.ok) console.warn('showcase: expiry failed', expired.error);
  await offerOnChanges(store, before, policy, at);
}
