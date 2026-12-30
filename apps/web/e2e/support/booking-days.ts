import {
  expect,
  type Locator,
  type Page,
  type TestInfo,
} from '@playwright/test';
import { LocalDate, Weekday } from '@creativo/domains/foundation/primitives';
import { DEV_CHAIR } from './appointment-seed-document';
import { shopToday } from './shop-clock';

/**
 * The days after today with projected times, excluding waitlist-only dates.
 *
 * Today is skipped: its cell turns on before its live query answers, and by
 * evening it can have no time left worth booking. "Today" is the PAGE's own
 * — the cell whose date badge carries `data-today` — never a day Node read
 * from its clock: a run crossing the shop's midnight between the two reads
 * would skip tomorrow and offer the old today (audit hardening Phase 3,
 * flag 21).
 */
export function bookableDays(page: Page): Locator {
  return page.locator(
    '[data-testid="booking-day"]:not([disabled]):not([data-waitlist]):not(:has([data-today]))',
  );
}

/**
 * Which of the bookable days this run books, as an index into them.
 *
 * Two runs booking at the same moment must never share a day. On a shared
 * day one run's booking re-renders the other's live time list under its
 * pick, which is then lost, or both take the same first time and one
 * correctly loses with «Този час току-що се зае»: the product's answer to a
 * real race, and a failure here. Runs at the same moment always hold
 * different `parallelIndex`es, whatever their project, repeat or retry
 * (Playwright: "workers running at the same time have a different
 * parallelIndex", all below `workers`). So the lane keeps `parallelIndex` as
 * its remainder by `workers`, and no two of them can meet.
 *
 * The quotient spreads the runs ONE worker makes in turn (every project,
 * every `--repeat-each` copy, every retry) over further days, as far as
 * `bookableDays` holds them, so a run seldom books a day an earlier one
 * booked while that booking's busy projection may still be landing.
 */
export function bookingLane(info: TestInfo, bookableDays: number): number {
  const workers = Math.max(1, info.config.workers);
  const projects = info.config.projects.map((project) => project.name);
  const project = Math.max(0, projects.indexOf(info.project.name));
  const turn =
    (info.repeatEachIndex * projects.length + project) *
      (info.project.retries + 1) +
    info.retry;
  const turns = Math.max(1, Math.floor(bookableDays / workers));
  return info.parallelIndex + workers * (turn % turns);
}

/** `HH:mm` → minutes after the shop's midnight. */
export function minutesOf(label: string): number {
  const match = /(\d{1,2}):(\d{2})/.exec(label);
  if (!match) throw new Error(`no time in «${label}»`);
  return Number(match[1]) * 60 + Number(match[2]);
}

/**
 * From an empty `/book` to WHEN: the Center, Ivan's beard trim (the dev
 * catalogue's chair, `DEV_CHAIR`), and on to the calendar — waiting until
 * the calendar has at least `days` bookable days after today.
 */
export async function bookUpToSchedule(
  page: Page,
  days: number,
): Promise<void> {
  await page.goto('/book', { waitUntil: 'commit' });
  const machine = page.getByTestId('booking-machine');
  await expect(machine).toHaveAttribute('data-state', 'location', {
    timeout: 20_000,
  });
  await page
    .locator(
      `[data-testid="booking-location-row"][data-location="${DEV_CHAIR.locationId}"]`,
    )
    .click();
  await page.getByTestId('booking-location-continue').click();

  await expect(machine).toHaveAttribute('data-state', 'services');
  await page.getByTestId(`service-card-${DEV_CHAIR.serviceId}`).click();
  await page.getByTestId('booking-barber-menu').click();
  await page.getByTestId(`booking-barber-${DEV_CHAIR.barberId}`).click();
  await page.getByTestId('booking-add-to-bag').click();
  await expect(page.getByTestId('booking-bag-count')).toHaveText('1');
  await page.getByTestId('booking-services-continue').click();

  await expect(machine).toHaveAttribute('data-state', 'schedule');
  // Rosters become bookable days once the capacity trigger has built the
  // month's `entries[]`: no day turns on before it has.
  await expect(bookableDays(page).nth(days - 1)).toBeVisible({
    timeout: 60_000,
  });
}

/**
 * The first Monday–Thursday at least `offset` days after the shop's today
 * — calendar arithmetic on the shop day alone (`LocalDate`, so no zone can
 * move it).
 */
export function centerWeekdayFrom(offset: number): LocalDate {
  let day = LocalDate.addDays(shopToday(), offset);
  // ISO Monday 1 … Sunday 7; Ivan works the Center Monday to Thursday.
  while (LocalDate.weekday(day) > Weekday.Thu) {
    day = LocalDate.addDays(day, 1);
  }
  return day;
}
