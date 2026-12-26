import {
  FIXTURE_NOW_UTC_MS,
  FIXTURE_TIME_ZONE,
  FIXTURE_TODAY,
  utcMs,
} from '@creativo/domains/contracts/testing';
import {
  FIXTURE_DAY,
  SHOP_ZONE,
  SHOWCASE_CLOCK,
  onShowcaseDay,
  showcaseClockAt,
} from './showcase-clock';

describe('the showcase’s day', () => {
  it('restates the fixtures’ day and zone it moves from', () => {
    expect(FIXTURE_DAY).toBe(FIXTURE_TODAY);
    expect(SHOP_ZONE).toBe(FIXTURE_TIME_ZONE);
  });

  it('is the fixtures’ own under the specs: no shift, the same world', () => {
    expect(SHOWCASE_CLOCK).toEqual({
      shiftDays: 0,
      today: FIXTURE_TODAY,
      nowUtcMs: FIXTURE_NOW_UTC_MS,
    });
    const world = { localDate: FIXTURE_TODAY };
    expect(onShowcaseDay(world)).toBe(world);
  });

  it('is the real date in the shop’s zone, at 09:00 there', () => {
    // 00:30 on the 15th in Sofia (EET, UTC+2) is still the 14th in UTC.
    expect(showcaseClockAt(utcMs('2026-12-14T22:30:00Z'))).toEqual({
      shiftDays: 78,
      today: '2026-12-15',
      nowUtcMs: utcMs('2026-12-15T09:00:00+02:00'),
    });
  });

  it('moves back as well as forward', () => {
    expect(showcaseClockAt(utcMs('2026-09-27T12:00:00Z')).shiftDays).toBe(-1);
  });
});
