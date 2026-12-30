import { describe, expect, it } from 'vitest';
import { EditCommand, Placement } from '@creativo/domains/booking/components';
import { appointmentFixture } from '@creativo/domains/booking/testing';
import {
  deepFreeze,
  localDate,
  minute,
  utcMs,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import {
  AppointmentId,
  ClientOperationId,
  UserId,
} from '@creativo/domains/foundation/primitives';
import { RepeatSeriesSystem } from './repeat-series.system';
import { RepeatVisitSystem } from './repeat-visit.system';

const id = AppointmentId.of('series-first');
const tailId = AppointmentId.of('series-last');
const target = { repeatSeriesId: id, appointmentId: id };
const early = utcMs('2027-03-19T13:00:00Z');
const start = localDate('2027-03-24');
const end = localDate('2027-03-31');
const anchor = deepFreeze(
  appointmentFixture({
    id,
    repeatSeriesId: id,
    repeatSlots: [
      { appointmentId: id, localDate: start },
      { appointmentId: tailId, localDate: end },
    ],
    repeatEveryWeeks: 1,
    placement: Placement.Staff,
    localDate: start,
    utcEpochMs: utcMs('2027-03-24T08:00:00Z'),
  }),
);
const tail = deepFreeze(
  appointmentFixture({
    id: tailId,
    repeatSeriesId: id,
    placement: Placement.Staff,
    localDate: end,
    utcEpochMs: utcMs('2027-03-31T07:00:00Z'),
  }),
);
const series = deepFreeze([anchor, tail]);
const op = unwrapOk(ClientOperationId.parse('operation-series-next-0001'));

describe('RepeatSeriesSystem', () => {
  it('is pure: keeps original order and ignores missing or unrelated documents', () => {
    const found = deepFreeze([null, tail, anchor]);
    expect(RepeatSeriesSystem.members(anchor, found)).toEqual(series);
    expect(RepeatSeriesSystem.members(anchor, found)).toEqual(series);
    expect(
      RepeatSeriesSystem.members(anchor, [
        anchor,
        { ...tail, ownerUserId: UserId.of('other') },
      ]),
    ).toEqual([anchor]);
    expect(RepeatVisitSystem.validMember(tail, anchor)).toBe(true);
    expect(
      RepeatVisitSystem.validMember({ ...tail, attachmentsClosed: true }, null),
    ).toBe(false);
    expect(
      RepeatVisitSystem.validMember(tail, {
        ...anchor,
        attachmentsClosed: true,
      }),
    ).toBe(false);
    expect(
      RepeatVisitSystem.validMember(
        {
          ...anchor,
          repeatSlots: [
            ...(anchor.repeatSlots ?? []),
            { appointmentId: tailId, localDate: end },
          ],
        },
        null,
      ),
    ).toBe(false);
  });

  it('excludes earlier, already started, arrived and sealed members', () => {
    expect(RepeatSeriesSystem.upcoming(series, target, early)).toEqual(series);
    expect(
      RepeatSeriesSystem.upcoming(
        series,
        { ...target, appointmentId: tailId },
        early,
      ),
    ).toEqual([tail]);
    expect(
      RepeatSeriesSystem.upcoming(series, target, anchor.utcEpochMs),
    ).toEqual([tail]);
    expect(
      RepeatSeriesSystem.upcoming(series, target, tail.utcEpochMs),
    ).toEqual([]);
    expect(
      RepeatSeriesSystem.upcoming(
        [
          { ...anchor, arrivedAtUtcMs: early },
          { ...tail, attachmentsClosed: true },
        ],
        target,
        early,
      ),
    ).toEqual([]);
  });

  it('moves whole visits at the same local time across DST, preserving the version and operation', () => {
    for (const visit of series) {
      const result = RepeatSeriesSystem.move(visit, 1, '11:00', op);
      expect(RepeatSeriesSystem.move(visit, 1, '11:00', op)).toEqual(result);
      expect(result).toEqual({
        appointmentId: visit.id,
        repeatSeriesId: id,
        operationId: op,
        expectedVersion: visit.revision,
        acknowledgedOverlap: false,
        commands: [
          {
            editCommand: EditCommand.Move,
            localDate: visit.id === id ? '2027-03-25' : '2027-04-01',
            startMinutes: minute(660),
            seatIds: null,
          },
        ],
      });
    }
    expect(RepeatSeriesSystem.move(anchor, 0, '10:00', op)).toBeNull();
    expect(RepeatSeriesSystem.move(anchor, 7, '11:00', op)).toBeNull();
    expect(RepeatSeriesSystem.move(anchor, 0, '25:00', op)).toBeNull();
  });

  it('continues from the last visit without reserving skipped weeks or copying sensitive notes', () => {
    const request = RepeatSeriesSystem.continuation(series, start);
    expect(request).toMatchObject({
      localDate: '2027-04-07',
      bookedFromAppointmentId: tailId,
      seats: [{ startMinutes: 600 }],
    });
    expect(request?.contact?.note ?? null).toBeNull();
    expect(request).toHaveProperty('repeatSlots', null);
    expect(
      RepeatSeriesSystem.continuation(series, localDate('2027-04-10'))
        ?.localDate,
    ).toBe('2027-04-14');
    expect(RepeatSeriesSystem.continuation([tail], start)).toBeNull();
  });
});
