import { expect, test, type Locator, type Page } from '@playwright/test';
import { LocalDate } from '@creativo/domains/foundation/primitives';

async function phone(page: Page, step: number) {
  const panel = page.locator(`[data-step="${step}"] sc-phone-frame`);
  await panel.scrollIntoViewIfNeeded();
  return panel.frameLocator('iframe');
}

async function checkLinkTarget(link: Locator) {
  await link.scrollIntoViewIfNeeded();
  await expect
    .poll(() =>
      link.evaluate((button) => {
        const box = button.getBoundingClientRect();
        return Array.from({ length: 8 }).every((_, index) => {
          const angle = (index * Math.PI) / 4;
          const hit = document.elementFromPoint(
            box.x + box.width / 2 + 21 * Math.cos(angle),
            box.y + box.height / 2 + 21 * Math.sin(angle),
          );
          return button.contains(hit);
        });
      }),
    )
    .toBe(true);
}

async function checkEnlargedHeading(title: Locator) {
  const problems = await title.evaluate(async (heading) => {
    const root = document.documentElement;
    root.style.fontSize = '200%';
    await document.fonts.ready;
    const errors: string[] = [];
    try {
      const body = heading
        .closest('.ui-sheet-headline__body')
        ?.getBoundingClientRect();
      const text = heading.firstChild;
      if (!body || !text?.textContent)
        throw new Error('Missing sheet headline');
      const range = document.createRange();
      for (const word of text.textContent.matchAll(/\S+/gu)) {
        range.setStart(text, word.index);
        range.setEnd(text, word.index + word[0].length);
        const lines = Array.from(range.getClientRects());
        if (lines.length > 1) errors.push('Split word ' + word[0]);
        if (
          lines.some(
            (line) =>
              line.top < body.top - 1 ||
              line.left < body.left - 1 ||
              line.bottom > body.bottom + 1 ||
              line.right > body.right + 1,
          )
        )
          errors.push('Clipped word ' + word[0]);
      }
      return errors;
    } finally {
      root.style.removeProperty('font-size');
    }
  });
  expect(problems).toEqual([]);
}

test('book from the shop list, open the chair by keyboard and cancel in the independent Visits phone', async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.goto('/journeys/book-and-cancel?lang=en&theme=light');
  const book = await phone(page, 1);
  const centre = book.locator(
    '[data-testid="booking-location-row"][data-location="loc-center"]',
  );
  await centre.press('Enter');
  await expect(centre).toHaveAttribute('aria-pressed', 'true');
  await book.getByTestId('booking-location-continue').click();
  await book.getByTestId('service-card-svc-fade').click();
  await book.getByTestId('booking-barber-menu').click();
  await book.getByTestId('booking-barber-b-ivan').click();
  await book.getByTestId('booking-add-to-bag').click();
  await book.getByTestId('booking-services-continue').click();
  await book.getByTestId('booking-add-ons-continue').click();
  await expect(book.getByTestId('booking-machine')).toHaveAttribute(
    'data-state',
    'schedule',
  );
  await book
    .locator(
      '[data-testid="booking-day"]:not([data-waitlist]):not([disabled]):not(:has([data-today]))',
    )
    .first()
    .click();
  await book.getByTestId('booking-time-pick').click();
  await book.getByTestId('booking-time').first().click();
  await book.getByTestId('booking-time-continue').click();
  await book.getByTestId('booking-schedule-continue').click();
  await book.getByTestId('booking-review-confirm').click();
  await expect(book.getByTestId('booking-confirmed')).toBeVisible();

  const staff = await phone(page, 3);
  await expect(staff.locator('main.staff-day')).toHaveAttribute(
    'data-view',
    'day',
  );
  const card = staff.locator('[data-event-id^="journey-petar-books-a-fade#"]');
  await expect(card).toBeVisible();
  await expect(card).toHaveAccessibleName(/Petar/);
  await card.press('Enter');
  const sheet = staff.getByTestId('staff-visit-sheet');
  await expect(sheet.getByTestId('staff-visit-frame')).toBeVisible();
  await expect(sheet.getByTestId('staff-visit-money')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await expect(card).toBeFocused();

  const visits = await phone(page, 2);
  await visits.getByRole('button', { name: /Skin fade.*15:00/ }).click();
  await visits
    .locator(
      '[data-testid="appointment-cancel-trigger"][data-appointment-id="journey-petar-books-a-fade"]',
    )
    .click();
  await visits.getByTestId('appointment-cancel-confirm').click();
  await expect(visits.getByTestId('appointment-cancel-sheet')).toHaveCount(0);
  await expect(card).toBeVisible();
  const cancelled = await phone(page, 5);
  await expect(cancelled.locator('main.staff-day')).toHaveAttribute(
    'data-load',
    'READY',
  );
  await expect(
    cancelled.locator(
      '[data-event-id^="journey-petar-books-a-fade#"][data-status="confirmed"]',
    ),
  ).toHaveCount(0);
});

test('Ivan can move and undo the second day’s visit and save and lift a day off in the third column', async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.goto('/journeys/book-and-cancel?lang=en&theme=light');
  const link = page
    .locator('[data-step="3"]')
    .getByRole('link', { name: 'Open on its own' });
  const href = await link.getAttribute('href');
  if (!href) throw new Error('Missing open-frame link');
  // Keep the phone's isolated history, with today leading the three days.
  const url = new URL(href, page.url());
  url.hash = '/staff/schedule?view=three-day&barber=b-ivan';
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(url.href);
  const columns = page.getByTestId('staff-grid-column');
  const card = columns
    .nth(1)
    .locator('[data-event-id^="journey-petar-books-a-fade#"]');
  await expect(card).toBeVisible();
  await card.press('Enter');
  const editor = page.getByTestId('staff-visit-sheet');
  await expect(editor.getByTestId('staff-visit-money')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(editor).toBeHidden();
  await expect(card).toBeFocused();
  const original = await card.getAttribute('aria-label');
  if (!original) throw new Error('Missing visit label');
  const drag = async (deltaMinutes: number) => {
    // Center in the hour grid only. Scrolling every ancestor also pans the
    // page under the pinned date strip, which can snap back after Undo.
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
        (el, point) => el.contains(document.elementFromPoint(point.x, point.y)),
        { x, y },
      ),
    ).toBe(true);
    await page.mouse.down();
    await page.mouse.move(x, y + (box.height * deltaMinutes) / 45, {
      steps: 10,
    });
    await page.mouse.up();
  };
  // The preceding cut ends at 14:45. The next one starts at 15:45.
  await drag(-15);
  await expect(card).toHaveAccessibleName(/14:45/);
  await expect(page.locator('.staff-bar')).toHaveAttribute('inert', '');
  await expect(page.getByTestId('tab-bar')).toBeVisible();
  await page.getByTestId('staff-toast').locator('.ui-toast__action').click();
  await expect(card).toHaveAttribute('aria-label', original);
  await expect(page.locator('.staff-bar')).not.toHaveAttribute('inert', '');
  await drag(45);
  await expect(editor.getByTestId('staff-visit-frame-note')).toContainText(
    'Overlaps',
  );
  await expect(editor.getByTestId('staff-visit-money')).toBeVisible();
  await page.keyboard.press('Escape');
  const discard = page.getByRole('button', { name: 'Discard', exact: true });
  await expect(discard).toBeVisible();
  await discard.click();
  await expect(editor).toBeHidden();
  await expect(card).toHaveAttribute('aria-label', original);

  // The next two days contain other clients. Open an empty Monday beyond
  // the fixture's six weeks of return visits and keep it in column three.
  const today = LocalDate.parse(
    (await columns.first().getAttribute('data-column')) ?? '',
  );
  if (!today.ok) throw new Error('Missing scheduled day');
  const anchor = LocalDate.addDays(today.value, 47);
  url.hash = `/staff/schedule?day=${anchor}&view=three-day&barber=b-ivan`;
  await page.goto(url.href);
  await expect(columns.first()).toHaveAttribute('data-column', anchor);
  const cell = page.getByTestId('staff-grid-allday-cell').nth(2);
  const add = cell.getByTestId('staff-grid-allday-add');
  await add.click();
  const sheet = page.getByTestId('staff-block-sheet');
  await expect(sheet.getByTestId('staff-block-all-day')).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await sheet.getByTestId('staff-block-save').click();
  await expect(sheet).toBeHidden();
  const chip = cell.locator('button[data-testid="staff-grid-allday-chip"]');
  await expect(chip).toBeVisible();
  for (const button of [chip, add]) {
    const target = await button.boundingBox();
    expect(target?.width).toBeGreaterThanOrEqual(44);
    expect(target?.height).toBeGreaterThanOrEqual(44);
  }
  await chip.press('Enter');
  const lift = sheet.getByTestId('staff-block-lift');
  await lift.click();
  await expect(lift).toHaveAttribute('data-armed', '');
  await lift.click();
  await expect(sheet).toBeHidden();
  await expect(chip).toHaveCount(0);
  await expect(columns.first()).toHaveAttribute('data-column', anchor);
});

test('choose a working week from a full day, undo, then change the dates from an available day', async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.goto('/journeys/waitlist?lang=bg&theme=dark');
  const booking = await phone(page, 1);
  await booking
    .locator('[data-testid="booking-day"][data-waitlist]')
    .first()
    .click();
  await expect(booking.getByTestId('booking-watch-entry')).toHaveCount(1);
  await expect(booking.getByTestId('booking-watch-back')).toHaveCount(0);
  await checkEnlargedHeading(booking.locator('#booking-time-title'));
  await booking.getByTestId('booking-watch-add-day').click();
  await booking.getByTestId('booking-watch-week').first().click();
  const selected = booking.locator(
    '[data-testid="booking-watch-calendar"] button[data-day-key][aria-pressed="true"]',
  );
  await expect(selected.nth(1)).toBeVisible();
  const size = Number(
    await booking.getByTestId('booking-watch-count').getAttribute('data-count'),
  );
  const visible = await selected.count();
  await booking.getByTestId('booking-watch-week').first().press('Enter');
  await expect(selected).toHaveCount(0);
  await expect(booking.getByTestId('booking-watch-apply')).toBeDisabled();
  await booking.getByTestId('booking-watch-week').first().press('Space');
  await expect(selected).toHaveCount(visible);
  await selected.first().click();
  await expect(selected).toHaveCount(visible - 1);
  await booking
    .locator(
      '[data-testid="booking-watch-calendar"] button[data-day-key][aria-pressed="false"]:enabled',
    )
    .last()
    .click();
  await expect(selected).toHaveCount(visible);
  await booking.getByTestId('booking-watch-apply').click();
  await expect(booking.getByTestId('booking-watch-entry')).toHaveCount(size);
  await booking.getByTestId('booking-watch-confirm').click();
  await expect(booking.getByTestId('booking-waitlisted-days')).toBeVisible();
  await booking.getByTestId('booking-waitlisted-undo').click();
  await expect(booking.getByTestId('booking-machine')).toHaveAttribute(
    'data-state',
    'schedule',
  );
  await booking
    .locator(
      '[data-testid="booking-day"]:not([data-waitlist]):not([disabled]):not(:has([data-today]))',
    )
    .first()
    .click();
  await booking.getByTestId('booking-time-pick').click();
  await expect(booking.getByTestId('booking-time').first()).toBeVisible();
  await booking.getByTestId('booking-time-watch').click();
  await booking.getByTestId('booking-watch-available').click();
  await expect(booking.getByTestId('booking-time').first()).toBeFocused();
  await booking.getByTestId('booking-time-watch').click();
  await booking.getByTestId('booking-watch-add-day').click();
  await booking.getByTestId('booking-watch-week').first().click();
  await expect(selected.nth(1)).toBeVisible();
  const saved = await selected.allTextContents();
  await booking.getByTestId('booking-watch-apply').click();
  await booking.getByTestId('booking-watch-back').click();
  await expect(booking.getByTestId('booking-time-watch')).toBeFocused();
  await expect(booking.getByTestId('booking-time').first()).toBeVisible();
  await booking.getByTestId('booking-time-watch').click();
  await booking.getByTestId('booking-watch-add-day').click();
  await expect(selected).toHaveText(saved);
  await expect(booking.locator('#booking-time-title')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(booking.getByTestId('booking-time-sheet')).toHaveCount(0);
  const staff = await phone(page, 5);
  await expect(staff.getByTestId('staff-waitlist-open')).toHaveAttribute(
    'data-badge-count',
    '1',
  );
  await staff.getByTestId('staff-waitlist-open').click();
  await staff.getByTestId('staff-waitlist-day').click();
  await expect(staff.locator('main.staff-day')).toHaveAttribute(
    'data-view',
    'day',
  );
});

test('watch two days, see the staff notification and claim or release the offer in independent phones', async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.goto('/journeys/waitlist-offer?lang=en&theme=light');
  const visits = await phone(page, 1);
  await visits.getByTestId('appointments-view-calendar').click();
  const days = visits.locator(
    '[data-testid="appointments-calendar-day"][data-waitlist]',
  );
  await expect(days).toHaveCount(2);
  await days.first().click();
  const chooser = visits.getByRole('dialog');
  const grabber = chooser.getByRole('button', { name: 'Resize sheet' });
  await expect(grabber).toHaveAttribute('aria-expanded', 'false');
  await grabber.click();
  await expect(grabber).toHaveAttribute('aria-expanded', 'true');
  await visits.getByTestId('appointments-day-request').click();
  await expect(grabber).toBeHidden();
  await expect(visits.getByTestId('appointments-waitlist-check')).toHaveCount(
    2,
  );
  await expect(visits.getByTestId('waitlist-available').first()).toHaveText(
    /10:30/,
  );
  await checkEnlargedHeading(visits.locator('#appointments-waitlist-title'));
  await expect(visits.getByTestId('appointments-waitlist-map')).toHaveCount(0);
  const pictures = visits
    .getByTestId('appointments-waitlist-sheet')
    .locator('img');
  await expect
    .poll(() =>
      pictures.evaluateAll(
        (images) =>
          images.filter(
            (image) =>
              image instanceof HTMLImageElement && image.naturalWidth > 0,
          ).length,
      ),
    )
    .toBeGreaterThanOrEqual(2);
  await expect(
    visits.getByTestId('appointments-waitlist-directions'),
  ).toHaveAttribute('target', '_blank');
  await expect(
    visits.getByTestId('appointments-waitlist-map-pane'),
  ).toBeVisible();
  await expect(
    visits
      .getByTestId('appointments-waitlist-check')
      .first()
      .locator('ui-date-tile'),
  ).toBeVisible();
  await expect(visits.getByTestId('appointments-nearby').first()).toBeVisible();
  const staff = await phone(page, 2);
  await staff
    .locator('[data-testid="notifications-row"][data-topic="WAITLIST_JOINED"]')
    .first()
    .click();
  await staff.getByTestId('staff-waitlist-open').click();
  await expect(
    staff.getByTestId('staff-waitlist-request').first(),
  ).toContainText('Petar');
  const inbox = await phone(page, 3);
  await inbox
    .locator('[data-testid="notifications-row"][data-topic="WAITLIST_MATCH"]')
    .first()
    .click();
  await expect(inbox.getByTestId('booking-review-offer')).toBeVisible();
  await inbox.getByTestId('booking-review-confirm').click();
  await expect(inbox.getByTestId('booking-machine')).toHaveAttribute(
    'data-state',
    'confirmed',
  );
  const other = await phone(page, 4);
  await other.getByTestId('appointments-waitlist-row').click();
  await expect(other.getByTestId('appointments-offer')).toContainText('15:00');
  await other.getByTestId('appointments-waitlist-leave').click();
  const keep = other.getByTestId('appointments-waitlist-keep');
  await expect(keep).toBeFocused();
  await keep.press('Enter');
  await expect(other.getByTestId('appointments-waitlist-leave')).toBeFocused();
  await expect(other.getByTestId('appointments-offer')).toContainText('15:00');
  await other.getByTestId('appointments-waitlist-leave').click();
  await other.getByTestId('appointments-waitlist-confirm').click();
  await expect(other.getByTestId('appointments-waitlist-left')).toBeVisible();
  await expect(inbox.getByTestId('booking-machine')).toHaveAttribute(
    'data-state',
    'confirmed',
  );
});

test('a late review closes at the deadline and the client keeps both watched days', async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.clock.install();
  await page.goto('/journeys/waitlist-offer?lang=en&theme=dark');
  const review = await phone(page, 3);
  await review
    .locator('[data-testid="notifications-row"][data-topic="WAITLIST_MATCH"]')
    .first()
    .click();
  await expect(review.getByTestId('booking-review-offer')).toBeVisible();
  const confirm = review.getByTestId('booking-review-confirm');
  await expect(confirm).toBeEnabled();
  const watching = await phone(page, 4);
  await watching.getByTestId('appointments-waitlist-row').click();
  await expect(watching.getByTestId('appointments-offer')).toContainText(
    '15:00',
  );
  await page.clock.fastForward(301_000);
  await expect(confirm).toBeDisabled();
  await expect(review.getByTestId('booking-review-offer')).toContainText(
    'hold ended',
  );
  await expect(watching.getByTestId('appointments-offer')).toHaveCount(0);
  await expect(
    watching.getByTestId('appointments-waitlist-sheet'),
  ).toContainText('Your hold ended');
  await expect(watching.getByTestId('appointments-waitlist-check')).toHaveCount(
    2,
  );
  await watching.getByTestId('appointments-nearby').first().click();
  await expect(watching.getByTestId('booking-machine')).toHaveAttribute(
    'data-state',
    'schedule',
  );
  await expect(watching.getByTestId('booking-time').first()).toBeVisible();
});

test('choose separate time ranges, edit days without losing times and see them in Visits', async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(
    '/frame?persona=client&permissions=default&data=lived-in&lang=en&theme=light&acts=#/book?repeat=an-august&step=schedule',
  );
  await page
    .locator(
      '[data-testid="booking-day"]:not([data-waitlist]):not([disabled]):not(:has([data-today]))',
    )
    .first()
    .click();
  await page.getByTestId('booking-time-pick').click();
  const link = page.getByTestId('booking-time-join-link');
  await expect(link).toBeVisible();
  await expect(
    page.getByTestId('booking-time-sheet').locator('.ui-sheet__surface'),
  ).toHaveCSS('opacity', '1');
  await link.focus();
  await link.evaluate((element) => element.scrollIntoView({ block: 'end' }));
  await expect(link).toBeInViewport();
  await expect(link).toHaveAttribute('data-link-tint', 'accent');
  await expect(link).toHaveCSS('text-decoration-line', 'underline');
  await link.click();
  await expect(page.getByTestId('booking-watch-back')).toBeVisible();
  await page.getByTestId('booking-watch-back').click();
  await expect(link).toBeFocused();
  await link.press('Enter');
  const pane = page.getByTestId('booking-time-sheet');
  const entry = pane.getByTestId('booking-watch-entry').first();
  const menu = entry.getByTestId('booking-watch-preset');
  await expect(entry.locator('ui-date-tile')).toBeVisible();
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
  await expect(pane.getByTestId('booking-watch-available')).toContainText(
    '10:30',
  );

  await pane.getByTestId('booking-watch-add-day').click();
  await pane.getByTestId('ui-month-next').click();
  await pane.getByTestId('ui-month-prev').click();
  await pane
    .locator(
      '[data-testid="booking-watch-calendar"] button[data-day-key][aria-pressed="false"]:enabled',
    )
    .last()
    .click();
  await pane.getByTestId('booking-watch-back').click();
  await expect(pane.getByTestId('booking-watch-add-day')).toBeFocused();
  await expect(pane.getByTestId('booking-watch-entry')).toHaveCount(1);
  await pane.getByTestId('booking-watch-add-day').click();
  await pane
    .locator(
      '[data-testid="booking-watch-calendar"] button[data-day-key][aria-pressed="false"]:enabled',
    )
    .last()
    .click();
  await pane.getByTestId('booking-watch-apply').click();
  await expect(pane.getByTestId('booking-watch-entry')).toHaveCount(2);
  const second = pane.getByTestId('booking-watch-preset').last();
  await second.click();
  await pane
    .getByTestId('booking-watch-entry')
    .last()
    .getByTestId('booking-watch-afternoon')
    .click();
  await expect(second).toContainText('Afternoon');
  await expect(menu).toContainText('Custom hours');
  await pane.getByTestId('booking-watch-remove').last().click();
  await expect(pane.getByTestId('booking-watch-add-day')).toBeFocused();
  await expect(start.first()).toHaveValue('10:00');
  await expect(start.last()).toHaveValue('15:00');
  await join.click();
  const times = /10:00.*13:00.*15:00.*19:00/;
  await expect(page.getByTestId('booking-waitlisted-days')).toContainText(
    times,
  );
  await page.getByTestId('booking-waitlisted-appointments').click();
  await page.route('https://tiles.openfreemap.org/styles/*', (route) =>
    route.abort(),
  );
  await page.getByTestId('appointments-waitlist-row').first().click();
  await expect(
    page.getByTestId('appointments-waitlist-check').first(),
  ).toContainText(times);
  const visits = page.getByTestId('appointments-waitlist-sheet');
  await expect(visits.locator('.ui-sheet__surface')).toHaveCSS('opacity', '1');
  await expect(
    visits.getByTestId('appointments-waitlist-map-pane'),
  ).toContainText('Map unavailable', { timeout: 20000 });
  await expect(
    visits.getByTestId('appointments-waitlist-directions'),
  ).toHaveAttribute('href', /^https:/);
  await expect(visits.getByTestId('appointments-waitlist-map')).toHaveCount(0);
});

test('Bulgarian waitlist shows an inline action and keeps selections when paging between months', async ({
  page,
}) => {
  await page.setViewportSize({ width: 389, height: 853 });
  await page.goto(
    '/frame?persona=client&permissions=default&data=lived-in&lang=bg&theme=light&acts=#/book?repeat=an-august&step=schedule',
  );
  await page
    .locator(
      '[data-testid="booking-day"]:not([data-waitlist]):not([disabled]):not(:has([data-today]))',
    )
    .first()
    .click();
  await page.getByTestId('booking-time-pick').click();
  const sheet = page.getByTestId('booking-time-sheet');
  const link = sheet.getByTestId('booking-time-join-link');
  await expect(link).toBeVisible();
  await checkLinkTarget(link);
  await expect(
    sheet
      .locator('p')
      .filter({ has: page.getByTestId('booking-time-join-link') }),
  ).toContainText('Не намираш удобен час? Добави ме в списъка');
  await link.click();
  const entry = sheet.getByTestId('booking-watch-entry');
  await expect(entry.locator('ui-date-tile')).toBeVisible();
  await checkLinkTarget(entry.getByTestId('booking-watch-available'));
  await sheet.getByTestId('booking-watch-add-day').click();
  const calendar = sheet.getByTestId('booking-watch-calendar');
  const chosen = calendar.locator('button[data-day-key][aria-pressed="true"]');
  await expect(chosen).toHaveCount(1);
  const original = await chosen.getAttribute('data-day-key');
  await calendar.getByTestId('ui-month-next').click();
  await expect(chosen).toHaveCount(0);
  const extra = calendar.locator('button[data-day-key]:enabled').first();
  await extra.press('Enter');
  await expect(chosen).toHaveCount(1);
  await page.locator('html').evaluate((html) => (html.style.fontSize = '200%'));
  await expect(calendar.getByTestId('ui-month-next')).toBeInViewport({
    ratio: 1,
  });
  await expect(calendar.locator('button[data-day-key]').last()).toBeVisible();
  const smallestGap = await calendar
    .locator('button[data-day-key] ui-date-badge')
    .evaluateAll((badges) => {
      const range = document.createRange();
      const boxes = badges.map((badge) => {
        range.selectNodeContents(badge);
        return range.getBoundingClientRect();
      });
      let gap = Infinity;
      for (const [index, box] of boxes.entries()) {
        const previous = boxes.at(index - 1);
        if (previous && box.left > previous.left)
          gap = Math.min(gap, box.left - previous.right);
      }
      return gap;
    });
  expect(smallestGap).toBeGreaterThan(2);
  expect(
    await sheet
      .locator('.modal-sheet__scroll')
      .evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1);
  expect(
    await calendar.locator('button[data-day-key]').evaluateAll((days) =>
      days.every((day) => {
        const rect = day.getBoundingClientRect();
        return (
          rect.left >= 0 && rect.right <= document.documentElement.clientWidth
        );
      }),
    ),
  ).toBe(true);
  await page.locator('html').evaluate((html) => (html.style.fontSize = ''));
  await calendar.getByTestId('ui-month-prev').click();
  await expect(chosen).toHaveAttribute('data-day-key', original ?? '');
  await sheet.getByTestId('booking-watch-apply').click();
  await expect(entry).toHaveCount(2);
  await expect(sheet.getByTestId('booking-watch-confirm')).toBeEnabled();
});
