import { DayWindows } from '@creativo/domains/scheduling/components';
import { Daypart, MinuteRange } from '@creativo/domains/foundation/components';
import { FlexibleWhen } from '@creativo/domains/waitlist/components';
import {
  EndMinute,
  type LocalDate,
  MinuteOfDay,
} from '@creativo/domains/foundation/primitives';

/** Presets use exactly the boundaries that head the available times. */
export const WaitlistPreset = {
  Any: 'ANY',
  Morning: Daypart.Morning,
  Afternoon: Daypart.Afternoon,
  Evening: Daypart.Evening,
  Custom: 'CUSTOM',
} as const;
export type WaitlistPreset =
  (typeof WaitlistPreset)[keyof typeof WaitlistPreset];

/** Uncommitted native field text, including a cleared or incomplete field. */
export type WaitlistClockFields = {
  readonly from: string;
  readonly until: string;
};
export type WaitlistPreference = {
  readonly localDate: LocalDate;
  readonly waitlistPreset: WaitlistPreset;
  readonly fields: readonly WaitlistClockFields[];
};

export const WaitlistClockIssue = {
  Incomplete: 'INCOMPLETE',
  Reversed: 'REVERSED',
  Overlap: 'OVERLAP',
} as const;
export type WaitlistClockIssue =
  (typeof WaitlistClockIssue)[keyof typeof WaitlistClockIssue];

function presetRanges(
  preset: Exclude<WaitlistPreset, typeof WaitlistPreset.Custom>,
): readonly MinuteRange[] {
  switch (preset) {
    case WaitlistPreset.Any:
      return [];
    case Daypart.Morning:
      return [
        MinuteRange.of(
          MinuteOfDay.ofProven(0),
          EndMinute.ofProven(Daypart.AFTERNOON_STARTS),
        ),
      ];
    case Daypart.Afternoon:
      return [
        MinuteRange.of(
          Daypart.AFTERNOON_STARTS,
          EndMinute.ofProven(Daypart.EVENING_STARTS),
        ),
      ];
    case Daypart.Evening:
      return [MinuteRange.of(Daypart.EVENING_STARTS, EndMinute.ofProven(1440))];
  }
}

function read(
  day: WaitlistPreference,
): readonly MinuteRange[] | WaitlistClockIssue {
  if (day.waitlistPreset !== WaitlistPreset.Custom)
    return presetRanges(day.waitlistPreset);
  if (!day.fields.length) return WaitlistClockIssue.Incomplete;
  const ranges: MinuteRange[] = [];
  for (const field of day.fields) {
    const from = MinuteOfDay.parseClock(field.from);
    const until = MinuteOfDay.parseClock(field.until);
    if (!from.ok || !until.ok) return WaitlistClockIssue.Incomplete;
    if (from.value >= until.value) return WaitlistClockIssue.Reversed;
    const span = MinuteRange.of(from.value, EndMinute.ofProven(until.value));
    if (ranges.some((other) => MinuteRange.overlaps(span, other)))
      return WaitlistClockIssue.Overlap;
    ranges.push(span);
  }
  return ranges;
}

export const WaitlistPreferencesSystem = {
  /** Restore a submitted declaration after sign-in. Only an exact match
   * can be displayed as a preset, otherwise preserve every interval. */
  presetFor(day: DayWindows): WaitlistPreset {
    if (DayWindows.isWholeDay(day)) return WaitlistPreset.Any;
    const [window] = day.windows;
    if (window && day.windows.length === 1) {
      for (const part of Daypart.ALL) {
        const [range] = presetRanges(part);
        if (
          range &&
          window.startMinutes === range.startMinutes &&
          window.endMinutes === range.endMinutes
        )
          return part;
      }
    }
    return WaitlistPreset.Custom;
  },

  /** Dates can change while a live request is being edited. Preserve surviving fields. */
  select(
    dates: readonly LocalDate[],
    previous: readonly WaitlistPreference[],
  ): readonly WaitlistPreference[] {
    return [...new Set(dates)].sort().map(
      (localDate) =>
        previous.find((entry) => entry.localDate === localDate) ?? {
          localDate,
          waitlistPreset: WaitlistPreset.Any,
          fields: [],
        },
    );
  },

  choose(entry: WaitlistPreference, id: string): WaitlistPreference {
    const preset = Object.values(WaitlistPreset).find((value) => value === id);
    if (!preset) return entry;
    return {
      ...entry,
      waitlistPreset: preset,
      fields:
        preset === WaitlistPreset.Custom && !entry.fields.length
          ? [{ from: '', until: '' }]
          : entry.fields,
    };
  },

  /** Never allow an empty or invalid custom row to broaden a watch to the whole day. */
  validate(entries: readonly WaitlistPreference[]) {
    const days: DayWindows[] = [];
    const issues = new Map<LocalDate, WaitlistClockIssue>();
    for (const entry of entries) {
      const result = read(entry);
      if (typeof result === 'string') issues.set(entry.localDate, result);
      else days.push(DayWindows.of(entry.localDate, result));
    }
    return {
      issues,
      days: issues.size ? [] : FlexibleWhen.of(days).flexibleDays,
    };
  },

  /** A week is additive. A second tap clears exactly that week. */
  weekSelection(selected: readonly LocalDate[], week: readonly LocalDate[]) {
    const all = week.every((date) => selected.includes(date));
    return {
      all,
      dates: all
        ? selected.filter((date) => !week.includes(date))
        : [...new Set([...selected, ...week])].sort(),
    };
  },
} as const;
