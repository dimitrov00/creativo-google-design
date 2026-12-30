import { describe, expect, it } from 'vitest';
import {
  BookingLifecycle,
  SeatOutcome,
  ShiftReason,
  TillAction,
  TillCall,
  TillShift,
} from '@creativo/domains/booking/components';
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
  ClientOperationId,
  Currency,
  LocationId,
  PriceCents,
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { TillSystem } from './till.system';
import { TillShiftSystem } from './till-shift.system';

const operator = UserId.of('desk');
const mark: TillCall.Entry = {
  ...TillSystem.price(
    appointmentFixture({
      seats: [
        seatFixture({ outcome: SeatOutcome.worked(now), tipCents: cents(150) }),
      ],
      lifecycle: BookingLifecycle.complete(now),
    }),
  )!,
  operationId: unwrapOk(ClientOperationId.parse('card-012345678901')),
  previousId: null,
  tillAction: TillAction.Card,
  recordedBy: operator,
  utcEpochMs: now,
  discountCents: cents(200),
  redeemedCents: cents(75),
};
const shift = TillShiftSystem.apply(null, null, mark)!;
const total = TillSystem.amount(mark);
const command: TillCall.Close = {
  tillAction: TillAction.Close,
  locationId: mark.locationId,
  currency: mark.currency,
  revision: 1,
  countedCashCents: cents(0),
  countedCardCents: total,
  shiftReason: ShiftReason.Matched,
  operationId: unwrapOk(ClientOperationId.parse('close-012345678901')),
};

describe('register periods', () => {
  it('counts non-sale cash without altering tenders and preserves it across sales, refunds and close', () => {
    const { Float, Safe } = TillShift.movement;
    const cmd: TillCall.Move = {
      tillAction: TillAction.Move,
      cashReason: Float,
      currency: command.currency,
      amountCents: cents(2000),
      locationId: command.locationId,
      revision: 0,
      operationId: unwrapOk(ClientOperationId.parse('float-012345678901')),
    };
    const before = structuredClone(cmd);
    const opened = TillShiftSystem.move(null, cmd, operator, now);
    expect(opened).toEqual(TillShiftSystem.move(null, cmd, operator, now));
    expect(cmd).toEqual(before);
    if (!opened) throw new Error('Expected an opening float');
    const start = opened.shift;
    expect(TillShiftSystem.move(start, cmd, operator, now)).toEqual({
      shift: start,
      replay: true,
    });
    expect(
      TillShiftSystem.move(start, cmd, UserId.of('other'), now),
    ).toBeNull();
    const another = { ...cmd, operationId: mark.operationId, revision: 1 };
    expect(TillShiftSystem.move(start, another, operator, now)).toBeNull();
    expect(
      TillShiftSystem.move(
        start,
        { ...another, cashReason: Safe, amountCents: cents(2001) },
        operator,
        now,
      ),
    ).toBeNull();
    const after = TillShiftSystem.apply(start, null, mark);
    if (!after) throw new Error('Expected service sale');
    expect(after.cashCents).toBe(0);
    const order = TillShiftSystem.externalTender(
      after,
      cmd,
      TillAction.Cash,
      cents(150),
      false,
      now,
    );
    const refund = TillShiftSystem.externalTender(
      order,
      cmd,
      TillAction.Cash,
      cents(50),
      true,
      now,
    );
    if (!refund) throw new Error('Expected refund');
    expect(TillShiftSystem.expectedCash(refund)).toBe(2100);
    expect(refund.cashCents).toBe(100);
    const closed = TillShiftSystem.close(
      refund,
      { ...command, revision: 4, countedCashCents: cents(2100) },
      operator,
      now,
    );
    expect(closed?.closed.cashMovements).toEqual(start.cashMovements);
    expect(closed?.next.cashMovements).toEqual([]);
    expect(closed?.closed.cashReceiptsCents).toEqual([150, -50]);
    expect(closed?.closed.cardReceiptsCents).toEqual([total]);
    expect(closed?.next.cashReceiptsCents).toEqual([]);
    expect(closed?.next.cardReceiptsCents).toEqual([]);
    expect(start.revision).toBe(1);
    const out = TillShiftSystem.externalTender(
      start,
      cmd,
      TillAction.Cash,
      cents(2500),
      true,
      now,
    );
    if (!out) throw new Error('Expected refund');
    const negative = {
      ...command,
      revision: 2,
      countedCashCents: PriceCents.sub(cents(0), cents(500)),
      countedCardCents: cents(0),
    };
    expect(TillShiftSystem.close(out, negative, operator, now)).toBeNull();
    expect(
      TillShiftSystem.compare({ ...out, cashMovements: [] }, negative),
    ).toBeNull();
    expect(
      TillShiftSystem.compare(
        { ...out, changes: 1, cashMovements: [] },
        negative,
      ),
    ).not.toBeNull();
    expect(
      TillShift.is({
        ...start,
        cashMovements: [...start.cashMovements, ...start.cashMovements],
      }),
    ).toBe(false);
    expect(
      TillShift.is({
        ...start,
        cashMovements: [{ ...start.cashMovements[0], note: 'x' }],
      }),
    ).toBe(false);
    for (const patch of [
      { amountCents: 0 },
      { amountCents: 1.5 },
      { revision: -1 },
      { cashReason: 'bad' },
      { currency: Currency.GBP },
      { recordedBy: operator },
    ])
      expect(TillCall.accepts({ ...cmd, ...patch })).toBe(false);
  });

  it('refuses incomplete or corrupt copies and closes a full drawer without discarding history', () => {
    for (const cardReceiptsCents of [
      undefined,
      [],
      [null],
      ['100'],
      [total, 0],
      [total + 1],
      [total - 1, 1],
      [Number.MAX_SAFE_INTEGER, 1, -1],
    ]) {
      expect(TillShift.is({ ...shift, cardReceiptsCents })).toBe(false);
    }
    const limit = TillShift.receiptLimit;
    const full = {
      ...shift,
      changes: limit,
      revision: limit,
      cardCents: cents(limit),
      cardReceiptsCents: Array.from({ length: limit }, () => cents(1)),
    };
    expect(TillShift.is(full)).toBe(true);
    expect(TillShiftSystem.apply(full, null, mark)).toBeNull();
    expect(
      TillShiftSystem.externalTender(
        full,
        command,
        TillAction.Cash,
        cents(1),
        false,
        now,
      ),
    ).toBeNull();
    const close = TillShiftSystem.close(
      full,
      { ...command, revision: limit, countedCardCents: cents(limit) },
      operator,
      now,
    );
    expect(close?.closed.cardReceiptsCents).toHaveLength(limit);
    expect(close?.next.cardReceiptsCents).toEqual([]);
  });

  it('rejects a mark captured before a concurrent close and accepts a fresh next-day mark', () => {
    const closedAt = UtcEpochMs.plusMs(now, 1);
    const { next } = TillShiftSystem.close(shift, command, operator, closedAt)!;
    expect(TillShiftSystem.apply(next, null, mark)).toBeNull();
    const fresh = { ...mark, utcEpochMs: UtcEpochMs.plusMs(now, 86_400_000) };
    expect(TillShiftSystem.apply(next, null, fresh)).toMatchObject({
      changes: 1,
      revision: 3,
      openedAtUtcMs: fresh.utcEpochMs,
    });
  });

  it('deterministically closes one currency and location, preserving the inputs', () => {
    const before = structuredClone([shift, command, mark]);
    expect(shift).toMatchObject({
      cashCents: 0,
      cardCents: total,
      changes: 1,
      revision: 1,
    });
    const close = () => TillShiftSystem.close(shift, command, operator, now)!;
    const result = close();
    expect(result).toEqual(close());
    expect(result.closed).toMatchObject({
      cardDifferenceCents: 0,
      cashDifferenceCents: 0,
    });
    expect(result.next).toMatchObject({
      changes: 0,
      cardCents: 0,
      revision: 2,
    });
    expect(
      TillShiftSystem.close(
        result.next,
        { ...command, revision: 2 },
        operator,
        now,
      ),
    ).toBeNull();
    for (const change of [
      { revision: 0 },
      { currency: Currency.GBP },
      { locationId: LocationId.of('elsewhere') },
      { countedCashCents: cents(1) },
      { shiftReason: ShiftReason.Review },
    ]) {
      expect(
        TillShiftSystem.close(shift, { ...command, ...change }, operator, now),
      ).toBeNull();
    }
    const refund = { ...mark, tillAction: TillAction.Refunded };
    expect(TillShiftSystem.apply(result.next, mark, refund)).toMatchObject({
      cardCents: -total,
      cashCents: 0,
      tipsCents: -150,
      discountCents: -200,
      redeemedCents: -75,
    });
    expect(TillShiftSystem.apply(shift, null, refund)).toBeNull();
    expect(
      TillShiftSystem.apply({ ...shift, currency: Currency.GBP }, null, mark),
    ).toBeNull();
    expect(
      TillShiftSystem.apply(
        { ...shift, cardCents: cents(Number.MAX_SAFE_INTEGER) },
        null,
        mark,
      ),
    ).toBeNull();
    expect([shift, command, mark]).toEqual(before);
  });

  it('does not balance equal and opposite tender discrepancies or trust malformed wire data', () => {
    const actual = {
      ...command,
      countedCardCents: cents(0),
      countedCashCents: total,
    };
    expect(TillShiftSystem.close(shift, actual, operator, now)).toBeNull();
    const reasoned = { ...actual, shiftReason: ShiftReason.Counting };
    const plan = TillShiftSystem.close(shift, reasoned, operator, now)!;
    expect(plan.closed).toMatchObject({
      cashDifferenceCents: total,
      cardDifferenceCents: -total,
    });
    expect(TillShift.closed(plan.closed)).toBe(true);
    expect(TillCall.accepts(reasoned)).toBe(true);
    for (const patch of [
      { revision: -1 },
      { shiftReason: 'untrusted' },
      { countedCardCents: 0.1 },
      { locationId: 'unsafe/path' },
      { countedCashCents: Number.POSITIVE_INFINITY },
    ])
      expect(TillCall.accepts({ ...command, ...patch })).toBe(false);
    const answer = {
      entries: [],
      credits: [],
      closed: plan.closed,
      shift: plan.next,
    };
    expect(unwrapOk(TillCall.decode(answer))).toEqual(answer);
    expect(TillCall.decode({ ...answer, closed: shift }).ok).toBe(false);
    expect(
      TillCall.decode({ ...answer, shift: { ...shift, revision: -1 } }).ok,
    ).toBe(false);
  });

  it('accepts stored path IDs and wire bodies while rejecting extra fields and misplaced closings', () => {
    const { closed } = TillShiftSystem.close(shift, command, operator, now)!;
    expect(TillShift.is({ ...shift, id: shift.currency })).toBe(true);
    expect(TillShift.closed({ ...closed, id: closed.operationId })).toBe(true);
    expect(TillShift.is(closed)).toBe(false);
    expect(TillShift.is({ ...shift, id: closed.operationId })).toBe(false);
    expect(TillShift.closed({ ...closed, id: shift.currency })).toBe(false);
    const answer = { entries: [], credits: [], shift, closed };
    const privateFields = { sessionId: 'private' };
    expect(
      TillCall.decode({ ...answer, shift: { ...shift, ...privateFields } }).ok,
    ).toBe(false);
    expect(
      TillCall.decode({ ...answer, closed: { ...closed, ...privateFields } })
        .ok,
    ).toBe(false);
    expect(TillCall.entry({ ...mark, id: mark.appointmentId })).toBe(true);
    expect(
      TillCall.entry({ ...mark, id: mark.operationId, drawerRevision: 1 }),
    ).toBe(true);
    expect(TillCall.entry({ ...mark, id: privateFields })).toBe(false);
    for (const drawerRevision of [
      privateFields,
      '1',
      0,
      -1,
      0.1,
      null,
      Number.MAX_SAFE_INTEGER + 1,
    ])
      expect(TillCall.entry({ ...mark, drawerRevision })).toBe(false);
  });
});
