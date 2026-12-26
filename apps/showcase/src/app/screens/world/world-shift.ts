import {
  LocalDate,
  type TimeZone,
  UtcEpochMs,
  Weekday,
  defect,
} from '@creativo/domains/foundation/primitives';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';

/**
 * THE WORLD MOVED IN TIME — a copy of plain data with every date in it
 * moved by whole days, so a world written on one day reads the same on
 * another: what was today is today, what was tomorrow is tomorrow. Pure.
 *
 * It reads the data's own spelling (Law 5), so a new dated field is moved
 * without a line here:
 *
 * - **a day** is text: a stored `LocalDate` under any key, and a day an id
 *   or a key embeds (`BusyKey`, a departure's id, a journal row's
 *   correlation id) — every `YYYY-MM-DD` inside a string;
 * - **an instant** is a number under `utcEpochMs` or a `*UtcMs` key: it
 *   keeps its wall clock in the shop's zone, so 10:00 in September is
 *   10:00 in December across a change of offset — the instant an
 *   appointment's `localDate` + `startMinutes` read, or an exception's
 *   start of day, recomputed from them, never a sum of milliseconds;
 * - **a weekday** — `weekday`, `weekdays` and `recurrenceWeekdays`
 *   (`ShiftSegment`, `RosterBreak`, a weekly pattern) — and **a week**
 *   (`openingHours`, seven days, Monday first) turn with the days: moved by
 *   `days`, Monday's roster is the roster of the weekday Monday became, so
 *   each visit still falls on a day its barber works, inside the shop's
 *   hours and around the breaks.
 *
 * Free text that names a day in words («Starts 7 November») is not a date
 * here; a world that shows one builds it from a moved day.
 */

/** A `YYYY-MM-DD` inside a text, not part of a longer number. */
const ISO_DAY = /(?<!\d)\d{4}-\d{2}-\d{2}(?!\d)/g;

/** The keys whose number, or list of numbers, is an ISO weekday. */
const WEEKDAY_KEYS: ReadonlySet<string> = new Set([
  'weekday',
  'weekdays',
  'recurrenceWeekdays',
]);

/** The key of a week of seven days, Monday first. */
const WEEK_KEY = 'openingHours';

const WEEK: readonly Weekday[] = [
  Weekday.Mon,
  Weekday.Tue,
  Weekday.Wed,
  Weekday.Thu,
  Weekday.Fri,
  Weekday.Sat,
  Weekday.Sun,
];

const MS_PER_MINUTE = 60_000;

/** `n mod 7`, never negative. */
function turnOf(days: number): number {
  return ((days % 7) + 7) % 7;
}

/** The weekday `days` days after one that fell on `day`. */
export function rotateWeekday(day: Weekday, days: number): Weekday {
  return WEEK[(day - 1 + turnOf(days)) % 7] ?? defect(`weekday ${day}`);
}

/** A seven-day week, Monday first, turned so each day's entry sits on the weekday it moved to. */
function rotateWeek<T>(week: readonly T[], days: number): readonly T[] {
  const turn = turnOf(days);
  return week.map((_, i) => week[(i - turn + 7) % 7] as T);
}

/** Every `YYYY-MM-DD` inside `text`, moved by `days`; anything that is not a day stays. */
function shiftDaysIn(text: string, days: number): string {
  return text.replace(ISO_DAY, (raw) => {
    const day = LocalDate.parse(raw);
    return day.ok ? LocalDate.addDays(day.value, days) : raw;
  });
}

/**
 * The instant `days` days after `instant` on the shop's wall clock in
 * `timeZone`: the same minute of the day it read, on the moved day. A minute
 * the moved day does not have (a spring-forward gap) moves by whole days of
 * elapsed time instead.
 */
export function shiftInstant(
  instant: UtcEpochMs,
  days: number,
  timeZone: TimeZone,
): UtcEpochMs {
  const wall = ZonedTimeSystem.toLocal(instant, timeZone);
  const moved = ZonedTimeSystem.toUtc(
    LocalDate.addDays(wall.localDate, days),
    wall.minute,
    timeZone,
  );
  if (!moved.ok) return UtcEpochMs.plusDays(instant, days);
  const withinMinute =
    instant - Math.floor(instant / MS_PER_MINUTE) * MS_PER_MINUTE;
  return UtcEpochMs.plusMs(moved.value, withinMinute);
}

/** A struct to walk: plain data, never a class instance, a map or a stream. */
function isPlain(value: object): boolean {
  const proto: unknown = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function shifted(
  value: unknown,
  key: string | null,
  days: number,
  timeZone: TimeZone,
): unknown {
  if (typeof value === 'string') return shiftDaysIn(value, days);
  if (typeof value === 'number') {
    if (key === null) return value;
    if (
      (key === 'utcEpochMs' || key.endsWith('UtcMs')) &&
      UtcEpochMs.is(value)
    ) {
      return shiftInstant(value, days, timeZone);
    }
    if (WEEKDAY_KEYS.has(key) && Weekday.is(value)) {
      return rotateWeekday(value, days);
    }
    return value;
  }
  if (Array.isArray(value)) {
    // Each item is one of the key's own: a weekday of `weekdays`.
    const items = value.map((item) => shifted(item, key, days, timeZone));
    return key === WEEK_KEY && items.length === 7
      ? rotateWeek(items, days)
      : items;
  }
  if (typeof value === 'object' && value !== null && isPlain(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([field, inner]) => [
        field,
        shifted(inner, field, days, timeZone),
      ]),
    );
  }
  return value;
}

/**
 * `world` with every date moved `days` days (negative moves back), read in
 * `timeZone`, the shop's. A shift of 0 answers `world` itself.
 */
export function shiftWorld<T>(world: T, days: number, timeZone: TimeZone): T {
  return days === 0 ? world : (shifted(world, null, days, timeZone) as T);
}
