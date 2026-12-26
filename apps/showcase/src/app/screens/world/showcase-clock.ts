import {
  LocalDate,
  MinuteOfDay,
  type TimeZone,
  type UtcEpochMs,
  defect,
} from '@creativo/domains/foundation/primitives';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import { browserClockPorts } from '@creativo/infrastructure/browser';
import { shiftWorld } from './world-shift';

/**
 * THE SHOWCASE'S DAY — today, the real date in the shop's zone, with the
 * shop's clock stopped at 09:00. The fixtures the world is made of are
 * written on Monday 28 September 2026, 09:00 in Sofia (`@creativo/domains/<owner>/testing`'s
 * `FIXTURE_TODAY`, `FIXTURE_NOW_UTC_MS`); the world moves every date of
 * theirs forward to today (`onShowcaseDay`, `world-shift.ts`), so each
 * story reads the same against today as it does against the fixtures'
 * Monday: today's visits still ahead, yesterday's done, the staff day
 * opening in the morning.
 *
 * The one place the showcase reads the real clock: once, as this module
 * loads, through the app's own clock adapter. Under the specs,
 * `test-setup.ts` stops the clock at the fixtures' now while this module
 * loads, so the shift is 0 and every spec reads the fixtures as written.
 *
 * Loads no fixture (the fixtures' day is restated here, held equal by
 * `showcase-clock.spec.ts`), so the showcase's pages read the day without
 * loading the shop.
 */
export type ShowcaseClock = {
  /** Whole days from the fixtures' Monday to today: every date of the world moves by it. */
  readonly shiftDays: number;
  /** The real date in the shop's zone. */
  readonly today: LocalDate;
  /** "Now": 09:00 today in the shop's zone. */
  readonly nowUtcMs: UtcEpochMs;
};

function sure<T>(result: { ok: true; value: T } | { ok: false }): T {
  return result.ok ? result.value : defect('the showcase clock’s constants');
}

/** The day the fixtures are written on: `FIXTURE_TODAY`, a Monday. */
export const FIXTURE_DAY: LocalDate = sure(LocalDate.parse('2026-09-28'));

/** The zone of every shop of the world: the fixtures' `FIXTURE_TIME_ZONE`. */
export const SHOP_ZONE: TimeZone = sure(
  ZonedTimeSystem.checkZone('Europe/Sofia'),
);

/** The minute the shop's clock stands at: 09:00, the fixtures' own. */
const SHOP_MORNING: MinuteOfDay = sure(MinuteOfDay.of(9 * 60));

/** The showcase's day when the real clock reads `realNowUtcMs`. */
export function showcaseClockAt(realNowUtcMs: UtcEpochMs): ShowcaseClock {
  const today = ZonedTimeSystem.toLocal(realNowUtcMs, SHOP_ZONE).localDate;
  return {
    shiftDays: LocalDate.daysBetween(FIXTURE_DAY, today),
    today,
    nowUtcMs: sure(ZonedTimeSystem.toUtc(today, SHOP_MORNING, SHOP_ZONE)),
  };
}

/** Read once, as the module loads. */
export const SHOWCASE_CLOCK: ShowcaseClock = showcaseClockAt(
  browserClockPorts().nowUtcMs(),
);

/** `world`, written on the fixtures' day, moved to the showcase's (`shiftWorld`). */
export function onShowcaseDay<T>(world: T): T {
  return shiftWorld(world, SHOWCASE_CLOCK.shiftDays, SHOP_ZONE);
}
