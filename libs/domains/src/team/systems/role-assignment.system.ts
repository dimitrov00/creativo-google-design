import {
  AccountLifecycle,
  Registration,
  Role,
  Roles,
} from '@creativo/domains/identity/components';
import {
  BarberLinkChange,
  BarberLinkRequest,
  type RolesCall,
  type StaffLevel,
  type TeamMember,
  TeamMemberStatus,
  StaffLink,
  StaffPolicy,
} from '@creativo/domains/team/components';
import { type DocPath, WriteOp } from '@creativo/domains/contracts/components';
import {
  type BarberId,
  type OperationId,
  type OtpId,
  Result,
  type UserId,
  type UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { GovernanceError } from '@creativo/domains/governance/errors';
import {
  BARBER_LINK_DOC,
  Collections,
  STAFF_PERMISSIONS_DOC,
  Subcollections,
} from '@creativo/domains/contracts/entities';
import type { BarberLink } from '@creativo/domains/team/entities';
import type { ContactLock, User } from '@creativo/domains/identity/entities';
import { StaffPolicySystem } from './staff-policy.system';

/**
 * An admitted roles change (security hardening S-WS-E): the target's
 * stored set's known roles (`rolesFrom` — `Roles.known`: each once, stored
 * order, an unknown string dropped, as `AuditSystem.profileTagDelta` reads
 * a side), the set the call writes (deduplicated, dictionary order) and
 * whether the two differ, and the barber link it leaves
 * ({@link BarberLinkAssignment}). Neither changed writes nothing (the
 * pipeline still revokes, S-L-15).
 */
export type RoleAssignment = {
  readonly rolesFrom: readonly Role[];
  readonly rolesTo: readonly Role[];
  readonly rolesChanged: boolean;
} & BarberLinkAssignment;

/**
 * The barber-link half of an admitted roles change (staff analytics,
 * "Which barber the caller is"): the account's stored link
 * (`StaffLink.of` — an absent field is `null`), the link after the call,
 * whether the two differ, and the lock writes that follow — `lockReleased`
 * the record whose lock (`barbers/{id}/restricted/link`) is deleted (only a
 * lock that names this account: another account's lock is never touched),
 * `lockTaken` the record whose lock is written naming this account. Both
 * `null` when the link is unchanged.
 */
export type BarberLinkAssignment = {
  readonly linkedBarberIdFrom: BarberId | null;
  readonly linkedBarberIdTo: BarberId | null;
  readonly linkChanged: boolean;
  readonly lockReleased: BarberId | null;
  readonly lockTaken: BarberId | null;
};

/**
 * What `setRoles`' transaction read for the link (staff analytics): whether
 * the barber record a `SET` names exists (`barbers/{id}`; `false` without
 * a `SET`), that record's lock, and the lock of the record the account is
 * linked to today (`null` when absent or unlinked; the same document as
 * `requestedLock` when the two records are one).
 */
export type BarberLinkFacts = {
  readonly requestedBarberExists: boolean;
  readonly requestedLock: BarberLink | null;
  readonly currentLock: BarberLink | null;
};

/**
 * A requested set against the stored one ({@link RoleAssignmentSystem.changeOf}):
 * the requested set normalised (each role once, dictionary order), whether
 * it differs from the stored set as a SET, and whether it is empty.
 */
export type RoleChange = {
  readonly rolesTo: readonly Role[];
  readonly rolesChanged: boolean;
  readonly rolesEmpty: boolean;
};

/**
 * The barber link the staff client card's picker asks for, against the
 * stored link and the set Save would send ({@link RoleAssignmentSystem.cardLinkOf}).
 */
export type CardLinkChange = {
  /** What `setRoles` is sent for the link. */
  readonly linkRequest: BarberLinkRequest;
  /** The request changes the stored link. */
  readonly linkChanged: boolean;
  /** The barber role is being granted with no barber record picked — Save waits for one. */
  readonly linkMissing: boolean;
  /** The set Save would send holds the barber role, so the picker shows. */
  readonly linkOffered: boolean;
};

/** No link asked for and none missing — a card that does not touch the link. */
const NO_LINK_CHANGE: CardLinkChange = {
  linkRequest: BarberLinkRequest.KEEP,
  linkChanged: false,
  linkMissing: false,
  linkOffered: false,
};

/** The staff roles an account's page may tick, dictionary order ({@link RoleAssignmentSystem.teamTicksOf}). */
const TEAM_TICKS: readonly Role[] = [
  Role.Barber,
  Role.Receptionist,
  Role.ContentManager,
  Role.Admin,
];

/**
 * The roles the Team page's ＋ gives a registered account, dictionary order
 * ({@link RoleAssignmentSystem.TEAM_ADDITIONS}): every team tick but
 * `barber`, which is given by linking a barber record.
 */
const TEAM_ADDITIONS: readonly Role[] = TEAM_TICKS.filter(
  (role) => role !== Role.Barber,
);

/** Whether `value` is one of `list` — typed `string`, so a narrower list needs no cast. */
function holds(list: readonly string[], value: string): boolean {
  return list.includes(value);
}

/**
 * `held` normalised: the roles of the dictionary it holds, each once, in
 * dictionary order (`Roles.ALL`) — an unrecognised string is no role and is
 * dropped. One scan of the six-role dictionary.
 */
function normalised(held: readonly string[]): readonly Role[] {
  const out: Role[] = [];
  for (let i = 0; i < Roles.ALL.length; i++) {
    const role = Roles.ALL[i] as Role;
    if (holds(held, role)) out.push(role);
  }
  return out;
}

/** Whether two normalised sets are equal (same dictionary order, so index by index). */
function sameSet(a: readonly Role[], b: readonly Role[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/**
 * The subject guards `decide` and `offerOf` share: a stored account, not
 * erased, registered, holding no `sysadmin` — asked in that order (the
 * impersonation target's order, S-RU-5), the first failing answer alone.
 * Answers the stored account itself, never a copy.
 */
function admitTarget(
  target: User | null,
  targetUserId: UserId,
): Result<User, GovernanceError> {
  if (target === null) {
    return Result.err(GovernanceError.rolesTargetNotFound(targetUserId));
  }
  if (AccountLifecycle.isErased(target)) {
    return Result.err(GovernanceError.rolesTargetErased(targetUserId));
  }
  if (!Registration.isRegistered(target)) {
    return Result.err(GovernanceError.rolesTargetNotRegistered(targetUserId));
  }
  if (holds(target.roles, Role.Sysadmin)) {
    return Result.err(GovernanceError.rolesTargetSysadmin(targetUserId));
  }
  return Result.ok(target);
}

/**
 * The admin's roles change, decided (security hardening S-WS-E: S-RU-11,
 * S-RU-14, S-L-15, S-L-18). Pure: the pipeline reads `users/{caller}` and
 * `users/{target}` inside its commit and asks; the card asks
 * {@link RoleAssignmentSystem.offerOf} / `changeOf` / `saveOf` inside
 * `computed()`. The caller's block is a T2 row (an expiry compared in
 * elapsed real time, `AccountLifecycle.isBlockedAt`): `nowUtcMs`, never the
 * shop clock — an account has no location.
 *
 * THE LAST-ADMIN INVARIANT (S-RU-11) holds by construction: only a caller
 * whose STORED roles hold `Roles.ASSIGN` (`admin`) and who is not blocked
 * at `nowUtcMs` is admitted, and on their own account only with a set
 * that still holds a `Roles.ASSIGN` role (staff permissions P9: an owner
 * who cuts hair adds `barber` and a link to their own account) — so after
 * every admitted plan the caller is still an admin, and the shop can never
 * lose its last admin through `setRoles` (the property spec proves it over
 * every caller × target × requested set). Should `ASSIGN` ever widen beyond
 * the admin, this invariant becomes a coded refusal in `decide`.
 */
export const RoleAssignmentSystem = {
  policyPath: [
    Collections.Settings,
    STAFF_PERMISSIONS_DOC,
    Collections.StaffPolicy,
    'current',
  ] as const,

  scopesPath(id: UserId): DocPath {
    return [
      Collections.Settings,
      STAFF_PERMISSIONS_DOC,
      Collections.MemberScopes,
      id,
    ];
  },

  /** Keep restrictions across partial withdrawals. Admins have no configurable
   * levels, so promotion also ends their membership in staff policies. */
  leavesPolicy(target: User | null, requested: readonly Role[]): boolean {
    return (
      target !== null &&
      ((Roles.isStaff(target.roles) && !Roles.isStaff(requested)) ||
        (!Roles.assignsRoles(target.roles) && Roles.assignsRoles(requested)))
    );
  },

  /** Remove a departing or newly privileged account from every group
   * and personal entry. Never restore an old grant on a later rehire.
   * Advance the directory revision to invalidate any pending owner edit. */
  clearPolicy(
    id: UserId,
    directory: StaffPolicy | null,
    hasMemberScopes: boolean,
    revision: OperationId,
  ): readonly WriteOp[] {
    const writes: WriteOp[] = [];
    if (hasMemberScopes)
      writes.push(WriteOp.remove(RoleAssignmentSystem.scopesPath(id)));
    const current = StaffPolicy.read(directory);
    if (
      !current ||
      !current.policies.some((entry) => entry.memberUserIds.includes(id))
    )
      return writes;
    const { policies } = StaffPolicySystem.withoutMembers(current, [id]);
    writes.push(
      WriteOp.set(RoleAssignmentSystem.policyPath, {
        policies,
        policyRevision: revision,
      }),
    );
    return writes;
  },

  /** A removed staff claim must stop working immediately, even when the
   * person's remaining roles still include staff. The owner keeps the
   * existing self-edit exception (P9). */
  withdrawsStaffAccess(
    caller: UserId,
    target: User | null,
    requested: readonly Role[],
  ): boolean {
    return (
      target !== null &&
      caller !== target.id &&
      target.roles.some(
        (role) => Roles.isStaffRole(role) && !requested.includes(role),
      )
    );
  },

  /** Never give a stale contact transfer rollback rights over a newer account. */
  transferMatches(account: User | null, transfer: ContactLock | null): boolean {
    return (
      account !== null &&
      transfer !== null &&
      transfer.id === account.id &&
      transfer.previousRevision === (account.sessionRevision ?? null)
    );
  },

  /**
   * The roles change one admin may make: the caller's STORED roles hold
   * `Roles.ASSIGN` and the caller is not blocked at `nowUtcMs` (an erased
   * account included) — else `GOVERNANCE_ROLES_FORBIDDEN`; the target
   * exists, is not `ERASED`, is `REGISTERED` and holds no `sysadmin` (the
   * four target codes, in that order); the requested set is non-empty and
   * inside `Roles.ASSIGNABLE` (else `GOVERNANCE_ROLES_INVALID` — an unknown
   * string or the sysadmin alike), normalised to dictionary order; and a
   * caller's OWN account takes only a set that still holds a
   * `Roles.ASSIGN` role (else `GOVERNANCE_ROLES_SELF`: nobody takes the
   * admin role from themself — staff permissions P9). The same set as
   * stored is admitted with `rolesChanged: false`. The barber link is then
   * decided on the admitted set ({@link RoleAssignmentSystem.linkOf}: its
   * four refusals come after every rule above). `rolesFrom` is the stored
   * set's known roles (`Roles.known`: each once, stored order, an unknown
   * string dropped) — `users` has no read guard, so a console-written array
   * is read raw, and the audit row's closed `Role[]` tags must not carry it.
   */
  decide(
    input: {
      readonly callerUserId: UserId;
      readonly caller: User | null;
      readonly target: User | null;
      readonly targetUserId: UserId;
      readonly requestedRoles: readonly Role[];
      readonly linkRequest: BarberLinkRequest;
      readonly linkFacts: BarberLinkFacts;
      readonly nowUtcMs: UtcEpochMs;
    },
    guard: RolesCall.WireGuard = {},
  ): Result<RoleAssignment, GovernanceError> {
    const caller = input.caller;
    if (
      caller === null ||
      !Roles.assignsRoles(caller.roles) ||
      AccountLifecycle.isBlockedAt(caller, input.nowUtcMs)
    ) {
      return Result.err(GovernanceError.rolesForbidden(input.callerUserId));
    }
    const target = admitTarget(input.target, input.targetUserId);
    if (!target.ok) return target;
    // Compare the reviewed account inside every transaction attempt. A
    // missing half of the snapshot cannot turn a guarded edit into a blind one.
    const { expectedRoles, expectedLinkedBarberId } = guard;
    if (expectedRoles !== undefined || expectedLinkedBarberId !== undefined) {
      if (
        expectedRoles === undefined ||
        expectedLinkedBarberId !== StaffLink.of(target.value).linkedBarberId ||
        !sameSet(normalised(expectedRoles), normalised(target.value.roles))
      )
        return Result.err(GovernanceError.rolesInvalid());
    }
    const requested = input.requestedRoles;
    if (requested.length === 0) {
      return Result.err(GovernanceError.rolesInvalid());
    }
    for (let i = 0; i < requested.length; i++) {
      if (!holds(Roles.ASSIGNABLE, requested[i] as string)) {
        return Result.err(GovernanceError.rolesInvalid());
      }
    }
    const change = RoleAssignmentSystem.changeOf(target.value.roles, requested);
    // One's own account: only a set that still assigns roles — the caller
    // is an admin after every admitted plan (the last-admin invariant).
    if (
      input.targetUserId === input.callerUserId &&
      !Roles.assignsRoles(change.rolesTo)
    ) {
      return Result.err(GovernanceError.rolesSelf(input.callerUserId));
    }
    const link = RoleAssignmentSystem.linkOf({
      target: target.value,
      targetUserId: input.targetUserId,
      rolesTo: change.rolesTo,
      linkRequest: input.linkRequest,
      facts: input.linkFacts,
    });
    if (!link.ok) return link;
    if (
      guard.requireUnchanged &&
      (change.rolesChanged || link.value.linkChanged)
    ) {
      return Result.err(GovernanceError.rolesInvalid());
    }
    return Result.ok({
      rolesFrom: Roles.known(target.value.roles),
      rolesTo: change.rolesTo,
      rolesChanged: change.rolesChanged,
      ...link.value,
    });
  },

  /**
   * The barber link an admitted roles change leaves (staff analytics,
   * "Which barber the caller is"), on the account as stored and the set the
   * call writes (`rolesTo`, normalised). The design's decision table:
   *
   * - `SET` on an account that will not hold `barber` after the call →
   *   `GOVERNANCE_ROLES_LINK_WITHOUT_BARBER` (removing the role and setting
   *   a link in one call included);
   * - `SET` naming a record with no `barbers/{id}` document →
   *   `GOVERNANCE_ROLES_BARBER_UNKNOWN`;
   * - `SET` naming a record whose lock names another account →
   *   `GOVERNANCE_ROLES_BARBER_ALREADY_LINKED` — THE LOCK DECIDES: a
   *   blocked or erased holder still holds it until its link is cleared
   *   (removing its barber role clears it), and a lock already naming this
   *   account is no conflict;
   * - `barber` added without a `SET` (`KEEP` or `CLEAR`) →
   *   `GOVERNANCE_ROLES_BARBER_LINK_REQUIRED`;
   * - `barber` not held after the call (removed, or never held) → the link
   *   is cleared, whatever a `KEEP` or `CLEAR` asked;
   * - otherwise `SET` links the record, `CLEAR` releases the link ("barber,
   *   not linked") and `KEEP` leaves it as stored.
   *
   * The same link as stored is `linkChanged: false` and plans no lock
   * write, so a retry of a committed change finds nothing to do. A changed
   * link releases the old record's lock when that lock names this account,
   * and takes the new record's lock.
   */
  linkOf(input: {
    readonly target: User;
    readonly targetUserId: UserId;
    readonly rolesTo: readonly Role[];
    readonly linkRequest: BarberLinkRequest;
    readonly facts: BarberLinkFacts;
  }): Result<BarberLinkAssignment, GovernanceError> {
    const from = StaffLink.of(input.target).linkedBarberId;
    const willBeBarber = holds(input.rolesTo, Role.Barber);
    const wasBarber = holds(input.target.roles, Role.Barber);
    const request = input.linkRequest;
    let to: BarberId | null;
    if (request.barberLinkChange === BarberLinkChange.Set) {
      if (!willBeBarber) {
        return Result.err(
          GovernanceError.rolesLinkWithoutBarber(input.targetUserId),
        );
      }
      if (!input.facts.requestedBarberExists) {
        return Result.err(
          GovernanceError.rolesBarberUnknown(request.linkedBarberId),
        );
      }
      const lock = input.facts.requestedLock;
      if (lock !== null && lock.linkedUserId !== input.targetUserId) {
        return Result.err(
          GovernanceError.rolesBarberAlreadyLinked(request.linkedBarberId),
        );
      }
      to = request.linkedBarberId;
    } else if (!willBeBarber) {
      to = null;
    } else if (!wasBarber) {
      return Result.err(
        GovernanceError.rolesBarberLinkRequired(input.targetUserId),
      );
    } else {
      to = request.barberLinkChange === BarberLinkChange.Clear ? null : from;
    }
    const linkChanged = to !== from;
    const current = input.facts.currentLock;
    return Result.ok({
      linkedBarberIdFrom: from,
      linkedBarberIdTo: to,
      linkChanged,
      lockReleased:
        linkChanged &&
        from !== null &&
        current !== null &&
        current.linkedUserId === input.targetUserId
          ? from
          : null,
      lockTaken: linkChanged ? to : null,
    });
  },

  /** `barbers/{barberId}/restricted/link` — the record's account lock. */
  lockPathOf(barberId: BarberId): DocPath {
    return [
      Collections.Barbers,
      barberId,
      Subcollections.Restricted,
      BARBER_LINK_DOC,
    ];
  },

  /**
   * The document writes of an admitted change, without its audit row
   * (which the pipeline plans beside them, under its digest): the
   * account's changed fields on `users/{uid}` — `profileEditedAtUtcMs`
   * first, the marker the profile trigger reads so the pipeline's own row
   * is the only one (S-RU-12), then `roles` and `linkedBarberId` each only
   * when it moved — then the old record's lock released and the new one's
   * taken. A change that moves neither roles nor link writes no account
   * field; a lock is still released or taken when the assignment says so.
   */
  writesOf(
    targetUserId: UserId,
    assignment: RoleAssignment,
    nowUtcMs: UtcEpochMs,
    sessionRevision: OtpId | null = null,
    transferRevisionMatches = false,
  ): readonly WriteOp[] {
    const out: WriteOp[] = [];
    if (assignment.rolesChanged || assignment.linkChanged) {
      const fields: Record<string, unknown> = {
        profileEditedAtUtcMs: nowUtcMs,
      };
      if (assignment.rolesChanged) fields['roles'] = assignment.rolesTo;
      if (sessionRevision !== null) fields['sessionRevision'] = sessionRevision;
      if (assignment.linkChanged) {
        fields['linkedBarberId'] = assignment.linkedBarberIdTo;
      }
      out.push(WriteOp.update([Collections.Users, targetUserId], fields));
      // Invalidate an in-flight proof while retaining the ability to
      // roll back a provider write when its exclusive lease expires.
      if (sessionRevision !== null && transferRevisionMatches) {
        out.push(
          WriteOp.update([Collections.ContactTransfers, targetUserId], {
            previousRevision: sessionRevision,
          }),
        );
      }
    }
    if (assignment.lockReleased !== null) {
      out.push(
        WriteOp.remove(
          RoleAssignmentSystem.lockPathOf(assignment.lockReleased),
        ),
      );
    }
    if (assignment.lockTaken !== null) {
      const lock: { readonly linkedUserId: UserId } = {
        linkedUserId: targetUserId,
      };
      out.push(
        WriteOp.set(
          RoleAssignmentSystem.lockPathOf(assignment.lockTaken),
          lock,
        ),
      );
    }
    return out;
  },

  /**
   * What the close of a barber record's working period does to the
   * account linked to it (team onboarding D10) — never asked of `decide`,
   * which judges a person's request; this is a consequence, and nobody is
   * asking:
   *
   * - **the roles**: the stored set without every staff role
   *   (`Roles.STAFF`), a `client` for one left with nothing. An account
   *   that assigns roles, or the vendor's, is left as it is: the shop
   *   never loses its last admin to a schedule (S-RU-11), and the owner
   *   takes that role away by hand;
   * - **the link**: cleared when it names this record, left alone when it
   *   names another;
   * - **the lock**: this record's, released.
   *
   * The stored set's known roles in `rolesFrom`, as `decide` reads them.
   */
  departureOf(account: User, barberId: BarberId): RoleAssignment {
    const stored = normalised(account.roles);
    const keeps =
      Roles.assignsRoles(account.roles) || holds(account.roles, Role.Sysadmin);
    const left = stored.filter((role) => !holds(Roles.STAFF, role));
    const rolesTo = keeps ? stored : left.length === 0 ? [Role.Client] : left;
    const from = StaffLink.of(account).linkedBarberId;
    const to = from === barberId ? null : from;
    return {
      rolesFrom: Roles.known(account.roles),
      rolesTo,
      rolesChanged: !sameSet(stored, rolesTo),
      linkedBarberIdFrom: from,
      linkedBarberIdTo: to,
      linkChanged: to !== from,
      lockReleased: barberId,
      lockTaken: null,
    };
  },

  /**
   * What `setRoles` is sent to link an account to a barber record, or to
   * release it — the owner's own («Това съм аз» · «Не съм аз», staff
   * permissions P9) and someone else's («Свържи профил» · «Откачи
   * профила», team onboarding D8) alike: with a record, the stored set
   * plus `barber` and a `SET` link to it; with `null`, the stored set
   * without `barber` and a `CLEAR` — the exact inverse, so the two undo
   * each other. An account left with no role at all is a `client` again:
   * `setRoles` takes no empty set. The set is normalised as `decide`
   * normalises it; `decide` still judges the call.
   */
  recordLinkOf(
    stored: readonly Role[],
    barberId: BarberId | null,
  ): { readonly roles: readonly Role[]; readonly link: BarberLinkRequest } {
    const kept = stored.filter((role) => role !== Role.Barber);
    if (barberId !== null) {
      return {
        roles: normalised([...kept, Role.Barber]),
        link: BarberLinkRequest.set(barberId),
      };
    }
    const left = normalised(kept);
    return {
      roles: left.length === 0 ? [Role.Client] : left,
      link: BarberLinkRequest.CLEAR,
    };
  },

  /** Remove one membership only. A chair is unlinked, never closed.
   * A final staff role returns the account to client access. */
  removalOf(
    member: TeamMember,
    level: StaffLevel,
    viewer: UserId | null,
  ): RolesCall | null {
    const targetUserId = member.memberUserId;
    const stored = member.memberRoles;
    if (
      !viewer ||
      !targetUserId ||
      targetUserId === viewer ||
      !member.memberAccountName ||
      member.teamMemberStatus === TeamMemberStatus.Departed ||
      !stored.includes(level) ||
      !StaffPolicySystem.editable(stored)
    )
      return null;
    const snapshot = {
      targetUserId,
      expectedRoles: stored,
      expectedLinkedBarberId:
        member.teamMemberStatus === TeamMemberStatus.RoleOnly
          ? null
          : member.barberId,
    };
    if (level === Role.Barber) {
      const change = RoleAssignmentSystem.recordLinkOf(stored, null);
      return { ...snapshot, roles: change.roles, ...change.link };
    }
    const kept = normalised(stored.filter((role) => role !== level));
    return {
      ...snapshot,
      roles: kept.length ? kept : [Role.Client],
      ...BarberLinkRequest.KEEP,
    };
  },

  /** A revoke failed after commit. Expect the resulting set and chair,
   * never the original snapshot. A KEEP from a caller without a snapshot
   * can still retry safely because the server refuses any write. */
  sessionRetryOf(call: RolesCall): RolesCall {
    const expectedLinkedBarberId =
      call.barberLinkChange === BarberLinkChange.Keep &&
      call.roles.includes(Role.Barber)
        ? call.expectedLinkedBarberId
        : call.linkedBarberId;
    if (expectedLinkedBarberId === undefined)
      return { ...call, requireUnchanged: true };
    return {
      ...call,
      expectedRoles: call.roles,
      expectedLinkedBarberId,
      requireUnchanged: true,
    };
  },

  /**
   * The accounts a barber record may be linked to, out of a lookup's
   * answer and in its order (team onboarding D8, «Свържи профил»): each
   * one the card would offer «Роли» on ({@link RoleAssignmentSystem.offerOf}
   * — stored, `REGISTERED`, not `ERASED`, no `sysadmin`, and not the
   * viewer, whose own door is «Това съм аз»), not blocked at `nowUtcMs`
   * (a T2 row, as the caller's block is), and linked to no record yet: a
   * link moves by being released first, never by being taken over. The
   * accounts themselves, never copies; the server stays the authority.
   */
  linkCandidatesOf(input: {
    readonly viewerUserId: UserId;
    readonly viewerRoles: readonly Role[];
    readonly accounts: readonly User[];
    readonly nowUtcMs: UtcEpochMs;
  }): readonly User[] {
    const candidates: User[] = [];
    for (let i = 0; i < input.accounts.length; i++) {
      const account = input.accounts[i] as User;
      if (
        RoleAssignmentSystem.offerOf(
          input.viewerUserId,
          input.viewerRoles,
          account,
        ) &&
        !AccountLifecycle.isBlockedAt(account, input.nowUtcMs) &&
        StaffLink.of(account).linkedBarberId === null
      ) {
        candidates.push(account);
      }
    }
    return candidates;
  },

  /**
   * The roles the Team page's ＋ gives a registered account (team
   * onboarding D8, «Добави в екипа»): the front desk, the content editor
   * and the admin. Never `barber` — a barber is a record clients book, and
   * an account becomes one by being linked to it («Свържи профил») — and
   * never the vendor's `sysadmin`.
   */
  TEAM_ADDITIONS,

  /**
   * What the Team page's ＋ offers the person looking, as roles in
   * dictionary order: `barber` — a new barber record — for whoever adds
   * records (`TEAM_MANAGE`), then every addition
   * ({@link RoleAssignmentSystem.TEAM_ADDITIONS}) for whoever assigns
   * roles. Nothing for someone who does neither.
   */
  teamAddOffersOf(viewer: {
    readonly addsRecords: boolean;
    readonly assignsRoles: boolean;
  }): readonly Role[] {
    return [
      ...(viewer.addsRecords ? [Role.Barber] : []),
      ...(viewer.assignsRoles ? TEAM_ADDITIONS : []),
    ];
  },

  /**
   * The accounts `role` may be given to, out of a lookup's answer and in
   * its order («Добави в екипа»): each one the card would offer «Роли» on
   * ({@link RoleAssignmentSystem.offerOf} — stored, `REGISTERED`, not
   * `ERASED`, no `sysadmin`, and not the viewer, whose own roles are not
   * changed from a list), not blocked at `nowUtcMs` (a T2 row), not
   * holding the role already, and not one that assigns roles
   * (`Roles.assignsRoles`): an admin already does everything a role
   * gives. An account on the team under another role is one of them: a
   * barber may also run the front desk. Nobody for a role that is no
   * addition. The accounts themselves, never copies; the server stays the
   * authority.
   */
  additionCandidatesOf(input: {
    readonly viewerUserId: UserId;
    readonly viewerRoles: readonly Role[];
    readonly accounts: readonly User[];
    readonly role: Role;
    readonly nowUtcMs: UtcEpochMs;
  }): readonly User[] {
    const candidates: User[] = [];
    if (!holds(TEAM_ADDITIONS, input.role)) return candidates;
    for (let i = 0; i < input.accounts.length; i++) {
      const account = input.accounts[i] as User;
      if (
        RoleAssignmentSystem.offerOf(
          input.viewerUserId,
          input.viewerRoles,
          account,
        ) &&
        !AccountLifecycle.isBlockedAt(account, input.nowUtcMs) &&
        !holds(account.roles, input.role) &&
        !Roles.assignsRoles(account.roles)
      ) {
        candidates.push(account);
      }
    }
    return candidates;
  },

  /**
   * The set `setRoles` is sent to give `role` to an account: the stored
   * set with the role beside it — each once, in dictionary order, every
   * role it held kept (`client`, `barber` and its link included; the call
   * asks nothing of the link). A role that is no addition
   * ({@link RoleAssignmentSystem.TEAM_ADDITIONS}) adds nothing: the stored
   * set as it is, a `client` for one that held nothing — `setRoles` takes
   * no empty set.
   */
  additionOf(stored: readonly Role[], role: Role): readonly Role[] {
    const next = normalised(
      holds(TEAM_ADDITIONS, role) ? [...stored, role] : stored,
    );
    return next.length === 0 ? [Role.Client] : next;
  },

  /**
   * The staff roles an account's page on the Team screen offers as ticks
   * (team onboarding D8), in dictionary order: the front desk, the content
   * editor and the admin always; `barber` only while the account holds it
   * — the page can take it away, but it is GIVEN by linking a barber
   * record («Свържи профил»), as `setRoles` requires. Never the vendor's
   * `sysadmin`, and never `client`, which is a role and no place on the
   * team.
   */
  teamTicksOf(stored: readonly Role[]): readonly Role[] {
    const ticks: Role[] = [];
    for (let i = 0; i < TEAM_TICKS.length; i++) {
      const role = TEAM_TICKS[i] as Role;
      if (role !== Role.Barber || holds(stored, Role.Barber)) ticks.push(role);
    }
    return ticks;
  },

  /**
   * The set `setRoles` is sent for the ticks of an account's page: what
   * the stored set holds beside the ticks offered (`client`), then the
   * ticked ones — each once, in dictionary order. No tick at all takes the
   * account off the team, and an account left with no role is a `client`
   * again: `setRoles` takes no empty set.
   */
  teamRolesOf(
    stored: readonly Role[],
    ticked: readonly Role[],
  ): readonly Role[] {
    const kept = stored.filter((role) => !holds(TEAM_TICKS, role));
    const next = normalised([
      ...kept,
      ...ticked.filter((role) => holds(TEAM_TICKS, role)),
    ]);
    return next.length === 0 ? [Role.Client] : next;
  },

  /**
   * May an account's page send its ticks: at least one — an account with
   * none leaves the team by its own door, «Махни от екипа», which asks
   * first — and a set that differs from the stored one.
   */
  teamSaveOf(stored: readonly Role[], ticked: readonly Role[]): boolean {
    if (ticked.length === 0) return false;
    const change = RoleAssignmentSystem.changeOf(
      stored,
      RoleAssignmentSystem.teamRolesOf(stored, ticked),
    );
    return RoleAssignmentSystem.saveOf(change, false);
  },

  /**
   * Whether an admitted change ends the target's sessions (S-RU-10): every
   * change but the caller's own (staff permissions P9). A revoke exists so
   * a session minted from the old roles cannot outlive them; a caller's own
   * admitted change leaves their token holding `admin`, which already
   * passes every token gate an assignable role passes, and a stale lesser
   * claim adds nothing to it — so signing the owner out would buy nothing.
   * The roles and the link the change wrote are on the stored account,
   * which the callables and the web read.
   */
  revokesSessions(callerUserId: UserId, targetUserId: UserId): boolean {
    return targetUserId !== callerUserId;
  },

  /**
   * Whether the card may OFFER the «Роли» block (S-L-18): the viewer
   * assigns roles (`Roles.assignsRoles` on the viewer's claims), and the
   * subject is a stored, `REGISTERED`, not `ERASED` account that is not the
   * viewer and holds no `sysadmin` — the subject guards `decide` shares.
   * The card never offers the viewer's own account: an admin's own change
   * (`decide` admits one that keeps `admin`) has its door on the Team
   * screen. The server stays the authority: this only hides a block.
   */
  offerOf(
    viewerUserId: UserId,
    viewerRoles: readonly Role[],
    subject: User | null,
  ): boolean {
    return (
      Roles.assignsRoles(viewerRoles) &&
      subject !== null &&
      subject.id !== viewerUserId &&
      admitTarget(subject, subject.id).ok
    );
  },

  /**
   * The requested set against the stored one: the requested roles each
   * once, in dictionary order; changed iff the two differ as SETS (the
   * stored order is not a change); empty iff nothing is requested. `decide`
   * uses it; the card reads it for its Save.
   */
  changeOf(stored: readonly Role[], requested: readonly Role[]): RoleChange {
    const rolesTo = normalised(requested);
    return {
      rolesTo,
      rolesChanged: !sameSet(normalised(stored), rolesTo),
      rolesEmpty: rolesTo.length === 0,
    };
  },

  /**
   * May the card send: a non-empty set that is changed — or, while the
   * last answer for this subject was a failed revoke
   * (`GOVERNANCE_ROLES_SESSIONS_NOT_REVOKED`), the unchanged stored set,
   * re-sent so the server re-revokes (S-RU-10, S-L-18). Never an empty set.
   */
  saveOf(
    change: RoleChange,
    revokePending: boolean,
    link: CardLinkChange = NO_LINK_CHANGE,
  ): boolean {
    return (
      !change.rolesEmpty &&
      !link.linkMissing &&
      (change.rolesChanged || link.linkChanged || revokePending)
    );
  },

  /**
   * The card's barber picker, decided (staff analytics, "Which barber the
   * caller is"): `picked` is the record the picker shows — the stored link
   * until the admin taps a tile, `null` once they untick it. While the set
   * Save would send holds `barber`, the picker shows: the stored record
   * again is `KEEP`; another record is `SET`; none at all is `CLEAR` for a
   * barber who keeps the role, and MISSING for one being granted it (Save
   * waits, as `setRoles` would refuse `GOVERNANCE_ROLES_BARBER_LINK_REQUIRED`).
   * Without `barber`, nothing is asked: removing the role clears the link
   * on the server.
   */
  cardLinkOf(input: {
    readonly storedRoles: readonly Role[];
    readonly rolesTo: readonly Role[];
    readonly storedLink: BarberId | null;
    readonly picked: BarberId | null;
  }): CardLinkChange {
    if (!holds(input.rolesTo, Role.Barber)) return NO_LINK_CHANGE;
    const wasBarber = holds(input.storedRoles, Role.Barber);
    if (input.picked === null) {
      if (!wasBarber) {
        return {
          linkRequest: BarberLinkRequest.KEEP,
          linkChanged: false,
          linkMissing: true,
          linkOffered: true,
        };
      }
      return input.storedLink === null
        ? { ...NO_LINK_CHANGE, linkOffered: true }
        : {
            linkRequest: BarberLinkRequest.CLEAR,
            linkChanged: true,
            linkMissing: false,
            linkOffered: true,
          };
    }
    return input.picked === input.storedLink
      ? { ...NO_LINK_CHANGE, linkOffered: true }
      : {
          linkRequest: BarberLinkRequest.set(input.picked),
          linkChanged: true,
          linkMissing: false,
          linkOffered: true,
        };
  },
} as const;
