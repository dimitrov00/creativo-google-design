import { describe, expect, it } from 'vitest';
import {
  ShiftReason,
  TillAction,
  TillShift,
} from '@creativo/domains/booking/components';
import { cents } from '@creativo/domains/booking/testing';
import {
  FIXTURE_NOW_UTC_MS as now,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import {
  ClientOperationId,
  Currency,
  LocationId,
  PriceCents,
  UserId,
} from '@creativo/domains/foundation/primitives';
import { TillShiftSystem } from './till-shift.system';
import { RegisterFileSystem as files } from './register-file.system';

const scope = { locationId: LocationId.of('north'), currency: Currency.EUR };
function floatOnly() {
  const opening = TillShiftSystem.move(
    null,
    {
      ...scope,
      operationId: unwrapOk(ClientOperationId.parse('open-012345678901')),
      revision: 0,
      tillAction: TillAction.Move,
      cashReason: TillShift.movement.Float,
      amountCents: cents(2000),
    },
    UserId.of('desk'),
    now,
  );
  if (!opening) throw new Error('float');
  return opening.shift;
}
function sample() {
  const sale = TillShiftSystem.externalTender(
    floatOnly(),
    scope,
    TillAction.Cash,
    cents(310),
    false,
    now,
  );
  const refund = TillShiftSystem.externalTender(
    sale,
    scope,
    TillAction.Card,
    cents(100),
    true,
    now,
  );
  if (!refund) throw new Error('refund');
  return refund;
}
const shift = sample();
const format = files.template(shift);
const prefix = format.slice(format.indexOf('\r\n') + 2, format.indexOf(';;;'));
const statement =
  format.replace(';;;', ';A1;CASH;310') + prefix + ';B;EXTERNAL_CARD;-100\r\n';

describe('independent register statement', () => {
  it('does not request a register file for cash movements alone', () => {
    const cash = floatOnly();
    expect(files.hasEntries(cash)).toBe(false);
    expect(
      files.compare(cash, files.template(cash).replace(';;;', ';A1;CASH;2000')),
    ).toBeNull();
    expect(files.hasEntries(shift)).toBe(true);
  });
  it('excludes float and compares signed tenders without changing the shift on repeat', () => {
    const before = structuredClone(shift);
    const result = files.compare(shift, statement);
    expect(result).toMatchObject({
      matches: true,
      receipts: 2,
      cashCents: 310,
      cardCents: -100,
    });
    expect(
      files.compare(shift, '\uFEFF' + statement.replaceAll('\r\n', '\n')),
    ).toEqual(result);
    expect(shift).toEqual(before);
    expect(TillShiftSystem.expectedCash(shift)).toBe(2310);
    expect(
      files.compare(
        shift,
        statement.replace('310', '309').replace('-100', '-99'),
      ),
    ).toMatchObject({
      matches: false,
      cashDifferenceCents: -1,
      cardDifferenceCents: 1,
    });
    expect(
      files.compare(
        shift,
        statement.replace(
          ';A1;CASH;310',
          ';A1;CASH;110\n' + prefix + ';A2;CASH;200',
        ),
      ),
    ).toMatchObject({
      matches: false,
      receipts: 3,
      cashDifferenceCents: 0,
    });
  });
  it('compares repeated signed amounts independent of order, even when both sums balance', () => {
    const sale = TillShiftSystem.externalTender(
      shift,
      scope,
      TillAction.Cash,
      cents(310),
      false,
      now,
    );
    const drawer = TillShiftSystem.externalTender(
      sale,
      scope,
      TillAction.Cash,
      cents(310),
      true,
      now,
    );
    if (!drawer) throw new Error('drawer');
    const before = structuredClone(drawer);
    const key = files.template(drawer).split('\r\n')[1]?.split(';')[0];
    const csv = [
      'register;receipt;tender;amountCents',
      key + ';3;CASH;-310',
      key + ';4;CASH;310',
      key + ';1;CASH;310',
      key + ';2;EXTERNAL_CARD;-100',
    ].join('\n');
    expect(files.compare(drawer, csv)).toMatchObject({
      matches: true,
      unmatched: [],
    });
    const changed = csv
      .replace('-310', '-305')
      .replace('4;CASH;310', '4;CASH;305');
    const result = files.compare(drawer, changed);
    expect(result).toEqual(files.compare(drawer, changed));
    expect(result).toMatchObject({
      matches: false,
      receipts: 4,
      expectedReceipts: 4,
      cashDifferenceCents: 0,
      cardDifferenceCents: 0,
      unmatched: [
        { receipt: '3', amountCents: -305 },
        { receipt: '4', amountCents: 305 },
        { receipt: null, amountCents: 310 },
        { receipt: null, amountCents: -310 },
      ],
    });
    expect(files.compare({ ...drawer, cashReceiptsCents: [] }, csv)).toBeNull();
    expect(drawer).toEqual(before);
  });

  it('fits a complete shift with long references, an encoded shop ID and refunds before and after close', () => {
    const limit = TillShift.receiptLimit;
    const charge = cents(Number.MAX_SAFE_INTEGER);
    const refund = PriceCents.sub(cents(0), charge);
    const full = {
      ...shift,
      locationId: LocationId.of('Магазин на север 0001'),
      changes: limit,
      revision: limit,
      cashMovements: [],
      cashCents: cents(0),
      cashReceiptsCents: [],
      cardCents: cents(0),
      cardReceiptsCents: Array.from({ length: limit }, (_, i) =>
        i % 2 ? charge : refund,
      ),
    };
    const key = files.template(full).split('\r\n')[1]?.split(';')[0];
    const rows = full.cardReceiptsCents.map((amount, i) =>
      [key, String(i).padStart(64, '0'), TillAction.Card, amount].join(';'),
    );
    const csv =
      '\uFEFFregister;receipt;tender;amountCents\r\n' +
      rows.join('\r\n') +
      '\r\n';
    const size = new TextEncoder().encode(csv).length;
    expect(size).toBeGreaterThan(512 * 1024);
    expect(size).toBeLessThanOrEqual(files.maxBytes(full));
    const report = files.compare(full, csv);
    expect(report).toMatchObject({ matches: true, receipts: limit });
    const plan = TillShiftSystem.close(
      full,
      {
        locationId: full.locationId,
        currency: full.currency,
        revision: limit,
        tillAction: TillAction.Close,
        shiftReason: ShiftReason.Matched,
        operationId: unwrapOk(ClientOperationId.parse('close-012345678901')),
        countedCashCents: cents(0),
        countedCardCents: cents(0),
      },
      UserId.of('desk'),
      now,
    );
    if (!plan) throw new Error('Expected a closing receipt');
    expect(files.compare(plan.closed, csv)).toEqual(report);
    expect(files.compare(full, csv + key + ';extra;CASH;1')).toBeNull();
  });

  it('rejects invalid amounts, unsafe totals, duplicate references and stale scope', () => {
    for (const raw of [
      format,
      '',
      statement.replace(';B;', ';A1;'),
      statement.replace('310', '3.10'),
      statement.replace('310', '0'),
      statement.replace('310', '9007199254740992'),
      statement.replace('A1', '=A1'),
      statement.replace('CASH', 'CREDIT'),
      statement.replace('north', 'west'),
      statement.replace('EUR', 'USD'),
      statement + '\n',
      statement + 'a'.repeat(files.maxBytes(shift)),
    ])
      expect(files.compare(shift, raw)).toBeNull();
    expect(
      files.compare({ ...shift, revision: shift.revision + 1 }, statement),
    ).toBeNull();
  });
});
