import { describe, expect, it } from 'vitest';
import { TillMonthCall } from '@creativo/domains/analytics/components';
import { cents } from '@creativo/domains/booking/testing';
import { unwrapOk } from '@creativo/domains/contracts/testing';
import {
  BarberId,
  LocalDate,
  LocationId,
} from '@creativo/domains/foundation/primitives';
import {
  ChairEarningsSystem,
  CommissionBasis,
  TipPolicy,
} from './chair-earnings.system';

const monthStart = unwrapOk(LocalDate.parse('2026-03-01'));
const next = LocalDate.addDays(monthStart, 14);
const barberId = BarberId.of('barber');
const day = {
  ...TillMonthCall.empty(),
  worked: 1,
  netCents: cents(1001),
  tipsCents: cents(75),
  discountCents: cents(99),
  expectedCents: cents(1076),
  cashCents: cents(1076),
};
const work = {
  barberId,
  netCents: day.netCents,
  discountCents: day.discountCents,
  tipsCents: day.tipsCents,
  seats: 1,
  splitSeats: 0,
  chairSettlement: TillMonthCall.settlement.Cleared,
};
const report: TillMonthCall.Report = {
  monthStart,
  locationId: LocationId.of('central'),
  days: [
    { ...day, localDate: monthStart },
    { ...day, localDate: next },
  ],
  chairs: [
    { ...work, localDate: next },
    { ...work, localDate: monthStart },
  ],
};
const controls = TillMonthCall.total(report.days) ?? TillMonthCall.empty();
const check = TillMonthCall.compare(controls, cents(2152), cents(0));
const rates = [
  { effective: monthStart, percentage: '50' },
  { effective: next, percentage: '10,50' },
];
const { Net, Gross } = CommissionBasis;
const { Include, Separate } = TipPolicy;
const { statement, points } = ChairEarningsSystem;

describe('chair earnings rehearsal', () => {
  it('switches rates on the effective service day and rounds once per day without changing inputs', () => {
    const saved = structuredClone([report, rates, check]);
    const preview = statement(report, barberId, rates, Net, Include, check);
    expect(preview).toMatchObject({
      commissionCents: 606,
      includedTipsCents: 150,
      draftCents: 756,
      canExport: true,
      lines: [
        {
          localDate: monthStart,
          effective: monthStart,
          commissionCents: 501,
          draftCents: 576,
        },
        {
          localDate: next,
          effective: next,
          commissionCents: 105,
          draftCents: 180,
        },
      ],
    });
    expect(statement(report, barberId, rates, Net, Include, check)).toEqual(
      preview,
    );
    expect([report, rates, check]).toEqual(saved);
    expect(
      statement(report, barberId, rates, Gross, Separate, check),
    ).toMatchObject({
      commissionCents: 666,
      draftCents: 666,
      includedTipsCents: 0,
      basisCents: 2200,
    });
  });
  it('requires an explicit basis and tip policy, a complete calendar and strictly ordered dates', () => {
    expect(statement(report, barberId, rates, null, Include, check)).toBeNull();
    expect(statement(report, barberId, rates, Net, null, check)).toBeNull();
    expect(
      statement(report, BarberId.of('missing'), rates, Net, Include, check),
    ).toBeNull();
    for (const draft of [
      [],
      rates.slice(1),
      [...rates, ...rates],
      [...rates, { effective: '2026-04-01', percentage: '50' }],
      [...rates, { effective: '2026-03-07', percentage: '50' }],
    ]) {
      expect(
        statement(report, barberId, draft, Net, Include, check),
      ).toBeNull();
    }
    for (const rate of [
      '',
      '-1',
      '+1',
      '00.100',
      '100.01',
      '101',
      '1e2',
      '1.',
      '2.5,2',
    ])
      expect(points(rate)).toBeNull();
    expect(points('0')).toBe(0);
    expect(points('0.01')).toBe(1);
    expect(points('100,00')).toBe(10_000);
    expect(ChairEarningsSystem.dates(monthStart)).toHaveLength(31);
    expect(ChairEarningsSystem.barbers(report)).toEqual([barberId]);
  });
  it('holds unresolved work and tips and disables export until all controls match', () => {
    for (const chairSettlement of [
      TillMonthCall.settlement.Changed,
      TillMonthCall.settlement.Missing,
      TillMonthCall.settlement.Reversed,
    ]) {
      const held = {
        ...report,
        chairs: [{ ...work, localDate: monthStart, chairSettlement }],
      };
      expect(
        statement(held, barberId, rates, Net, Include, check),
      ).toMatchObject({
        draftCents: 0,
        basisCents: 0,
        includedTipsCents: 0,
        canExport: false,
      });
    }
    const offByOne = TillMonthCall.compare(controls, cents(2151), cents(1));
    expect(
      statement(report, barberId, rates, Net, Include, offByOne)?.canExport,
    ).toBe(false);
    expect(
      statement(report, barberId, rates, Net, Include, null)?.canExport,
    ).toBe(false);
  });
  it('preserves integer precision and refuses an unsafe combined amount', () => {
    const netCents = cents(Number.MAX_SAFE_INTEGER);
    const max = {
      ...report,
      chairs: [{ ...work, localDate: monthStart, netCents }],
    };
    const full = [{ effective: monthStart, percentage: '100' }];
    expect(
      statement(max, barberId, full, Net, Separate, null)?.commissionCents,
    ).toBe(netCents);
    expect(statement(max, barberId, full, Net, Include, null)).toBeNull();
    expect(statement(max, barberId, full, Gross, Separate, null)).toBeNull();
  });
});
