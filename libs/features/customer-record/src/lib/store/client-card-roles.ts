import { type Signal, computed, signal, untracked } from '@angular/core';
import {
  type ClientCardContext,
  type ClientCardSubject,
} from '../client-card.contracts';
import type { ClientCardWords } from '../client-card.words';
import { ClientRolesPhase, type ClientRolesVm } from '../client-pages.vm';
import {
  type ClientRolesState,
  clientRolesVm,
} from '../client-roles.presenter';
import type { PendingRevokesStore, RolesAct } from '../pending-revokes.store';
import {
  BarberLinkChange,
  type BarberLinkRequest,
} from '@creativo/domains/team/components';
import { Role } from '@creativo/domains/identity/components';
import type { User } from '@creativo/domains/identity/entities';
import { GovernanceErrorCode } from '@creativo/domains/governance/errors';
import {
  PipelineError,
  PipelineErrorCode,
} from '@creativo/domains/contracts/errors';
import type { IdPorts } from '@creativo/domains/contracts/ports';
import type { RolesAdminPorts } from '@creativo/domains/governance/ports';
import {
  type BarberId,
  ClientOperationId,
  type UserId,
} from '@creativo/domains/foundation/primitives';
import { RoleAssignmentSystem } from '@creativo/domains/team/systems';
import type { TranslateCode } from '@creativo/features/wording';

/** No roles change on its way (or the last one's line forgotten). */
const ROLES_IDLE: ClientRolesState = {
  clientRolesPhase: ClientRolesPhase.Idle,
};

export interface ClientCardRolesDeps {
  readonly rolesPorts: RolesAdminPorts | null;
  readonly ids: IdPorts | null;
  readonly revokes: PendingRevokesStore;
  readonly words: Signal<ClientCardWords | null>;
  readonly translateCode: Signal<TranslateCode | null>;
  readonly context: Signal<ClientCardContext | null>;
  readonly subject: Signal<ClientCardSubject | null>;
  readonly user: Signal<User | null>;
  readonly online: Signal<boolean>;
}

export interface ClientCardRoles {
  readonly roles: Signal<ClientRolesVm | null>;
  readonly toggleRole: (role: Role) => void;
  readonly toggleBarber: (barberId: BarberId) => void;
  readonly saveRoles: () => Promise<void>;
  readonly restore: (subject: ClientCardSubject) => void;
  readonly onReopenSame: (subject: ClientCardSubject) => void;
}

/**
 * Admin role-assignment and barber-link state for `ClientCardStore`
 * (security hardening S-WS-E, S-RU-13, S-L-18).
 */
export function createClientCardRoles(
  deps: ClientCardRolesDeps,
): ClientCardRoles {
  /** Where the admin's roles change of this person stands (S-RU-13). */
  const _roles = signal<ClientRolesState>(ROLES_IDLE);
  /**
   * The set the toggles show, as the admin left them; `null` — untouched:
   * the stored set. Forgotten with its person and by every saved answer.
   */
  const _rolesDraft = signal<readonly Role[] | null>(null);
  /**
   * The person's stored set as the last `setRoles` answer settled it (the
   * committed set of a failed revoke included); `null` — none yet: the
   * profile's `roles`.
   */
  const _rolesStored = signal<readonly Role[] | null>(null);
  /**
   * The barber picker's pick: `undefined` while untouched (the stored link
   * shows), a record once a tile is tapped, `null` once the ticked tile is
   * tapped again (staff analytics, "Which barber the caller is").
   */
  const _linkDraft = signal<BarberId | null | undefined>(undefined);
  /** The link as the last `setRoles` answer settled it; `undefined` — the profile's. */
  const _linkStored = signal<BarberId | null | undefined>(undefined);
  /**
   * The roles act not yet answered with the stored set — ONE call, minted
   * on its first Save and sent again verbatim by a retry of the same set;
   * `null` once an answer saved it, and for another person.
   */
  let rolesCall: RolesAct | null = null;

  /** The person's stored set: the last answer's, else the profile's. */
  const storedRoles = computed(
    (): readonly Role[] => _rolesStored() ?? deps.user()?.roles ?? [],
  );

  /** The toggles' set against the stored one (`RoleAssignmentSystem.changeOf`): what Save would send. */
  const rolesChange = computed(() => {
    const stored = storedRoles();
    return RoleAssignmentSystem.changeOf(stored, _rolesDraft() ?? stored);
  });

  /** The person's stored barber link: the last answer's, else the profile's. */
  const storedLink = computed((): BarberId | null => {
    const answered = _linkStored();
    return answered !== undefined
      ? answered
      : (deps.user()?.linkedBarberId ?? null);
  });

  /** Keep the reviewed account stable through a background profile refresh. */
  const pinReviewedAccount = (): void => {
    _rolesStored.set(storedRoles());
    _linkStored.set(storedLink());
  };

  /** The record the picker shows ticked: the pick, else the stored link. */
  const pickedLink = computed((): BarberId | null => {
    const draft = _linkDraft();
    return draft !== undefined ? draft : storedLink();
  });

  /** The picker, decided (`RoleAssignmentSystem.cardLinkOf`): what Save would send for the link. */
  const linkChange = computed(() =>
    RoleAssignmentSystem.cardLinkOf({
      storedRoles: storedRoles(),
      rolesTo: rolesChange().rolesTo,
      storedLink: storedLink(),
      picked: pickedLink(),
    }),
  );

  /** The shop's barber records as the picker offers them, in the shop's order. */
  const linkBarbers = computed(() => {
    const catalog = deps.context()?.catalog ?? null;
    if (catalog === null || catalog.barberIds === undefined) return [];
    return catalog.barberIds().map((barberId) => ({
      barberId,
      name: catalog.barberName(barberId) ?? '',
      src: catalog.barberAvatarSrc(barberId),
    }));
  });

  /** This person's roles were committed but their sessions not revoked: Save re-sends the stored set (S-RU-10). */
  const revokePending = computed(() => {
    const uid = deps.subject()?.userId ?? null;
    return uid !== null && deps.revokes.pending().has(uid);
  });

  /** The act's call: the kept one for this account and this set, else one under a freshly minted id. */
  const rolesCallFor = (
    targetUserId: UserId,
    heldRoles: readonly Role[],
    link: BarberLinkRequest,
    ids: IdPorts,
  ): RolesAct | null => {
    // A failed revoke committed its change. Retry it only as a no-write
    // request, including when a SET or CLEAR has since settled to KEEP.
    const pending = untracked(deps.revokes.pending).get(targetUserId)?.call;
    if (
      pending &&
      link.barberLinkChange === BarberLinkChange.Keep &&
      !RoleAssignmentSystem.changeOf(pending.roles, heldRoles).rolesChanged
    ) {
      rolesCall = pending;
      return pending;
    }
    const kept = rolesCall;
    if (
      kept !== null &&
      kept.targetUserId === targetUserId &&
      !RoleAssignmentSystem.changeOf(kept.roles, heldRoles).rolesChanged &&
      kept.barberLinkChange === link.barberLinkChange &&
      kept.linkedBarberId === link.linkedBarberId
    ) {
      return kept;
    }
    const operationId = ClientOperationId.parse(ids.nextId());
    rolesCall = operationId.ok
      ? {
          targetUserId,
          roles: heldRoles,
          expectedRoles: untracked(storedRoles),
          expectedLinkedBarberId: untracked(storedLink),
          ...link,
          operationId: operationId.value,
        }
      : null;
    return rolesCall;
  };

  /** The link a committed call left: a SET's record, none for a CLEAR or a set without the barber role, else as stored. */
  const settleLink = (call: RolesAct): void => {
    if (call.barberLinkChange === BarberLinkChange.Set) {
      _linkStored.set(call.linkedBarberId);
    } else if (
      call.barberLinkChange === BarberLinkChange.Clear ||
      !call.roles.includes(Role.Barber)
    ) {
      _linkStored.set(null);
    } else {
      _linkStored.set(call.expectedLinkedBarberId);
    }
    _linkDraft.set(undefined);
  };

  /** Whether a refusal is the failed revoke of committed roles (S-RU-10). */
  const isRevokeFailure = (error: PipelineError): boolean =>
    error.serverErrorCode === GovernanceErrorCode.RolesSessionsNotRevoked;

  /**
   * The failed revokes, kept per account: a failed revoke is remembered
   * with its act, a saved answer forgets the account's (its revoke
   * succeeded); any other refusal changes nothing.
   */
  const rememberRevoke = (
    call: RolesAct,
    error: PipelineError | null,
  ): void => {
    if (error === null) {
      deps.revokes.forget(call.targetUserId);
    } else if (isRevokeFailure(error)) {
      deps.revokes.remember({
        call: {
          ...RoleAssignmentSystem.sessionRetryOf(call),
          operationId: call.operationId,
        },
        error,
      });
    }
  };

  /**
   * The roles block's state for a person opened anew (another person, a new
   * sheet), or re-opened while a failed revoke of theirs is pending: that
   * revoke comes back with its act, its committed set and its line; anyone
   * else starts idle on their stored set.
   */
  const restore = (subject: ClientCardSubject): void => {
    const uid = subject.userId;
    const pending =
      uid === null ? undefined : untracked(deps.revokes.pending).get(uid);
    _rolesDraft.set(null);
    _linkDraft.set(undefined);
    _linkStored.set(undefined);
    if (pending === undefined) {
      rolesCall = null;
      _rolesStored.set(null);
      _roles.set(ROLES_IDLE);
      return;
    }
    rolesCall = pending.call;
    _rolesStored.set(pending.call.roles);
    settleLink(pending.call);
    _roles.set({
      clientRolesPhase: ClientRolesPhase.Refused,
      rolesError: pending.error,
    });
  };

  /**
   * «Роли» (security hardening S-WS-E, S-RU-13, S-L-18) — the admin's roles
   * block, a separate block after the privacy block (never part of
   * `overview`). `null` — absent — without the callable's port or the id
   * source, before the words load, offline, and wherever
   * `RoleAssignmentSystem.offerOf` says no: a viewer who is not the shop's
   * admin (`Roles.assignsRoles`), a guest, an account not yet read, a
   * `PROVISIONED` stub, an erased account, the viewer's own account, an
   * account holding the sysadmin. Independent of `client.privacy`. Save is
   * `RoleAssignmentSystem.saveOf` over `changeOf` (a changed, non-empty
   * set — or the stored set while this person's revoke is pending). The
   * server stays the authority: the block only hides what it would refuse.
   */
  const roles: Signal<ClientRolesVm | null> = computed(() => {
    const words = deps.words();
    const translateCode = deps.translateCode();
    const viewer = deps.context()?.viewer ?? null;
    if (
      deps.rolesPorts === null ||
      deps.ids === null ||
      words === null ||
      translateCode === null ||
      viewer === null ||
      !deps.online() ||
      !RoleAssignmentSystem.offerOf(viewer.userId, viewer.roles, deps.user())
    ) {
      return null;
    }
    const change = rolesChange();
    return clientRolesVm({
      words: words.roles,
      roles: change.rolesTo,
      saveEnabled: RoleAssignmentSystem.saveOf(
        change,
        revokePending(),
        linkChange(),
      ),
      rolesState: _roles(),
      translateCode,
      link: linkChange(),
      picked: pickedLink(),
      barbers: linkBarbers(),
    });
  });

  /**
   * One role's row: on ⇄ off in the set Save would send. Only a role the
   * block shows, while it is shown and no change is on its way; a saved
   * line goes with the set it was about (a refusal's stays).
   */
  const toggleRole = (role: Role): void => {
    untracked(() => {
      const block = roles();
      if (
        block === null ||
        !block.options.some((option) => option.id === role) ||
        _roles().clientRolesPhase === ClientRolesPhase.Running
      ) {
        return;
      }
      pinReviewedAccount();
      const current = _rolesDraft() ?? storedRoles();
      _rolesDraft.set(
        current.includes(role)
          ? current.filter((held) => held !== role)
          : [...current, role],
      );
      if (_roles().clientRolesPhase === ClientRolesPhase.Saved) {
        _roles.set(ROLES_IDLE);
      }
    });
  };

  /**
   * One barber record's tile: tick it (the account is that barber), or
   * untick the ticked one. Only while the picker shows and no change is on
   * its way; a saved line goes, as a role toggle's does.
   */
  const toggleBarber = (barberId: BarberId): void => {
    untracked(() => {
      if (
        !linkChange().linkOffered ||
        _roles().clientRolesPhase === ClientRolesPhase.Running
      ) {
        return;
      }
      pinReviewedAccount();
      _linkDraft.set(pickedLink() === barberId ? null : barberId);
      if (_roles().clientRolesPhase === ClientRolesPhase.Saved) {
        _roles.set(ROLES_IDLE);
      }
    });
  };

  /**
   * «Запази ролите»: `setRoles` for the person's account with the set the
   * toggles show, under ONE operation id per act — minted on the act's
   * first Save and kept for its retry of the same set. A saved answer
   * becomes the stored set (the toggles follow it); a failed revoke
   * (`GOVERNANCE_ROLES_SESSIONS_NOT_REVOKED`) keeps its line and its act,
   * and Save stays offered with the committed set until a revoke succeeds
   * (S-RU-10). Nothing while the block is absent, Save is not offered, or a
   * change is on its way; an answer for a person no longer on the card is
   * dropped (a failed revoke is still remembered for its person).
   */
  const saveRoles = async (): Promise<void> => {
    const ports = deps.rolesPorts;
    const ids = deps.ids;
    const block = untracked(roles);
    const targetUserId = untracked(deps.subject)?.userId ?? null;
    if (
      ports === null ||
      ids === null ||
      block === null ||
      !block.saveEnabled ||
      targetUserId === null ||
      untracked(_roles).clientRolesPhase === ClientRolesPhase.Running
    ) {
      return;
    }
    const call = rolesCallFor(
      targetUserId,
      untracked(rolesChange).rolesTo,
      untracked(linkChange).linkRequest,
      ids,
    );
    if (call === null) {
      // A minted name the wire cannot carry: refused before anything goes out.
      _roles.set({
        clientRolesPhase: ClientRolesPhase.Refused,
        rolesError: PipelineError.bare(PipelineErrorCode.InvalidRequest),
      });
      return;
    }
    _roles.set({ clientRolesPhase: ClientRolesPhase.Running });
    const answer = await ports.setRoles(call);
    rememberRevoke(call, answer.ok ? null : answer.error);
    if (rolesCall !== call) return;
    if (!answer.ok) {
      if (isRevokeFailure(answer.error)) {
        // The roles ARE committed: the stored set is the one sent, and so
        // is the link it asked for.
        _rolesStored.set(call.roles);
        _rolesDraft.set(null);
        settleLink(call);
      }
      _roles.set({
        clientRolesPhase: ClientRolesPhase.Refused,
        rolesError: answer.error,
      });
      return;
    }
    rolesCall = null;
    _rolesStored.set(answer.value.roles);
    _rolesDraft.set(null);
    _linkStored.set(answer.value.linkedBarberId);
    _linkDraft.set(undefined);
    _roles.set({ clientRolesPhase: ClientRolesPhase.Saved });
  };

  return {
    roles,
    toggleRole,
    toggleBarber,
    saveRoles,
    restore,
    onReopenSame: (subject) => {
      if (untracked(_roles).clientRolesPhase !== ClientRolesPhase.Running) {
        const uid = subject.userId;
        if (uid !== null && deps.revokes.pending().has(uid)) {
          restore(subject);
        } else {
          _roles.set(ROLES_IDLE);
        }
      }
    },
  };
}
