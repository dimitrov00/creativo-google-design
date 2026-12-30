import { describe, expect, it } from 'vitest';
import { FlagName } from '@creativo/domains/contracts/components';
import { Collections } from '@creativo/domains/contracts/entities';
import { PipelineErrorCode } from '@creativo/domains/contracts/errors';
import {
  bodyOf,
  FIXTURE_IDS,
  FIXTURE_NOW_UTC_MS as NOW,
  memoryFlagsPorts,
  memoryStore,
  memoryTxPorts,
  unwrapErr,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import {
  CompanionRevisionId,
  UserId,
} from '@creativo/domains/foundation/primitives';
import {
  AccountLifecycle,
  BlockReason,
  Role,
} from '@creativo/domains/identity/components';
import {
  customerFixture,
  registeredUserFixture,
} from '@creativo/domains/identity/testing';
import {
  CompanionAction,
  CompanionMode,
  CompanionStyle,
} from '@creativo/domains/loyalty/components';
import { CompanionSystem } from '@creativo/domains/loyalty/systems';
import { loyaltyAccountFixtures } from '@creativo/domains/loyalty/testing';
import { manageCompanion } from './manage-companion.pipeline';

const owner = { callerRoles: [Role.Admin], callerUserId: UserId.of('owner') };
const client = { callerRoles: [Role.Client], callerUserId: FIXTURE_IDS.client };
const customerId = FIXTURE_IDS.customer;
const account = {
  ...loyaltyAccountFixtures.georgi.account,
  id: customerId,
  customerId,
};
const inspect = { ...owner, companionAction: CompanionAction.Inspect } as const;
const current = {
  ...client,
  companionAction: CompanionAction.Current,
  customerId,
} as const;
const custom = {
  ...CompanionSystem.initial,
  awake: 10,
  styled: 20,
  dapper: 30,
  golden: 40,
};
const publish = {
  ...owner,
  ...custom,
  companionAction: CompanionAction.Publish,
} as const;
const head = `${Collections.LoyaltyPolicies}/${CompanionRevisionId.HEAD}`;
const wallet = `${Collections.LoyaltyAccounts}/${customerId}`;

function setup() {
  const store = memoryStore([
    ...[owner, client].map(({ callerUserId, callerRoles }) => ({
      path: [Collections.Users, callerUserId],
      body: bodyOf(
        registeredUserFixture({ id: callerUserId, roles: callerRoles }),
      ),
    })),
    {
      path: [Collections.Customers, customerId],
      body: bodyOf(
        customerFixture({ id: customerId, userId: client.callerUserId }),
      ),
    },
    { path: [Collections.LoyaltyAccounts, customerId], body: bodyOf(account) },
  ]);
  const ports = {
    ...memoryTxPorts(store, { nowUtcMs: () => NOW }),
    ...memoryFlagsPorts([FlagName.LoyaltySelfView, FlagName.LoyaltyPoints]),
  };
  return { store, ports, act: manageCompanion(ports) };
}

describe('manageCompanion', () => {
  it('returns only the current appearance and keeps custom rules through fixed and hidden modes', async () => {
    const { store, act } = setup();
    expect(unwrapOk(await act(inspect))).toEqual({
      companionAction: CompanionAction.Inspect,
      ...CompanionSystem.initial,
    });
    const check = async (companionStyle: CompanionStyle | null) => {
      expect(unwrapOk(await act(current))).toEqual({
        companionAction: CompanionAction.Current,
        companionStyle,
      });
    };
    await check(CompanionStyle.Dapper);
    expect(store.has(head)).toBe(false);
    expect(unwrapOk(await act(publish))).toEqual({
      ...custom,
      companionAction: CompanionAction.Publish,
      version: 1,
    });
    await check(CompanionStyle.Golden);
    const fixed = {
      ...publish,
      companionMode: CompanionMode.Fixed,
      fixedStyle: CompanionStyle.Sleeping,
    };
    unwrapOk(await act({ ...fixed, version: 1 }));
    await check(CompanionStyle.Sleeping);
    unwrapOk(
      await act({ ...fixed, version: 2, companionMode: CompanionMode.Off }),
    );
    await check(null);
    expect(unwrapOk(await act(inspect))).toEqual({
      ...custom,
      version: 3,
      companionAction: CompanionAction.Inspect,
      companionMode: CompanionMode.Off,
      fixedStyle: CompanionStyle.Sleeping,
    });
    unwrapOk(await act({ ...publish, version: 3 }));
    await check(CompanionStyle.Golden);
    expect(
      store.get(
        `${Collections.LoyaltyPolicies}/${CompanionRevisionId.revision(1)}`,
      ),
    ).toEqual({
      ...custom,
      version: 1,
      publishedAtUtcMs: NOW,
      publishedBy: owner.callerUserId,
    });
    expect(store.get(head)).toEqual(
      store.get(
        `${Collections.LoyaltyPolicies}/${CompanionRevisionId.revision(4)}`,
      ),
    );
    expect(store.get(wallet)).toEqual(bodyOf(account));
  });

  it('rejects invalid and stale submissions without new writes', async () => {
    const { store, act } = setup();
    expect(unwrapErr(await act({ ...publish, golden: 1 })).errorCode).toBe(
      PipelineErrorCode.InvalidRequest,
    );
    expect(store.has(head)).toBe(false);
    unwrapOk(await act(publish));
    const saved = new Map(store);
    expect(unwrapErr(await act({ ...publish, awake: 2 })).errorCode).toBe(
      PipelineErrorCode.CatalogChanged,
    );
    expect(store).toEqual(saved);
  });

  it('requires a current shop admin in both the token and the active account', async () => {
    const { store, act } = setup();
    const path = `${Collections.Users}/${owner.callerUserId}`;
    for (const published of [inspect, publish]) {
      expect((await act({ ...published, ...client })).ok).toBe(false);
      for (const roles of [
        [Role.Client],
        [Role.Sysadmin],
        [Role.Admin, Role.Sysadmin],
      ]) {
        store.set(
          path,
          bodyOf(
            registeredUserFixture({
              id: owner.callerUserId,
              roles: owner.callerRoles,
            }),
          ),
        );
        expect((await act({ ...published, callerRoles: roles })).ok).toBe(
          false,
        );
        store.set(
          path,
          bodyOf(registeredUserFixture({ id: owner.callerUserId, roles })),
        );
        expect((await act(published)).ok).toBe(false);
      }
      store.set(
        path,
        bodyOf(
          registeredUserFixture({
            id: owner.callerUserId,
            roles: owner.callerRoles,
            ...AccountLifecycle.block(BlockReason.Manual, null),
          }),
        ),
      );
      expect((await act(published)).ok).toBe(false);
    }
    expect(store.has(head)).toBe(false);
  });

  it('protects another person’s account even from admins and refuses missing or inconsistent records', async () => {
    const { store, act } = setup();
    expect(unwrapErr(await act({ ...current, ...owner })).errorCode).toBe(
      PipelineErrorCode.Unauthenticated,
    );
    store.set(wallet, bodyOf({ ...account, balance: account.balance + 1 }));
    expect((await act(current)).ok).toBe(false);
    store.delete(wallet);
    expect((await act(current)).ok).toBe(false);
    store.set(wallet, bodyOf(account));
    store.delete(`${Collections.Customers}/${customerId}`);
    expect((await act(current)).ok).toBe(false);
  });

  it('requires points, and also self-view for client reads', async () => {
    const { ports } = setup();
    const off = manageCompanion({ ...ports, ...memoryFlagsPorts([]) });
    expect(unwrapErr(await off(publish)).errorCode).toBe(
      PipelineErrorCode.Unavailable,
    );
    const noSelfView = manageCompanion({
      ...ports,
      ...memoryFlagsPorts([FlagName.LoyaltyPoints]),
    });
    expect(unwrapErr(await noSelfView(current)).errorCode).toBe(
      PipelineErrorCode.Unavailable,
    );
    expect((await noSelfView(inspect)).ok).toBe(true);
  });
});
