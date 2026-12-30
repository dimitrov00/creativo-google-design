import { describe, expect, it } from 'vitest';
import { TillMonthCall } from '@creativo/domains/analytics/components';
import {
  BookingLifecycle,
  DiscountSource,
  SeatOutcome,
  TillAction,
} from '@creativo/domains/booking/components';
import { TillSystem } from '@creativo/domains/booking/systems';
import {
  appointmentFixture,
  cents,
  seatFixture,
} from '@creativo/domains/booking/testing';
import {
  FIXTURE_NOW_UTC_MS as now,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import {
  AppointmentId,
  AppliedDiscountId,
  BarberId,
  ClientOperationId,
  CouponGrantId,
  Currency,
  GiftVoucherId,
  LocalDate,
  PriceCents,
  SeatId,
  UserId,
} from '@creativo/domains/foundation/primitives';
import {
  Combinability,
  CouponValue,
  VoucherCode,
} from '@creativo/domains/loyalty/components';
import { TillMonthSystem } from './till-month.system';

const seat = {
  ...seatFixture({ outcome: SeatOutcome.worked(now) }),
  priceCents: cents(2500),
};
const party = appointmentFixture({
  seats: [
    seat,
    {
      ...seat,
      barberId: BarberId.of('second'),
      seatId: SeatId.of('guest'),
      tipCents: cents(250),
    },
  ],
  lifecycle: BookingLifecycle.complete(now),
  discounts: [
    {
      discountId: AppliedDiscountId.of('grant:10'),
      discountSource: DiscountSource.Grant,
      label: 'Ten percent',
      discountGrantId: CouponGrantId.of('ten'),
      appliedAtUtcMs: now,
      combinability: Combinability.Stackable,
      ...unwrapOk(CouponValue.percentOff(10)),
    },
  ],
  voucherRedemptions: [
    {
      voucherId: GiftVoucherId.of('gift'),
      code: VoucherCode.of('GIFT2025'),
      amountCents: cents(500),
      balanceAfterCents: cents(0),
      currency: seat.currency,
      appliedAtUtcMs: now,
      reversedAtUtcMs: null,
    },
  ],
});
const scope = {
  locationId: party.locationId,
  monthStart: LocalDate.startOfMonth(party.localDate),
};
const paid = {
  ...TillSystem.price(party)!,
  id: party.id,
  recordedBy: UserId.of('desk'),
  utcEpochMs: now,
  tillAction: TillAction.Card,
  previousId: null,
  operationId: unwrapOk(ClientOperationId.parse('g10-payment-card-0001')),
};

describe('monthly comparison of worked services with till marks', () => {
  it('counts full service value while deducting the funded principal only from expected external payments', () => {
    const visit = appointmentFixture({
      seats: [{ ...seat, priceCents: cents(1000) }],
      lifecycle: BookingLifecycle.complete(now),
    });
    const quote = TillSystem.credit(visit, cents(200));
    const sale = { ...paid, ...TillSystem.price(visit, quote.depositCents)! };
    const report = TillMonthSystem.report(scope, [visit], [sale], [quote]);
    expect(report?.days[0]).toMatchObject({
      netCents: 1000,
      expectedCents: 800,
      depositCents: 200,
      cardCents: 800,
      excluded: 0,
      depositReviews: 0,
      changed: 0,
    });
    expect(TillMonthCall.decode(report).ok).toBe(true);
    const day = report!.days[0]!;
    expect(TillMonthCall.total([day])?.depositCents).toBe(200);
    expect(
      TillMonthCall.total([{ ...day, expectedCents: cents(1000) }]),
    ).toBeNull();
    expect(TillMonthCall.total([{ ...day, depositReviews: 1 }])).toBeNull();
    const pending = TillMonthSystem.report(
      scope,
      [visit],
      [sale],
      [TillSystem.credit(visit, null)],
    );
    expect(pending?.days[0]).toMatchObject({
      netCents: 0,
      expectedCents: 0,
      depositCents: 0,
      cardCents: 800,
      excluded: 1,
      depositReviews: 1,
      changed: 1,
    });
    expect(
      TillMonthCall.compare(pending!.days[0]!, cents(0), cents(800))
        ?.withinTwoPercent,
    ).toBeNull();
  });

  it('counts shared bills and voucher draws once, without mutating or disclosing the source', () => {
    const before = structuredClone([party, paid]);
    const report = TillMonthSystem.report(scope, [party], [paid]);
    const first = {
      barberId: seat.barberId,
      localDate: party.localDate,
      seats: 1,
      splitSeats: 1,
      chairSettlement: TillMonthCall.settlement.Cleared,
      netCents: 2250,
      tipsCents: 0,
      discountCents: 250,
    };
    expect(report).toEqual({
      ...scope,
      chairs: expect.arrayContaining([
        first,
        { ...first, barberId: 'second', tipsCents: 250 },
      ]),
      days: [
        {
          ...TillMonthCall.empty(),
          localDate: party.localDate,
          worked: 1,
          netCents: 4500,
          tipsCents: 250,
          discountCents: 500,
          voucherCents: 500,
          expectedCents: 4250,
          cardCents: 4250,
        },
      ],
    });
    expect(TillMonthSystem.report(scope, [party], [paid])).toEqual(report);
    expect([party, paid]).toEqual(before);
    expect(TillMonthCall.decode(report).ok).toBe(true);
    expect(
      TillMonthCall.decode({
        ...report,
        days: [...report!.days, ...report!.days],
      }).ok,
    ).toBe(false);
    expect(TillMonthCall.decode({ ...report, chairs: [] }).ok).toBe(false);
    expect(TillMonthCall.decode({ ...report, chairs: [first, first] }).ok).toBe(
      false,
    );
    expect(
      TillMonthCall.decode({
        ...report,
        chairs: [{ ...first, client: 'private' }, report!.chairs[1]],
      }).ok,
    ).toBe(false);
    expect(
      TillMonthCall.decode({
        ...report,
        chairs: [{ ...first, netCents: 2300 }, report!.chairs[1]],
      }).ok,
    ).toBe(false);
    expect(
      TillMonthCall.decode({
        ...report,
        chairs: [{ ...first, chairSettlement: 'OTHER' }, report!.chairs[1]],
      }).ok,
    ).toBe(false);
  });

  it('retains a changed or orphaned receipt, never counts reversed money and flags missing marks', () => {
    const changed = { ...party, revision: 3 };
    const first = (
      visits: (typeof party)[],
      records: Parameters<typeof TillMonthSystem.report>[2],
    ) => TillMonthSystem.report(scope, visits, records)?.days[0];
    expect(first([changed], [paid])).toMatchObject({
      changed: 1,
      cardCents: 4250,
    });
    expect(first([], [paid])).toMatchObject({
      changed: 1,
      worked: 0,
      cardCents: 4250,
    });
    expect(first([party], [])).toMatchObject({
      missing: 1,
      largeDifferences: 1,
    });
    expect(
      first(
        [party],
        [
          {
            ...paid,
            tillAction: TillAction.Refunded,
            previousId: paid.operationId,
            operationId: unwrapOk(
              ClientOperationId.parse('g10-undo-card-0001'),
            ),
          },
        ],
      ),
    ).toMatchObject({
      reversed: 1,
      missing: 0,
      cardCents: 0,
      largeDifferences: 1,
    });
    expect(
      TillMonthSystem.report(
        scope,
        [party],
        [{ ...paid, id: AppointmentId.of('other') }],
      ),
    ).toBeNull();
    expect(TillMonthSystem.report(scope, [party, party], [])).toBeNull();
    expect(
      TillMonthSystem.report(
        scope,
        Array(TillMonthSystem.MAX + 1).fill(party),
        [],
      ),
    ).toBeNull();
  });

  it('does not silently evaluate open, partly served or mixed-currency visits', () => {
    const mixed = {
      ...party,
      seats: [seat, { ...seat, currency: Currency.BGN }],
    };
    const partial = {
      ...party,
      seats: [seat, seatFixture({ outcome: SeatOutcome.noShow(now) })],
    };
    for (const visit of [mixed, partial]) {
      const row = TillMonthSystem.report(scope, [visit], [])!.days[0]!;
      expect(row).toMatchObject({ excluded: 1, worked: 0 });
      expect(
        TillMonthCall.compare(row, cents(1), cents(1))?.withinTwoPercent,
      ).toBeNull();
    }
    expect(
      TillMonthSystem.report(scope, [appointmentFixture()], [])?.days[0]
        ?.unresolved,
    ).toBe(1);
    const covered = {
      ...party,
      seats: [seat],
      discounts: [],
      voucherRedemptions: [
        {
          ...party.voucherRedemptions[0]!,
          amountCents: seat.priceCents,
        },
      ],
    };
    expect(TillMonthSystem.report(scope, [covered], [])?.days[0]).toMatchObject(
      {
        worked: 1,
        voucherCents: 2500,
        expectedCents: 0,
        missing: 0,
      },
    );
  });

  it('uses integer cents, exact 2% and €20 boundaries and highlights offsetting cash/card differences', () => {
    const row = {
      ...TillMonthCall.empty(),
      worked: 1,
      netCents: cents(9800),
      expectedCents: cents(9800),
      cashCents: cents(9800),
    };
    expect(TillMonthCall.compare(row, cents(10000), cents(0))).toMatchObject({
      withinTwoPercent: true,
      difference: 200,
    });
    expect(
      TillMonthCall.compare(row, cents(10001), cents(0))?.withinTwoPercent,
    ).toBe(false);
    expect(TillMonthCall.compare(row, cents(7800), cents(2000))?.explain).toBe(
      false,
    );
    expect(TillMonthCall.compare(row, cents(7799), cents(2001))).toMatchObject({
      difference: 0,
      cashDifference: -2001,
      cardDifference: 2001,
      explain: true,
    });
    expect(
      TillMonthCall.compare(row, cents(0), cents(0))?.withinTwoPercent,
    ).toBeNull();
    expect(
      TillMonthCall.compare(
        row,
        unwrapOk(PriceCents.of(Number.MAX_SAFE_INTEGER)),
        cents(1),
      ),
    ).toBeNull();
  });
});
