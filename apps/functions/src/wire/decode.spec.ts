import { describe, expect, it } from 'vitest';
import {
  BarberId,
  BookingStatus,
  LocalDate,
  MinuteOfDay,
  PriceCents,
} from '@core/primitives';
import {
  decodeFields,
  fieldId,
  fieldTag,
  fieldWhole,
  optId,
  optWhole,
  reqId,
  reqIds,
  reqOpId,
  reqTag,
  reqWhole,
  wholeOf,
} from './decode';

describe('wire decode combinators', () => {
  it('wholeOf parses integers through smart constructors and rejects floats/non-numbers', () => {
    expect(wholeOf(540, MinuteOfDay.of)).toBe(
      MinuteOfDay.of(540).ok ? 540 : null,
    );
    expect(wholeOf(540.5, MinuteOfDay.of)).toBeNull();
    expect(wholeOf('540', MinuteOfDay.of)).toBeNull();
    expect(wholeOf(-1, PriceCents.of)).toBeNull();
  });

  it('fieldId, fieldWhole, and fieldTag read single fields safely', () => {
    const payload = {
      barberId: 'b-ivan',
      startMinutes: 600,
      status: BookingStatus.Confirmed,
    };
    expect(fieldId(payload, 'barberId', BarberId.parse)).toBe('b-ivan');
    expect(fieldId(payload, 'missing', BarberId.parse)).toBeNull();
    expect(fieldWhole(payload, 'startMinutes', MinuteOfDay.of)).toBe(600);
    expect(fieldTag(payload, 'status', BookingStatus)).toBe(
      BookingStatus.Confirmed,
    );
    expect(fieldTag({ status: 'UNKNOWN' }, 'status', BookingStatus)).toBeNull();
  });

  it('decodeFields decodes valid payloads in order and handles optional fields', () => {
    const res = decodeFields(
      {
        barberId: 'b-ivan',
        date: '2026-10-15',
        optDate: null,
        amount: 2500,
        optAmount: undefined,
        status: BookingStatus.Confirmed,
        barberIds: ['b-ivan'],
        operationId: 'op_1234567890abcdef',
      },
      {
        barberId: reqId(BarberId.parse),
        date: reqId(LocalDate.parse),
        optDate: optId(LocalDate.parse),
        amount: reqWhole(PriceCents.of),
        optAmount: optWhole(PriceCents.of),
        status: reqTag(BookingStatus),
        barberIds: reqIds(BarberId.parse, 10),
        operationId: reqOpId('operationId'),
      },
      (field) => ({ invalidField: field }),
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value).toEqual({
      barberId: 'b-ivan',
      date: '2026-10-15',
      optDate: null,
      amount: 2500,
      optAmount: null,
      status: BookingStatus.Confirmed,
      barberIds: ['b-ivan'],
      operationId: 'op_1234567890abcdef',
    });
  });

  it('decodeFields fails on the first invalid field in schema order', () => {
    const res = decodeFields(
      {
        barberId: 'b-ivan',
        date: 'not-a-date',
        amount: -5,
      },
      {
        barberId: reqId(BarberId.parse),
        date: reqId(LocalDate.parse),
        amount: reqWhole(PriceCents.of),
      },
      (field) => field,
    );
    expect(res).toEqual({ ok: false, error: 'date' });
  });

  it('optId and optWhole reject malformed present values', () => {
    const badId = decodeFields(
      { optDate: 'bad' },
      { optDate: optId(LocalDate.parse) },
      (f) => f,
    );
    expect(badId).toEqual({ ok: false, error: 'optDate' });

    const badWhole = decodeFields(
      { optAmount: -1 },
      { optAmount: optWhole(PriceCents.of) },
      (f) => f,
    );
    expect(badWhole).toEqual({ ok: false, error: 'optAmount' });
  });
});
