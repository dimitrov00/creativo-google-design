import { describe, expect, it } from 'vitest';
import { deepFreeze } from '@creativo/domains/contracts/testing';
import { UserId } from '@creativo/domains/foundation/primitives';
import { Role } from '@creativo/domains/identity/components';
import {
  StaffPermissions,
  StaffPolicy,
  TeamMemberStatus,
} from '@creativo/domains/team/components';
import {
  AccessScope,
  StaffCapability,
} from '@creativo/domains/team/primitives';
import {
  type PolicyDraft,
  StaffPolicyEditSystem,
} from './staff-policy-edit.system';

const barber = UserId.of('barber');
const desk = UserId.of('desk');
const { TimeOff } = StaffCapability;
const { Own, None, All } = AccessScope;
const roster = StaffPolicyEditSystem.roster(
  [Role.Barber, Role.Receptionist, Role.Admin, Role.Sysadmin].map((role) => ({
    teamMemberStatus: TeamMemberStatus.RoleOnly,
    memberUserId:
      role === Role.Barber
        ? barber
        : role === Role.Receptionist
          ? desk
          : UserId.of(role),
    memberAccountName: role,
    memberRoles: [role],
  })),
);
const grant = (accessScope: AccessScope) => ({
  staffCapability: TimeOff,
  accessScope,
});
const group: StaffPolicy.Entry = {
  groupName: 'Weekend',
  memberUserIds: [barber],
  grants: [grant(All)],
};
const draft: PolicyDraft = {
  index: 0,
  cleanup: false,
  original: { policyRevision: null, policies: [group] },
  entry: group,
};
const timeOff = (edit: PolicyDraft, base = StaffPermissions.UNSET) =>
  StaffPolicyEditSystem.choices(edit, roster, base)
    .flatMap((g) => g.rows)
    .find((r) => r.staffCapability === TimeOff);

describe('StaffPolicyEditSystem', () => {
  it('uses the saved level, excluding the previous version of the role under edit', () => {
    expect([...roster.keys()]).toEqual([barber, desk]);
    expect(timeOff(draft)).toMatchObject({ selected: All, inherited: Own });
    expect(
      timeOff(draft, StaffPermissions.read({ barberTimeOffScope: None })),
    ).toMatchObject({ inherited: None });
  });
  it('offers legal choices for a future assignment and shows saved levels for an empty role', () => {
    const empty = { ...draft, entry: { ...group, memberUserIds: [] } };
    expect(timeOff(empty)).toMatchObject({
      options: [None, Own, All],
      inherited: null,
      byLevel: [
        { level: Role.Barber, scope: Own },
        { level: Role.Receptionist, scope: All },
        { level: Role.ContentManager, scope: None },
      ],
    });
    expect(
      StaffPolicyEditSystem.plan(empty, roster, false)?.policies[0],
    ).toEqual(empty.entry);
  });
  it('keeps an incompatible choice visible and blocks submission until it is resolved', () => {
    const edit = {
      ...draft,
      entry: { ...group, memberUserIds: [barber, desk], grants: [grant(Own)] },
    };
    expect(timeOff(edit)).toMatchObject({
      options: [None, All],
      inherited: null,
      selected: Own,
      compatible: false,
    });
    expect(StaffPolicyEditSystem.plan(edit, roster, false)).toBeNull();
    expect(StaffPolicyEditSystem.plan(edit, roster, true)).toEqual(
      StaffPolicy.empty,
    );
  });
  it('checks a trimmed name against other roles but permits editing its own name', () => {
    const edited = { ...draft, entry: { ...group, groupName: '  WEEKEND  ' } };
    expect(StaffPolicyEditSystem.validName(edited)).toBe(true);
    expect(StaffPolicyEditSystem.validName({ ...edited, index: 1 })).toBe(
      false,
    );
    expect(
      StaffPolicyEditSystem.validName({
        ...draft,
        entry: { ...group, groupName: '.' },
      }),
    ).toBe(false);
  });
  it('ignores a no-op and counts replacement members instead of adding them twice', () => {
    expect(StaffPolicyEditSystem.plan(draft, roster, false)).toBeNull();
    const ids = Array.from({ length: 50 }, (_, i) => UserId.of('staff-' + i));
    const full = { ...group, memberUserIds: ids };
    const edit = {
      ...draft,
      original: { policyRevision: null, policies: [full] },
    };
    expect(StaffPolicyEditSystem.exceedsLimits(edit)).toBe(false);
    expect(StaffPolicyEditSystem.exceedsLimits({ ...edit, index: 1 })).toBe(
      true,
    );
    expect(
      StaffPolicyEditSystem.unchanged({
        ...edit,
        entry: { ...full, memberUserIds: [...ids].reverse() },
      }),
    ).toBe(true);
  });
  it('keeps a group denial visible even when the personal request would grant access', () => {
    const edit = deepFreeze({
      ...draft,
      index: 1,
      entry: { ...group, groupName: null },
      original: {
        policyRevision: null,
        policies: [{ ...group, grants: [grant(None)] }],
      },
    });
    const once = timeOff(edit);
    expect(once?.members).toEqual([
      { id: barber, inherited: None, effective: None },
    ]);
    expect(timeOff(edit)).toEqual(once);
    expect(edit.entry.grants).toEqual([grant(All)]);
  });
});
