import { describe, expect, it } from 'vitest';
import {
  DayExceptionsEdit,
  ExceptionEffectRule,
} from '@creativo/domains/scheduling/components';
import {
  BarberBusyDayId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { BusyKey } from '@creativo/domains/scheduling/primitives';
import {
  deepFreeze,
  endMinute,
  FIXTURE_IDS,
  FIXTURE_NOW_UTC_MS,
  FIXTURE_TIME_ZONE,
  FIXTURE_TODAY,
  minute,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import { scheduleExceptionFixture } from '@creativo/domains/booking/testing';
import { CalendarImportSystem } from './calendar-import.system';

const barberId = FIXTURE_IDS.barber;
const locationId = FIXTURE_IDS.location;
const today = FIXTURE_TODAY;
const row = {
  localDate: today,
  startMinutes: minute(600),
  endMinutes: endMinute(620),
};
const key = BusyKey.of(barberId, today);
const input = deepFreeze({
  request: {
    dayExceptionsEdit: DayExceptionsEdit.Calendar,
    barberId,
    locationId,
    calendarRanges: [row],
    previousRanges: null,
  },
  before: [],
  keys: [key],
  busy: [null],
  stored: [null],
  today,
  zone: FIXTURE_TIME_ZONE,
  nowUtcMs: FIXTURE_NOW_UTC_MS,
} as const);

describe('CalendarImportSystem', () => {
  it('previews without a write, saves only reason-free geometry and does not mutate data', () => {
    const before = JSON.stringify(input);
    const preview = CalendarImportSystem.plan(input);
    expect(CalendarImportSystem.plan(input)).toEqual(preview);
    expect(unwrapOk(preview)).toEqual({
      merged: null,
      saved: { barberIds: [barberId], currentRanges: [], conflictDays: [] },
    });
    const result = unwrapOk(
      CalendarImportSystem.plan({
        ...input,
        request: { ...input.request, previousRanges: [] },
      }),
    );
    expect(result.merged?.[0]).toMatchObject({
      exceptionEffect: 'BLOCKED',
      exceptionRanges: [{ startMinutes: 600, endMinutes: 620 }],
    });
    expect(JSON.stringify(input)).toEqual(before);
  });

  it('protects holds up to expiry, adjacent manual time and closed days', () => {
    const busy = {
      id: BarberBusyDayId.of(key),
      barberId,
      localDate: today,
      utcEpochMs: FIXTURE_NOW_UTC_MS,
      blocks: [],
      holds: [
        { ...row, expiresAtUtcMs: UtcEpochMs.plusMs(FIXTURE_NOW_UTC_MS, 1) },
      ],
    };
    const live = unwrapOk(
      CalendarImportSystem.plan({ ...input, busy: [busy] }),
    );
    expect(live.saved).toMatchObject({ conflictDays: [today] });
    expect(
      unwrapOk(
        CalendarImportSystem.plan({
          ...input,
          busy: [busy],
          nowUtcMs: UtcEpochMs.plusMs(FIXTURE_NOW_UTC_MS, 1),
        }),
      ).saved,
    ).toMatchObject({ conflictDays: [] });
    const touching = unwrapOk(
      ExceptionEffectRule.blocked([
        { startMinutes: minute(620), endMinutes: endMinute(650) },
      ]),
    );
    for (const effect of [touching, ExceptionEffectRule.closed()]) {
      const day = {
        ...scheduleExceptionFixture(),
        ...effect,
        barberId,
        locationId,
        localDate: today,
      };
      expect(
        unwrapOk(CalendarImportSystem.plan({ ...input, stored: [day] })).saved,
      ).toMatchObject({ conflictDays: [today] });
    }
  });
});
