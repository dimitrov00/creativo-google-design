import { AccountLifecycle, Role } from '@creativo/domains/identity/components';
import type { User } from '@creativo/domains/identity/entities';
import type {
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import {
  StaffPermissions,
  type StaffPolicy,
} from '@creativo/domains/team/components';
import {
  AccessScope,
  type StaffCapability,
} from '@creativo/domains/team/primitives';

function decision(
  entries: readonly StaffPolicy.Entry[],
  capability: StaffCapability,
): AccessScope | null {
  let group: AccessScope | null = null;
  let personal: AccessScope | null = null;
  for (const entry of entries) {
    const rule = entry.grants.find(
      (item) => item.staffCapability === capability,
    );
    if (!rule) continue;
    if (entry.groupName === null) personal = rule.accessScope;
    else if (
      group === null ||
      rule.accessScope === AccessScope.None ||
      (group === AccessScope.All && rule.accessScope === AccessScope.Own)
    )
      group = rule.accessScope;
  }
  if (group === AccessScope.None || personal === AccessScope.None)
    return AccessScope.None;
  return personal ?? group;
}

/** One bounded directory, with a private per-member overlay for rules and live readers. */
export const StaffPolicySystem = {
  /** Resolve one member's entries before applying their level settings.
   * A null result keeps the member's existing level setting. */
  decision,

  members(policy: StaffPolicy): readonly UserId[] {
    return [
      ...new Set(policy.policies.flatMap((entry) => entry.memberUserIds)),
    ];
  },

  /** Clear departing accounts and their personal overrides, retaining
   * named roles for the owner to assign again or explicitly delete. */
  withoutMembers(policy: StaffPolicy, removed: readonly UserId[]): StaffPolicy {
    const policies: StaffPolicy.Entry[] = [];
    for (const entry of policy.policies) {
      const memberUserIds = entry.memberUserIds.filter(
        (id) => !removed.includes(id),
      );
      if (entry.groupName !== null || memberUserIds.length)
        policies.push({ ...entry, memberUserIds });
    }
    return { ...policy, policies };
  },

  editable(roles: readonly Role[]): boolean {
    return (
      roles.some(StaffPermissions.isLevel) &&
      !roles.includes(Role.Admin) &&
      !roles.includes(Role.Sysadmin)
    );
  },

  accepts(roles: readonly Role[], rule: StaffPolicy.Grant): boolean {
    return (
      StaffPolicySystem.editable(roles) &&
      roles.some(
        (role) =>
          StaffPermissions.isLevel(role) &&
          StaffPermissions.offers(role, rule.staffCapability, rule.accessScope),
      )
    );
  },

  overlay(
    policy: StaffPolicy,
    member: User | null,
    now: UtcEpochMs,
  ): StaffPermissions | null {
    if (
      !member ||
      AccountLifecycle.isBlockedAt(member, now) ||
      !StaffPolicySystem.editable(member.roles)
    )
      return null;
    const entries = policy.policies.filter((entry) =>
      entry.memberUserIds.includes(member.id),
    );
    if (
      !entries.length ||
      entries.some((entry) =>
        entry.grants.some(
          (grant) => !StaffPolicySystem.accepts(member.roles, grant),
        ),
      )
    )
      return null;
    const fields = { ...StaffPermissions.UNSET };
    for (const capability of StaffPermissions.CAPABILITIES) {
      const scope = decision(entries, capability);
      if (scope === null) continue;
      for (const level of StaffPermissions.LEVELS) {
        // A multi-role account cannot bypass an Own or None restriction
        // through a second, less restrictive role.
        fields[StaffPermissions.fieldOf(level, capability)] =
          member.roles.includes(level) &&
          StaffPermissions.offers(level, capability, scope)
            ? scope
            : AccessScope.None;
      }
    }
    return fields;
  },
} as const;
