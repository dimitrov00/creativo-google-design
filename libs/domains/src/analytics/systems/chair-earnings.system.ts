import { TillMonthCall } from '@creativo/domains/analytics/components';
import {
  type BarberId,
  LocalDate,
  PriceCents,
} from '@creativo/domains/foundation/primitives';

export const CommissionBasis = {
  Net: 'NET_SERVICES',
  Gross: 'GROSS_SERVICES',
} as const;
export type CommissionBasis =
  (typeof CommissionBasis)[keyof typeof CommissionBasis];

export const TipPolicy = {
  Separate: 'SEPARATE_TIPS',
  Include: 'INCLUDE_TIPS',
} as const;
export type TipPolicy = (typeof TipPolicy)[keyof typeof TipPolicy];

/** Local draft only. Date and rate text remain untrusted until parsed. */
export type ChairRateInput = {
  readonly effective: string;
  readonly percentage: string;
};

type Rate = { readonly effective: LocalDate; readonly basisPoints: number };
type Line = TillMonthCall.Chair &
  Rate & {
    readonly basisCents: PriceCents;
    readonly commissionCents: PriceCents;
    readonly includedTipsCents: PriceCents;
    readonly draftCents: PriceCents;
  };

export type ChairStatement = {
  readonly barberId: BarberId;
  readonly commissionBasis: CommissionBasis;
  readonly tipPolicy: TipPolicy;
  readonly lines: readonly Line[];
  readonly basisCents: PriceCents;
  readonly commissionCents: PriceCents;
  readonly includedTipsCents: PriceCents;
  readonly draftCents: PriceCents;
  readonly canExport: boolean;
};

function points(raw: string): number | null {
  const [whole = '', fraction, extra] = raw.trim().split(/[.,]/, 3);
  if (
    extra !== undefined ||
    !/^\d{1,3}$/.test(whole) ||
    (fraction !== undefined && !/^\d{1,2}$/.test(fraction))
  )
    return null;
  const value = Number(whole) * 100 + Number((fraction ?? '').padEnd(2, '0'));
  return value <= 10_000 ? value : null;
}

/** One half-up round per chair and shop day. Separate the integral part
 * before multiplication so even the largest safe price retains its cents. */
function commission(amount: PriceCents, rate: number): PriceCents | null {
  const units = Math.floor(amount / 10_000);
  const fraction = Math.floor(((amount % 10_000) * rate + 5_000) / 10_000);
  const result = PriceCents.of(units * rate + fraction);
  return result.ok ? result.value : null;
}

function schedule(
  month: LocalDate,
  draft: readonly ChairRateInput[],
): readonly Rate[] | null {
  if (!draft.length || draft.length > 31) return null;
  const rates: Rate[] = [];
  for (const input of draft) {
    const basisPoints = points(input.percentage);
    const date = LocalDate.parse(input.effective);
    const previous = rates.at(-1);
    if (
      basisPoints === null ||
      !date.ok ||
      LocalDate.startOfMonth(date.value) !== month ||
      (previous ? previous.effective >= date.value : date.value !== month)
    )
      return null;
    rates.push({ effective: date.value, basisPoints });
  }
  return rates;
}

export const ChairEarningsSystem = {
  points,
  barbers(report: TillMonthCall.Report): readonly BarberId[] {
    return [...new Set(report.chairs.map((row) => row.barberId))].sort();
  },
  work(
    report: TillMonthCall.Report,
    barberId: BarberId,
  ): readonly TillMonthCall.Chair[] {
    return report.chairs
      .filter((row) => row.barberId === barberId)
      .sort((a, b) =>
        a.localDate === b.localDate ? 0 : a.localDate < b.localDate ? -1 : 1,
      );
  },
  dates(monthStart: LocalDate) {
    return LocalDate.range(
      monthStart,
      LocalDate.addDays(LocalDate.addMonths(monthStart, 1), -1),
    );
  },
  /** Trace each service day to one explicit rate. Any unresolved receipt
   * stays on the draft with zero eligible basis and zero share of tips.
   * Deposit and voucher redemptions fund a service without changing its price. */
  statement(
    report: TillMonthCall.Report,
    barberId: BarberId,
    draft: readonly ChairRateInput[],
    commissionBasis: CommissionBasis | null,
    tipPolicy: TipPolicy | null,
    comparison: TillMonthCall.Comparison | null,
  ): ChairStatement | null {
    if (!commissionBasis || !tipPolicy) return null;
    const rates = schedule(report.monthStart, draft);
    const work = ChairEarningsSystem.work(report, barberId);
    const total = TillMonthCall.total(report.days);
    if (!rates || !work.length || !total) return null;
    const lines: Line[] = [];
    let basis = PriceCents.ZERO;
    let commissionTotal = PriceCents.ZERO;
    let tips = PriceCents.ZERO;
    let rateIndex = 0;
    for (const row of work) {
      let rate = rates.at(rateIndex);
      while (rateIndex + 1 < rates.length) {
        const next = rates.at(rateIndex + 1);
        if (!next || next.effective > row.localDate) break;
        rate = next;
        rateIndex++;
      }
      if (!rate) return null;
      const eligible = row.chairSettlement === TillMonthCall.settlement.Cleared;
      const basisCents = !eligible
        ? PriceCents.ZERO
        : commissionBasis === CommissionBasis.Net
          ? row.netCents
          : PriceCents.add(row.netCents, row.discountCents);
      if (!PriceCents.is(basisCents)) return null;
      const commissionCents = commission(basisCents, rate.basisPoints);
      if (commissionCents === null) return null;
      const includedTipsCents =
        eligible && tipPolicy === TipPolicy.Include
          ? row.tipsCents
          : PriceCents.ZERO;
      const draftCents = PriceCents.add(commissionCents, includedTipsCents);
      lines.push({
        ...row,
        ...rate,
        basisCents,
        commissionCents,
        includedTipsCents,
        draftCents,
      });
      basis = PriceCents.add(basis, basisCents);
      commissionTotal = PriceCents.add(commissionTotal, commissionCents);
      tips = PriceCents.add(tips, includedTipsCents);
    }
    const draftCents = PriceCents.add(commissionTotal, tips);
    if (!PriceCents.is(basis) || !PriceCents.is(draftCents)) return null;
    return {
      barberId,
      commissionBasis,
      tipPolicy,
      lines,
      basisCents: basis,
      commissionCents: commissionTotal,
      includedTipsCents: tips,
      draftCents,
      canExport:
        comparison?.reconciled === true &&
        comparison.actual === total.expectedCents &&
        !TillMonthCall.needsReview(total) &&
        lines.every(
          (row) => row.chairSettlement === TillMonthCall.settlement.Cleared,
        ),
    };
  },
} as const;
