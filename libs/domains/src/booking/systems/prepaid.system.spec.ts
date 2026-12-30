import { describe, expect, it } from 'vitest';
import {
  BillPending,
  PrepaidProduct,
  SeatOccupant,
  SubjectRelationship,
  TillAction,
} from '@creativo/domains/booking/components';
import type { PrepaidVoucher } from '@creativo/domains/booking/entities';
import { cents, seatFixture } from '@creativo/domains/booking/testing';
import { Collections } from '@creativo/domains/contracts/entities';
import {
  FIXTURE_IDS as ids,
  FIXTURE_NOW_UTC_MS as now,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import {
  Currency,
  GiftVoucherId,
  LocationId,
  ServiceId,
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { ErasureLifecycle } from '@creativo/domains/governance/components';
import { Role } from '@creativo/domains/identity/components';
import {
  customerFixture,
  registeredUserFixture,
} from '@creativo/domains/identity/testing';
import {
  VoucherCode,
  VoucherLifecycle,
} from '@creativo/domains/loyalty/components';
import { VoucherSystem } from '@creativo/domains/loyalty/redemption';
import { BillingSystem } from './billing.system';
import { PrepaidSystem as S } from './prepaid.system';

const pair: PrepaidVoucher = {
  ...VoucherLifecycle.active(),
  id: GiftVoucherId.of('pp_' + 'a'.repeat(64)),
  code: VoucherCode.of('PP-12345678901234567890'),
  prepaidProduct: PrepaidProduct.Package,
  prepaidServiceId: ids.service,
  prepaidUnits: 2,
  prepaidLocationId: ids.location,
  prepaidTender: TillAction.Card,
  balanceCents: cents(5600),
  initialValueCents: cents(5600),
  currency: Currency.EUR,
  issuedAtUtcMs: now,
  expiresAtUtcMs: null,
  expiresLocalDate: null,
  issuedToCustomerId: ids.customer,
  holderUserId: ids.client,
};
const seats = [seatFixture()];
const other = [
  seatFixture({
    occupant: SeatOccupant.account(
      UserId.of('other'),
      ids.customer,
      SubjectRelationship.Self,
    ),
  }),
];
const settle = (amount: number, card = pair) =>
  unwrapOk(
    BillingSystem.settleVouchers(
      { billPending: BillPending.Set, codes: [card.code] },
      [],
      { amountCents: cents(amount), currency: Currency.EUR },
      [card],
      now,
    ),
  );
const customer = customerFixture({ id: ids.customer, userId: ids.client });
const holder = registeredUserFixture({ id: ids.client });
const staff = registeredUserFixture({
  id: UserId.of('desk'),
  roles: [Role.Admin],
});

describe('PrepaidSystem', () => {
  it('one unit consumes exactly one matching seat and remains stable through an ordinary edit', () => {
    const snapshot = structuredClone([pair, seats]);
    const paid = settle(2800);
    expect(paid).toEqual(settle(2800));
    const live = paid.voucherRedemptions;
    expect(S.applies([pair], live, seats, ids.location, false)).toBe(true);
    expect(paid.touched[0]?.balanceCents).toBe(2800);
    const masked = S.mask(live);
    expect(masked[0]?.code).toMatch(/^HELD-/);
    expect(VoucherCode.prepaid(masked[0]?.code)).toBe(false);
    const earlier = S.forBill(paid.touched, masked);
    const kept = unwrapOk(
      BillingSystem.settleVouchers(
        { billPending: BillPending.Keep },
        masked,
        { amountCents: cents(2800), currency: Currency.EUR },
        earlier,
        now,
      ),
    );
    expect(kept.voucherRedemptions).toEqual(masked);
    expect(
      S.applies(earlier, kept.voucherRedemptions, seats, ids.location, false),
    ).toBe(true);
    expect([pair, seats]).toEqual(snapshot);
  });
  it('rejects split units, mixed subjects, removed service or shop and stacked discounts', () => {
    const live = settle(2800).voucherRedemptions;
    expect(
      S.applies(
        [pair],
        settle(100).voucherRedemptions,
        seats,
        ids.location,
        false,
      ),
    ).toBe(false);
    expect(S.applies([pair], live, other, ids.location, false)).toBe(false);
    expect(
      S.applies([pair], live, [...seats, ...other], ids.location, false),
    ).toBe(false);
    expect(
      S.applies(
        [pair],
        live,
        [seatFixture({ serviceId: ServiceId.of('other') })],
        ids.location,
        false,
      ),
    ).toBe(false);
    expect(S.applies([pair], live, seats, LocationId.of('other'), false)).toBe(
      false,
    );
    expect(S.applies([pair], live, seats, ids.location, true)).toBe(false);
    expect(
      S.applies([pair], [...live, ...live], seats, ids.location, false),
    ).toBe(false);
    expect(
      S.applies(
        [{ ...pair, holderUserId: null }],
        live,
        seats,
        ids.location,
        false,
      ),
    ).toBe(false);
  });
  it('restores a cancelled package unit or partial gift once and always writes the protected balance root', () => {
    const gift = {
      ...pair,
      prepaidProduct: PrepaidProduct.Gift,
      prepaidServiceId: null,
      prepaidUnits: null,
    };
    for (const [card, total] of [
      [pair, 2800],
      [gift, 1750],
    ] as const) {
      const paid = settle(total, card);
      expect(
        S.applies([card], paid.voucherRedemptions, seats, ids.location, false),
      ).toBe(true);
      expect(paid.touched[0]?.balanceCents).toBe(5600 - total);
      const lines = S.mask(paid.voucherRedemptions);
      const undone = VoucherSystem.restorePlan(
        lines,
        paid.touched,
        UtcEpochMs.plusMs(now, 1),
      )!;
      expect(undone.vouchers[0]?.balanceCents).toBe(5600);
      expect(
        VoucherSystem.transitionWrite(paid.touched[0]!, undone.vouchers[0]!)
          .path,
      ).toEqual([Collections.PrepaidVouchers, pair.id]);
      expect(
        VoucherSystem.restorePlan(
          undone.voucherRedemptions,
          undone.vouchers,
          now,
        ),
      ).toBeNull();
      expect(S.forBill([card], undone.voucherRedemptions)[0]?.code).toBe(
        card.code,
      );
    }
  });
  it('rechecks the actual holder, live identity and desk permission at save independently of the preview', () => {
    expect(S.resolve(pair, customer, other, now).ok).toBe(false);
    expect(S.resolve(pair, customer, seats, now).ok).toBe(true);
    expect(
      S.recheck(pair, seats, [Role.Admin], staff, customer, holder, now),
    ).toBe(true);
    expect(
      S.recheck(pair, seats, [Role.Barber], staff, customer, holder, now),
    ).toBe(false);
    expect(
      S.recheck(
        pair,
        seats,
        [Role.Admin],
        { ...staff, roles: [Role.Barber] },
        customer,
        holder,
        now,
      ),
    ).toBe(false);
    expect(
      S.recheck(
        pair,
        seats,
        [Role.Admin],
        staff,
        { ...customer, ...ErasureLifecycle.begin(now) },
        holder,
        now,
      ),
    ).toBe(false);
    expect(
      S.recheck(pair, seats, [Role.Admin], staff, customer, null, now),
    ).toBe(false);
    expect(
      S.recheck(pair, seats, [Role.Admin], staff, customer, staff, now),
    ).toBe(false);
  });
});
