import { describe, expect, it } from 'vitest';
import {
  deepFreeze,
  FIXTURE_IDS,
  FIXTURE_NOW_UTC_MS,
} from '@creativo/domains/contracts/testing';
import { UserId, UtcEpochMs } from '@creativo/domains/foundation/primitives';
import {
  AccountLifecycle,
  BlockReason,
  Role,
} from '@creativo/domains/identity/components';
import { userFixture } from '@creativo/domains/identity/testing';
import {
  StaffPermissions,
  type StaffPolicy,
} from '@creativo/domains/team/components';
import {
  AccessScope,
  StaffCapability,
} from '@creativo/domains/team/primitives';
import { StaffAccessSystem } from './staff-access.system';
import { StaffPolicySystem } from './staff-policy.system';

const { All, Own, None } = AccessScope;
const { Barber, Receptionist, ContentManager, Admin, Sysadmin, Client } = Role;
const { Hours, Analytics, TeamManage, ClientSearch } = StaffCapability;
const now = FIXTURE_NOW_UTC_MS;
const id = UserId.of('staff-1');
const another = UserId.of('staff-2');
const member = userFixture({
  id,
  roles: [Barber, Receptionist],
  linkedBarberId: FIXTURE_IDS.barber,
});
const grant = (
  staffCapability: StaffCapability,
  accessScope: AccessScope,
): StaffPolicy.Grant => ({ staffCapability, accessScope });
const entry = (
  groupName: string | null,
  ...grants: StaffPolicy.Grant[]
): StaffPolicy.Entry => ({ groupName, grants, memberUserIds: [id] });
const policy = (...policies: StaffPolicy.Entry[]): StaffPolicy => ({
  policyRevision: null,
  policies,
});

describe('StaffPolicySystem', () => {
  it('applies each operational denial independently and preserves the shop limits', () => {
    const { AppointmentEdit, AppointmentCancel, Inventory, Refunds } =
      StaffCapability;
    const actions = [AppointmentEdit, AppointmentCancel, Inventory, Refunds];
    for (const action of actions) {
      const restriction = deepFreeze(
        policy(
          entry('Cover', grant(action, None)),
          entry(null, grant(action, All)),
        ),
      );
      const projection = StaffPolicySystem.overlay(restriction, member, now);
      expect(projection).not.toBeNull();
      const cells = StaffPermissions.forMember(
        StaffPermissions.UNSET,
        projection,
      );
      for (const other of actions) {
        expect(StaffAccessSystem.scopeOf(cells, other, member.roles)).toBe(
          other === action ? None : All,
        );
      }
      expect(
        StaffPolicySystem.accepts([ContentManager], grant(action, All)),
      ).toBe(false);
      expect(
        StaffAccessSystem.scopeOf(cells, action, [Receptionist, Sysadmin]),
      ).toBe(None);
      expect(StaffAccessSystem.scopeOf(cells, action, [Admin])).toBe(All);
    }
    expect(StaffPolicySystem.accepts([Barber], grant(Refunds, All))).toBe(
      false,
    );
    expect(StaffPolicySystem.accepts([Barber], grant(Inventory, All))).toBe(
      true,
    );
  });

  it('removes unavailable accounts everywhere without disturbing retained assignments', () => {
    const group = entry('Desk', grant(Hours, All));
    const directory = deepFreeze(
      policy(
        { ...group, memberUserIds: [another, id] },
        { ...entry(null, grant(Hours, None)), memberUserIds: [another] },
      ),
    );
    expect(StaffPolicySystem.withoutMembers(directory, [another])).toEqual(
      policy(group),
    );
    const vacant = StaffPolicySystem.withoutMembers(directory, [id, another]);
    expect(vacant).toEqual(policy({ ...group, memberUserIds: [] }));
    expect(StaffPolicySystem.members(vacant)).toEqual([]);
    expect(StaffPolicySystem.overlay(vacant, member, now)).toBeNull();
    expect(StaffPolicySystem.withoutMembers(vacant, [id])).toEqual(vacant);
    expect(StaffPolicySystem.withoutMembers(directory, [])).toEqual(directory);
  });
  it('deduplicates member ids, isolates each person and leaves frozen inputs unchanged', () => {
    const directory = deepFreeze(
      policy(
        { ...entry('Desk', grant(Hours, All)), memberUserIds: [another, id] },
        entry(null, grant(Hours, Own)),
        { ...entry(null, grant(Analytics, None)), memberUserIds: [another] },
      ),
    );
    const user = deepFreeze(member);
    const before = JSON.stringify([directory, user]);
    expect(StaffPolicySystem.members(directory)).toEqual([another, id]);
    const result = StaffPolicySystem.overlay(directory, user, now);
    expect(result).toEqual({
      ...StaffPermissions.UNSET,
      barberHoursScope: Own,
      receptionistHoursScope: None,
      contentManagerHoursScope: None,
    });
    expect(StaffPolicySystem.overlay(directory, user, now)).toEqual(result);
    expect(JSON.stringify([directory, user])).toBe(before);
  });

  it('takes the narrowest group in either order, allows a personal override and never overrides a denial', () => {
    expect(StaffPolicySystem.decision([], Hours)).toBeNull();
    expect(
      StaffPolicySystem.decision([entry('Desk', grant(Analytics, All))], Hours),
    ).toBeNull();
    for (const [first, second, personal, expected] of [
      [All, Own, null, Own],
      [All, All, Own, Own],
      [All, Own, All, All],
      [All, None, All, None],
      [Own, None, Own, None],
      [All, Own, None, None],
    ] as const) {
      const entries = [
        entry('Team A', grant(Hours, first)),
        entry('Team B', grant(Hours, second)),
      ];
      if (personal !== null) entries.push(entry(null, grant(Hours, personal)));
      for (const order of [entries, [...entries].reverse()]) {
        expect(StaffPolicySystem.decision(order, Hours)).toBe(expected);
        const overlay = StaffPolicySystem.overlay(
          policy(...order),
          member,
          now,
        );
        expect(overlay).not.toBeNull();
        const effective = StaffPermissions.forMember(
          StaffPermissions.UNSET,
          overlay,
        );
        for (const roles of [
          [Barber, Receptionist],
          [Receptionist, Barber],
        ]) {
          expect(StaffAccessSystem.scopeOf(effective, Hours, roles)).toBe(
            expected,
          );
        }
      }
    }
  });

  it('preserves unrelated base permissions and keeps an own-only grant from widening via the front desk role', () => {
    const base = StaffPermissions.read({ receptionistAnalyticsScope: All });
    const overlay = StaffPolicySystem.overlay(
      policy(entry(null, grant(Hours, Own), grant(ClientSearch, None))),
      member,
      now,
    );
    const effective = StaffPermissions.forMember(base, overlay);
    expect(StaffAccessSystem.scopeOf(effective, Analytics, member.roles)).toBe(
      All,
    );
    expect(
      StaffAccessSystem.scopeOf(effective, ClientSearch, member.roles),
    ).toBe(None);
    expect(StaffAccessSystem.accessOf(effective, Hours, member)).toEqual({
      accessScope: Own,
      linkedBarberId: FIXTURE_IDS.barber,
    });
    expect(StaffAccessSystem.scopeOf(effective, Hours, [Receptionist])).toBe(
      None,
    );
  });

  it('requires an eligible role for every grant and never lets content-only staff search clients', () => {
    expect(StaffPolicySystem.accepts([Barber], grant(Hours, Own))).toBe(true);
    expect(StaffPolicySystem.accepts([Receptionist], grant(Hours, Own))).toBe(
      false,
    );
    expect(StaffPolicySystem.accepts([Barber], grant(TeamManage, Own))).toBe(
      false,
    );
    expect(
      StaffPolicySystem.accepts([ContentManager], grant(ClientSearch, All)),
    ).toBe(false);
    const directory = policy(
      entry('Team', grant(Hours, All), grant(ClientSearch, All)),
    );
    const editor = userFixture({ id, roles: [ContentManager] });
    expect(StaffPolicySystem.overlay(directory, editor, now)).toBeNull();
    const desk = userFixture({ id, roles: [ContentManager, Receptionist] });
    expect(StaffPolicySystem.overlay(directory, desk, now)).toMatchObject({
      receptionistClientSearchScope: All,
      barberClientSearchScope: None,
      contentManagerClientSearchScope: None,
    });
  });

  it('keeps owners, support, clients and missing or unrelated accounts outside the editable directory', () => {
    const directory = policy(entry(null, grant(Hours, None)));
    for (const roles of [
      [],
      [Client],
      [Admin],
      [Sysadmin],
      [Barber, Admin],
      [Sysadmin, Receptionist],
    ]) {
      expect(StaffPolicySystem.editable(roles)).toBe(false);
      expect(StaffPolicySystem.accepts(roles, grant(Hours, None))).toBe(false);
      expect(
        StaffPolicySystem.overlay(directory, userFixture({ id, roles }), now),
      ).toBeNull();
    }
    expect(StaffPolicySystem.overlay(directory, null, now)).toBeNull();
    expect(
      StaffPolicySystem.overlay(
        directory,
        userFixture({ id: another, roles: [Barber] }),
        now,
      ),
    ).toBeNull();
  });

  it('refuses erased and blocked accounts until a temporary block expires', () => {
    const directory = policy(entry(null, grant(Hours, All)));
    const until = UtcEpochMs.plusMs(now, 60_000);
    for (const state of [
      AccountLifecycle.erase(now),
      AccountLifecycle.block(BlockReason.Manual, null),
    ]) {
      expect(
        StaffPolicySystem.overlay(
          directory,
          userFixture({ id, roles: [Barber], ...state }),
          now,
        ),
      ).toBeNull();
    }
    const blocked = userFixture({
      id,
      roles: [Barber],
      ...AccountLifecycle.block(BlockReason.Manual, until),
    });
    expect(StaffPolicySystem.overlay(directory, blocked, now)).toBeNull();
    expect(
      StaffPolicySystem.overlay(directory, blocked, until)?.barberHoursScope,
    ).toBe(All);
  });
});
