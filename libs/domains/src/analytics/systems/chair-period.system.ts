import type { TillMonthCall } from '@creativo/domains/analytics/components';
import {
  type BarberId,
  Currency,
  PriceCents,
} from '@creativo/domains/foundation/primitives';
import {
  ChairEarningsSystem,
  type ChairRateInput,
  type ChairStatement,
  CommissionBasis,
  TipPolicy,
} from './chair-earnings.system';

export type ChairTerms = {
  readonly barberId: BarberId;
  readonly rates: readonly ChairRateInput[];
  readonly commissionBasis: CommissionBasis | null;
  readonly tipPolicy: TipPolicy | null;
};

type Period = {
  readonly statements: readonly ChairStatement[];
  readonly pending: readonly BarberId[];
  readonly ratesFile: string | null;
  readonly template: string | null;
};

export type ChairComparison = {
  readonly matches: boolean;
  readonly lines: readonly {
    readonly barberId: BarberId;
    readonly draftCents: PriceCents;
    readonly recordedCents: PriceCents | null;
    readonly differenceCents: PriceCents | null;
  }[];
};

const maxBytes = 512 * 1024;
const prefix = 'monthStart;location;currency;barber;';
const scheduleHeader =
  prefix + 'commissionBasis;tipPolicy;effective;percentage';
const payHeader = prefix + 'recordedCents';

function barberColumn(barberId: BarberId): string {
  return 'barber-' + encodeURIComponent(barberId);
}

function key(report: TillMonthCall, barberId: BarberId): string {
  return [
    report.monthStart,
    'shop-' + encodeURIComponent(report.locationId),
    Currency.EUR,
    barberColumn(barberId),
  ].join(';');
}

function contents(header: string, rows: readonly string[]): string | null {
  const csv = '\uFEFF' + header + '\r\n' + rows.join('\r\n') + '\r\n';
  // Only ASCII columns follow the three-byte UTF-8 BOM.
  return rows.length && csv.length + 2 <= maxBytes ? csv : null;
}

function read(
  text: string,
  header: string,
  limit: number,
): readonly string[] | null {
  if (text.length > maxBytes) return null;
  const rows = text
    .replace(/^\uFEFF/, '')
    .replace(/\r?\n$/, '')
    .split(/\r?\n/);
  if (rows.shift() !== header || !rows.length || rows.length > limit)
    return null;
  return rows;
}

/** One in-memory working copy per shop month. Every chair comes from the
 * current report. A rate file carries no billing figures or register totals. */
export const ChairPeriodSystem = {
  maxBytes,
  barberColumn,
  blank(report: TillMonthCall.Report): readonly ChairTerms[] {
    return ChairEarningsSystem.barbers(report).map((barberId) => ({
      barberId,
      commissionBasis: null,
      tipPolicy: null,
      rates: [{ effective: report.monthStart, percentage: '' }],
    }));
  },
  period(
    report: TillMonthCall.Report,
    terms: readonly ChairTerms[],
    comparison: TillMonthCall.Comparison | null,
  ): Period {
    const statements: ChairStatement[] = [];
    const pending: BarberId[] = [];
    const schedule: string[] = [];
    const pay: string[] = [];
    const profiles = new Map(terms.map((item) => [item.barberId, item]));
    let valid = profiles.size === terms.length;
    for (const id of ChairEarningsSystem.barbers(report)) {
      const profile = profiles.get(id);
      if (!profile) {
        pending.push(id);
        valid = false;
        continue;
      }
      const { rates, commissionBasis, tipPolicy } = profile;
      const statement = ChairEarningsSystem.statement(
        report,
        id,
        rates,
        commissionBasis,
        tipPolicy,
        comparison,
      );
      if (!statement) {
        pending.push(id);
        // An untouched barber may be filled in after restoring a draft.
        if (
          commissionBasis ||
          tipPolicy ||
          rates.length !== 1 ||
          rates[0]?.percentage
        )
          valid = false;
        continue;
      }
      statements.push(statement);
      const scope = key(report, id);
      for (const rate of rates) {
        schedule.push(
          [
            scope,
            commissionBasis,
            tipPolicy,
            rate.effective,
            rate.percentage.trim(),
          ].join(';'),
        );
      }
      if (statement.canExport) pay.push(scope + ';');
    }
    valid = valid && terms.length === statements.length + pending.length;
    return {
      statements,
      pending,
      ratesFile: valid ? contents(scheduleHeader, schedule) : null,
      template:
        valid && !pending.length && pay.length === statements.length
          ? contents(payHeader, pay)
          : null,
    };
  },
  /** Import atomically. Accept only current shop/barber keys, consistent
   * policies per barber and an ordered schedule beginning on day one. */
  restore(
    report: TillMonthCall.Report,
    text: string,
  ): readonly ChairTerms[] | null {
    const blank = ChairPeriodSystem.blank(report);
    const rows = read(text, scheduleHeader, blank.length * 31);
    if (!rows) return null;
    const ids = new Map(
      blank.map((item) => [key(report, item.barberId), item.barberId]),
    );
    const profiles = new Map<BarberId, ChairTerms>();
    for (const row of rows) {
      const cells = row.split(';');
      if (cells.length !== 8) return null;
      const barberId = ids.get(cells.slice(0, 4).join(';'));
      const [, , , , commissionBasis, tipPolicy, effective, percentage] = cells;
      if (
        !barberId ||
        !effective ||
        !percentage ||
        (commissionBasis !== CommissionBasis.Gross &&
          commissionBasis !== CommissionBasis.Net) ||
        (tipPolicy !== TipPolicy.Include && tipPolicy !== TipPolicy.Separate)
      )
        return null;
      const previous = profiles.get(barberId);
      if (
        previous &&
        (previous.commissionBasis !== commissionBasis ||
          previous.tipPolicy !== tipPolicy ||
          previous.rates.length >= 31)
      )
        return null;
      profiles.set(barberId, {
        barberId,
        commissionBasis,
        tipPolicy,
        rates: [...(previous?.rates ?? []), { effective, percentage }],
      });
    }
    const terms = blank.map((item) => profiles.get(item.barberId) ?? item);
    return ChairPeriodSystem.period(report, terms, null).ratesFile
      ? terms
      : null;
  },
  /** Reconcile an independently entered nonnegative amount per chair.
   * Do not interpret omissions as zero or offset differences across people. */
  compare(
    report: TillMonthCall.Report,
    period: Period,
    text: string,
  ): ChairComparison | null {
    const { statements, template } = period;
    if (
      !template ||
      template !==
        contents(
          payHeader,
          statements.map((item) => key(report, item.barberId) + ';'),
        )
    )
      return null;
    const rows = read(text, payHeader, statements.length);
    if (!rows) return null;
    const ids = new Map(
      statements.map((item) => [key(report, item.barberId), item.barberId]),
    );
    const actual = new Map<BarberId, PriceCents | null>();
    for (const row of rows) {
      const cells = row.split(';');
      const amount = cells.pop();
      const id = ids.get(cells.join(';'));
      if (!id || actual.has(id) || amount === undefined) return null;
      if (!amount) {
        actual.set(id, null);
        continue;
      }
      if (!/^(0|[1-9]\d{0,15})$/.test(amount)) return null;
      const cents = PriceCents.of(Number(amount));
      if (!cents.ok) return null;
      actual.set(id, cents.value);
    }
    const lines = statements.map(({ barberId, draftCents }) => {
      const recordedCents = actual.get(barberId) ?? null;
      return {
        barberId,
        draftCents,
        recordedCents,
        differenceCents:
          recordedCents === null
            ? null
            : PriceCents.sub(recordedCents, draftCents),
      };
    });
    return {
      matches: lines.every((line) => line.differenceCents === 0),
      lines,
    };
  },
} as const;
