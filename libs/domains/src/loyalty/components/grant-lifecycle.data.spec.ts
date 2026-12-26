import { describe, expect, it } from 'vitest';
import { UserId, UtcEpochMs } from '@creativo/domains/foundation/primitives';
import { GrantStatus } from '@creativo/domains/loyalty/primitives';
import { unwrapOk } from '@creativo/domains/contracts/testing';
import { GrantCapacity, GrantCapacityTerms } from './grant-capacity-terms.data';
import { GrantExpiry, GrantExpiryTerms } from './grant-expiry-terms.data';
import { GrantLifecycle } from './grant-lifecycle.data';

// The capacity / expiry factory cases of `coupon-grant.spec.ts`; the
// lifecycle (`burn`, `restore`, `isUsable`, the bill's settle and release)
// is CouponGrantSystem's.

const at = (ms: number): UtcEpochMs => unwrapOk(UtcEpochMs.of(ms));

describe('the grant vocabularies', () => {
  it('keeps one SCREAMING tag per state', () => {
    expect(Object.values(GrantStatus)).toEqual([
      'ACTIVE',
      'USED',
      'EXPIRED',
      'REVOKED',
    ]);
    expect(Object.values(GrantCapacity)).toEqual(['SINGLE_USE', 'MULTI_USE']);
    expect(Object.values(GrantExpiry)).toEqual(['NO_EXPIRY', 'EXPIRES_AT']);
  });
});

describe('GrantCapacityTerms', () => {
  it('builds a single-use capacity', () => {
    expect(GrantCapacityTerms.singleUse()).toEqual({
      grantCapacity: 'SINGLE_USE',
    });
  });

  it('builds a multi-use capacity with every use remaining', () => {
    expect(GrantCapacityTerms.multiUse(3)).toEqual({
      ok: true,
      value: { grantCapacity: 'MULTI_USE', usesRemaining: 3, usesGranted: 3 },
    });
  });

  it.each([0, -1, 1.5, Number.NaN])(
    'refuses a multi-use capacity of %s',
    (total) => {
      expect(GrantCapacityTerms.multiUse(total)).toEqual({
        ok: false,
        error: {
          errorCode: 'ENGAGEMENT_COUPON_GRANT_INVALID_CAPACITY',
          attempted: total,
        },
      });
    },
  );
});

describe('GrantExpiryTerms', () => {
  it('builds no expiry and an absolute one', () => {
    expect(GrantExpiryTerms.none()).toEqual({ grantExpiry: 'NO_EXPIRY' });
    expect(GrantExpiryTerms.at(at(1_767_225_600_000))).toEqual({
      grantExpiry: 'EXPIRES_AT',
      grantExpiresAtUtcMs: 1_767_225_600_000,
    });
  });
});

describe('GrantLifecycle', () => {
  it('starts a fresh grant active, with its capacity and expiry flat beside it', () => {
    const lifecycle = GrantLifecycle.active(
      GrantCapacityTerms.singleUse(),
      GrantExpiryTerms.none(),
    );
    expect(lifecycle).toEqual({
      grantStatus: 'ACTIVE',
      grantCapacity: 'SINGLE_USE',
      grantExpiry: 'NO_EXPIRY',
    });
    expect(GrantLifecycle.isActive(lifecycle)).toBe(true);
  });

  it('tells a spent grant from an active one, the issue terms kept (OR-13)', () => {
    const used = GrantLifecycle.used(
      GrantLifecycle.active(
        GrantCapacityTerms.singleUse(),
        GrantExpiryTerms.none(),
      ),
      at(1),
      '',
    );
    expect(used).toEqual({
      grantStatus: 'USED',
      grantCapacity: 'SINGLE_USE',
      grantExpiry: 'NO_EXPIRY',
      usedAtUtcMs: 1,
      usedNote: '',
    });
    expect(GrantLifecycle.isActive(used)).toBe(false);
  });

  it('stores a spent multi-use grant with no use remaining, its expiry as it was', () => {
    const terms = {
      ...unwrapOk(GrantCapacityTerms.multiUse(3)),
      ...GrantExpiryTerms.at(at(9)),
    };
    expect(GrantLifecycle.used(terms, at(2), 'appointment:appt-1')).toEqual({
      grantStatus: 'USED',
      grantCapacity: 'MULTI_USE',
      usesRemaining: 0,
      usesGranted: 3,
      grantExpiry: 'EXPIRES_AT',
      grantExpiresAtUtcMs: 9,
      usedAtUtcMs: 2,
      usedNote: 'appointment:appt-1',
    });
  });

  it('copies exactly its variant out of a whole grant', () => {
    const multi = unwrapOk(GrantCapacityTerms.multiUse(2));
    const active = GrantLifecycle.active(multi, GrantExpiryTerms.at(at(9)));
    const grant = { ...active, couponId: 'c-1' };
    expect(GrantLifecycle.sliceOf(grant)).toEqual(active);
    const used = GrantLifecycle.used(active, at(3), 'seed');
    const spent = { ...used, couponId: 'c-1' };
    expect(GrantLifecycle.sliceOf(spent)).toEqual(used);
    const expired = GrantLifecycle.expired(at(5), at(4));
    expect(GrantLifecycle.sliceOf(expired)).toEqual({
      grantStatus: 'EXPIRED',
      expiredAtUtcMs: 5,
      expiryScheduledAtUtcMs: 4,
    });
    const revoked = GrantLifecycle.revoked(
      at(6),
      UserId.of('u-admin'),
      'abuse',
    );
    expect(GrantLifecycle.sliceOf(revoked)).toEqual({
      grantStatus: 'REVOKED',
      revokedAtUtcMs: 6,
      revokedByUserId: 'u-admin',
      revocationReason: 'abuse',
    });
  });
});
