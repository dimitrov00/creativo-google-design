import { MinuteRange } from '@creativo/domains/foundation/components';
import {
  EndMinute,
  LocalDate,
  MinuteOfDay,
  TimeZone,
  UtcEpochMs,
  Weekday,
} from '@creativo/domains/foundation/primitives';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import {
  DayExceptionsCall,
  type DayExceptionsRequest,
  MonthlyAnchor,
  RecurrenceEnd,
  RecurrenceEndRule,
  RecurrencePattern,
  RecurrenceRule,
} from '@creativo/domains/scheduling/components';
import { RecurrenceSystem } from './recurrence.system';

type Row = DayExceptionsRequest.CalendarRange;
type Point = {
  readonly localDate: LocalDate;
  readonly minute: MinuteOfDay;
  readonly instant: UtcEpochMs | null;
};
type Fields = Map<string, string>;
type Event = {
  readonly fields: Fields;
  readonly exclusions: readonly string[];
};
type Input = {
  readonly today: LocalDate;
  readonly zone: TimeZone;
  readonly linkedRefresh: boolean;
};

const MAX_BYTES = 524288;
const MAX_EVENTS = 500;

/** Accept the Gregorian DATE and whole-minute DATE-TIME subset of RFC 5545. */
function point(line: string, shop: TimeZone): Point | null {
  const cut = line.indexOf(':');
  const value = line.slice(cut + 1);
  const fields = line.slice(0, cut).split(';').slice(1);
  let zone = shop;
  let explicitZone = false;
  let dateOnly = false;
  for (const field of fields) {
    if (/^TZID=/i.test(field) && !explicitZone) {
      const parsed = ZonedTimeSystem.checkZone(
        field.slice(5).replace(/^"([^"]+)"$/, '$1'),
      );
      if (!parsed.ok) return null;
      zone = parsed.value;
      explicitZone = true;
    } else if (field.toUpperCase() === 'VALUE=DATE') dateOnly = true;
    else if (field.toUpperCase() !== 'VALUE=DATE-TIME') return null;
  }
  const parsed = LocalDate.parse(
    value.slice(0, 4) + '-' + value.slice(4, 6) + '-' + value.slice(6, 8),
  );
  if (!parsed.ok || !/^\d{8}/.test(value)) return null;
  const localDate = parsed.value;
  if (dateOnly)
    return !explicitZone && value.length === 8
      ? { localDate, minute: MinuteOfDay.ofProven(0), instant: null }
      : null;
  if (!/^\d{8}T(?:[01]\d|2[0-3])[0-5]\d00Z?$/.test(value)) return null;
  const minute = MinuteOfDay.ofProven(
    Number(value.slice(9, 11)) * 60 + Number(value.slice(11, 13)),
  );
  const utc = value.endsWith('Z');
  if (utc && explicitZone) return null;
  const stamp = utc
    ? ZonedTimeSystem.parseOffsetIso(
        localDate +
          'T' +
          value.slice(9, 11) +
          ':' +
          value.slice(11, 13) +
          ':00Z',
      )
    : ZonedTimeSystem.toUtc(localDate, minute, zone);
  if (!stamp.ok) return null;
  return {
    ...ZonedTimeSystem.toLocal(stamp.value, shop),
    instant: stamp.value,
  };
}

function place(start: Point, end: Point, input: Input, rows: Row[]): boolean {
  if (start.instant !== null && end.instant !== null) {
    if (UtcEpochMs.compare(start.instant, end.instant) >= 0) return false;
    // At a rollback the wall-clock end can occur twice. The shop books the
    // earlier minute, so a range ending on its second occurrence must never
    // free the first occurrence if it is still inside the busy interval.
    const firstEnd = ZonedTimeSystem.toUtc(
      end.localDate,
      end.minute,
      input.zone,
    );
    if (
      !firstEnd.ok ||
      (UtcEpochMs.compare(firstEnd.value, end.instant) < 0 &&
        UtcEpochMs.compare(start.instant, firstEnd.value) < 0)
    )
      return false;
  }
  if (
    end.localDate < start.localDate ||
    (end.localDate === start.localDate && start.minute >= end.minute)
  )
    return false;
  const until = LocalDate.addDays(input.today, DayExceptionsCall.calendarDays);
  for (
    let day = LocalDate.later(input.today, start.localDate);
    day < until && day <= end.localDate;
    day = LocalDate.addDays(day, 1)
  ) {
    const startMinutes =
      day === start.localDate ? start.minute : MinuteOfDay.ofProven(0);
    const endMinute = day === end.localDate ? end.minute : 1440;
    if (endMinute > startMinutes) {
      rows.push({
        localDate: day,
        startMinutes,
        endMinutes: EndMinute.ofProven(endMinute),
      });
    }
  }
  return true;
}

const weekdays = new Map<string, Weekday>([
  ['MO', Weekday.Mon],
  ['TU', Weekday.Tue],
  ['WE', Weekday.Wed],
  ['TH', Weekday.Thu],
  ['FR', Weekday.Fri],
  ['SA', Weekday.Sat],
  ['SU', Weekday.Sun],
]);

function seriesRule(
  line: string,
  start: Point,
  zone: TimeZone,
  through: LocalDate | null,
): RecurrenceRule | null {
  const values = new Map<string, string>();
  for (const pair of line
    .slice(line.indexOf(':') + 1)
    .toUpperCase()
    .split(';')) {
    const [key, value, tail] = pair.split('=');
    if (
      !key ||
      !value ||
      tail !== undefined ||
      values.has(key) ||
      ![
        'FREQ',
        'INTERVAL',
        'COUNT',
        'UNTIL',
        'BYDAY',
        'BYMONTHDAY',
        'WKST',
      ].includes(key)
    )
      return null;
    values.set(key, value);
  }
  const freq = values.get('FREQ');
  const by = values.get('BYDAY');
  const interval = values.get('INTERVAL') ?? '1';
  if (
    (values.get('WKST') ?? 'MO') !== 'MO' ||
    !/^\d+$/.test(interval) ||
    (freq !== 'MONTHLY' && values.has('BYMONTHDAY'))
  )
    return null;
  let pattern: RecurrencePattern;
  if (freq === 'WEEKLY') {
    const selected: Weekday[] = [];
    if (by) {
      for (const name of by.split(',')) {
        const day = weekdays.get(name);
        if (!day || selected.includes(day)) return null;
        selected.push(day);
      }
      if (!selected.includes(LocalDate.weekday(start.localDate))) return null;
    } else selected.push(LocalDate.weekday(start.localDate));
    pattern = RecurrencePattern.weekly(selected);
  } else if (freq === 'MONTHLY') {
    // Limit the accepted grammar to one anchor that actually includes DTSTART.
    // The existing recurrence walk skips absent dates (e.g. February 31).
    const date = LocalDate.parts(start.localDate).day;
    const monthDay = values.get('BYMONTHDAY');
    if (monthDay && (by || monthDay !== String(date))) return null;
    if (by) {
      const ordinal = /^(-1|[1-4])([A-Z]{2})$/.exec(by);
      const day = weekdays.get(ordinal?.[2] ?? '');
      if (!ordinal || !day) return null;
      const anchor = RecurrenceSystem.monthlyDaysFor(start.localDate).find(
        (option) =>
          option.monthlyAnchor === MonthlyAnchor.Weekday &&
          option.monthlyWeek === Number(ordinal[1]) &&
          option.monthlyWeekday === day,
      );
      if (!anchor) return null;
      pattern = anchor;
    } else pattern = RecurrencePattern.monthlyByDate(date);
  } else if (freq === 'YEARLY' && !by) {
    const { month, day } = LocalDate.parts(start.localDate);
    pattern = RecurrencePattern.yearly(month, day);
  } else if (freq === 'DAILY' && !by) pattern = RecurrencePattern.daily();
  else return null;
  const count = values.get('COUNT');
  const until = values.get('UNTIL');
  let limit: RecurrenceEndRule;
  if (count && !until && /^\d+$/.test(count)) {
    limit = RecurrenceEndRule.count(Number(count));
  } else if (until && !count) {
    // UNTIL is inclusive. Read it on the source clock before the civil-day walk.
    const allDay = start.instant === null;
    const value = until.replace(/(T\d{4})[0-5]\d(Z?)$/, '$100$2');
    const end = point((allDay ? 'UNTIL;VALUE=DATE:' : 'UNTIL:') + value, zone);
    if (!end || (end.instant === null) !== allDay) return null;
    // On the fall-back day an earlier wall time can be the later instant.
    // Resolve the candidate with the same earlier-offset rule as onDay.
    // A gap has no instant. If selected, onDay will refuse the import.
    const candidate = allDay
      ? null
      : ZonedTimeSystem.toUtc(end.localDate, start.minute, zone);
    const pastCutoff =
      candidate?.ok && end.instant !== null
        ? UtcEpochMs.compare(candidate.value, end.instant) > 0
        : end.minute < start.minute;
    limit = RecurrenceEndRule.until(
      pastCutoff ? LocalDate.addDays(end.localDate, -1) : end.localDate,
    );
  } else if (!count && !until && through) {
    // A linked provider series can have no end. Never persist an open-ended
    // pattern or expand beyond the finite snapshot being reviewed.
    limit = RecurrenceEndRule.until(through);
  } else return null;
  const rule = RecurrenceRule.create(pattern, Number(interval), limit);
  return rule.ok ? rule.value : null;
}

function sourceClock(line: string, fallback: TimeZone): TimeZone | null {
  if (line.endsWith('Z')) return TimeZone.UTC;
  const name = /;TZID=([^;:]+)/i.exec(line)?.[1];
  if (!name) return fallback;
  const zone = ZonedTimeSystem.checkZone(name.replace(/^"([^"]+)"$/, '$1'));
  return zone.ok ? zone.value : null;
}

/** Re-evaluate the source wall time on each selected civil day, including DST. */
function onDay(
  source: Point,
  day: LocalDate,
  zone: TimeZone,
  shop: TimeZone,
): Point | null {
  if (source.instant === null) return { ...source, localDate: day };
  const stamp = ZonedTimeSystem.toUtc(day, source.minute, zone);
  if (!stamp.ok) return null;
  return {
    ...ZonedTimeSystem.toLocal(stamp.value, shop),
    instant: stamp.value,
  };
}

/** A detached occurrence replaces just its original start, even when the
 * replacement comes first in the file. UID is used only while parsing. */
function addEvent(
  event: Fields,
  exclusions: readonly string[],
  input: Input,
  rows: Row[],
  budget: number,
  exceptions: readonly Event[],
): number | null {
  const status = event.get('STATUS')?.toUpperCase();
  const free = event.get('TRANSP')?.toUpperCase();
  if (status === 'STATUS:CANCELLED' || free === 'TRANSP:TRANSPARENT')
    return exceptions.length ? null : 0;
  if (free !== undefined && free !== 'TRANSP:OPAQUE') return null;
  const first = event.get('DTSTART') ?? '';
  const last = event.get('DTEND');
  const rule = event.get('RRULE');
  const zone = rule ? sourceClock(first, input.zone) : input.zone;
  if (!zone || (rule && last && sourceClock(last, input.zone) !== zone))
    return null;
  const start = point(first, zone);
  if (start === null) return null;
  const end = last
    ? point(last, zone)
    : start.instant === null && start.localDate < '9999-12-31'
      ? { ...start, localDate: LocalDate.addDays(start.localDate, 1) }
      : null;
  if (!end || (start.instant === null) !== (end.instant === null)) return null;
  if (!rule)
    return !exceptions.length &&
      !exclusions.length &&
      budget > 0 &&
      place(start, end, input, rows)
      ? 1
      : null;
  const distance = LocalDate.daysBetween(start.localDate, end.localDate);
  if (distance < 0 || distance > DayExceptionsCall.calendarDays) return null;
  // Include overnight carry-in and both sides of the international date line.
  const lower = LocalDate.addDays(input.today, -distance - 2);
  const upper = LocalDate.addDays(
    input.today,
    DayExceptionsCall.calendarDays + 1,
  );
  const identified = event.has('UID');
  const pattern = seriesRule(
    rule,
    start,
    zone,
    identified ? LocalDate.later(upper, start.localDate) : null,
  );
  if (
    !pattern ||
    (pattern.recurrenceEnd === RecurrenceEnd.Until &&
      pattern.untilLocalDate < start.localDate)
  )
    return null;
  if (!identified && !RecurrenceSystem.series(start.localDate, pattern).ok)
    return null;
  const dates = RecurrenceSystem.window(pattern, start.localDate, lower, upper);
  if (dates.length > budget) return null;
  let used = dates.length;
  const skip = new Set<UtcEpochMs | LocalDate>();
  for (const line of exclusions) {
    const split = line.indexOf(':') + 1;
    for (const value of line.slice(split).split(',')) {
      const except = point(line.slice(0, split) + value, zone);
      if (!except || (except.instant === null) !== (start.instant === null))
        return null;
      skip.add(except.instant ?? except.localDate);
    }
  }
  const replaced = new Set<UtcEpochMs | LocalDate>();
  for (const change of exceptions) {
    const id = change.fields.get('RECURRENCE-ID');
    if (!id || change.fields.has('RRULE') || change.exclusions.length)
      return null;
    const original = point(id, zone);
    if (!original || (original.instant === null) !== (start.instant === null))
      return null;
    const day = original.localDate;
    const key = original.instant ?? day;
    const candidate = onDay(start, day, zone, zone);
    if (
      !candidate ||
      original.instant !== candidate.instant ||
      replaced.has(key)
    )
      return null;
    const reviewRule =
      day > upper && !/(?:[:;])(?:COUNT|UNTIL)=/i.test(rule)
        ? seriesRule(rule, start, zone, day)
        : pattern;
    if (
      !reviewRule ||
      !RecurrenceSystem.window(reviewRule, start.localDate, day, day).length
    )
      return null;
    replaced.add(key);
    skip.add(key);
    const added = addEvent(
      change.fields,
      change.exclusions,
      input,
      rows,
      budget - used,
      [],
    );
    if (added === null) return null;
    used += added;
  }
  // RFC 5545 DTEND fixes the elapsed duration for every timed occurrence.
  // Resolve it at ingestion before handing shop-local geometry to place().
  // All-day dates keep their exclusive civil-day boundary across DST.
  const duration =
    start.instant !== null && end.instant !== null
      ? UtcEpochMs.elapsedMs(start.instant, end.instant)
      : null;
  if (duration !== null && duration <= 0) return null;
  for (const date of dates) {
    const from = onDay(start, date, zone, input.zone);
    if (!from) return null;
    if (skip.has(from.instant ?? from.localDate)) continue;
    let to: Point;
    if (from.instant !== null && duration !== null) {
      const instant = UtcEpochMs.plusMs(from.instant, duration);
      if (!UtcEpochMs.is(instant)) return null;
      to = { ...ZonedTimeSystem.toLocal(instant, input.zone), instant };
    } else {
      to = { ...end, localDate: LocalDate.addDays(date, distance) };
    }
    if (!place(from, to, input, rows)) return null;
  }
  return used;
}

function normalize(rows: readonly Row[]): readonly Row[] | null {
  const byDay = new Map<LocalDate, MinuteRange[]>();
  for (const row of rows) {
    const parts = byDay.get(row.localDate) ?? [];
    parts.push(MinuteRange.of(row.startMinutes, row.endMinutes));
    byDay.set(row.localDate, parts);
  }
  const ranges = [...byDay.keys()].sort().flatMap((localDate) =>
    MinuteRange.normalize(byDay.get(localDate) ?? []).map((range) => ({
      localDate,
      ...range,
    })),
  );
  return DayExceptionsCall.calendarRanges(ranges) ? ranges : null;
}

// Only a complete, explicitly identified calendar can remove the last event.
// Fail closed for another component type, unsupported metadata or partial files.
function completeEmptySnapshot(lines: readonly string[]): boolean {
  const seen = new Set<string>();
  for (const line of lines.slice(1, -1)) {
    if (!line) continue;
    const split = line.indexOf(':');
    const key = line.slice(0, split).toUpperCase();
    const value = line.slice(split + 1);
    if (!value.trim() || seen.has(key)) return false;
    if (key === 'VERSION' && value !== '2.0') return false;
    if (key === 'CALSCALE' && value.toUpperCase() !== 'GREGORIAN') return false;
    if (key === 'METHOD' && value.toUpperCase() !== 'PUBLISH') return false;
    if (
      ![
        'VERSION',
        'PRODID',
        'CALSCALE',
        'METHOD',
        'NAME',
        'X-WR-CALNAME',
        'X-WR-CALDESC',
        'X-WR-TIMEZONE',
      ].includes(key)
    )
      return false;
    seen.add(key);
  }
  return seen.has('VERSION') && seen.has('PRODID');
}

/**
 * In-browser, bounded snapshot reader. Only the normalized intervals leave here.
 * Reject unsupported recurrence or duration rather than silently freeing time.
 * Alarms, titles, attendees, event identities, descriptions and URLs are discarded.
 */
export const CalendarFileSystem = {
  maxBytes: MAX_BYTES,
  read(text: string, input: Input): readonly Row[] | null {
    if (text.length > MAX_BYTES) return null;
    const rows: Row[] = [];
    let count = 0;
    let budget = MAX_EVENTS;
    const masters: Event[] = [];
    const ids = new Set<string>();
    const changes = new Map<string, Event[]>();
    let exclusions: string[] = [];
    const stack: string[] = [];
    let event: Fields = new Map();
    const lines = text
      .trim()
      .replace(/\r?\n[ \t]/g, '')
      .split(/\r?\n/);
    if (
      lines[0]?.toUpperCase() !== 'BEGIN:VCALENDAR' ||
      lines.at(-1)?.toUpperCase() !== 'END:VCALENDAR'
    )
      return null;
    for (const [index, line] of lines.entries()) {
      if (!line) continue;
      const colon = line.indexOf(':');
      if (colon < 1) return null;
      const key = line.slice(0, colon).split(';')[0]?.toUpperCase() ?? '';
      const parent = stack.at(-1);
      if (key === 'BEGIN' || key === 'END') {
        const name = line.slice(colon + 1).toUpperCase();
        if (key === 'END') {
          if (
            stack.pop() !== name ||
            (!stack.length && index !== lines.length - 1)
          )
            return null;
          if (name === 'VEVENT') {
            const uid = event.get('UID');
            if (event.has('RECURRENCE-ID')) {
              if (!uid) return null;
              const group = changes.get(uid) ?? [];
              group.push({ fields: event, exclusions });
              changes.set(uid, group);
            } else {
              if (uid && ids.has(uid)) return null;
              if (uid) ids.add(uid);
              masters.push({ fields: event, exclusions });
            }
          }
        } else {
          if (name === 'VEVENT') {
            if (parent !== 'VCALENDAR' || ++count > MAX_EVENTS) return null;
            event = new Map();
            exclusions = [];
          } else if (
            name === 'VFREEBUSY' ||
            (name === 'VCALENDAR' && index !== 0) ||
            (parent === 'VEVENT' && name !== 'VALARM')
          )
            return null;
          stack.push(name);
        }
      } else if (parent === 'VEVENT') {
        if (['RDATE', 'EXRULE', 'DURATION'].includes(key)) return null;
        if (key === 'EXDATE') exclusions.push(line);
        if (key === 'UID') {
          const uid = line.slice(colon + 1);
          if (!uid.trim() || event.has(key)) return null;
          event.set(key, uid);
        }
        if (
          [
            'DTSTART',
            'DTEND',
            'STATUS',
            'TRANSP',
            'RRULE',
            'RECURRENCE-ID',
          ].includes(key)
        ) {
          if (event.has(key)) return null;
          event.set(key, line);
        }
      }
    }
    if (stack.length) return null;
    if (count === 0)
      return input.linkedRefresh && completeEmptySnapshot(lines) ? [] : null;
    for (const { fields, exclusions } of masters) {
      const uid = fields.get('UID');
      const used = addEvent(
        fields,
        exclusions,
        input,
        rows,
        budget,
        uid ? (changes.get(uid) ?? []) : [],
      );
      if (used === null) return null;
      budget -= used;
      if (uid) changes.delete(uid);
    }
    return changes.size ? null : normalize(rows);
  },
} as const;
