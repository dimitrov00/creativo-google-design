import { TillAction, TillShift } from '@creativo/domains/booking/components';
import { PriceCents } from '@creativo/domains/foundation/primitives';

const header = 'register;receipt;tender;amountCents';
const maxRows = TillShift.receiptLimit;

type Unmatched = {
  readonly receipt: string | null;
  readonly tender: typeof TillAction.Cash | typeof TillAction.Card;
  readonly amountCents: PriceCents;
};

function remaining(values: readonly PriceCents[]): Map<PriceCents, number> {
  const count = new Map<PriceCents, number>();
  for (const value of values) count.set(value, (count.get(value) ?? 0) + 1);
  return count;
}

/** Bind an independent statement to the exact shop, currency and drawer version.
 * The label is safe to open in a spreadsheet, even with a foreign location id. */
function label(shift: TillShift): string {
  return [
    'shop',
    encodeURIComponent(shift.locationId),
    shift.currency,
    shift.openedAtUtcMs,
    shift.revision,
  ].join('/');
}

/** A valid statement is ASCII after the optional UTF-8 BOM. Each row
 * repeats this exact, percent-encoded scope, including long shop IDs.
 * Allow three delimiters, a 64-byte receipt, the longer tender, signed
 * 16-digit cents and CRLF. Bound even an invalid oversized scope. */
function maxBytes(shift: TillShift): number {
  const rowBytes =
    label(shift).length + 3 + 64 + TillAction.Card.length + 17 + 2;
  return Math.min(24 * 1024 * 1024, 3 + header.length + 2 + maxRows * rowBytes);
}

export type RegisterComparison = {
  readonly receipts: number;
  readonly expectedReceipts: number;
  readonly cashCents: PriceCents;
  readonly cardCents: PriceCents;
  readonly cashDifferenceCents: PriceCents;
  readonly cardDifferenceCents: PriceCents;
  readonly matches: boolean;
  readonly unmatched: readonly Unmatched[];
};

export const RegisterFileSystem = {
  maxBytes,
  hasEntries(shift: TillShift): boolean {
    return shift.changes > shift.cashMovements.length;
  },
  full(shift: TillShift): boolean {
    return (
      shift.cashReceiptsCents.length + shift.cardReceiptsCents.length ===
      maxRows
    );
  },
  differences(shift: TillShift, report: RegisterComparison): string {
    const key = label(shift);
    const lines = ['register;source;receipt;tender;amountCents'];
    for (const row of report.unmatched) {
      // Only references that passed the register import allowlist are present.
      lines.push(
        [
          key,
          row.receipt ? 'REGISTER' : 'CREATIVO',
          row.receipt ?? '',
          row.tender,
          row.amountCents,
        ].join(';'),
      );
    }
    return lines.join('\r\n') + '\r\n';
  },
  template(shift: TillShift): string {
    return header + '\r\n' + label(shift) + ';;;\r\n';
  },
  /** Read the complete file each time. Never append, create receipts or
   * infer a physical cash count from a register's net payment figures. */
  compare(shift: TillShift, text: string): RegisterComparison | null {
    // The optional BOM is three bytes but takes one UTF-16 code unit.
    const bytes = text.length + (text.startsWith('\uFEFF') ? 2 : 0);
    if (
      (!TillShift.is(shift) && !TillShift.closed(shift)) ||
      !RegisterFileSystem.hasEntries(shift) ||
      bytes > maxBytes(shift)
    )
      return null;
    const lines = text
      .replace(/^\uFEFF/, '')
      .replace(/\r?\n$/, '')
      .split(/\r?\n/, maxRows + 2);
    if (lines[0] !== header || lines.length < 2 || lines.length > maxRows + 1)
      return null;
    const scope = label(shift);
    const seen = new Set<string>();
    const unmatched: Unmatched[] = [];
    // Reconcile multisets. A sale and its reversal can net to zero at any price.
    const cash = remaining(shift.cashReceiptsCents);
    const card = remaining(shift.cardReceiptsCents);
    let cashCents = PriceCents.ZERO;
    let cardCents = PriceCents.ZERO;
    for (let i = 1; i < lines.length; i++) {
      const row = lines[i]?.split(';', 5);
      if (row?.length !== 4) return null;
      const [register, receipt, tender, figure] = row;
      if (
        register !== scope ||
        !receipt ||
        !/^[a-zA-Z0-9][a-zA-Z0-9._/-]{0,63}$/.test(receipt) ||
        seen.has(receipt) ||
        !figure ||
        !/^-?[1-9][0-9]{0,15}$/.test(figure)
      )
        return null;
      const amount = PriceCents.signed(Number(figure));
      if (!amount.ok) return null;
      seen.add(receipt);
      if (tender === TillAction.Cash)
        cashCents = PriceCents.add(cashCents, amount.value);
      else if (tender === TillAction.Card)
        cardCents = PriceCents.add(cardCents, amount.value);
      else return null;
      const counts = tender === TillAction.Cash ? cash : card;
      const left = counts.get(amount.value) ?? 0;
      if (left) counts.set(amount.value, left - 1);
      else unmatched.push({ receipt, tender, amountCents: amount.value });
      if (!Number.isSafeInteger(cashCents) || !Number.isSafeInteger(cardCents))
        return null;
    }
    for (const [tender, counts] of [
      [TillAction.Cash, cash],
      [TillAction.Card, card],
    ] as const) {
      for (const [amountCents, count] of counts) {
        for (let i = 0; i < count; i++)
          unmatched.push({ receipt: null, tender, amountCents });
      }
    }
    const cashDifferenceCents = PriceCents.sub(cashCents, shift.cashCents);
    const cardDifferenceCents = PriceCents.sub(cardCents, shift.cardCents);
    if (
      !Number.isSafeInteger(cashDifferenceCents) ||
      !Number.isSafeInteger(cardDifferenceCents)
    )
      return null;
    const expectedReceipts = shift.changes - shift.cashMovements.length;
    return {
      receipts: seen.size,
      expectedReceipts,
      cashCents,
      cardCents,
      cashDifferenceCents,
      cardDifferenceCents,
      unmatched,
      matches: unmatched.length === 0,
    };
  },
} as const;
