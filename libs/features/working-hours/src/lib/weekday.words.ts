import type { Weekday } from '@creativo/domains/foundation/primitives';

/**
 * Each ISO weekday's word — the `staff.block.repeatOnWeekday.<word>` and
 * `staff.block.repeatWeekdayGender.<word>` key segments.
 */
export const WEEKDAY_WORD = {
  1: 'monday',
  2: 'tuesday',
  3: 'wednesday',
  4: 'thursday',
  5: 'friday',
  6: 'saturday',
  7: 'sunday',
} as const satisfies Record<Weekday, string>;
