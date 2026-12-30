import { describe, expect, it } from 'vitest';
import {
  BookingLifecycle,
  SeatLabel,
  SeatOccupant,
  SeatOutcome,
} from '@creativo/domains/booking/components';
import {
  appointmentFixture,
  seatFixture,
} from '@creativo/domains/booking/testing';
import { Collections } from '@creativo/domains/contracts/entities';
import { StoredDocumentSystem } from '@creativo/domains/contracts/systems';
import {
  deepFreeze,
  FIXTURE_IDS,
  FIXTURE_NOW_UTC_MS as NOW,
  FIXTURE_TODAY as TODAY,
  localDate,
} from '@creativo/domains/contracts/testing';
import {
  CustomerId,
  LocalDate,
  TierId,
  TierRevisionId,
} from '@creativo/domains/foundation/primitives';
import {
  TierAction,
  TierOverride,
  TierRulesCall,
} from '@creativo/domains/loyalty/components';
import {
  loyaltyAccountFixtures,
  loyaltyCatalogFixture,
} from '@creativo/domains/loyalty/testing';
import { TierRulesSystem as Rules } from './tier-rules.system';

const rule = {
  silver: 6,
  gold: 12,
  platinum: 20,
  effectiveFromLocalDate: localDate('2025-03-01'),
  version: 1,
};
const ladder = loyaltyCatalogFixture().tiers;
const holder = loyaltyAccountFixtures.georgi.account;
const answer = { today: TODAY, rules: [rule], visits: 6 };

describe('visit tiers', () => {
  it('counts a client once per completed appointment, within 365 inclusive local days', () => {
    const worked = SeatOutcome.worked(NOW);
    const another = CustomerId.of('another');
    const visits = deepFreeze([
      appointmentFixture({
        lifecycle: BookingLifecycle.complete(NOW),
        seats: [
          seatFixture({ outcome: worked }),
          seatFixture({ outcome: worked }),
        ],
      }),
      ...[-365, -364, 1].map((offset) =>
        appointmentFixture({
          lifecycle: BookingLifecycle.complete(NOW),
          localDate: LocalDate.addDays(TODAY, offset),
          seats: [seatFixture({ outcome: worked })],
        }),
      ),
      appointmentFixture({
        lifecycle: BookingLifecycle.complete(NOW),
        seats: [
          seatFixture({ outcome: SeatOutcome.noShow(NOW) }),
          seatFixture({
            outcome: worked,
            occupant: SeatOccupant.walkIn(another, SeatLabel.of('Guest')),
          }),
        ],
      }),
      appointmentFixture({ lifecycle: BookingLifecycle.pending(NOW) }),
    ]);
    const result = () => Rules.visits(FIXTURE_IDS.customer, visits, TODAY);
    expect(result()).toBe(2);
    expect(result()).toBe(2);
    expect(Rules.visits(another, visits, TODAY)).toBe(1);
  });

  it('is pure across thresholds and corrections, without changing points', () => {
    const frozen = deepFreeze(holder);
    const once = Rules.standing(frozen, ladder, answer);
    expect(Rules.standing(frozen, ladder, answer)).toEqual(once);
    expect(once?.account).toMatchObject({
      tierId: 'silver',
      tierRemaining: 6,
      balance: holder.balance,
    });
    expect(
      Rules.standing(frozen, ladder, { ...answer, visits: 5 })?.account,
    ).toMatchObject({
      tierId: 'bronze',
      tierRemaining: 1,
      balance: holder.balance,
    });
    expect(
      Rules.standing(frozen, ladder, { ...answer, visits: 20 })?.account,
    ).toMatchObject({
      tierId: 'platinum',
      tierRemaining: null,
      nextTierId: null,
    });
    expect(Rules.standing(frozen, [], answer)).toBeNull();
    expect(
      Rules.standing(frozen, ladder, { ...answer, visits: null }),
    ).toBeNull();
  });

  it('honours an override through its last day, then returns to earned status', () => {
    const overridden = {
      ...holder,
      ...TierOverride.award(TierId.of('gold'), TODAY, 'earned'),
    };
    expect(Rules.standing(overridden, ladder, answer)?.current.id).toBe('gold');
    expect(
      Rules.standing(overridden, ladder, {
        ...answer,
        today: LocalDate.addDays(TODAY, 1),
      })?.current.id,
    ).toBe('silver');
  });

  it('previews published thresholds and refuses forged, inconsistent or non-increasing values', () => {
    const next = { silver: 4, gold: 9, platinum: 24 };
    expect(Rules.preview(rule, next, 10)).toEqual({
      current: 'silver',
      proposed: 'gold',
    });
    expect(Rules.preview(rule, next, -1)).toBeNull();
    expect(Rules.proposal(rule, TODAY, rule)).toBeNull();
    const proposal = Rules.proposal(rule, TODAY, next);
    expect(TierRulesCall.accepts(proposal)).toBe(true);
    for (const bad of [
      { silver: 0 },
      { gold: 4 },
      { silver: 1.5 },
      { platinum: 366 },
      { callerRoles: [] },
    ])
      expect(TierRulesCall.accepts({ ...proposal, ...bad })).toBe(false);
    expect(
      TierRulesCall.accepts({
        tierAction: TierAction.Inspect,
        customerId: 'x',
      }),
    ).toBe(false);
    expect(TierRulesCall.decode(answer)).toEqual({ ok: true, value: answer });
    expect(TierRulesCall.decode({ ...answer, rules: [rule, rule] }).ok).toBe(
      false,
    );
    expect(TierRulesCall.decode({ ...answer, visits: -1 }).ok).toBe(false);
    const doc = {
      ...rule,
      id: TierRevisionId.HEAD,
      version: 2,
      publishedBy: FIXTURE_IDS.client,
      publishedAtUtcMs: NOW,
    };
    const guard = StoredDocumentSystem.guardOf(Collections.LoyaltyPolicies);
    expect(guard?.(doc).ok).toBe(true);
    expect(guard?.({ ...doc, id: TierRevisionId.revision(3) }).ok).toBe(false);
    expect(guard?.({ ...doc, silver: 40 }).ok).toBe(false);
  });
});
