import {
  OperationId,
  StoredFields,
  Tag,
  UserId,
} from '@creativo/domains/foundation/primitives';
import {
  AccessScope,
  StaffCapability,
} from '@creativo/domains/team/primitives';
import { StaffPermissions } from './staff-permissions.data';

/** A named role can be unassigned. A null name always identifies one person's policy. */
export type StaffPolicy = {
  readonly policyRevision: OperationId | null;
  readonly policies: readonly StaffPolicy.Entry[];
};

export const StaffPolicy = {
  empty: { policyRevision: null, policies: [] } as StaffPolicy,
  maxEntries: 64,
  maxMembers: 50,
  isGroupName(value: unknown): value is string {
    return (
      typeof value === 'string' &&
      value.trim() === value &&
      /^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,39}$/u.test(value)
    );
  },
  read(raw: unknown): StaffPolicy | null {
    if (!StoredFields.isRecord(raw)) return null;
    const policyRevision = raw['policyRevision'];
    const entries: unknown = raw['policies'];
    if (
      (policyRevision !== null && !OperationId.is(policyRevision)) ||
      !Array.isArray(entries) ||
      entries.length > StaffPolicy.maxEntries
    )
      return null;
    const policies: StaffPolicy.Entry[] = [];
    const named: string[] = [];
    const members: UserId[] = [];
    for (const entry of entries as unknown[]) {
      if (!StoredFields.isRecord(entry)) return null;
      const groupName = entry['groupName'];
      const ids = entry['memberUserIds'];
      const rules = entry['grants'];
      if (
        !Array.isArray(ids) ||
        ids.length > StaffPolicy.maxMembers ||
        !Array.isArray(rules) ||
        !rules.length ||
        rules.length > Tag.values(StaffCapability).length
      )
        return null;
      if (groupName === null) {
        if (ids.length !== 1) return null;
      } else if (!StaffPolicy.isGroupName(groupName)) return null;
      const memberUserIds: UserId[] = [];
      for (const value of ids as unknown[]) {
        if (
          !UserId.is(value) ||
          value.length > 128 ||
          memberUserIds.includes(value)
        )
          return null;
        memberUserIds.push(value);
        if (!members.includes(value)) members.push(value);
      }
      const key =
        groupName === null
          ? 'person/' + memberUserIds[0]
          : 'group/' + groupName.toLowerCase();
      if (named.includes(key) || members.length > StaffPolicy.maxMembers)
        return null;
      named.push(key);
      const grants: StaffPolicy.Grant[] = [];
      for (const rule of rules as unknown[]) {
        if (!StoredFields.isRecord(rule)) return null;
        const staffCapability = rule['staffCapability'];
        const accessScope = rule['accessScope'];
        if (
          !Tag.has(StaffCapability, staffCapability) ||
          !Tag.has(AccessScope, accessScope) ||
          grants.some((item) => item.staffCapability === staffCapability)
        )
          return null;
        // Even an unassigned role needs a scope that some level can hold.
        // The transaction checks every assigned member's actual levels.
        if (
          !StaffPermissions.LEVELS.some((level) =>
            StaffPermissions.offers(level, staffCapability, accessScope),
          )
        )
          return null;
        grants.push({ staffCapability, accessScope });
      }
      policies.push({ groupName, memberUserIds, grants });
    }
    return { policyRevision, policies };
  },
} as const;

export namespace StaffPolicy {
  export type Grant = {
    readonly staffCapability: StaffCapability;
    readonly accessScope: AccessScope;
  };
  export type Entry = {
    readonly groupName: string | null;
    readonly memberUserIds: readonly UserId[];
    readonly grants: readonly Grant[];
  };
}
