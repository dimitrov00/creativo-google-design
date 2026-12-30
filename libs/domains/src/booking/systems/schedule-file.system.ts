import type { Appointment } from '@creativo/domains/booking/entities';
import { BookingLifecycle, Seat } from '@creativo/domains/booking/components';
import { AttendanceState } from '@creativo/domains/booking/primitives';
import type { RosterWindow } from '@creativo/domains/scheduling/components';
import {
  type BarberId,
  type LocalDate,
  MinuteOfDay,
  EndMinute,
} from '@creativo/domains/foundation/primitives';

type Lane = {
  readonly barberId: BarberId;
  readonly appointments: readonly Appointment[];
  readonly rostered: readonly RosterWindow[];
  readonly blocks: readonly RosterWindow[];
  readonly breaks: readonly RosterWindow[];
  readonly failed: boolean;
  readonly rosterRead: boolean;
  readonly unreadable: number;
};
const header =
  'date;chair;entry;startMinutes;endMinutes;location;service;occupiedStartMinutes;occupiedEndMinutes';
const entry = {
  Chair: 'CHAIR',
  Hours: 'HOURS',
  Block: 'BLOCK',
  Break: 'BREAK',
  Visit: 'VISIT',
} as const;
const maxBytes = 512 * 1024;
const maxRows = 5000;

function field(prefix: string, value: string): string {
  return prefix + '/' + encodeURIComponent(value);
}

function interval(start: string, end: string): boolean {
  return (
    /^(0|[1-9]\d{0,3})$/.test(start) &&
    /^[1-9]\d{0,3}$/.test(end) &&
    MinuteOfDay.is(Number(start)) &&
    EndMinute.is(Number(end)) &&
    Number(start) < Number(end)
  );
}

/** Inspect only encoded CSV tokens. A percent sign must start a full byte. */
function hasCode(value: string | undefined, prefix: string): boolean {
  if (!value?.startsWith(prefix)) return false;
  const code = value.slice(prefix.length).replace(/%[0-9A-F]{2}/g, '_');
  return /^[a-zA-Z0-9._~!'()*-]+$/.test(code);
}

function valid(
  line: string,
  day: string,
  chairs: ReadonlySet<string>,
): boolean {
  const cells = line.split(';');
  const [
    date,
    chair,
    tag,
    from = '',
    to = '',
    location,
    service,
    occupiedFrom = '',
    occupiedTo = '',
  ] = cells;
  if (
    cells.length !== 9 ||
    date !== day ||
    !chair ||
    !chairs.has(chair) ||
    !interval(from, to) ||
    !hasCode(location, 'shop/')
  )
    return false;
  if (tag === entry.Visit) {
    if (!hasCode(service, 'service/')) return false;
    if (!occupiedFrom && !occupiedTo) return true;
    return (
      interval(occupiedFrom, occupiedTo) &&
      Number(occupiedFrom) <= Number(from) &&
      Number(occupiedTo) >= Number(to) &&
      (occupiedFrom !== from || occupiedTo !== to)
    );
  }
  return (
    (tag === entry.Hours || tag === entry.Break || tag === entry.Block) &&
    service === '' &&
    !occupiedFrom &&
    !occupiedTo
  );
}

export type ScheduleComparison = {
  readonly matched: number;
  readonly matches: boolean;
  readonly onlyHere: readonly string[];
  readonly onlyThere: readonly string[];
};

/** A single loaded work day. Keep one chair row even for a closed chair.
 * No contact, visit identifier, internal note or event title leaves the schedule. */
export const ScheduleFileSystem = {
  maxBytes,
  snapshot(day: LocalDate, lanes: readonly Lane[]): string | null {
    if (!lanes.length) return null;
    const rows: string[] = [];
    const seen = new Set<BarberId>();
    for (const lane of lanes) {
      if (
        lane.failed ||
        !lane.rosterRead ||
        lane.unreadable ||
        seen.has(lane.barberId)
      )
        return null;
      seen.add(lane.barberId);
      const prefix = day + ';' + field('chair', lane.barberId) + ';';
      rows.push(prefix + entry.Chair + ';;;;;;');
      for (const [tag, ranges] of [
        [entry.Hours, lane.rostered],
        [entry.Block, lane.blocks],
        [entry.Break, lane.breaks],
      ] as const) {
        for (const range of ranges) {
          if (range.barberId !== lane.barberId) return null;
          rows.push(
            prefix +
              [
                tag,
                range.startMinutes,
                range.endMinutes,
                field('shop', range.locationId),
                '',
                '',
                '',
              ].join(';'),
          );
        }
      }
      for (const visit of lane.appointments) {
        if (visit.localDate !== day) return null;
        if (!BookingLifecycle.isLive(visit)) continue;
        for (const seat of visit.seats) {
          if (
            seat.barberId !== lane.barberId ||
            seat.attendanceState !== AttendanceState.Scheduled
          )
            continue;
          // Keep the hold on the service row to preserve its attribution
          // and count each scheduled seat once, including group visits.
          const end = Seat.endMinutes(seat);
          const held = Seat.chairTime(seat);
          const padded =
            held.startMinutes !== seat.startMinutes || held.endMinutes !== end;
          rows.push(
            prefix +
              [
                entry.Visit,
                seat.startMinutes,
                end,
                field('shop', visit.locationId),
                field('service', seat.serviceId),
                padded ? held.startMinutes : '',
                padded ? held.endMinutes : '',
              ].join(';'),
          );
        }
      }
      if (rows.length > maxRows) return null;
    }
    const csv = header + '\r\n' + rows.sort().join('\r\n') + '\r\n';
    // CSV contents are ASCII. The download adds a three-byte UTF-8 BOM.
    return csv.length + 3 <= maxBytes ? csv : null;
  },

  /** Exact multiset comparison. Missing chairs are a scope error, never a successful empty day. */
  compare(snapshot: string, file: string): ScheduleComparison | null {
    if (file.length > maxBytes) return null;
    const lines = file
      .replace(/^\uFEFF/, '')
      .replace(/\r?\n$/, '')
      .split(/\r?\n/);
    if (lines.shift() !== header || lines.length > maxRows) return null;
    const here = snapshot.trimEnd().split('\r\n').slice(1);
    const day = here[0]?.split(';')[0];
    if (!day) return null;
    const chairs = new Set<string>();
    const missing = new Set<string>();
    const counts = new Map<string, number>();
    for (const row of here) {
      const [, chair, tag] = row.split(';');
      if (tag === entry.Chair && chair) {
        chairs.add(chair);
        missing.add(row);
      } else counts.set(row, (counts.get(row) ?? 0) + 1);
    }
    const onlyThere: string[] = [];
    const onlyHere: string[] = [];
    let matched = 0;
    for (const row of lines) {
      if (missing.delete(row)) continue;
      if (!valid(row, day, chairs)) return null;
      const count = counts.get(row) ?? 0;
      if (count) {
        counts.set(row, count - 1);
        matched++;
      } else onlyThere.push(row);
    }
    if (missing.size) return null;
    for (const [row, count] of counts) {
      for (let i = 0; i < count; i++) onlyHere.push(row);
    }
    return {
      matched,
      onlyHere,
      onlyThere,
      matches: !onlyHere.length && !onlyThere.length,
    };
  },
  differences(result: ScheduleComparison): string {
    return (
      [
        'source;' + header,
        ...result.onlyHere.map((row) => 'CREATIVO;' + row),
        ...result.onlyThere.map((row) => 'OTHER;' + row),
      ].join('\r\n') + '\r\n'
    );
  },
} as const;
