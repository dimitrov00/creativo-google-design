import { CallAnswer } from '@creativo/domains/contracts/components';
import type { PipelineError } from '@creativo/domains/contracts/errors';
import {
  BarberId,
  LocalDate,
  LocationId,
  PriceCents,
  Result,
  StoredFields,
} from '@creativo/domains/foundation/primitives';

/** One location, one complete calendar month. Actual register counts never leave the device. */
export type TillMonthCall = {
  readonly locationId: LocationId;
  readonly monthStart: LocalDate;
};

/** Whether these worked seats have a matching current receipt or a fully
 * funded bill. Reversed, stale and unpaid seats stay visible for review. */
const settlement = {
  Cleared: 'CLEARED',
  Missing: 'MISSING',
  Changed: 'CHANGED',
  Reversed: 'REVERSED',
} as const;

function compareChairs(a: TillMonthCall.Chair, b: TillMonthCall.Chair): number {
  if (a.localDate !== b.localDate) return a.localDate < b.localDate ? -1 : 1;
  if (a.barberId !== b.barberId) return a.barberId < b.barberId ? -1 : 1;
  return a.chairSettlement === b.chairSettlement
    ? 0
    : a.chairSettlement < b.chairSettlement
      ? -1
      : 1;
}

function validChairs(
  raw: unknown,
  days: readonly TillMonthCall.Day[],
): raw is readonly TillMonthCall.Chair[] {
  if (!Array.isArray(raw)) return false;
  const running = days.map((day) => ({
    day,
    net: PriceCents.ZERO,
    tips: PriceCents.ZERO,
    discount: PriceCents.ZERO,
    seats: 0,
  }));
  let previous: TillMonthCall.Chair | null = null;
  let i = 0;
  for (const item of raw) {
    const row = CallAnswer.read(item);
    if (!row || Object.keys(row).length !== 8) return false;
    const {
      localDate,
      barberId,
      netCents,
      tipsCents,
      discountCents,
      seats,
      splitSeats,
      chairSettlement,
    } = row;
    if (
      !LocalDate.is(localDate) ||
      !BarberId.is(barberId) ||
      !PriceCents.is(netCents) ||
      !PriceCents.is(tipsCents) ||
      !PriceCents.is(discountCents) ||
      !StoredFields.isCount(seats) ||
      !seats ||
      !StoredFields.isCount(splitSeats) ||
      splitSeats > seats ||
      !Object.values(settlement).some((value) => value === chairSettlement)
    )
      return false;
    if (previous && compareChairs(previous, item) >= 0) return false;
    previous = item;
    while (i < running.length && running.at(i)?.day.localDate !== localDate)
      i++;
    const group = running.at(i);
    if (
      !group ||
      !group.day.worked ||
      (chairSettlement === settlement.Missing && !group.day.missing) ||
      (chairSettlement === settlement.Changed && !group.day.changed) ||
      (chairSettlement === settlement.Reversed && !group.day.reversed)
    )
      return false;
    group.seats += seats;
    group.net = PriceCents.add(group.net, netCents);
    group.tips = PriceCents.add(group.tips, tipsCents);
    group.discount = PriceCents.add(group.discount, discountCents);
  }
  for (const { day, net, tips, discount, seats } of running) {
    if (
      seats < day.worked ||
      !Number.isSafeInteger(seats) ||
      net !== day.netCents ||
      tips !== day.tipsCents ||
      discount !== day.discountCents ||
      !PriceCents.is(net + discount)
    )
      return false;
  }
  return true;
}

function valid(raw: unknown): raw is TillMonthCall.Figures {
  const row = CallAnswer.read(raw);
  return (
    !!row &&
    StoredFields.isCount(row['worked']) &&
    StoredFields.isCount(row['unresolved']) &&
    StoredFields.isCount(row['missing']) &&
    StoredFields.isCount(row['changed']) &&
    StoredFields.isCount(row['reversed']) &&
    StoredFields.isCount(row['largeDifferences']) &&
    StoredFields.isCount(row['excluded']) &&
    PriceCents.is(row['netCents']) &&
    StoredFields.isCount(row['depositReviews']) &&
    row['depositReviews'] <= row['excluded'] &&
    PriceCents.is(row['depositCents']) &&
    PriceCents.is(row['tipsCents']) &&
    PriceCents.is(row['discountCents']) &&
    PriceCents.is(row['voucherCents']) &&
    PriceCents.is(row['cashCents']) &&
    PriceCents.is(row['cardCents']) &&
    PriceCents.is(row['expectedCents']) &&
    PriceCents.is(row['netCents'] + row['tipsCents']) &&
    row['voucherCents'] + row['depositCents'] <= row['netCents'] &&
    row['expectedCents'] ===
      row['netCents'] +
        row['tipsCents'] -
        row['voucherCents'] -
        row['depositCents'] &&
    PriceCents.is(row['cashCents'] + row['cardCents'])
  );
}

export const TillMonthCall = {
  settlement,
  compareChairs,
  months(today: LocalDate): readonly LocalDate[] {
    const current = LocalDate.startOfMonth(today);
    return Array.from({ length: 12 }, (_, i) =>
      LocalDate.addMonths(current, -1 - i),
    );
  },
  empty(): TillMonthCall.Figures {
    const zero = PriceCents.ZERO;
    return {
      worked: 0,
      unresolved: 0,
      missing: 0,
      changed: 0,
      reversed: 0,
      excluded: 0,
      largeDifferences: 0,
      netCents: zero,
      tipsCents: zero,
      discountCents: zero,
      depositReviews: 0,
      depositCents: zero,
      voucherCents: zero,
      expectedCents: zero,
      cashCents: zero,
      cardCents: zero,
    };
  },
  total(days: readonly TillMonthCall.Figures[]): TillMonthCall.Figures | null {
    const total = { ...TillMonthCall.empty() };
    for (const row of days) {
      if (!valid(row)) return null;
      total.worked += row.worked;
      total.unresolved += row.unresolved;
      total.missing += row.missing;
      total.changed += row.changed;
      total.reversed += row.reversed;
      total.excluded += row.excluded;
      total.depositReviews += row.depositReviews;
      total.largeDifferences += row.largeDifferences;
      total.netCents = PriceCents.add(total.netCents, row.netCents);
      total.tipsCents = PriceCents.add(total.tipsCents, row.tipsCents);
      total.discountCents = PriceCents.add(
        total.discountCents,
        row.discountCents,
      );
      total.voucherCents = PriceCents.add(total.voucherCents, row.voucherCents);
      total.depositCents = PriceCents.add(total.depositCents, row.depositCents);
      total.expectedCents = PriceCents.add(
        total.expectedCents,
        row.expectedCents,
      );
      total.cashCents = PriceCents.add(total.cashCents, row.cashCents);
      total.cardCents = PriceCents.add(total.cardCents, row.cardCents);
    }
    return valid(total) ? total : null;
  },
  needsReview(row: TillMonthCall.Figures): boolean {
    return !!(
      row.missing ||
      row.changed ||
      row.reversed ||
      row.unresolved ||
      row.excluded
    );
  },
  /** Strictly over twenty euros. Applied per bill as well as to each tender and the period. */
  large(amount: PriceCents): boolean {
    return Math.abs(amount) > 2_000;
  },
  compare(
    row: TillMonthCall.Figures,
    cash: PriceCents,
    card: PriceCents,
  ): TillMonthCall.Comparison | null {
    const actual = PriceCents.add(cash, card);
    const difference = PriceCents.sub(actual, row.expectedCents);
    const cashDifference = PriceCents.sub(cash, row.cashCents);
    const cardDifference = PriceCents.sub(card, row.cardCents);
    if (
      ![actual, difference, cashDifference, cardDifference].every(
        Number.isSafeInteger,
      )
    )
      return null;
    const complete = row.worked > 0 && !TillMonthCall.needsReview(row);
    return {
      actual,
      difference,
      cashDifference,
      cardDifference,
      reconciled:
        complete &&
        difference === 0 &&
        cashDifference === 0 &&
        cardDifference === 0,
      // Compare integer cents against 2% of the owner's service receipts.
      withinTwoPercent:
        complete && actual > 0
          ? Math.abs(difference) <= Math.floor(actual / 50)
          : null,
      explain:
        row.largeDifferences > 0 ||
        [difference, cashDifference, cardDifference].some(TillMonthCall.large),
    };
  },
  decode(raw: unknown): Result<TillMonthCall.Report, PipelineError> {
    const row = CallAnswer.read(raw);
    const monthStart = row?.['monthStart'];
    const locationId = row?.['locationId'];
    const days = row?.['days'];
    if (
      !LocalDate.is(monthStart) ||
      LocalDate.startOfMonth(monthStart) !== monthStart ||
      !LocationId.is(locationId) ||
      !Array.isArray(days) ||
      days.length > 31
    )
      return CallAnswer.unusable();
    let previous: LocalDate | null = null;
    for (const day of days) {
      const date = StoredFields.field(day, 'localDate');
      if (
        !LocalDate.is(date) ||
        LocalDate.startOfMonth(date) !== monthStart ||
        (previous !== null && date <= previous)
      )
        return CallAnswer.unusable();
      previous = date;
    }
    const chairs = row?.['chairs'];
    return TillMonthCall.total(days) && validChairs(chairs, days)
      ? Result.ok({ monthStart, locationId, days, chairs })
      : CallAnswer.unusable();
  },
} as const;

export namespace TillMonthCall {
  export type Figures = {
    readonly worked: number;
    readonly unresolved: number;
    readonly missing: number;
    readonly changed: number;
    readonly reversed: number;
    readonly excluded: number;
    readonly depositReviews: number;
    readonly depositCents: PriceCents;
    readonly largeDifferences: number;
    readonly netCents: PriceCents;
    readonly tipsCents: PriceCents;
    readonly discountCents: PriceCents;
    readonly voucherCents: PriceCents;
    readonly expectedCents: PriceCents;
    readonly cashCents: PriceCents;
    readonly cardCents: PriceCents;
  };
  export type Day = Figures & { readonly localDate: LocalDate };
  export type Chair = {
    readonly localDate: LocalDate;
    readonly barberId: BarberId;
    readonly chairSettlement: (typeof settlement)[keyof typeof settlement];
    readonly seats: number;
    readonly splitSeats: number;
    readonly netCents: PriceCents;
    readonly tipsCents: PriceCents;
    readonly discountCents: PriceCents;
  };
  export type Report = TillMonthCall & {
    readonly days: readonly Day[];
    readonly chairs: readonly Chair[];
  };
  export type Comparison = {
    readonly reconciled: boolean;
    readonly actual: PriceCents;
    readonly difference: PriceCents;
    readonly cashDifference: PriceCents;
    readonly cardDifference: PriceCents;
    readonly withinTwoPercent: boolean | null;
    readonly explain: boolean;
  };
}
