import { expect, test, type Locator, type Page } from '@playwright/test';
import { Collections } from '@creativo/domains/contracts/entities';
import { Role } from '@creativo/domains/identity/components';
import { expectNoAxeViolations } from '@creativo/shared/axe-scan';
import {
  BarberId,
  LocalDate,
  UtcEpochMs,
  Weekday,
} from '@creativo/domains/foundation/primitives';
import { WaitlistStatus } from '@creativo/domains/waitlist/primitives';
import { DEV_CHAIR } from './support/appointment-seed-document';
import { attemptKey } from './support/attempt-key';
import {
  bookableDays,
  bookingLane,
  bookUpToSchedule,
  centerWeekdayFrom,
  minutesOf,
} from './support/booking-days';
import {
  lockBarberLink,
  readAppointmentsOwnedBy,
  readBarberBusyDay,
  readScheduleException,
  readStoredBody,
  readWaitlistStatuses,
  removeAppointment,
  seedCustomerRecord,
  seedInbox,
  seedUpcomingAppointment,
  seedUserProfile,
  seedWaitlistMatch,
} from './support/seed-firestore';
import { shopDayOf, shopToday, sure } from './support/shop-clock';
import { signInAs } from './support/sign-in';

const manualWaitlist = process.env['CREATIVO_E2E_MANUAL_WAITLIST'] === '1';

/** With reception handling availability, a retired offer must return to
 * Visits. Only the browse link can enter the calendar. */
async function checkRetiredOffer(
  page: Page,
  uid: string,
  check: Locator,
  request: Locator,
) {
  if (!manualWaitlist) return;
  const offer = new URL((await check.getAttribute('href')) ?? '', page.url());
  expect(offer.searchParams.get('browse')).toBe('1');
  offer.searchParams.delete('browse');
  await page.goto(offer.href);
  await expect(page).toHaveURL(/\/account\/appointments$/);
  await request.click();
  expect(await readAppointmentsOwnedBy(uid)).toEqual([]);
}

/**
 * FLIP 1 (the booking core), LIVE: the paths the read-only smoke of
 * HANDOFF §3.1 could not reach, driven through the real UI against the
 * Functions emulator — a `/book` day with times (the capacity month's
 * sorted `entries[]` and the busy days, both trigger-built), a booking
 * that lands as a FLAT appointment body with its busy block projected, a
 * staff block stored as the flat public effect, the shell's inbox count
 * over `users/{uid}/notifications`, and the inbox page itself (OR-19):
 * opening it reads everything, and a waitlist match deep-links to `/book`.
 *
 * The catalogue (shops, services, rosters, the policy) is the dev seed
 * `support/global-setup.ts` writes once per run; every person and document
 * a case asserts on is its own attempt's (`attemptKey`).
 */

// Staff actions check the stored account as well as the token. The dev
// catalogue seeds the chair but does not create its sign-in account.
async function signInAsIvan(page: Page): Promise<void> {
  await seedUserProfile('dev-staff-ivan', {
    firstName: 'Иван',
    lastName: 'Колев',
    phone: '+35943012399',
    roles: [Role.Barber, Role.Admin],
    linkedBarberId: DEV_CHAIR.barberId,
  });
  await signInAs(page, 'dev-staff-ivan', ['barber', 'admin']);
}

test.describe('booking core (flip 1) — live', () => {
  test('the map credits open by keyboard and close by click at phone width', async ({
    page,
  }) => {
    // Keep the real MapLibre control and supply one local source so the
    // credits do not depend on a public tile server answering during CI.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.route('https://tiles.openfreemap.org/styles/*', (route) =>
      route.fulfill({
        json: {
          version: 8,
          sources: {
            places: {
              type: 'geojson',
              attribution: 'Test map credits',
              data: { type: 'FeatureCollection', features: [] },
            },
          },
          layers: [{ id: 'places', type: 'circle', source: 'places' }],
        },
      }),
    );
    await page.goto('/book', { waitUntil: 'commit' });
    const map = page.getByTestId('booking-location-map');
    const toggle = map.locator('summary.maplibregl-ctrl-attrib-button');
    const credits = map.getByText('Test map credits');
    await expect(toggle).toBeVisible({ timeout: 20_000 });
    await expect(credits).toBeAttached();
    await expect(credits).toBeHidden();
    await expect(
      map.locator('details.maplibregl-ctrl-attrib'),
    ).not.toHaveAttribute('open');
    const size = await toggle.boundingBox();
    expect(size?.width).toBeGreaterThanOrEqual(44);
    expect(size?.height).toBeGreaterThanOrEqual(44);
    await toggle.press('Enter');
    await expect(credits).toBeVisible();
    await expect(map.locator('details.maplibregl-ctrl-attrib')).toHaveAttribute(
      'open',
    );
    await toggle.click();
    await expect(credits).toBeHidden();
    await expect(
      map.locator('details.maplibregl-ctrl-attrib'),
    ).not.toHaveAttribute('open');
    const shop = page.getByTestId('booking-location-row').last();
    await page.locator('html').evaluate((el) => (el.style.fontSize = '200%'));
    await page.getByTestId('booking-location-row').nth(-2).press('Tab');
    await expect(shop).toBeFocused();
    await expect
      .poll(() =>
        shop.evaluate((el) => {
          const { x, y, width, height } = el.getBoundingClientRect();
          return el.contains(
            document.elementFromPoint(x + width / 2, y + height / 2),
          );
        }),
      )
      .toBe(true);
    await shop.press('Enter');
    await expect(shop).toHaveAttribute('aria-pressed', 'true');
  });

  test('/book offers a seeded chair a day with bookable times', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await bookUpToSchedule(page, 1);

    const day = bookableDays(page).first();
    await day.click();
    await expect(day).toHaveAttribute('data-selected', '');
    await page.getByTestId('booking-time-pick').click();
    const times = page.getByTestId('booking-time');
    await expect(times.first()).toBeVisible({ timeout: 20_000 });
    // The time sheet is only on the page inside this flow, so it is
    // scanned here (the page scan reads `/book` as it first opens).
    await expectNoAxeViolations(page);
    // Every time is a wall-clock minute inside Ivan's Center roster.
    const labels = await times.allInnerTexts();
    expect(labels.length).toBeGreaterThan(0);
    for (const label of labels) {
      const minute = minutesOf(label);
      expect(minute).toBeGreaterThanOrEqual(9 * 60);
      expect(minute).toBeLessThan(18 * 60);
    }
  });

  test('signing in restores both intervals for review without joining automatically', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const uid = `e2e-draft-${attemptKey(test.info())}`;
    await seedUserProfile(uid, { firstName: 'Ada', lastName: 'Draft' });
    await seedCustomerRecord(uid);
    await bookUpToSchedule(page, 1);
    await bookableDays(page).first().click();
    await page.getByTestId('booking-time-pick').click();
    await page.getByTestId('booking-time-join-link').click();
    await setSplitHours(page);
    await page.getByTestId('booking-watch-confirm').click();
    await expect(page).toHaveURL(/\/auth\?/);
    const redirect = new URL(page.url()).searchParams.get('redirect');
    expect(redirect).toBe('/book?step=schedule');
    await signInAs(page, uid, ['client']);
    if (!page.url().includes('/book?step=schedule'))
      await page.goto('/book?step=schedule');
    const start = page.getByTestId('booking-watch-from');
    const end = page.getByTestId('booking-watch-until');
    await expect(start).toHaveCount(2, { timeout: 20_000 });
    await expect(start.first()).toHaveValue('10:00');
    await expect(end.first()).toHaveValue('13:00');
    await expect(start.last()).toHaveValue('15:00');
    await expect(end.last()).toHaveValue('19:00');
    await expect(page.getByTestId('booking-watch-confirm')).toBeEnabled();
    expect(await readWaitlistStatuses(uid)).toEqual([]);
    await page.getByTestId('booking-watch-back').click();
    await expect(page.getByTestId('booking-time').first()).toBeVisible();
  });

  test('a client can join the waitlist, recheck the same day and leave from Visits', async ({
    page,
    browser,
  }) => {
    test.setTimeout(120_000);
    const uid = `e2e-watch-${attemptKey(test.info())}`;
    await seedUserProfile(uid, {
      firstName: 'Ada',
      lastName: 'Waiting',
      phone: '+359881112246',
    });
    await seedCustomerRecord(uid);
    await signInAs(page, uid, ['client']);
    await bookUpToSchedule(page, 1);
    const date = page
      .locator(
        '[data-testid="booking-day"][data-waitlist]:not(:has([data-today]))',
      )
      .first();
    const day = await date.getAttribute('data-day-key');
    expect(day).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    await date.click();
    await expect(page.getByTestId('booking-no-times')).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId('booking-watch-entry')).toHaveCount(1);
    await expect(page.getByTestId('booking-watch-back')).toHaveCount(0);
    await setSplitHours(page);
    await page.getByTestId('booking-watch-confirm').click();
    await expect(page.getByTestId('booking-waitlisted-days')).toContainText(
      /10:00.*13:00.*15:00.*19:00/,
    );
    await expect(page.getByTestId('booking-machine')).toHaveAttribute(
      'data-state',
      'waitlisted',
      { timeout: 20_000 },
    );
    await expect(page.getByTestId('booking-waitlisted-days')).toBeVisible();
    await expect(page.getByTestId('booking-waitlisted-hold')).toContainText(
      manualWaitlist ? /рецепцията|reception/i : /5 минути|5 minutes/i,
    );
    expect(await readWaitlistStatuses(uid)).toEqual([WaitlistStatus.Open]);
    await page.getByTestId('booking-waitlisted-appointments').click();
    const request = page.getByTestId('appointments-waitlist-row');
    await request.click();
    const check = page.getByTestId('appointments-waitlist-check');
    await expect(check).toContainText(/10:00.*13:00.*15:00.*19:00/);
    await expect(check).toHaveAttribute('href', /waitlist=[^&]+&day=/);
    // Both the scrim and the desktop surface fade in. Measure contrast
    // at full opacity, including every secondary line and the footer.
    const dialog = page.getByRole('dialog');
    await expect(dialog).toHaveCSS('opacity', '1');
    await expect(dialog.locator('.ui-sheet__surface')).toHaveCSS(
      'opacity',
      '1',
    );
    await expectNoAxeViolations(page);
    await checkRetiredOffer(page, uid, check, request);
    await check.click();
    await expect(
      page.locator(`[data-testid="booking-day"][data-day-key="${day}"]`),
    ).toHaveAttribute('data-selected', '');
    await expect(page.getByTestId('booking-no-times')).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId('booking-manage-waitlist')).toBeVisible();
    await expect(page.getByTestId('booking-time-watch')).toHaveCount(0);
    await page.getByTestId('booking-manage-waitlist').click();
    await request.click();
    await expect(dialog).toHaveCSS('opacity', '1');
    const leave = page.getByTestId('appointments-waitlist-leave');
    await leave.click();
    const keep = page.getByTestId('appointments-waitlist-keep');
    await expect(keep).toBeFocused();
    await keep.press('Enter');
    await expect(leave).toBeFocused();
    await expect(check).toBeVisible();
    expect(await readWaitlistStatuses(uid)).toEqual([WaitlistStatus.Open]);
    await leave.click();
    await page.getByTestId('appointments-waitlist-confirm').click();
    await expect(page.getByTestId('appointments-waitlist-left')).toBeVisible({
      timeout: 20_000,
    });
    await expect(request).toHaveCount(0);
    expect(await readWaitlistStatuses(uid)).toEqual([WaitlistStatus.Cancelled]);
    await page.reload({ waitUntil: 'commit' });
    await expect(page.getByTestId('appointments-empty')).toBeVisible();
    await expect(request).toHaveCount(0);
    await bookUpToSchedule(page, 1);
    await page
      .locator(`[data-testid="booking-day"][data-day-key="${day}"]`)
      .click();
    await expect(page.getByTestId('booking-watch-entry')).toHaveCount(1);
    await expect(page.getByTestId('booking-watch-back')).toHaveCount(0);
    await setSplitHours(page);
    await page.getByTestId('booking-watch-confirm').click();
    await expect(page.getByTestId('booking-waitlisted-days')).toContainText(
      /10:00.*13:00.*15:00.*19:00/,
    );
    await expect(page.getByTestId('booking-waitlisted-days')).toBeVisible({
      timeout: 20_000,
    });
    expect((await readWaitlistStatuses(uid)).sort()).toEqual([
      WaitlistStatus.Cancelled,
      WaitlistStatus.Open,
    ]);
    await page.getByTestId('booking-waitlisted-appointments').click();
    await expect(request).toHaveCount(1);
    expect(await readAppointmentsOwnedBy(uid)).toEqual([]);

    // Keep the client's session open. The chair must see the rejoined
    // request on a non-selected date, and see it leave in real time.
    const desk = await browser.newContext({
      baseURL: test.info().project.use.baseURL,
      viewport: { width: 390, height: 844 },
    });
    try {
      const staff = await desk.newPage();
      const staffUid = `desk-${uid}`;
      await seedUserProfile(staffUid, { roles: [Role.Receptionist] });
      await signInAs(staff, staffUid, ['receptionist']);
      const anchor = LocalDate.addDays(
        sure(LocalDate.parse(day ?? ''), 'waitlist day'),
        -1,
      );
      const trigger = staff.getByTestId('staff-waitlist-open');
      const group = staff.locator(`[data-waitlist-date="${day}"]`);
      for (const [view, anchorDay] of [
        ['week', day],
        ['three-day', anchor],
      ] as const) {
        await staff.goto(`/staff/schedule?day=${anchorDay}&view=${view}`, {
          waitUntil: 'commit',
        });
        await expect(trigger).toHaveAttribute('data-badge-count', '1', {
          timeout: 20_000,
        });
        await trigger.click();
        await expect(group.getByTestId('staff-waitlist-request')).toHaveText(
          /Ada Waiting/,
        );
        await expect(group.getByTestId('staff-waitlist-request')).toContainText(
          /10:00.*13:00.*15:00.*19:00/,
        );
        await expect(group.getByTestId('staff-waitlist-call')).toHaveAttribute(
          'href',
          'tel:+359881112246',
        );
        if (view === 'week') {
          await staff.keyboard.press('Escape');
          await expect(trigger).toBeFocused();
        }
      }
      await group.getByTestId('staff-waitlist-day').click();
      await expect(staff.locator('main.staff-day')).toHaveAttribute(
        'data-view',
        'day',
      );
      await expect(staff).toHaveURL(new RegExp(`[?&]day=${day}(&|$)`));
      await trigger.click();
      await expect(group).toContainText('Ada Waiting');
      await request.click();
      await leave.click();
      await page.getByTestId('appointments-waitlist-confirm').click();
      await expect(staff.getByTestId('staff-waitlist-empty')).toBeVisible({
        timeout: 20_000,
      });
      await staff.keyboard.press('Escape');
      await expect(trigger).toHaveCount(0);
    } finally {
      await desk.close();
    }
  });

  test('week selection, Undo, watched calendar days, chair notice and exclusive booking after a chair frees up', async ({
    page,
    browser,
  }) => {
    test.setTimeout(150_000);
    const uid = 'e2e-offer-' + attemptKey(test.info());
    const visit = 'gap-' + uid;
    const context = await browser.newContext({
      baseURL: test.info().project.use.baseURL,
      viewport: { width: 390, height: 844 },
    });
    try {
      const staff = await context.newPage();
      await signInAsIvan(staff);
      await lockBarberLink(DEV_CHAIR.barberId, 'dev-staff-ivan');
      await seedUserProfile(uid, {
        firstName: 'Eva',
        lastName: 'Offers',
        phone: '+359881112235',
      });
      await seedCustomerRecord(uid);
      await signInAs(page, uid, ['client']);
      // Beyond the catalogue's 21 days of synthetic busy blocks. Rebuilding
      // one of those days from real appointments also frees the seed's
      // 10:00 block, which would correctly generate a different offer.
      await bookUpToSchedule(page, 1);
      const key = centerWeekdayFrom(23);
      const day = page.locator(
        `[data-testid="booking-day"][data-day-key="${key}"]`,
      );
      await expect(day).toBeEnabled({ timeout: 20_000 });
      await day.click();
      await page.getByTestId('booking-time-pick').click();
      const last = page.getByTestId('booking-time').last();
      await expect(last).toBeVisible({ timeout: 20000 });
      const minutes = minutesOf(await last.innerText());
      const wall =
        String(Math.floor(minutes / 60)).padStart(2, '0') +
        ':' +
        String(minutes % 60).padStart(2, '0');
      const link = page.getByTestId('booking-time-join-link');
      await link.click();
      await page.getByTestId('booking-watch-back').click();
      await expect(link).toBeFocused();
      await link.press('Enter');
      await expect(page.locator('#booking-time-title')).toBeFocused();
      const available = page.getByTestId('booking-watch-available');
      await expect(available).toContainText(/\d\d:\d\d/);
      // Tap the lower edge of the 44 px target, below the text itself.
      await available.hover();
      const bounds = await available.boundingBox();
      if (!bounds) throw new Error('Missing available time');
      await page.mouse.click(
        bounds.x + bounds.width / 2,
        bounds.y + bounds.height / 2 + 21,
      );
      await expect(page.getByTestId('booking-time').first()).toBeFocused();
      await page.getByTestId('booking-time-watch').click();
      await page.getByTestId('booking-watch-add-day').click();
      await page.getByTestId('booking-watch-week').first().click();
      const selected = page.locator(
        '[data-testid="booking-watch-calendar"] button[data-day-key][aria-pressed="true"]',
      );
      await expect(selected.nth(1)).toBeVisible();
      const count = await selected.count();
      expect(count).toBeGreaterThan(1);
      expect(count).toBeLessThanOrEqual(7);
      await page.getByTestId('booking-watch-week').first().press('Enter');
      await expect(selected).toHaveCount(0);
      await expect(page.getByTestId('booking-watch-apply')).toBeDisabled();
      await page.getByTestId('booking-watch-week').first().press('Space');
      await expect(selected).toHaveCount(count);
      for (const id of ['ui-month-prev', 'ui-month-next']) {
        const arrow = page
          .getByTestId('booking-watch-calendar')
          .getByTestId(id);
        await expect
          .poll(() =>
            arrow.evaluate((button) => {
              const box = button.getBoundingClientRect();
              return button.contains(
                document.elementFromPoint(
                  box.x + box.width / 2,
                  box.y + box.height / 2,
                ),
              );
            }),
          )
          .toBe(true);
      }
      await expectNoAxeViolations(page);
      await selected.first().click();
      await expect(selected).toHaveCount(count - 1);
      expect(await readWaitlistStatuses(uid)).toEqual([]);
      await page.getByTestId('booking-watch-apply').click();
      await page.getByTestId('booking-watch-back').click();
      await expect(page.getByTestId('booking-time-watch')).toBeFocused();
      await page.getByTestId('booking-time-watch').click();
      await page.getByTestId('booking-watch-add-day').click();
      await expect(selected).toHaveCount(count - 1);
      await page.getByTestId('booking-watch-week').first().click();
      await page.getByTestId('booking-watch-apply').click();
      await page.getByTestId('booking-watch-confirm').click();
      await page
        .getByTestId('booking-waitlisted-undo')
        .click({ timeout: 20000 });
      await expect(page.getByTestId('booking-machine')).toHaveAttribute(
        'data-state',
        'schedule',
        { timeout: 20000 },
      );
      expect(await readWaitlistStatuses(uid)).toEqual([
        WaitlistStatus.Cancelled,
      ]);
      await page
        .locator(`[data-testid="booking-day"][data-day-key="${key}"]`)
        .click();
      await page.getByTestId('booking-time-pick').click();
      await page.getByTestId('booking-time-watch').click();
      await page.getByTestId('booking-watch-add-day').click();
      await page
        .locator(
          '[data-testid="booking-watch-calendar"] button[data-day-key][aria-pressed="false"]:enabled',
        )
        .last()
        .click();
      await expect(selected).toHaveCount(2);
      await page.getByTestId('booking-watch-apply').click();
      await page.getByTestId('booking-watch-confirm').click();
      await page
        .getByTestId('booking-waitlisted-appointments')
        .click({ timeout: 20000 });
      await page.getByTestId('appointments-view-calendar').click();
      const watched = page.locator(
        '[data-testid="appointments-calendar-day"][data-waitlist]',
      );
      await expect(watched).toHaveCount(2);
      await page.route('https://tiles.openfreemap.org/styles/*', (route) =>
        route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
      );
      await page
        .locator(
          `[data-testid="appointments-calendar-day"][data-day-key="${key}"]`,
        )
        .click();
      await expect(page.getByTestId('appointments-waitlist-check')).toHaveCount(
        2,
      );
      await expect(page.getByTestId('waitlist-available').first()).toHaveText(
        /\d\d:\d\d/,
      );
      await expect(page.getByTestId('appointments-waitlist-map')).toHaveCount(
        0,
      );
      const pane = page.getByTestId('appointments-waitlist-map-pane');
      await expect(pane.locator('.ui-map__pin')).toBeVisible({
        timeout: 20000,
      });
      await expect(
        page
          .getByTestId('appointments-waitlist-check')
          .first()
          .locator('ui-date-tile'),
      ).toBeVisible();
      await expect(
        page.getByTestId('appointments-waitlist-directions'),
      ).toHaveAttribute('href', /^https:/);
      await staff.goto('/account/notifications', { waitUntil: 'commit' });
      await staff
        .locator(
          '[data-testid="notifications-row"][data-topic="WAITLIST_JOINED"]',
        )
        .first()
        .click({ timeout: 20000 });
      await expect(staff).toHaveURL(/staff\/schedule/);
      await expect(staff.getByTestId('staff-waitlist-open')).toBeVisible({
        timeout: 20000,
      });
      await seedUserProfile('occupied-' + uid);
      await seedUpcomingAppointment(
        visit,
        'occupied-' + uid,
        `${key}T${wall}:00`,
      );
      await expect
        .poll(
          async () => {
            const busy = await readBarberBusyDay(
              BarberId.of(DEV_CHAIR.barberId),
              key,
            );
            return (
              busy?.['blocks'] as
                { startMinutes: number; endMinutes: number }[] | undefined
            )?.some((b) => b.startMinutes <= minutes && b.endMinutes > minutes);
          },
          { timeout: 20000 },
        )
        .toBe(true);
      await removeAppointment(visit);
      const offer = page.getByTestId('appointments-offer');
      await expect(offer).toContainText(wall, { timeout: 30000 });
      await expect(offer.getByRole('timer')).toContainText(/\d∶\d\d/);
      await expectNoAxeViolations(page);
      await page.getByTestId('appointments-offer-book').click();
      await expect(page.getByTestId('booking-review-offer')).toBeVisible();
      await page.getByTestId('booking-review-confirm').click();
      await expect(page.getByTestId('booking-machine')).toHaveAttribute(
        'data-state',
        'confirmed',
        { timeout: 30000 },
      );
      expect((await readAppointmentsOwnedBy(uid))[0]).toMatchObject({
        localDate: key,
        startMinutes: minutes,
      });
      expect((await readWaitlistStatuses(uid)).sort()).toEqual([
        WaitlistStatus.Booked,
        WaitlistStatus.Cancelled,
      ]);
    } finally {
      await removeAppointment(visit);
      await context.close();
    }
  });

  test('a signed-in client books a time: a flat appointment, its busy block, and /account/appointments', async ({
    page,
  }) => {
    test.setTimeout(150_000);
    const run = attemptKey(test.info());
    const uid = `e2e-book-${run}`;
    await seedUserProfile(uid, {
      firstName: 'Петър',
      lastName: 'Иванов',
      phone: '+359881112233',
    });
    // The record a first booking would open, at the id the transaction
    // derives — so the confirm screen has a contact without the sheet.
    await seedCustomerRecord(uid);
    await signInAs(page, uid, ['client']);

    const workers = Math.max(1, test.info().config.workers);
    // Leave at least one full day before the visit so a move is allowed.
    await bookUpToSchedule(page, workers * 2);
    // Every run that books at the same moment takes its OWN day of Ivan's.
    const days = bookableDays(page);
    const day = days.nth(
      workers + bookingLane(test.info(), (await days.count()) - workers),
    );
    const dayKey = await day.getAttribute('data-day-key');
    expect(dayKey).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    await day.click();
    await page.getByTestId('booking-time-pick').click();
    const time = page.getByTestId('booking-time').first();
    await expect(time).toBeVisible({ timeout: 20_000 });
    const label = (await time.innerText()).trim();
    const startMs = Number(await time.getAttribute('data-start'));
    const startMinutes = minutesOf(label);
    await time.click();
    await page.getByTestId('booking-time-continue').click();
    await page.getByTestId('booking-schedule-continue').click();

    const machine = page.getByTestId('booking-machine');
    await expect(machine).toHaveAttribute('data-state', 'review');
    const note = page.getByTestId('booking-note-input');
    await page.getByTestId('booking-review-edit-note').click();
    await note.fill('Leave the top long');
    await page.getByTestId('booking-note-save').click();
    await expect(page.getByTestId('booking-review-note-row')).toContainText(
      'Leave the top long',
    );
    // On a narrow phone, enlarging the type must keep confirmation reachable.
    const viewport = page.viewportSize();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    const overflow = await page.evaluate(() => {
      const root = document.scrollingElement ?? document.documentElement;
      return root.scrollWidth - root.clientWidth;
    });
    await page.evaluate(() => {
      document.documentElement.style.removeProperty('font-size');
    });
    if (viewport) await page.setViewportSize(viewport);
    expect(overflow).toBeLessThanOrEqual(1);
    await page.getByTestId('booking-review-confirm').click();
    await expect(machine).toHaveAttribute('data-state', 'confirmed', {
      timeout: 30_000,
    });

    // What the server FILED: one appointment, the flat archetype — every
    // 1-to-1 field at the root, none of the pre-flip nests.
    const booked = await readAppointmentsOwnedBy(uid);
    expect(booked).toHaveLength(1);
    const appointment = booked[0] ?? { id: '' };
    expect(appointment).toMatchObject({
      bookingStatus: 'CONFIRMED',
      contactNote: 'Leave the top long',
      localDate: dayKey,
      startMinutes,
      endMinutes: startMinutes + DEV_CHAIR.durationMinutes,
      utcEpochMs: startMs,
      locationId: DEV_CHAIR.locationId,
      barberIds: [DEV_CHAIR.barberId],
      ownerUserId: uid,
      ownerCustomerId: expect.any(String),
    });
    // The sold terms ride on the ONE seat (1-to-N), flat inside it.
    expect(appointment['seats']).toEqual([
      expect.objectContaining({
        serviceId: DEV_CHAIR.serviceId,
        barberId: DEV_CHAIR.barberId,
        startMinutes,
        durationMinutes: DEV_CHAIR.durationMinutes,
        priceCents: DEV_CHAIR.priceCents,
        currency: DEV_CHAIR.currency,
        seatSubject: 'ACCOUNT',
        subjectUserId: uid,
      }),
    ]);
    expect(typeof appointment['confirmedAtUtcMs']).toBe('number');
    for (const retired of ['timeSlot', 'startIso', 'status', 'kind', 'zone']) {
      expect(appointment, `no root «${retired}»`).not.toHaveProperty(retired);
    }
    // The shop's wall clock and the absolute instant agree (Law 7.3).
    expect(shopDayOf(sure(UtcEpochMs.of(startMs), 'the start'))).toBe(dayKey);

    // The busy trigger projected the chair's day, and it holds the visit.
    const chair = BarberId.of(DEV_CHAIR.barberId);
    const bookedDay = sure(LocalDate.parse(String(dayKey)), 'the booked day');
    await expect
      .poll(
        async () => {
          const busy = await readBarberBusyDay(chair, bookedDay);
          const blocks = (busy?.['blocks'] ?? []) as readonly {
            startMinutes: number;
            endMinutes: number;
            blockKind: string;
          }[];
          return blocks.some(
            (block) =>
              block.blockKind === 'BUSY' &&
              block.startMinutes <= startMinutes &&
              block.endMinutes >= startMinutes + DEV_CHAIR.durationMinutes,
          );
        },
        { timeout: 30_000 },
      )
      .toBe(true);
    const busy = await readBarberBusyDay(chair, bookedDay);
    expect(busy).toMatchObject({
      barberId: DEV_CHAIR.barberId,
      localDate: dayKey,
    });

    // The client's own list shows it on the right day, at the right time.
    await page.goto('/account/appointments', { waitUntil: 'commit' });
    await expect(page.getByTestId('appointments-page')).toHaveAttribute(
      'data-state',
      'ready',
      { timeout: 20_000 },
    );
    const row = page.locator(
      `[data-testid="appointment-row"][data-appointment-id="${appointment.id}"]`,
    );
    await expect(row).toHaveAttribute('data-status', 'CONFIRMED');
    await expect(row).toContainText(label);
    await page.getByTestId('appointments-view-calendar').click();
    const cell = page.locator(
      `[data-testid="appointments-calendar-day"][data-day-key="${dayKey}"]`,
    );
    await cell.scrollIntoViewIfNeeded();
    await expect(cell).toBeVisible();

    // Follow the same move link as Visits, through review, the callable and
    // back to the original document. The chair's day stays in this worker's lane.
    await page.goto(`/book?reschedule=${appointment.id}`, {
      waitUntil: 'commit',
    });
    await expect(machine).toHaveAttribute('data-state', 'schedule', {
      timeout: 20_000,
    });
    await page
      .locator(`[data-testid="booking-day"][data-day-key="${dayKey}"]`)
      .click();
    await page.getByTestId('booking-time-pick').click();
    const next = page
      .locator(`[data-testid="booking-time"]:not([data-start="${startMs}"])`)
      .first();
    await expect(next).toBeVisible({ timeout: 20_000 });
    const movedStart = Number(await next.getAttribute('data-start'));
    await next.click();
    await page.getByTestId('booking-time-continue').click();
    await page.getByTestId('booking-schedule-continue').click();
    await page.getByTestId('booking-review-edit-note').click();
    await expect(note).toHaveValue('Leave the top long');
    await note.fill('Trim the top');
    await page.getByTestId('booking-note-save').click();
    await page.getByTestId('booking-review-confirm').click();
    await expect(machine).toHaveAttribute('data-state', 'confirmed', {
      timeout: 30_000,
    });
    expect(await readAppointmentsOwnedBy(uid)).toMatchObject([
      {
        id: appointment.id,
        localDate: dayKey,
        utcEpochMs: movedStart,
        contactNote: 'Trim the top',
      },
    ]);
  });

  async function partyAtSchedule(page: Page, barber: 'any' | 'stefan') {
    const run = attemptKey(test.info());
    const uid = `e2e-party-${barber}-${run}`;
    await seedUserProfile(uid, {
      firstName: 'Петър',
      lastName: 'Иванов',
      phone: '+359881112244',
    });
    await seedCustomerRecord(uid);
    await signInAs(page, uid, ['client']);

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

    const addTwoServices = async (): Promise<void> => {
      for (const serviceId of ['svc-beard', 'svc-finish']) {
        await page.getByTestId(`service-card-${serviceId}`).click();
        await page.getByTestId('booking-barber-menu').click();
        await page.getByTestId(`booking-barber-${barber}`).click();
        await page.getByTestId('booking-add-to-bag').click();
      }
    };
    await addTwoServices();
    await page.getByTestId('booking-add-guest').click();
    await addTwoServices();
    await expect(page.getByTestId('booking-bag-count')).toHaveText('4');
    await page.getByTestId('booking-services-continue').click();
    await expect(machine).toHaveAttribute('data-state', 'schedule');
    return { uid, machine };
  }

  test('a missing specialist offers the waitlist and preserves all four seats', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const { uid, machine } = await partyAtSchedule(page, 'stefan');
    // Centre is open, but Stefan never works on Wednesday. No fixture
    // writes to shared rosters, even if a different worker books that day.
    let key = LocalDate.addDays(shopToday(), 8);
    while (LocalDate.weekday(key) !== Weekday.Wed)
      key = LocalDate.addDays(key, 1);
    const day = page.locator(
      `[data-testid="booking-day"][data-day-key="${key}"]`,
    );
    await expect(day).toHaveAttribute('data-waitlist', '', { timeout: 60_000 });
    await day.click();
    await expect(page.getByTestId('booking-no-times')).toBeVisible();
    await expect(page.getByTestId('booking-watch-entry')).toHaveCount(1);
    await expect(page.getByTestId('booking-time')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await page.getByTestId('booking-back').click();
    await expect(machine).toHaveAttribute('data-state', 'services');
    await expect(page.getByTestId('booking-bag-count')).toHaveText('4');
    expect(await readAppointmentsOwnedBy(uid)).toEqual([]);
    expect(await readWaitlistStatuses(uid)).toEqual([]);
  });

  test('two people with two services each book one four-seat afternoon visit', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const { uid, machine } = await partyAtSchedule(page, 'any');
    // Beyond the first 21 seeded busy days, between the offer and drag
    // scenarios. Both trim specialists have afternoon shifts at Centre.
    let dayKey = centerWeekdayFrom(28);
    if (LocalDate.weekday(dayKey) === Weekday.Wed)
      dayKey = LocalDate.addDays(dayKey, 1);
    const day = page.locator(
      `[data-testid="booking-day"][data-day-key="${dayKey}"]`,
    );
    await expect(day).toBeEnabled({ timeout: 60_000 });
    await expect(day).not.toHaveAttribute('data-waitlist', '');
    await day.click();
    await page.getByTestId('booking-time-pick').click();
    const times = page.getByTestId('booking-time');
    await expect(times.first()).toBeVisible({ timeout: 20_000 });

    const afternoon = (await times.allInnerTexts()).findIndex(
      (label) => minutesOf(label) >= 14 * 60,
    );
    expect(afternoon, 'an afternoon time on offer').toBeGreaterThanOrEqual(0);
    const time = times.nth(afternoon);
    const startMinutes = minutesOf(await time.innerText());
    await time.click();
    await page.getByTestId('booking-time-continue').click();
    await page.getByTestId('booking-schedule-continue').click();

    await expect(machine).toHaveAttribute('data-state', 'review');
    await page.getByTestId('booking-review-confirm').click();
    await expect(machine).toHaveAttribute('data-state', 'confirmed', {
      timeout: 30_000,
    });

    // The server's own placement rules accepted what the search offered.
    const booked = await readAppointmentsOwnedBy(uid);
    expect(booked).toHaveLength(1);
    const appointment = booked[0] ?? { id: '' };
    expect(appointment).toMatchObject({
      bookingStatus: 'CONFIRMED',
      localDate: dayKey,
      startMinutes,
    });
    expect(appointment['seats']).toHaveLength(4);

    // See the same group from the shop. The clock drops away in a narrow
    // column. The chair's share must still agree with its accessible name.
    await signInAsIvan(page);
    await page.goto(`/staff/schedule?day=${dayKey}&view=three-day`, {
      waitUntil: 'commit',
    });
    const group = `[data-column="${dayKey}"] [data-event-id^="${appointment.id}#"]`;
    const cards = page.locator(group);
    await expect(cards.first()).toBeVisible({ timeout: 25_000 });
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 800 });
      await page.keyboard.press('Tab');
      // The allocator can give the first chair only the short finish.
      // All chairs speak the share. Only blocks with two lines display it.
      for (const card of await cards.all()) {
        await card.focus();
        await expect(card).toBeInViewport();
        await expect
          .poll(() =>
            card.evaluate((el) => {
              const { x, y, width, height } = el.getBoundingClientRect();
              return el.contains(
                document.elementFromPoint(x + width / 2, y + height / 2),
              );
            }),
          )
          .toBe(true);
        const share = card.getByTestId('staff-grid-party');
        await expect(share).toHaveText(/^[1-4]\/4$/);
        const ratio = (await share.textContent())?.trim();
        await expect(card).toHaveAccessibleName(new RegExp(`^${ratio}, .+`));
        if ((await card.getAttribute('data-short')) === null)
          await expect(share).toBeVisible();
        else await expect(share).toBeHidden();
      }
      await expectNoAxeViolations(page, { include: group });
    }
  });

  test('staff open, drag and undo an appointment in the second date column', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const run = attemptKey(test.info());
    await page.setViewportSize({ width: 390, height: 844 });
    const uid = `e2e-drag-${run}`;
    const id = `appt-${uid}`;
    const adjacent = `${id}-earlier`;
    const day = centerWeekdayFrom(35);
    const anchor = LocalDate.addDays(day, -1);
    await seedUserProfile(uid);
    await seedUpcomingAppointment(id, uid, `${day}T11:00:00`);
    try {
      // End at 10:45 so Ivan has his ten-minute turnaround before 11:00.
      // Moving the second visit to 10:30 really does overlap this one.
      await seedUpcomingAppointment(adjacent, uid, `${day}T10:15:00`);
      await signInAsIvan(page);
      await page.goto(
        `/staff/schedule?day=${anchor}&view=three-day&barber=${DEV_CHAIR.barberId}`,
        { waitUntil: 'commit' },
      );
      const card = page.locator(
        `[data-column="${day}"] [data-event-id="${id}#${DEV_CHAIR.barberId}"]`,
      );
      await card.click({ timeout: 25_000 });
      const editor = page.getByTestId('staff-visit-sheet');
      // The dialog moves keyboard focus on its first animation frame.
      await expect(editor.locator(':focus')).toHaveCount(1);
      await expect(editor.getByTestId('staff-visit-frame')).toBeVisible();
      await expect(editor.getByTestId('staff-visit-money')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(editor).toBeHidden();
      const drag = async (direction: 1 | -1) => {
        // Move only the hour grid. Centering every scrollable ancestor
        // also pans the page under its pinned date strip. Its snap back
        // after Undo can move the card away from the mouse mid-gesture.
        await card.evaluate((el) => {
          const grid = el.closest<HTMLElement>('.staff-grid__frame');
          if (!grid) throw new Error('Missing schedule grid');
          const frame = grid.getBoundingClientRect();
          const item = el.getBoundingClientRect();
          grid.scrollTop +=
            item.top + item.height / 2 - frame.top - frame.height / 2;
        });
        await card.hover();
        const box = await card.boundingBox();
        if (!box) throw new Error('Missing scheduled appointment');
        const x = box.x + box.width / 2;
        const y = box.y + box.height / 2;
        await page.mouse.move(x, y);
        expect(
          await card.evaluate(
            (el, point) =>
              el.contains(document.elementFromPoint(point.x, point.y)),
            { x, y },
          ),
        ).toBe(true);
        await page.mouse.down();
        await page.mouse.move(x, y + direction * box.height, { steps: 10 });
        await page.mouse.up();
      };
      await drag(1);
      const stored = async () =>
        (await readAppointmentsOwnedBy(uid)).find((visit) => visit.id === id);
      await expect
        .poll(stored, { timeout: 15_000 })
        .toMatchObject({ id, localDate: day, startMinutes: 690 });
      await expect(page.locator('.staff-bar')).toHaveAttribute('inert', '');
      await expect(page.getByTestId('tab-bar')).toBeVisible();
      await page
        .getByTestId('staff-toast')
        .locator('.ui-toast__action')
        .click();
      await expect
        .poll(stored, { timeout: 15_000 })
        .toMatchObject({ id, localDate: day, startMinutes: 660 });
      await expect(page.locator('.staff-bar')).not.toHaveAttribute('inert', '');
      await expect(
        page.getByTestId('staff-grid-column').first(),
      ).toHaveAttribute('data-column', anchor);

      // An earlier Undo used to reset the next drop in the editor. The
      // collision must still be visible and the stored time unchanged.
      // The write can finish before the schedule listener repaints. Start
      // the drag from the restored 11:00 card, not the old 11:30 position.
      await expect(card).toHaveAccessibleName(/11:00–11:30/);
      await drag(-1);
      await expect(
        editor.getByTestId('staff-visit-frame-note'),
      ).toHaveAttribute('data-verdict', 'conflict');
      await expect(editor.getByTestId('staff-visit-money')).toBeVisible();
      await page.keyboard.press('Escape');
      const discard = page.getByRole('button', {
        name: /^(Отхвърли|Discard)$/,
      });
      await expect(discard).toBeVisible();
      await discard.click();
      await expect(editor).toBeHidden();
      expect(await stored()).toMatchObject({
        id,
        localDate: day,
        startMinutes: 660,
      });

      // Edit a staff-only field on that same card and read it back from
      // a fresh page. Clearing it must leave the client's note alone.
      const originalNote = (await stored())?.['contactNote'];
      await card.click();
      await editor.getByTestId('staff-visit-add-note').click();
      const teamNote = editor.getByTestId('staff-visit-note-field');
      await teamNote.fill('Scissors only');
      await expect(editor.getByTestId('staff-visit-save')).toBeVisible();
      await expect(teamNote).toBeFocused();
      await editor.getByTestId('staff-visit-save').click();
      await expect(editor).toBeHidden({ timeout: 15_000 });
      const storedNote = () => readStoredBody(Collections.AppointmentNotes, id);
      await expect.poll(storedNote).toMatchObject({ text: 'Scissors only' });
      await page.reload({ waitUntil: 'commit' });
      await card.click({ timeout: 25_000 });
      // The note is a separate, staff-only subscription opened with the sheet.
      await expect(teamNote).toHaveValue('Scissors only', { timeout: 15_000 });
      await teamNote.fill('');
      await expect(editor.getByTestId('staff-visit-save')).toBeVisible();
      await expect(teamNote).toBeFocused();
      await editor.getByTestId('staff-visit-save').click();
      await expect(editor).toBeHidden({ timeout: 15_000 });
      await expect.poll(storedNote).toBeNull();
      expect((await stored())?.['contactNote']).toBe(originalNote);
    } finally {
      await removeAppointment(adjacent);
      await removeAppointment(id);
    }
  });

  test('staff block a time: it shows on the day and is stored as the flat public effect', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const info = test.info();
    // A Monday–Thursday (Ivan's Center days, 09–13 and 14–18) some six
    // weeks out — past the days the booking cases take — one week further
    // per copy and attempt, so each one blocks a day of its own.
    const turn = info.repeatEachIndex * (info.project.retries + 1) + info.retry;
    const blockDay = centerWeekdayFrom(42 + 7 * turn);

    await signInAsIvan(page);
    await page.goto(
      `/staff/schedule?day=${blockDay}&view=day&barber=${DEV_CHAIR.barberId}`,
      { waitUntil: 'commit' },
    );
    const column = page.locator(
      `[data-testid="staff-grid-column"][data-column="${DEV_CHAIR.barberId}"]`,
    );
    await expect(column).toBeVisible({ timeout: 30_000 });
    // Blocked time only: the roster's 13:00 lunch draws as a block too
    // (`break:…`, since breaks live on the roster), and it is not this case's.
    const blocks = column.locator(
      '[data-testid="staff-grid-block"]:not([data-event-id^="break:"])',
    );
    await expect(blocks).toHaveCount(0);

    await page.getByTestId('staff-add-trigger').click();
    await page.getByTestId('staff-add-block').click();
    const sheet = page.getByTestId('staff-block-sheet');
    await expect(sheet).toBeVisible();
    await expect(
      sheet.getByTestId(`staff-block-barber-${DEV_CHAIR.barberId}`),
    ).toBeVisible();
    // The sheet opens on its default range, 12:00–13:00, on the shown day.
    await page.getByTestId('staff-block-save').click();
    await expect(sheet).toHaveCount(0, { timeout: 20_000 });
    await expect(page.getByTestId('staff-block-error')).toHaveCount(0);

    await expect(blocks).toHaveCount(1, {
      timeout: 20_000,
    });

    // Stored as the sanitized public EFFECT, every field at the root: no
    // reason, no nested effect, no zone.
    await expect
      .poll(() =>
        readScheduleException(BarberId.of(DEV_CHAIR.barberId), blockDay),
      )
      .toEqual({
        barberId: DEV_CHAIR.barberId,
        localDate: blockDay,
        locationId: DEV_CHAIR.locationId,
        utcEpochMs: expect.any(Number),
        exceptionEffect: 'BLOCKED',
        exceptionRanges: [{ startMinutes: 12 * 60, endMinutes: 13 * 60 }],
        // The day keeps its roster's breaks (DayBreaks).
        dayBreakRanges: null,
      });

    // Reopen the saved block in the second date column. The date at the
    // left edge must never receive this edit.
    const anchor = LocalDate.addDays(blockDay, -1);
    await page.goto(
      `/staff/schedule?day=${anchor}&view=three-day&barber=${DEV_CHAIR.barberId}`,
      { waitUntil: 'commit' },
    );
    const target = page.locator(
      `[data-testid="staff-grid-column"][data-column="${blockDay}"]`,
    );
    await target
      .locator('[data-testid="staff-grid-block"][data-event-id^="block:"]')
      .click({ timeout: 20_000 });
    await sheet.getByTestId('staff-block-all-day').click();
    await sheet.getByTestId('staff-block-save').click();
    await expect(sheet).toHaveCount(0, { timeout: 20_000 });
    const allDay = page.getByTestId('staff-grid-allday-cell').nth(1);
    const chip = allDay.getByTestId('staff-grid-allday-chip').first();
    await expect(chip).toBeVisible();
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 844 });
      for (const button of [
        chip,
        allDay.getByTestId('staff-grid-allday-add'),
      ]) {
        await expect(button).toBeVisible();
        const box = await button.boundingBox();
        expect(box?.width).toBeGreaterThanOrEqual(44);
        expect(box?.height).toBeGreaterThanOrEqual(44);
      }
    }
    await chip.press('Enter');
    await expect(sheet.getByTestId('staff-block-lift')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    await page.goto(
      `/staff/schedule?day=${blockDay}&view=agenda&barber=${DEV_CHAIR.barberId}`,
      { waitUntil: 'commit' },
    );
    await page
      .getByTestId('staff-off-today')
      .filter({ hasText: 'Иван' })
      .click({ timeout: 20_000 });
    const lift = sheet.getByTestId('staff-block-lift');
    await lift.click();
    await expect(lift).toHaveAttribute('data-armed', '');
    await lift.click();
    await expect(sheet).toHaveCount(0, { timeout: 20_000 });
    await expect(
      page.getByTestId('staff-off-today').filter({ hasText: 'Иван' }),
    ).toHaveCount(0);
  });

  test('«Профил» counts the unread notifications of the inbox', async ({
    page,
  }) => {
    const uid = `e2e-inbox-${attemptKey(test.info())}`;
    await seedUserProfile(uid);
    await seedInbox(uid, { unread: 2, read: 1 });
    await signInAs(page, uid, ['client']);

    await page.goto('/account', { waitUntil: 'commit' });
    await expect(page.getByTestId('account-page')).toHaveAttribute(
      'data-state',
      'ready',
      { timeout: 20_000 },
    );
    await page.getByTestId('tab-profile').click();
    await expect(page.getByTestId('profile-menu-notifications')).toBeVisible();
    await expect(
      page.getByTestId('profile-menu-notifications-count'),
    ).toHaveText('2');
  });

  test('the inbox page reads every notification: the badge on «Профил» clears, and a waitlist match deep-links to /book', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const key = attemptKey(test.info());
    const uid = `e2e-inbox-page-${key}`;
    const requestId = `wl-${key}`;
    const freedDay = LocalDate.addDays(shopToday(), 3);
    await seedUserProfile(uid);
    await seedInbox(uid, { unread: 1, read: 1 });
    await seedWaitlistMatch(uid, requestId, freedDay, 10 * 60);
    await signInAs(page, uid, ['client']);

    const accountReady = async () =>
      expect(page.getByTestId('account-page')).toHaveAttribute(
        'data-state',
        'ready',
        { timeout: 20_000 },
      );
    await page.goto('/account', { waitUntil: 'commit' });
    await accountReady();

    // The row on «Профил» counts the two unread and leads to the inbox.
    await page.getByTestId('tab-profile').click();
    await expect(
      page.getByTestId('profile-menu-notifications-count'),
    ).toHaveText('2');
    await page.getByTestId('profile-menu-notifications').click();
    await expect(page).toHaveURL(/\/account\/notifications$/);
    const inbox = page.getByTestId('notifications-page');
    await expect(inbox).toHaveAttribute('data-state', 'ready', {
      timeout: 20_000,
    });
    const rows = page.getByTestId('notifications-row');
    await expect(rows).toHaveCount(3);
    // What was unread on entry keeps its dot for the visit.
    await expect(
      page.locator('[data-testid="notifications-row"][data-unread]'),
    ).toHaveCount(2);

    // Entering was the receipt: back on «Профил», the badge is gone.
    await page.getByTestId('notifications-back').click();
    await expect(page).toHaveURL(/\/account\/profile$/);
    await expect(page.getByTestId('profile-menu-notifications')).toBeVisible();
    await expect(
      page.getByTestId('profile-menu-notifications-count'),
    ).toHaveCount(0, { timeout: 10_000 });

    // A second visit finds nothing unread, and the match leads to /book on
    // the freed day.
    await page.getByTestId('profile-menu-notifications').click();
    await expect(inbox).toHaveAttribute('data-state', 'ready', {
      timeout: 20_000,
    });
    await expect(
      page.locator('[data-testid="notifications-row"][data-unread]'),
    ).toHaveCount(0);
    await page
      .locator('[data-testid="notifications-row"][data-topic="WAITLIST_MATCH"]')
      .click();
    await expect(page).toHaveURL(
      (url) =>
        url.pathname === '/book' &&
        url.searchParams.get('waitlist') === requestId &&
        url.searchParams.get('day') === freedDay,
    );
    await expect(page.getByTestId('booking-machine')).toBeVisible({
      timeout: 20_000,
    });
  });
});

async function setSplitHours(page: Page) {
  const pane = page.getByTestId('booking-time-sheet');
  const entry = pane.getByTestId('booking-watch-entry').first();
  const menu = entry.getByTestId('booking-watch-preset');
  await expect(menu).toBeVisible();

  for (const preset of ['morning', 'afternoon', 'evening', 'any', 'custom']) {
    await menu.click();
    await pane.getByTestId('booking-watch-' + preset).click();
    await expect(menu).toBeFocused();
  }
  const start = entry.getByTestId('booking-watch-from');
  const end = entry.getByTestId('booking-watch-until');
  const join = pane.getByTestId('booking-watch-confirm');
  await expect(join).toBeDisabled();
  await start.first().fill('10:00');
  await end.first().fill('09:00');
  await expect(join).toBeDisabled();
  await end.first().fill('13:00');
  await entry.getByTestId('booking-watch-add-range').click();
  await expect(start).toHaveCount(2);
  await expect(start.last()).toBeFocused();
  await start.nth(1).fill('12:00');
  await end.nth(1).fill('19:00');
  await expect(join).toBeDisabled();
  await start.nth(1).fill('15:00');
  await expect(join).toBeEnabled();
  await entry.getByTestId('booking-watch-remove-range').last().click();
  await expect(start).toHaveCount(1);
  await entry.getByTestId('booking-watch-add-range').click();
  await expect(start).toHaveCount(2);
  await start.nth(1).fill('15:00');
  await end.nth(1).fill('19:00');
  await expect(join).toBeEnabled();

  await expectNoAxeViolations(page);
}
