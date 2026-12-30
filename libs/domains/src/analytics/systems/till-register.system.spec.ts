import { describe, expect, it } from 'vitest';
import { TillMonthCall } from '@creativo/domains/analytics/components';
import { unwrapOk } from '@creativo/domains/contracts/testing';
import {
  LocalDate,
  LocationId,
  PriceCents,
} from '@creativo/domains/foundation/primitives';
import {
  type TillRegisterCount,
  TillRegisterSystem,
} from './till-register.system';

const monthStart = unwrapOk(LocalDate.parse('2024-02-01'));
const next = LocalDate.addDays(monthStart, 1);
const last = LocalDate.addDays(monthStart, 28);
const cents = (value: number) => unwrapOk(PriceCents.signed(value));
const count = (cash: number, card = 0) => ({
  cashCents: cents(cash),
  cardCents: cents(card),
});
const day = {
  ...TillMonthCall.empty(),
  ...count(5000),
  worked: 1,
  netCents: cents(5000),
  expectedCents: cents(5000),
  localDate: monthStart,
};
const report = {
  locationId: LocationId.of('shop'),
  monthStart,
  days: [day, { ...day, localDate: next }],
  chairs: [],
};

describe('private daily register comparison', () => {
  it('retains both opposite daily differences over €20 and the correct monthly verdict, including leap day', () => {
    const counts = new Map([
      [monthStart, count(7100)],
      [next, count(2900)],
    ]);
    const before = structuredClone([report, counts]);
    const result = TillRegisterSystem.reconcile(report, counts, true);
    expect(result.days).toHaveLength(29);
    expect(result.days.at(-1)?.localDate).toBe(last);
    expect(result.differences.map((row) => row.comparison?.difference)).toEqual(
      [2100, -2100],
    );
    expect(result.comparison).toMatchObject({
      difference: 0,
      withinTwoPercent: true,
      explain: true,
      reconciled: false,
    });
    expect(TillRegisterSystem.reconcile(report, counts, true)).toEqual(result);
    expect([report, counts]).toEqual(before);
  });

  it('keeps register-only refunds and tender swaps even when the month and daily totals match', () => {
    const counts = new Map([
      [monthStart, count(2900, 2100)],
      [next, count(5000)],
      [last, count(-400, 400)],
    ]);
    const result = TillRegisterSystem.reconcile(report, counts, true);
    expect(result.differences.map((row) => row.localDate)).toEqual([
      monthStart,
      last,
    ]);
    expect(result.differences[0]?.comparison).toMatchObject({
      difference: 0,
      explain: true,
    });
    expect(result.differences[1]?.comparison).toMatchObject({
      cashDifference: -400,
      cardDifference: 400,
    });
    expect(result.comparison).toMatchObject({
      actual: 10000,
      difference: 0,
      explain: true,
    });
  });

  it('requires complete pairs on each started date and explicit confirmation of all unused dates', () => {
    const counts = new Map([
      [monthStart, count(5000)],
      [next, count(5000)],
    ]);
    expect(TillRegisterSystem.reconcile(report, counts, false)).toMatchObject({
      comparison: null,
      incomplete: 0,
      unused: 27,
    });
    const partial = { ...count(0), cashCents: null };
    const started = new Map<LocalDate, TillRegisterCount>(counts).set(
      last,
      partial,
    );
    expect(TillRegisterSystem.reconcile(report, started, true)).toMatchObject({
      comparison: null,
      incomplete: 1,
      unused: 26,
    });
    counts.delete(next);
    expect(TillRegisterSystem.reconcile(report, counts, true)).toMatchObject({
      comparison: null,
      incomplete: 1,
    });
    const allDays = new Map(
      LocalDate.range(monthStart, last).map((date) => [date, count(0)]),
    );
    expect(
      TillRegisterSystem.reconcile(report, allDays, false).comparison?.actual,
    ).toBe(0);
  });

  it('does not report a percentage with missing, reversed or stale marks, even at an exact match', () => {
    for (const patch of [
      { missing: 1 },
      { reversed: 1 },
      { changed: 1 },
      { excluded: 1 },
      { unresolved: 1 },
    ]) {
      const row = { ...day, ...patch };
      expect(
        TillMonthCall.compare(row, cents(5000), cents(0))?.withinTwoPercent,
      ).toBeNull();
      const counts = new Map([[monthStart, count(5000)]]);
      const result = TillRegisterSystem.reconcile(
        { ...report, days: [row] },
        counts,
        true,
      );
      expect(result.comparison).toMatchObject({
        difference: 0,
        withinTwoPercent: null,
      });
    }
  });

  it('rejects out-of-scope dates and unsafe running sums even if a later refund would hide overflow', () => {
    const counts = new Map([
      [monthStart, count(Number.MAX_SAFE_INTEGER)],
      [next, count(1)],
      [last, count(-100)],
    ]);
    expect(TillRegisterSystem.reconcile(report, counts, true)).toMatchObject({
      comparison: null,
      invalid: true,
    });
    counts.set(monthStart, count(100));
    counts.set(LocalDate.addDays(last, 1), count(1));
    expect(TillRegisterSystem.reconcile(report, counts, true)).toMatchObject({
      comparison: null,
      invalid: true,
    });
  });
});
