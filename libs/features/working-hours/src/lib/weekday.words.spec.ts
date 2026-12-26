import { expect, it } from 'vitest';
import { WEEKDAY_WORD } from './weekday.words';

it('names each ISO weekday in translation key order', () => {
  expect(Object.values(WEEKDAY_WORD)).toEqual([
    'monday',
    'tuesday',
    'wednesday',
    'thursday',
    'friday',
    'saturday',
    'sunday',
  ]);
});
