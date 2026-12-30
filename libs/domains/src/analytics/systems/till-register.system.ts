import { TillMonthCall } from '@creativo/domains/analytics/components';
import { LocalDate, PriceCents } from '@creativo/domains/foundation/primitives';

/** Signed, independent register figures entered on the device. Missing or
 * unfinished numbers never stand for zero, even on a day without a visit. */
export type TillRegisterCount = {
  readonly cashCents: PriceCents | null;
  readonly cardCents: PriceCents | null;
};

type RegisterDay = {
  readonly localDate: LocalDate;
  readonly marks: TillMonthCall.Day | null;
  readonly comparison: TillMonthCall.Comparison | null;
  readonly started: boolean;
  readonly incomplete: boolean;
};

export const TillRegisterSystem = {
  reconcile(
    report: TillMonthCall.Report,
    counts: ReadonlyMap<LocalDate, TillRegisterCount>,
    confirmUnused: boolean,
  ) {
    const dates = LocalDate.range(
      report.monthStart,
      LocalDate.addDays(LocalDate.addMonths(report.monthStart, 1), -1),
    );
    const marks = new Map(report.days.map((day) => [day.localDate, day]));
    const days: RegisterDay[] = [];
    const differences: RegisterDay[] = [];
    let cash = PriceCents.ZERO;
    let card = PriceCents.ZERO;
    let entered = 0;
    let unused = 0;
    let incomplete = 0;
    let unsafe = false;
    let explain = false;
    for (const localDate of dates) {
      const row = marks.get(localDate);
      const entry = counts.get(localDate);
      const comparison =
        entry && entry.cashCents !== null && entry.cardCents !== null
          ? TillMonthCall.compare(
              row ?? TillMonthCall.empty(),
              entry.cashCents,
              entry.cardCents,
            )
          : null;
      const day = {
        localDate,
        marks: row ?? null,
        comparison,
        started: !!entry,
        incomplete: !!(row || entry) && !comparison,
      };
      days.push(day);
      if (day.incomplete) incomplete++;
      else if (!entry && !row) unused++;
      if (!entry) continue;
      entered++;
      if (!comparison || entry.cashCents === null || entry.cardCents === null)
        continue;
      cash = PriceCents.add(cash, entry.cashCents);
      card = PriceCents.add(card, entry.cardCents);
      if (!Number.isSafeInteger(cash) || !Number.isSafeInteger(card))
        unsafe = true;
      if (comparison.explain) explain = true;
      if (
        comparison.explain ||
        comparison.difference ||
        comparison.cashDifference ||
        comparison.cardDifference
      )
        differences.push(day);
    }
    const total = TillMonthCall.total(report.days);
    const complete = incomplete === 0 && (unused === 0 || confirmUnused);
    const comparison =
      complete && total && !unsafe && entered === counts.size
        ? TillMonthCall.compare(total, cash, card)
        : null;
    return {
      days,
      differences,
      unused,
      incomplete,
      invalid: complete && !comparison,
      // A large daily difference still requires an explanation when opposite days cancel.
      comparison: comparison
        ? {
            ...comparison,
            explain: explain || comparison.explain,
            reconciled: comparison.reconciled && differences.length === 0,
          }
        : null,
    };
  },
} as const;
