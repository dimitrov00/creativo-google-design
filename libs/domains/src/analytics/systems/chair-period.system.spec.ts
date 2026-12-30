import { describe, expect, it } from 'vitest';
import { TillMonthCall } from '@creativo/domains/analytics/components';
import { cents } from '@creativo/domains/booking/testing';
import { localDate } from '@creativo/domains/contracts/testing';
import { BarberId, LocationId } from '@creativo/domains/foundation/primitives';
import { CommissionBasis, TipPolicy } from './chair-earnings.system';
import { ChairPeriodSystem, type ChairTerms } from './chair-period.system';

const monthStart = localDate('2026-03-01');
const next = localDate('2026-03-05');
const alpha = BarberId.of('=a;b');
const beta = BarberId.of('beta');
const day = {
  ...TillMonthCall.empty(),
  worked: 1,
  localDate: next,
  netCents: cents(2000),
  tipsCents: cents(100),
  discountCents: cents(200),
  expectedCents: cents(2100),
  cashCents: cents(2100),
};
const report: TillMonthCall.Report = {
  monthStart,
  locationId: LocationId.of('+shop'),
  days: [day],
  chairs: [alpha, beta].map((barberId) => ({
    barberId,
    netCents: cents(1000),
    discountCents: cents(100),
    tipsCents: cents(50),
    localDate: next,
    seats: 1,
    splitSeats: 1,
    chairSettlement: TillMonthCall.settlement.Cleared,
  })),
};
const check = TillMonthCall.compare(day, cents(2100), cents(0));
const terms: readonly ChairTerms[] = [
  {
    barberId: alpha,
    commissionBasis: CommissionBasis.Net,
    tipPolicy: TipPolicy.Include,
    rates: [
      { effective: monthStart, percentage: '50' },
      { effective: next, percentage: '37,50' },
    ],
  },
  {
    barberId: beta,
    commissionBasis: CommissionBasis.Gross,
    tipPolicy: TipPolicy.Separate,
    rates: [{ effective: monthStart, percentage: '40' }],
  },
];
const { period, restore, blank, compare } = ChairPeriodSystem;
const draft = period(report, terms, check);
const rates = draft.ratesFile ?? '';
const header = 'monthStart;location;currency;barber;recordedCents';
const first = '2026-03-01;shop-%2Bshop;EUR;barber-%3Da%3Bb;';
const second = '2026-03-01;shop-%2Bshop;EUR;barber-beta;';
const recorded = [header, second + '440', first + '425'].join('\n');

describe('monthly chair comparison', () => {
  it('round-trips an ordered schedule and compares independent amounts without mutation', () => {
    const saved = structuredClone([report, terms, check, draft]);
    expect(rates).toContain(
      first + 'NET_SERVICES;INCLUDE_TIPS;2026-03-05;37,50',
    );
    expect(rates).not.toContain('Cents');
    expect(restore(report, rates)).toEqual(terms);
    expect(draft.template).toBe(
      '\uFEFF' + header + '\r\n' + first + '\r\n' + second + '\r\n',
    );
    const result = compare(report, draft, recorded);
    expect(result).toEqual({
      matches: true,
      lines: [
        {
          barberId: alpha,
          draftCents: 425,
          recordedCents: 425,
          differenceCents: 0,
        },
        {
          barberId: beta,
          draftCents: 440,
          recordedCents: 440,
          differenceCents: 0,
        },
      ],
    });
    expect(period(report, terms, check)).toEqual(draft);
    expect(compare(report, draft, recorded)).toEqual(result);
    expect([report, terms, check, draft]).toEqual(saved);
  });
  it('supports unfinished drafts without silently losing a partially entered rate', () => {
    const empty = blank(report);
    const partial = terms.slice(0, 1).concat(empty.slice(1));
    expect(period(report, empty, null).ratesFile).toBeNull();
    const unfinished = period(report, partial, check);
    expect(unfinished).toMatchObject({ template: null, pending: [beta] });
    expect(restore(report, unfinished.ratesFile ?? '')).toEqual(partial);
    expect(compare(report, unfinished, recorded)).toBeNull();
    expect(
      period(
        report,
        partial.map((row) => ({ ...row, tipPolicy: TipPolicy.Include })),
        check,
      ).ratesFile,
    ).toBeNull();
  });
  it('refuses a rate file atomically on scope, policy, duplicate, chronology, size or content errors', () => {
    for (const invalid of [
      '',
      rates.replace('EUR', 'GBP'),
      rates.replace('shop-%2Bshop', 'shop-other'),
      rates.replace('barber-beta', 'barber-other'),
      rates.replace('2026-03-01', '2026-04-01'),
      rates.replace('2026-03-05', monthStart),
      rates.replace('INCLUDE_TIPS', 'SEPARATE_TIPS'),
      rates.replace('NET_SERVICES', 'bad'),
      rates.replace('37,50', '=3+7'),
      rates.replace('37,50', '100.01'),
      rates.replace('37,50', '37,50;'),
      rates + 'x'.repeat(ChairPeriodSystem.maxBytes),
    ])
      expect(restore(report, invalid)).toBeNull();
  });
  it('keeps omissions distinct from zero and catches offsetting and changed amounts', () => {
    expect(
      compare(report, draft, [header, first + '0'].join('\n')),
    ).toMatchObject({
      matches: false,
      lines: [
        { differenceCents: -425 },
        { recordedCents: null, differenceCents: null },
      ],
    });
    expect(compare(report, draft, draft.template ?? '')?.matches).toBe(false);
    expect(
      compare(
        report,
        draft,
        recorded.replace('440', '439').replace('425', '426'),
      ),
    ).toMatchObject({
      matches: false,
      lines: [{ differenceCents: 1 }, { differenceCents: -1 }],
    });
    const newTerms = terms.map((item) => ({
      ...item,
      tipPolicy: TipPolicy.Include,
    }));
    expect(
      compare(report, period(report, newTerms, check), recorded)?.matches,
    ).toBe(false);
  });
  it('refuses duplicate, unknown and malformed pay entries and a changed shop, register or receipt', () => {
    for (const invalid of [
      '',
      recorded.replace(first, second),
      recorded.replace('beta', 'gamma'),
      recorded.replace('EUR', 'USD'),
      recorded.replace('2026-03', '2026-04'),
      recorded.replace('440', '-1'),
      recorded.replace('440', '4.40'),
      recorded.replace('440', '=440'),
      recorded.replace('440', '9007199254740992'),
    ])
      expect(compare(report, draft, invalid)).toBeNull();
    expect(
      compare({ ...report, locationId: LocationId.of('new') }, draft, recorded),
    ).toBeNull();
    expect(compare(report, period(report, terms, null), recorded)).toBeNull();
    const reversed = {
      ...report,
      chairs: report.chairs.map((row) => ({
        ...row,
        chairSettlement: TillMonthCall.settlement.Reversed,
      })),
    };
    expect(period(reversed, terms, check).template).toBeNull();
  });
});
