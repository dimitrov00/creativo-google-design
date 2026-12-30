import { Tag, type UserId } from '@creativo/domains/foundation/primitives';
import {
  StaffPermissions,
  StaffPolicy,
  type TeamMember,
} from '@creativo/domains/team/components';
import {
  AccessScope,
  type StaffCapability,
} from '@creativo/domains/team/primitives';
import { StaffAccessSystem } from './staff-access.system';
import { StaffPolicySystem } from './staff-policy.system';

export type PolicyDraft = {
  readonly original: StaffPolicy;
  readonly index: number;
  readonly entry: StaffPolicy.Entry;
  readonly cleanup: boolean;
};

type Roster = ReadonlyMap<UserId, TeamMember>;
export type PolicyChoice = {
  readonly staffCapability: StaffCapability;
  readonly selected: AccessScope | null;
  readonly compatible: boolean;
  readonly options: readonly AccessScope[];
  /** A shared inherited value, or null when it varies or nobody is assigned. */
  readonly inherited: AccessScope | null;
  readonly members: readonly {
    readonly id: UserId;
    readonly inherited: AccessScope;
    readonly effective: AccessScope;
  }[];
  readonly byLevel: readonly {
    readonly level: (typeof StaffPermissions.LEVELS)[number];
    readonly scope: AccessScope;
  }[];
};

function allowed(
  entry: StaffPolicy.Entry,
  roster: Roster,
  rule: StaffPolicy.Grant,
): boolean {
  if (!entry.memberUserIds.length)
    return StaffPolicySystem.accepts(StaffPermissions.LEVELS, rule);
  return entry.memberUserIds.every((id) =>
    StaffPolicySystem.accepts(roster.get(id)?.memberRoles ?? [], rule),
  );
}

/** The row follows the saved levels and all other policies. Editing a rule
 * must never count its own old value as the value it would inherit. */
export const StaffPolicyEditSystem = {
  roster(team: readonly TeamMember[]): Roster {
    const people = new Map<UserId, TeamMember>();
    for (const member of team) {
      if (
        member.memberUserId &&
        StaffPolicySystem.editable(member.memberRoles)
      ) {
        people.set(member.memberUserId, member);
      }
    }
    return people;
  },

  choices(draft: PolicyDraft, roster: Roster, base: StaffPermissions) {
    const { entry, index, original } = draft;
    const subjects = entry.memberUserIds.map((id) => {
      const remaining = original.policies.filter(
        (item, i) => i !== index && item.memberUserIds.includes(id),
      );
      return {
        id,
        roles: roster.get(id)?.memberRoles ?? [],
        remaining,
        proposed: [...remaining, entry],
      };
    });
    return StaffPermissions.GROUPS.map((group) => ({
      capabilityGroup: group.capabilityGroup,
      rows: group.staffCapabilities.map((staffCapability): PolicyChoice => {
        const rule = entry.grants.find(
          (grant) => grant.staffCapability === staffCapability,
        );
        const options = Tag.values(AccessScope).filter((accessScope) =>
          allowed(entry, roster, { staffCapability, accessScope }),
        );
        const members = subjects.map(({ id, roles, remaining, proposed }) => {
          const inherited =
            StaffPolicySystem.decision(remaining, staffCapability) ??
            StaffAccessSystem.scopeOf(base, staffCapability, roles);
          const effective =
            StaffPolicySystem.decision(proposed, staffCapability) ?? inherited;
          return { id, inherited, effective };
        });
        const first = members[0]?.inherited;
        return {
          staffCapability,
          options,
          selected: rule?.accessScope ?? null,
          compatible: !rule || options.includes(rule.accessScope),
          inherited:
            first && members.every((m) => m.inherited === first) ? first : null,
          members,
          byLevel: members.length
            ? []
            : StaffPermissions.LEVELS.map((level) => ({
                level,
                scope: StaffPermissions.scopeOf(base, level, staffCapability),
              })),
        };
      }),
    }));
  },

  validName({ entry, original, index }: PolicyDraft): boolean {
    const name = entry.groupName?.trim();
    return (
      StaffPolicy.isGroupName(name) &&
      !original.policies.some(
        (other, i) =>
          i !== index && other.groupName?.toLowerCase() === name.toLowerCase(),
      )
    );
  },

  exceedsLimits({ original, index, entry }: PolicyDraft): boolean {
    if (
      index >= original.policies.length &&
      original.policies.length >= StaffPolicy.maxEntries
    )
      return true;
    const ids = new Set(entry.memberUserIds);
    for (const [i, other] of original.policies.entries()) {
      if (i !== index) for (const id of other.memberUserIds) ids.add(id);
    }
    return ids.size > StaffPolicy.maxMembers;
  },

  unchanged({ original, index, entry, cleanup }: PolicyDraft): boolean {
    const saved = original.policies.at(index);
    return (
      !cleanup &&
      !!saved &&
      saved.groupName === (entry.groupName?.trim() ?? null) &&
      saved.memberUserIds.length === entry.memberUserIds.length &&
      saved.memberUserIds.every((id) => entry.memberUserIds.includes(id)) &&
      saved.grants.length === entry.grants.length &&
      saved.grants.every((rule) =>
        entry.grants.some(
          (grant) =>
            grant.staffCapability === rule.staffCapability &&
            grant.accessScope === rule.accessScope,
        ),
      )
    );
  },

  plan(
    draft: PolicyDraft,
    roster: Roster,
    removing: boolean,
  ): StaffPolicy | null {
    const { original, entry, index, cleanup } = draft;
    if (cleanup)
      return entry.memberUserIds.length
        ? StaffPolicySystem.withoutMembers(original, entry.memberUserIds)
        : null;
    const policies = [...original.policies];
    if (removing) {
      if (index < 0 || !policies.at(index)) return null;
      policies.splice(index, 1);
    } else {
      if (
        StaffPolicyEditSystem.unchanged(draft) ||
        entry.grants.some((grant) => !allowed(entry, roster, grant))
      )
        return null;
      const groupName = entry.groupName?.trim() ?? null;
      policies.splice(index, 1, { ...entry, groupName });
    }
    return StaffPolicy.read({ ...original, policies });
  },
} as const;
