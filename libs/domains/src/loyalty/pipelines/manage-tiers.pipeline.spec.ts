import { describe, expect, it } from 'vitest';
import {
  BookingLifecycle,
  SeatOutcome,
} from '@creativo/domains/booking/components';
import {
  appointmentFixture,
  locationFixture,
  seatFixture,
} from '@creativo/domains/booking/testing';
import {
  memoryDefaultLocationPorts,
  memoryLocationLoadPorts,
} from '@creativo/domains/catalog/testing';
import { FlagName } from '@creativo/domains/contracts/components';
import { Collections } from '@creativo/domains/contracts/entities';
import { PipelineErrorCode } from '@creativo/domains/contracts/errors';
import {
  bodyOf,
  FIXTURE_IDS,
  FIXTURE_NOW_UTC_MS as NOW,
  FIXTURE_TODAY as TODAY,
  memoryFlagsPorts,
  memoryStore,
  memoryTxPorts,
  unwrapErr,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import {
  LocalDate,
  TierRevisionId,
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { Role } from '@creativo/domains/identity/components';
import {
  customerFixture,
  registeredUserFixture,
} from '@creativo/domains/identity/testing';
import { TierAction } from '@creativo/domains/loyalty/components';
import { loyaltyCatalogFixture } from '@creativo/domains/loyalty/testing';
import { memoryProgramsWorld } from '@creativo/domains/marketing/testing';
import { manageTiers } from './manage-tiers.pipeline';

const owner = { callerRoles: [Role.Admin], callerUserId: UserId.of('owner') };
const client = { callerRoles: [Role.Client], callerUserId: FIXTURE_IDS.client };
const schedule = {
  ...owner,
  tierAction: TierAction.Schedule,
  silver: 2,
  gold: 5,
  platinum: 12,
  baseVersion: 1,
  effectiveFromLocalDate: LocalDate.addDays(TODAY, 1),
} as const;
const progress = {
  ...client,
  tierAction: TierAction.Progress,
  customerId: FIXTURE_IDS.customer,
} as const;

function setup() {
  let now = NOW;
  const store = memoryStore([
    ...[owner, client].map(({ callerUserId, callerRoles }) => ({
      path: [Collections.Users, callerUserId],
      body: bodyOf(
        registeredUserFixture({ id: callerUserId, roles: callerRoles }),
      ),
    })),
    {
      path: [Collections.Customers, FIXTURE_IDS.customer],
      body: bodyOf(
        customerFixture({
          id: FIXTURE_IDS.customer,
          userId: client.callerUserId,
        }),
      ),
    },
    ...loyaltyCatalogFixture().tiers.map((tier) => ({
      path: [Collections.TierDefinitions, tier.id],
      body: bodyOf(tier),
    })),
    {
      path: [Collections.Appointments, FIXTURE_IDS.appointment],
      body: bodyOf(
        appointmentFixture({
          lifecycle: BookingLifecycle.complete(NOW),
          seats: [seatFixture({ outcome: SeatOutcome.worked(NOW) })],
        }),
      ),
    },
  ]);
  const ports = {
    ...memoryTxPorts(store, { nowUtcMs: () => now }),
    ...memoryDefaultLocationPorts(),
    ...memoryLocationLoadPorts(
      memoryProgramsWorld({ locations: [locationFixture()] }),
    ),
    ...memoryFlagsPorts([FlagName.LoyaltySelfView, FlagName.LoyaltyTiers]),
  };
  return {
    store,
    ports,
    act: manageTiers(ports),
    advance: () => {
      now = UtcEpochMs.plusDays(now, 1);
    },
  };
}

describe('manageTiers', () => {
  it('replays a lost reply once, rejects a competing draft and changes the threshold only at the day boundary', async () => {
    const { store, act, advance } = setup();
    const response = unwrapOk(await act(schedule));
    expect(response.rules.map((r) => r.silver)).toEqual([6, 2]);
    expect(unwrapOk(await act(schedule))).toEqual(response);
    expect(unwrapErr(await act({ ...schedule, silver: 3 })).errorCode).toBe(
      PipelineErrorCode.CatalogChanged,
    );
    expect(unwrapOk(await act(progress))).toMatchObject({
      visits: 1,
      rules: response.rules,
    });
    expect(JSON.stringify(response)).not.toContain('publishedBy');
    const original = store.get(
      [Collections.LoyaltyPolicies, TierRevisionId.revision(2)].join('/'),
    );
    expect(original).toMatchObject({
      silver: 2,
      publishedBy: owner.callerUserId,
    });
    advance();
    expect(unwrapOk(await act(progress)).rules.map((r) => r.silver)).toEqual([
      2,
    ]);
    const v3 = {
      ...schedule,
      baseVersion: 2,
      silver: 3,
      effectiveFromLocalDate: LocalDate.addDays(TODAY, 2),
    };
    expect(unwrapOk(await act(v3)).rules.map((r) => r.silver)).toEqual([2, 3]);
    expect(unwrapOk(await act(progress)).rules.map((r) => r.silver)).toEqual([
      2, 3,
    ]);
    expect(
      store.get(
        [Collections.LoyaltyPolicies, TierRevisionId.revision(2)].join('/'),
      ),
    ).toEqual(original);
  });

  it('enforces token and stored access, ownership, self-view and kill switches', async () => {
    const { ports, act } = setup();
    expect((await act({ ...schedule, ...client })).ok).toBe(false);
    expect((await act({ ...schedule, callerRoles: [Role.Client] })).ok).toBe(
      false,
    );
    expect(
      (await act({ ...schedule, callerUserId: client.callerUserId })).ok,
    ).toBe(false);
    expect(
      (await act({ ...progress, callerUserId: owner.callerUserId })).ok,
    ).toBe(false);
    expect((await act({ ...progress, ...owner })).ok).toBe(true);
    const staffOnly = manageTiers({
      ...ports,
      ...memoryFlagsPorts([FlagName.LoyaltyTiers]),
    });
    expect((await staffOnly(progress)).ok).toBe(false);
    expect((await staffOnly({ ...progress, ...owner })).ok).toBe(true);
    const off = manageTiers({ ...ports, ...memoryFlagsPorts([]) });
    expect((await off(schedule)).ok).toBe(false);
    expect((await off(progress)).ok).toBe(false);
  });
});
