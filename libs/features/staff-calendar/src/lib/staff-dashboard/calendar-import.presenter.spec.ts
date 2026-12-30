import { describe, expect, it } from 'vitest';
import {
  endMinute,
  localDate,
  minute,
} from '@creativo/domains/contracts/testing';
import { calendarLabel } from './calendar-import.presenter';

describe('calendarLabel', () => {
  it('labels midnight as a closing boundary in both languages', () => {
    const row = {
      localDate: localDate('2026-03-27'),
      startMinutes: minute(1320),
      endMinutes: endMinute(1440),
    };
    expect(calendarLabel(row, 'en')).toMatch(/Fri.*2026 · 22:00–24:00/);
    expect(calendarLabel(row, 'bg')).toMatch(/пт.*2026.* · 22:00–24:00/i);
  });
});
