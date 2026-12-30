import { describe, expect, it } from 'vitest';
import { deepFreeze } from '@creativo/domains/contracts/testing';
import { OperationId, UserId } from '@creativo/domains/foundation/primitives';
import {
  AccessScope,
  StaffCapability,
} from '@creativo/domains/team/primitives';
import { StaffPolicy } from './staff-policy.data';

const grant = {
  staffCapability: StaffCapability.Hours,
  accessScope: AccessScope.Own,
};
const member = UserId.of('barber-1');
const colleague = UserId.of('barber-2');
const group = {
  groupName: 'Екип 1',
  memberUserIds: [member, colleague],
  grants: [grant],
};
const personal = { ...group, groupName: null, memberUserIds: [member] };
const revision = OperationId.of('policy-1');
const directory = (...policies: unknown[]) => ({
  policyRevision: revision,
  policies,
});

describe('StaffPolicy.read', () => {
  it('accepts a new directory, an empty revision and overlapping group and personal membership', () => {
    expect(StaffPolicy.read(StaffPolicy.empty)).toEqual(StaffPolicy.empty);
    expect(StaffPolicy.read(directory())).toEqual(directory());
    const raw = deepFreeze(
      directory(group, personal, { ...group, groupName: 'Desk_2' }),
    );
    const before = JSON.stringify(raw);
    const first = StaffPolicy.read(raw);
    expect(first).toEqual(raw);
    expect(StaffPolicy.read(raw)).toEqual(first);
    expect(JSON.stringify(raw)).toBe(before);
  });

  it('allows unassigned roles with valid scopes and keeps personal exceptions singular', () => {
    const vacant = { ...group, memberUserIds: [] };
    expect(StaffPolicy.read(directory(vacant))).toEqual(directory(vacant));
    expect(StaffPolicy.read(directory(vacant, group))).toBeNull();
    expect(
      StaffPolicy.read(directory({ ...vacant, groupName: null })),
    ).toBeNull();
    expect(StaffPolicy.read(directory({ ...vacant, grants: [] }))).toBeNull();
    const inventory = {
      staffCapability: StaffCapability.Inventory,
      accessScope: AccessScope.Own,
    };
    expect(
      StaffPolicy.read(directory({ ...vacant, grants: [inventory] })),
    ).toBeNull();
  });

  it('keeps only policy fields at each level', () => {
    const raw = {
      ...directory({
        ...group,
        label: 'extra',
        grants: [{ ...grant, unrelated: true }],
      }),
      ignored: true,
    };
    expect(StaffPolicy.read(raw)).toEqual(directory(group));
  });

  it('rejects malformed or missing revisions, entries and grants as a whole', () => {
    for (const raw of [
      null,
      [],
      {},
      { policies: [group] },
      { policyRevision: null },
      { policyRevision: 'bad/path', policies: [] },
      { policyRevision: 10, policies: [] },
      { policyRevision: null, policies: {} },
      directory(group, null),
      directory({ ...group, grants: [] }),
      directory({ ...group, grants: {} }),
      directory({ ...group, grants: [null] }),
      directory({
        ...group,
        grants: [grant, { ...grant, accessScope: AccessScope.All }],
      }),
      directory({
        ...group,
        grants: [{ ...grant, staffCapability: 'UNKNOWN' }],
      }),
      directory({ ...group, grants: [{ ...grant, accessScope: 'UNKNOWN' }] }),
    ])
      expect(StaffPolicy.read(raw)).toBeNull();
  });

  it('refuses ambiguous names, duplicate people and empty, malformed or oversized ids', () => {
    for (const groupName of [
      '',
      ' Team',
      'Team ',
      'A/B',
      '_A',
      'x'.repeat(41),
      1,
    ]) {
      expect(StaffPolicy.read(directory({ ...group, groupName }))).toBeNull();
    }
    expect(
      StaffPolicy.read(directory(group, { ...group, groupName: 'ЕКИП 1' })),
    ).toBeNull();
    expect(StaffPolicy.read(directory(personal, personal))).toBeNull();
    expect(
      StaffPolicy.read(directory({ ...group, groupName: null })),
    ).toBeNull();
    for (const memberUserIds of [
      null,
      [member, member],
      [null],
      [''],
      ['u/id'],
      ['x'.repeat(129)],
    ]) {
      expect(
        StaffPolicy.read(directory({ ...group, memberUserIds })),
      ).toBeNull();
    }
  });

  it('caps the entire directory at 64 entries and 50 distinct members', () => {
    const ids = Array.from({ length: 50 }, (_, index) =>
      UserId.of('u-' + index),
    );
    const entries = Array.from({ length: 64 }, (_, index) => ({
      ...group,
      groupName: 'Team ' + index,
      memberUserIds: ids,
    }));
    expect(StaffPolicy.read(directory(...entries))).toEqual(
      directory(...entries),
    );
    expect(
      StaffPolicy.read(directory(...entries, { ...group, memberUserIds: ids })),
    ).toBeNull();
    const full = { ...group, memberUserIds: ids };
    expect(StaffPolicy.read(directory(full, personal))).toBeNull();
    expect(
      StaffPolicy.read(
        directory({ ...group, memberUserIds: [...ids, member] }),
      ),
    ).toBeNull();
  });
});
