import type { VisitFeedback } from '@creativo/domains/customers/entities';
import type { RebookTrialRecord } from '@creativo/domains/analytics/entities';
import type { Identifier, Role } from '@creativo/domains/identity/components';
import { Result, type UserId } from '@creativo/domains/foundation/primitives';
import type {
  Appointment,
  DepositRecord,
} from '@creativo/domains/booking/entities';
import type { TillCall } from '@creativo/domains/booking/components';
import type {
  AppointmentNote,
  AppointmentPhoto,
  AppointmentPhotoUpload,
  ClientIntake,
  Customer,
} from '@creativo/domains/customers/entities';
import {
  Collections,
  Subcollections,
} from '@creativo/domains/contracts/entities';
import type {
  CouponGrant,
  GiftVoucher,
  InvitedFriend,
  JournalEntry,
  Referral,
} from '@creativo/domains/loyalty/entities';
import type { ImpersonationSession } from '@creativo/domains/governance/entities';
import type {
  InboxNotification,
  PushDevice,
} from '@creativo/domains/notifications/entities';
import type { Invitation, StaffInvite } from '@creativo/domains/team/entities';
import type { Otp, User } from '@creativo/domains/identity/entities';
import type {
  WaitlistOutcome,
  WaitlistRequest,
} from '@creativo/domains/waitlist/entities';
import {
  PipelineError,
  PipelineErrorCode,
  RepositoryError,
} from '@creativo/domains/contracts/errors';
import type {
  AuthEraserPorts,
  AuthRolesPorts,
  ClientFootprintPorts,
  ObjectEraserPorts,
} from '@creativo/domains/governance/ports';
import {
  type MemoryStore,
  memoryStore,
} from '@creativo/domains/contracts/testing';

/*
 * The data-subject requests' port fakes (audit-hardening Phase 3, WS-C /
 * WS-D): the in-memory footprint reads (`ClientFootprintPorts`) — over fixed
 * arrays, or over a `MemoryStore` an erasure's own commits write — and the
 * erasure's Auth and Storage fakes (`AuthRolesPorts`, `AuthEraserPorts`,
 * `ObjectEraserPorts`). The sentinel world lives in `privacy.fixtures.ts`.
 */
// ── The footprint reads ───────────────────────────────────────────────────

/** What `memoryClientFootprintPorts` reads; every collection empty when omitted. */
export type ClientFootprintState = {
  readonly records: readonly Customer[];
  readonly users: readonly User[];
  readonly visits: readonly Appointment[];
  readonly notes: readonly AppointmentNote[];
  readonly photos: readonly AppointmentPhoto[];
  readonly uploads: readonly AppointmentPhotoUpload[];
  readonly tillChanges: readonly TillCall.Entry[];
  readonly deposits: readonly DepositRecord[];
  readonly grants: readonly CouponGrant[];
  readonly vouchers: readonly GiftVoucher[];
  readonly journal: readonly JournalEntry[];
  /** Each account's inbox by its uid — the path names the owner, the body none. */
  readonly notifications: ReadonlyMap<UserId, readonly InboxNotification[]>;
  /** Each account's push devices by its uid — the path names the owner, the body none. */
  readonly pushDevices: ReadonlyMap<UserId, readonly PushDevice[]>;
  readonly waitlist: readonly WaitlistRequest[];
  readonly waitlistOutcomes: readonly WaitlistOutcome[];
  readonly invitations: readonly Invitation[];
  readonly visitFeedback: readonly VisitFeedback[];
  readonly staffInvites: readonly StaffInvite[];
  /** Each account's invited friends by its uid — the path names the inviter, the body none. */
  readonly invitedFriends: ReadonlyMap<UserId, readonly InvitedFriend[]>;
  readonly referrals: readonly Referral[];
  readonly rebookTrials: readonly RebookTrialRecord[];
  readonly clientIntakes: readonly ClientIntake[];
  /** Impersonation sessions — the erasure pseudonymises their target's `reason` (P3-RU-24). */
  readonly sessions: readonly ImpersonationSession[];
  /** Sign-in challenges — the erasure deletes those stored under the person's contact (P3-RU-21). */
  readonly otps: readonly Otp[];
};

/**
 * `ClientFootprintPorts` over the given documents, each read answering what
 * its port's comment says the query answers — the same equality, at most
 * `limit`, in the order the documents were handed over (the store promises
 * none) — and nothing guarded (every body is admitted).
 */
export function memoryClientFootprintPorts(
  state: Partial<ClientFootprintState> = {},
): ClientFootprintPorts {
  const records = state.records ?? [];
  const users = state.users ?? [];
  const visits = state.visits ?? [];
  const notes = state.notes ?? [];
  const photos = state.photos ?? [];
  return {
    loadClientRecord: async (customerId) =>
      Result.ok(records.find((record) => record.id === customerId) ?? null),
    loadProfile: async (userId) =>
      Result.ok(users.find((user) => user.id === userId) ?? null),
    listClientVisits: async (customerId, limit) =>
      Result.ok(
        visits
          .filter((visit) => visit.subjectCustomerIds.includes(customerId))
          .slice(0, limit),
      ),
    listVisitsByContact: async (contact, limit) =>
      Result.ok(
        visits
          .filter((visit) => carriesContact(visit, contact))
          .slice(0, limit),
      ),
    loadVisitNotes: async (appointmentIds) =>
      Result.ok(notes.filter((note) => appointmentIds.includes(note.id))),
    listPhotoUploadsOfClient: async (customerId, limit) =>
      Result.ok(
        (state.uploads ?? [])
          .filter((upload) => upload.clientCustomerId === customerId)
          .slice(0, limit),
      ),
    listVisitPhotoUploads: async (appointmentIds, limit) =>
      Result.ok(
        (state.uploads ?? [])
          .filter((upload) => appointmentIds.includes(upload.appointmentId))
          .slice(0, limit),
      ),
    listVisitTillChanges: async (appointmentIds, limit) =>
      Result.ok(
        (state.tillChanges ?? [])
          .filter((entry) => appointmentIds.includes(entry.appointmentId))
          .slice(0, limit),
      ),
    listClientDeposits: async (customerId, limit) =>
      Result.ok(
        (state.deposits ?? [])
          .filter((item) => item.holderCustomerId === customerId)
          .slice(0, limit),
      ),
    listPhotosOfClient: async (clientCustomerId, limit) =>
      Result.ok(
        photos
          .filter((photo) => photo.clientCustomerId === clientCustomerId)
          .slice(0, limit),
      ),
    listVisitPhotos: async (appointmentIds, limit) =>
      Result.ok(
        photos
          .filter((photo) => appointmentIds.includes(photo.appointmentId))
          .slice(0, limit),
      ),
    listClientGrants: async (customerId, limit) =>
      Result.ok(
        (state.grants ?? [])
          .filter((grant) => grant.customerId === customerId)
          .slice(0, limit),
      ),
    listClientVouchers: async (customerId, limit) =>
      Result.ok(
        (state.vouchers ?? [])
          .filter((voucher) => voucher.issuedToCustomerId === customerId)
          .slice(0, limit),
      ),
    listClientJournal: async (customerId, limit) =>
      Result.ok(
        (state.journal ?? [])
          .filter((entry) => entry.customerId === customerId)
          .slice(0, limit),
      ),
    listAccountNotifications: async (userId, limit) =>
      Result.ok((state.notifications?.get(userId) ?? []).slice(0, limit)),
    listAccountPushDevices: async (userId, limit) =>
      Result.ok((state.pushDevices?.get(userId) ?? []).slice(0, limit)),
    listAccountWaitlistOutcomes: async (userId, limit) =>
      Result.ok(
        (state.waitlistOutcomes ?? [])
          .filter((row) => row.ownerUserId === userId)
          .slice(0, limit),
      ),
    listAccountWaitlist: async (userId, limit) =>
      Result.ok(
        (state.waitlist ?? [])
          .filter((request) => request.ownerUserId === userId)
          .slice(0, limit),
      ),
    listVisitFeedback: async (customerId, limit) =>
      Result.ok(
        (state.visitFeedback ?? [])
          .filter((f) => f.subjectCustomerId === customerId)
          .slice(0, limit),
      ),
    listStaffInvites: async (userId, email, limit) =>
      Result.ok(
        (state.staffInvites ?? [])
          .filter(
            (invite) =>
              invite.inviterUserId === userId || invite.inviteeEmail === email,
          )
          .slice(0, limit),
      ),
    listAccountInvitations: async (userId, limit) =>
      Result.ok(
        (state.invitations ?? [])
          .filter((invitation) => invitation.inviterUserId === userId)
          .slice(0, limit),
      ),
    listAccountInvitedFriends: async (userId, limit) =>
      Result.ok((state.invitedFriends?.get(userId) ?? []).slice(0, limit)),
    loadRebookTrial: async (id) =>
      Result.ok(state.rebookTrials?.find((row) => row.id === id) ?? null),
    loadClientIntake: async (customerId) =>
      Result.ok(
        state.clientIntakes?.find((row) => row.id === customerId) ?? null,
      ),
    loadClientReferral: async (customerId) =>
      Result.ok(
        (state.referrals ?? []).find(
          (referral) => referral.id === customerId,
        ) ?? null,
      ),
    loadInvitedFriend: async (inviterUserId, invitedFriendId) =>
      Result.ok(
        (state.invitedFriends?.get(inviterUserId) ?? []).find(
          (friend) => friend.id === invitedFriendId,
        ) ?? null,
      ),
    listAccountSessions: async (userId, limit) =>
      Result.ok(
        (state.sessions ?? [])
          .filter((session) => session.targetUserId === userId)
          .slice(0, limit),
      ),
    listOtpsByDestination: async (destination, limit) =>
      Result.ok(
        (state.otps ?? [])
          .filter((otp) => otp.destination === destination)
          .slice(0, limit),
      ),
    listContactOtps: async (userId, limit) =>
      Result.ok(
        (state.otps ?? [])
          .filter(
            (otp) => 'contactUserId' in otp && otp.contactUserId === userId,
          )
          .slice(0, limit),
      ),
  };
}

/** `ListVisitsByContact`'s two equalities: the visit's contact phone or e-mail is the value. */
function carriesContact(visit: Appointment, contact: Identifier): boolean {
  const value: string = contact;
  return visit.contactPhone === value || visit.contactEmail === value;
}

/** Every entity stored directly under `collection` (`{collection}/{id}`), in the store's insertion order. */
function storedIn<E>(store: MemoryStore, collection: string): readonly E[] {
  const prefix = `${collection}/`;
  const out: E[] = [];
  for (const [key, body] of store) {
    if (!key.startsWith(prefix)) continue;
    const id = key.slice(prefix.length);
    if (id.includes('/')) continue;
    out.push({ id, ...body } as E);
  }
  return out;
}

/** The entity at `{collection}/{id}`, or `null`. */
function storedAt<E>(
  store: MemoryStore,
  collection: string,
  id: string,
): E | null {
  const body = store.get(`${collection}/${id}`);
  return body === undefined ? null : ({ id, ...body } as E);
}

/**
 * `ClientFootprintPorts` over a {@link MemoryStore}: every read answers what
 * the store holds NOW — the same equality and `limit` as
 * {@link memoryClientFootprintPorts}, in the store's insertion order — so an
 * erasure spec whose commits (`memoryTxPorts` over the SAME store) clear,
 * stamp and delete reads them back: the residue after a unit, a resumed
 * call's footprint, a re-sweep. Nothing guarded (every body is admitted).
 */
export function storeClientFootprintPorts(
  store: MemoryStore,
): ClientFootprintPorts {
  const listed = async <E>(
    collection: string,
    keep: (entity: E) => boolean,
    limit: number,
  ) => Result.ok(storedIn<E>(store, collection).filter(keep).slice(0, limit));
  return {
    loadClientRecord: async (customerId) =>
      Result.ok(storedAt<Customer>(store, Collections.Customers, customerId)),
    loadProfile: async (userId) =>
      Result.ok(storedAt<User>(store, Collections.Users, userId)),
    listClientVisits: (customerId, limit) =>
      listed<Appointment>(
        Collections.Appointments,
        (visit) => visit.subjectCustomerIds.includes(customerId),
        limit,
      ),
    listVisitsByContact: (contact, limit) =>
      listed<Appointment>(
        Collections.Appointments,
        (visit) => carriesContact(visit, contact),
        limit,
      ),
    loadVisitNotes: async (appointmentIds) => {
      const notes: AppointmentNote[] = [];
      for (const id of appointmentIds) {
        const note = storedAt<AppointmentNote>(
          store,
          Collections.AppointmentNotes,
          id,
        );
        if (note !== null) notes.push(note);
      }
      return Result.ok(notes);
    },
    listPhotoUploadsOfClient: (customerId, limit) =>
      listed<AppointmentPhotoUpload>(
        Collections.AppointmentPhotoUploads,
        (upload) => upload.clientCustomerId === customerId,
        limit,
      ),
    listVisitPhotoUploads: (appointmentIds, limit) =>
      listed<AppointmentPhotoUpload>(
        Collections.AppointmentPhotoUploads,
        (upload) => appointmentIds.includes(upload.appointmentId),
        limit,
      ),
    listVisitTillChanges: async (appointmentIds, limit) =>
      Result.ok(
        appointmentIds
          .flatMap((id) =>
            storedIn<TillCall.Entry>(
              store,
              `${Collections.TillRecords}/${id}/${Subcollections.TillChanges}`,
            ),
          )
          .slice(0, limit),
      ),
    listClientDeposits: (customerId, limit) =>
      listed<DepositRecord>(
        Collections.Deposits,
        (item) => item.holderCustomerId === customerId,
        limit,
      ),
    listPhotosOfClient: (clientCustomerId, limit) =>
      listed<AppointmentPhoto>(
        Collections.AppointmentPhotos,
        (photo) => photo.clientCustomerId === clientCustomerId,
        limit,
      ),
    listVisitPhotos: (appointmentIds, limit) =>
      listed<AppointmentPhoto>(
        Collections.AppointmentPhotos,
        (photo) => appointmentIds.includes(photo.appointmentId),
        limit,
      ),
    listClientGrants: (customerId, limit) =>
      listed<CouponGrant>(
        Collections.CouponGrants,
        (grant) => grant.customerId === customerId,
        limit,
      ),
    listClientVouchers: (customerId, limit) =>
      listed<GiftVoucher>(
        Collections.GiftVouchers,
        (voucher) => voucher.issuedToCustomerId === customerId,
        limit,
      ),
    listClientJournal: (customerId, limit) =>
      listed<JournalEntry>(
        Collections.ClientJournal,
        (entry) => entry.customerId === customerId,
        limit,
      ),
    listAccountNotifications: (userId, limit) =>
      listed<InboxNotification>(
        `${Collections.Users}/${userId}/${Subcollections.Notifications}`,
        () => true,
        limit,
      ),
    listAccountPushDevices: (userId, limit) =>
      listed<PushDevice>(
        `${Collections.Users}/${userId}/${Subcollections.PushDevices}`,
        () => true,
        limit,
      ),
    listAccountWaitlistOutcomes: (userId, limit) =>
      listed<WaitlistOutcome>(
        Collections.WaitlistOutcomes,
        (row) => row.ownerUserId === userId,
        limit,
      ),
    listAccountWaitlist: (userId, limit) =>
      listed<WaitlistRequest>(
        Collections.WaitlistRequests,
        (request) => request.ownerUserId === userId,
        limit,
      ),
    listVisitFeedback: (customerId, limit) =>
      listed<VisitFeedback>(
        Collections.VisitFeedback,
        (f) => f.subjectCustomerId === customerId,
        limit,
      ),
    listStaffInvites: (userId, email, limit) =>
      listed<StaffInvite>(
        Collections.StaffInvites,
        (invite) =>
          invite.inviterUserId === userId || invite.inviteeEmail === email,
        limit,
      ),
    listAccountInvitations: (userId, limit) =>
      listed<Invitation>(
        Collections.Invitations,
        (invitation) => invitation.inviterUserId === userId,
        limit,
      ),
    listAccountInvitedFriends: (userId, limit) =>
      listed<InvitedFriend>(
        `${Collections.Users}/${userId}/${Subcollections.InvitedFriends}`,
        () => true,
        limit,
      ),
    loadClientReferral: async (customerId) =>
      Result.ok(storedAt<Referral>(store, Collections.Referrals, customerId)),
    loadRebookTrial: async (id) =>
      Result.ok(
        storedAt<RebookTrialRecord>(store, Collections.RebookTrials, id),
      ),
    loadClientIntake: async (customerId) =>
      Result.ok(
        storedAt<ClientIntake>(store, Collections.ClientIntakes, customerId),
      ),
    loadInvitedFriend: async (inviterUserId, invitedFriendId) =>
      Result.ok(
        storedAt<InvitedFriend>(
          store,
          `${Collections.Users}/${inviterUserId}/${Subcollections.InvitedFriends}`,
          invitedFriendId,
        ),
      ),
    listAccountSessions: (userId, limit) =>
      listed<ImpersonationSession>(
        Collections.ImpersonationSessions,
        (session) => session.targetUserId === userId,
        limit,
      ),
    listOtpsByDestination: (destination, limit) =>
      listed<Otp>(
        Collections.Otps,
        (otp) => otp.destination === destination,
        limit,
      ),
    listContactOtps: (userId, limit) =>
      listed<Otp>(
        Collections.Otps,
        (otp) => 'contactUserId' in otp && otp.contactUserId === userId,
        limit,
      ),
  };
}

/**
 * A {@link MemoryStore} holding the state's documents at their paths — each
 * body the entity minus `id` (Law 5), an inbox under
 * `users/{uid}/notifications`, the push devices under
 * `users/{uid}/pushDevices` and the invited friends under
 * `users/{uid}/invitedFriends` — for {@link storeClientFootprintPorts} and
 * the `memoryTxPorts` of the same spec.
 */
export function footprintStoreOf(
  state: Partial<ClientFootprintState>,
): MemoryStore {
  const store = memoryStore();
  const put = (
    collection: string,
    entities: readonly { readonly id: string }[] | undefined,
  ): void => {
    for (const { id, ...body } of entities ?? []) {
      store.set(`${collection}/${id}`, body);
    }
  };
  put(Collections.Customers, state.records);
  put(Collections.Users, state.users);
  put(Collections.Appointments, state.visits);
  put(Collections.AppointmentNotes, state.notes);
  put(Collections.AppointmentPhotos, state.photos);
  put(Collections.AppointmentPhotoUploads, state.uploads);
  put(Collections.Deposits, state.deposits);
  for (const entry of state.tillChanges ?? []) {
    store.set(
      `${Collections.TillRecords}/${entry.appointmentId}/${Subcollections.TillChanges}/${entry.operationId}`,
      entry,
    );
  }
  put(Collections.CouponGrants, state.grants);
  put(Collections.GiftVouchers, state.vouchers);
  put(Collections.ClientJournal, state.journal);
  for (const [userId, inbox] of state.notifications ?? []) {
    put(
      `${Collections.Users}/${userId}/${Subcollections.Notifications}`,
      inbox,
    );
  }
  for (const [userId, devices] of state.pushDevices ?? []) {
    put(
      `${Collections.Users}/${userId}/${Subcollections.PushDevices}`,
      devices,
    );
  }
  put(Collections.WaitlistRequests, state.waitlist);
  put(Collections.WaitlistOutcomes, state.waitlistOutcomes);
  put(Collections.RebookTrials, state.rebookTrials);
  put(Collections.ClientIntakes, state.clientIntakes);
  put(Collections.Invitations, state.invitations);
  put(Collections.VisitFeedback, state.visitFeedback);
  put(Collections.StaffInvites, state.staffInvites);
  for (const [userId, friends] of state.invitedFriends ?? []) {
    put(
      `${Collections.Users}/${userId}/${Subcollections.InvitedFriends}`,
      friends,
    );
  }
  put(Collections.Referrals, state.referrals);
  put(Collections.ImpersonationSessions, state.sessions);
  put(Collections.Otps, state.otps);
  return store;
}

// ── The erasure's Auth and Storage ────────────────────────────────────────

/**
 * The Firebase Auth users and Storage objects an erasure reaches (WS-D),
 * data only, mutated IN PLACE by the eraser doubles, and ONE ordered log of
 * every call those doubles answered (`loadAuthRoles:<uid>`,
 * `deleteAuthUser:<uid>`, `deleteStoredObject:<path>`,
 * `deleteStoredPrefix:<prefix>`, `clearStoredLabel:<path>`) — a spec may
 * push its own entries (a wrapped commit) into the same log to read the
 * order of the erasure's impure steps.
 */
export type ErasureStores = {
  /** Each existing Auth user's custom-claim roles (`[]` for a client's). */
  readonly authUsers: Map<UserId, readonly Role[]>;
  /** Every existing Storage object path. */
  readonly objects: Set<string>;
  /** The `clientLabel` custom metadata of the objects that carry one, by path. */
  readonly labels: Map<string, string>;
  readonly calls: string[];
};

/** What the eraser doubles fail — each a code-only failure, never a value. */
export type ErasureStoresScript = {
  /** `loadAuthRoles` answers `PIPELINE_UNAVAILABLE` (`auth/internal-error`). */
  readonly authRolesFailing?: boolean;
  /** `deleteAuthUser` answers `PIPELINE_UNAVAILABLE` (`auth/internal-error`). */
  readonly authDeleteFailing?: boolean;
  /**
   * Object paths whose delete or label clear answers
   * `REPOSITORY_WRITE_FAILED` (`storage/internal`) — a prefix delete fails
   * when it would reach one.
   */
  readonly failingPaths?: readonly string[];
};

/** The stores an erasure starts from — no Auth user, no object and no label when omitted. */
export function memoryErasureStores(
  seed: {
    readonly authUsers?: ReadonlyMap<UserId, readonly Role[]>;
    readonly objects?: Iterable<string>;
    readonly labels?: ReadonlyMap<string, string>;
  } = {},
): ErasureStores {
  return {
    authUsers: new Map(seed.authUsers ?? []),
    objects: new Set(seed.objects ?? []),
    labels: new Map(seed.labels ?? []),
    calls: [],
  };
}

/** The SDK code the Auth doubles fail with — a code, never a message. */
const AUTH_FAILURE = PipelineError.of(
  PipelineErrorCode.Unavailable,
  null,
  'auth/internal-error',
  null,
);

/** `AuthRolesPorts` — the Auth user's claim roles, `null` when it does not exist. */
export function memoryAuthRolesPorts(
  stores: ErasureStores,
  script: ErasureStoresScript = {},
): AuthRolesPorts {
  return {
    loadAuthRoles: async (userId) => {
      stores.calls.push(`loadAuthRoles:${userId}`);
      if (script.authRolesFailing === true) return Result.err(AUTH_FAILURE);
      return Result.ok(stores.authUsers.get(userId) ?? null);
    },
  };
}

/** `AuthEraserPorts` — deletes the Auth user; one already gone answers ok (`auth/user-not-found`). */
export function memoryAuthEraserPorts(
  stores: ErasureStores,
  script: ErasureStoresScript = {},
): AuthEraserPorts {
  return {
    deleteAuthUser: async (userId) => {
      stores.calls.push(`deleteAuthUser:${userId}`);
      if (script.authDeleteFailing === true) return Result.err(AUTH_FAILURE);
      stores.authUsers.delete(userId);
      return Result.ok(undefined);
    },
  };
}

/**
 * `ObjectEraserPorts` — one object deleted by its path (one already gone is
 * ok), every object under a prefix (answering how many were listed), or one
 * object's `clientLabel` cleared (no label, or no object, is ok).
 */
export function memoryObjectEraserPorts(
  stores: ErasureStores,
  script: ErasureStoresScript = {},
): ObjectEraserPorts {
  const failing = script.failingPaths ?? [];
  const failure = (path: string) =>
    Result.err(RepositoryError.writeFailed(path, 'storage/internal'));
  return {
    deleteStoredObject: async (path) => {
      stores.calls.push(`deleteStoredObject:${path}`);
      if (failing.includes(path)) return failure(path);
      stores.objects.delete(path);
      stores.labels.delete(path);
      return Result.ok(undefined);
    },
    clearStoredLabel: async (path) => {
      stores.calls.push(`clearStoredLabel:${path}`);
      if (failing.includes(path)) return failure(path);
      stores.labels.delete(path);
      return Result.ok(undefined);
    },
    deleteStoredPrefix: async (prefix) => {
      stores.calls.push(`deleteStoredPrefix:${prefix}`);
      const listed = [...stores.objects].filter((path) =>
        path.startsWith(prefix),
      );
      if (listed.some((path) => failing.includes(path))) return failure(prefix);
      for (const path of listed) {
        stores.objects.delete(path);
        stores.labels.delete(path);
      }
      return Result.ok(listed.length);
    },
  };
}
