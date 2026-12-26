import { describe, expect, it } from 'vitest';
import { deepFreeze, localDate } from '@creativo/domains/contracts/testing';
import {
  WaitlistClockIssue,
  WaitlistPreferencesSystem as preferences,
  WaitlistPreset,
} from './waitlist-preferences.system';

const date = localDate('2030-01-30');
const next = localDate('2030-01-31');
const split = deepFreeze({
  localDate: date,
  waitlistPreset: WaitlistPreset.Custom,
  fields: [
    { from: '15:00', until: '19:00' },
    { from: '10:00', until: '13:00' },
  ],
});
describe('waitlist preferences', () => {
  it('restores a daypart only when the entire saved window matches', () => {
    for (const waitlistPreset of Object.values(WaitlistPreset)) {
      const days = deepFreeze(
        preferences.validate([{ ...split, waitlistPreset }]).days,
      );
      expect(days.map(preferences.presetFor)).toEqual([waitlistPreset]);
      expect(days.map(preferences.presetFor)).toEqual([waitlistPreset]);
    }
    const partial = { ...split, fields: [{ from: '12:00', until: '16:59' }] };
    expect(
      preferences.validate([partial]).days.map(preferences.presetFor),
    ).toEqual([WaitlistPreset.Custom]);
  });

  it('keeps split times on the original day, independent of date selection order', () => {
    const entries = deepFreeze(preferences.select([next, date, date], [split]));
    const before = structuredClone(entries);
    const read = () => preferences.validate(entries);
    expect(read()).toEqual(read());
    expect(entries).toEqual(before);
    expect(read().days).toEqual([
      {
        localDate: date,
        windows: [
          { startMinutes: 600, endMinutes: 780 },
          { startMinutes: 900, endMinutes: 1140 },
        ],
      },
      { localDate: next, windows: [] },
    ]);
    expect(preferences.weekSelection([date], [next]).dates).toEqual([
      date,
      next,
    ]);
    expect(preferences.weekSelection([date, next], [date]).dates).toEqual([
      next,
    ]);
    expect(preferences.select([next], entries)).toHaveLength(1);
  });

  it.each([
    [WaitlistPreset.Morning, 0, 720],
    [WaitlistPreset.Afternoon, 720, 1020],
    [WaitlistPreset.Evening, 1020, 1440],
  ] as const)(
    'uses the times sheet boundaries for %s',
    (preset, startMinutes, endMinutes) => {
      const choice = preferences.choose(split, preset);
      expect(preferences.validate([choice]).days[0]?.windows).toEqual([
        { startMinutes, endMinutes },
      ]);
      expect(preferences.choose(choice, WaitlistPreset.Custom)).toEqual(split);
    },
  );

  it.each([
    ['', '12:00', WaitlistClockIssue.Incomplete],
    ['12:00', '12:00', WaitlistClockIssue.Reversed],
    ['16:00', '13:00', WaitlistClockIssue.Reversed],
    ['12:00', '14:00', WaitlistClockIssue.Overlap],
  ] as const)(
    'blocks the whole request for invalid fields %s to %s',
    (from, until, issue) => {
      const invalid = deepFreeze({
        ...split,
        fields: [...split.fields, { from, until }],
      });
      const result = preferences.validate(
        preferences.select([next, date], [invalid]),
      );
      expect(result.issues.get(date)).toBe(issue);
      expect(result.days).toEqual([]);
    },
  );
});
