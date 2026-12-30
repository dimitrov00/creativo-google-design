import { describe, expect, it } from 'vitest';
import {
  BookingLifecycle,
  Seat,
  SeatOutcome,
} from '@creativo/domains/booking/components';
import {
  appointmentFixture,
  seatFixture,
  termsFixture,
} from '@creativo/domains/booking/testing';
import {
  deepFreeze,
  FIXTURE_NOW_UTC_MS as now,
  minute,
} from '@creativo/domains/contracts/testing';
import {
  BarberId,
  EndMinute,
  LocalDate,
  LocationId,
  SeatId,
} from '@creativo/domains/foundation/primitives';
import { RosterWindow } from '@creativo/domains/scheduling/components';
import { ScheduleFileSystem as files } from './schedule-file.system';

const seat = seatFixture();
const other = seatFixture({
  barberId: BarberId.of('other'),
  seatId: SeatId.of('second'),
});
const visit = appointmentFixture({
  seats: [seat, other],
  contactName: 'Private name',
});
const day = visit.localDate;
const center = LocationId.of('loc-center');
const range = RosterWindow.of(
  seat.barberId,
  center,
  minute(600),
  EndMinute.ofProven(630),
);
const secondRange = { ...range, barberId: other.barberId };
const chair = deepFreeze({
  barberId: seat.barberId,
  appointments: [visit],
  rostered: [range],
  breaks: [],
  blocks: [],
  failed: false,
  rosterRead: true,
  unreadable: 0,
});
const lanes = deepFreeze([
  chair,
  {
    ...chair,
    barberId: other.barberId,
    rostered: [secondRange],
    blocks: [secondRange],
    breaks: [secondRange],
  },
]);

describe('schedule comparison for a shop day', () => {
  it('exports each scheduled seat on its own chair with no customer details and compares any order', () => {
    const csv = files.snapshot(day, lanes);
    if (!csv) throw new Error('missing snapshot');
    expect(files.snapshot(day, lanes)).toBe(csv);
    expect(csv).not.toContain('Private name');
    expect(csv).not.toContain(visit.id);
    expect(csv.match(/;VISIT;/g)).toHaveLength(2);
    expect(csv.match(/;CHAIR;/g)).toHaveLength(2);
    expect(csv).toContain(';BREAK;600;630;shop/loc-center;;;');
    expect(csv).toContain(';BLOCK;600;630;shop/loc-center;;;');
    const [header, ...rows] = csv.trim().split('\r\n');
    const reordered = [header, ...rows.reverse()].join('\n');
    expect(files.compare(csv, reordered)).toEqual({
      matches: true,
      matched: 6,
      onlyThere: [],
      onlyHere: [],
    });
    const moved = reordered.replace(';BLOCK;600;630;', ';BLOCK;605;635;');
    const diff = files.compare(csv, moved);
    expect(diff).toEqual(files.compare(csv, moved));
    expect(diff).toMatchObject({ matches: false, matched: 5 });
    if (!diff) throw new Error('missing diff');
    expect(files.differences(diff)).toContain(
      'OTHER;' + day + ';chair/other;BLOCK;605;635;shop/loc-center;;;',
    );
    expect(files.differences(diff)).toContain(
      'CREATIVO;' + day + ';chair/other;BLOCK;600;630;shop/loc-center;;;',
    );
    const repeated = rows.find((row) => row.includes(';VISIT;'));
    expect(files.compare(csv, reordered + '\n' + repeated)?.onlyThere).toEqual([
      repeated,
    ]);
  });
  it('distinguishes shop changes for identical hours, blocks and breaks', () => {
    const csv = files.snapshot(day, lanes);
    if (!csv) throw new Error('missing snapshot');
    for (const tag of ['HOURS', 'BLOCK', 'BREAK']) {
      const original = tag + ';600;630;shop/loc-center';
      const moved = csv.replace(original, tag + ';600;630;shop/loc-mladost');
      const diff = files.compare(csv, moved);
      expect(diff).toMatchObject({ matches: false, matched: 5 });
      expect(diff?.onlyHere).toHaveLength(1);
      expect(diff?.onlyThere).toHaveLength(1);
      expect(
        files.compare(csv, csv.replace(original, tag + ';600;630;')),
      ).toBeNull();
    }
    expect(
      files.snapshot(day, [{ ...chair, blocks: [secondRange] }]),
    ).toBeNull();
  });
  it('attaches setup and cleanup to the correct seat, clips at midnight and counts each service once', () => {
    const padded = seatFixture({
      terms: Seat.termsOf(termsFixture(2800, 30, 10, 15), null),
    });
    const late = seatFixture({
      barberId: other.barberId,
      seatId: other.seatId,
      startMinutes: minute(1410),
      terms: Seat.termsOf(termsFixture(2800, 30, 10, 15), null),
    });
    const party = appointmentFixture({ seats: [padded, late] });
    const csv = files.snapshot(
      day,
      lanes.map((lane) => ({ ...lane, appointments: [party] })),
    );
    if (!csv) throw new Error('missing snapshot');
    expect(csv).toMatch(/;VISIT;600;630;[^\n]+;590;645\r\n/);
    expect(csv).toMatch(/;VISIT;1410;1440;[^\n]+;1400;1440\r\n/);
    expect(files.compare(csv, csv)).toMatchObject({
      matches: true,
      matched: 6,
    });
    for (const held of [';;', ';590;644', ';600;645']) {
      expect(files.compare(csv, csv.replace(';590;645', held))).toMatchObject({
        matches: false,
        matched: 5,
      });
    }
    for (const bad of [
      ';590;',
      ';;645',
      ';601;645',
      ';590;629',
      ';600;630',
      ';590;1441',
    ]) {
      expect(files.compare(csv, csv.replace(';590;645', bad))).toBeNull();
    }
  });
  it('refuses partial, wrong-day, missing-chair and malformed files', () => {
    const csv = files.snapshot(day, lanes);
    if (!csv) throw new Error('missing snapshot');
    for (const patch of [
      { failed: true },
      { unreadable: 1 },
      { rosterRead: false },
    ])
      expect(files.snapshot(day, [{ ...chair, ...patch }])).toBeNull();
    expect(files.snapshot(LocalDate.addDays(day, 1), lanes)).toBeNull();
    expect(files.snapshot(day, [chair, chair])).toBeNull();
    for (const bad of [
      csv.replace(day, '2000-01-01'),
      csv.replace('chair/other', '=2+2'),
      csv.replace('shop/', 'shop/%0Z'),
      csv.replace('service/', 'service/%XY'),
      csv.replace('shop/', '=2+2'),
      csv.replace('600;630', '600;1441'),
      csv
        .split('\r\n')
        .filter((row) => !row.includes(';CHAIR;'))
        .join('\n'),
      'x'.repeat(files.maxBytes + 1),
    ])
      expect(files.compare(csv, bad)).toBeNull();
  });
  it('keeps a closed chair but omits completed visits and resolved seats', () => {
    const completed = appointmentFixture({
      lifecycle: BookingLifecycle.complete(now),
    });
    const partial = appointmentFixture({
      seats: [seatFixture({ outcome: SeatOutcome.worked(now) })],
    });
    const csv = files.snapshot(day, [
      { ...chair, rostered: [], appointments: [completed, partial] },
    ]);
    expect(csv).toContain(';CHAIR;');
    expect(csv).not.toContain(';VISIT;');
  });
});
