import { expect, test, type Page } from '@playwright/test';
import { Collections } from '@creativo/domains/contracts/entities';
import {
  LocalDate,
  LocationClosureId,
  LocationId,
  Weekday,
} from '@creativo/domains/foundation/primitives';
import { Role } from '@creativo/domains/identity/components';
import { DEV_CHAIR } from './support/appointment-seed-document';
import { attemptKey } from './support/attempt-key';
import {
  readStoredBody,
  removeAppointment,
  seedUpcomingAppointment,
  seedUserProfile,
} from './support/seed-firestore';
import { signInAs } from './support/sign-in';
import { suiteDay } from './support/suite-clock';

// Ivan works Fridays only at Mladost. The parallel booking and desk
// workers use Center. Change one Mladost date, never any shared week.
const location = LocationId.of('loc-mladost');

async function chooseHours(page: Page) {
  await page.goto('/admin/team');
  await page.getByTestId('admin-team-hours').click();
  await page.getByTestId('hours-location-' + location).click();
}

async function saveHours(page: Page) {
  await page.getByTestId('hours-review').click();
  await expect(page.getByTestId('hours-preview')).toBeFocused({
    timeout: 30_000,
  });
  await page.getByTestId('hours-save').click();
  await expect(page.getByTestId('location-hours-saved')).toBeVisible({
    timeout: 30_000,
  });
}

test('an owner closes and restores a Mladost Friday while a visitor watches the public calendar', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(180_000);
  const owner = 'e2e-hours-' + attemptKey(test.info());
  const guest = 'guest-' + owner;
  const visit = 'visit-' + owner;
  const storedVisit = () => readStoredBody(Collections.Appointments, visit);
  const today = suiteDay();
  let day = LocalDate.addDays(today, 2 + test.info().repeatEachIndex * 7);
  while (LocalDate.weekday(day) !== Weekday.Fri)
    day = LocalDate.addDays(day, 1);
  const closure = () =>
    readStoredBody(
      Collections.LocationClosures,
      LocationClosureId.forDay(location, day),
    );
  const readShop = () => readStoredBody(Collections.Locations, location);
  const original = await readShop();
  expect(await closure()).toBeNull();
  const visitor = await browser.newPage({ baseURL });
  await seedUserProfile(owner, { roles: [Role.Admin] });
  await signInAs(page, owner, [Role.Admin]);
  await visitor.goto('/book');
  // The list intentionally starts half-open over the map. Use the sheet's
  // handle to reveal the third row above the floating Continue control.
  const handle = visitor
    .getByTestId('booking-location-sheet')
    .locator('button[aria-expanded]');
  await handle.click();
  await expect(handle).toHaveAttribute('aria-expanded', 'true');
  await visitor
    .locator(
      '[data-testid="booking-location-row"][data-location="' + location + '"]',
    )
    .click();
  await visitor.getByTestId('booking-location-continue').click();
  await visitor.getByTestId('service-card-' + DEV_CHAIR.serviceId).click();
  await visitor.getByTestId('booking-barber-menu').click();
  await visitor.getByTestId('booking-barber-' + DEV_CHAIR.barberId).click();
  await visitor.getByTestId('booking-add-to-bag').click();
  await visitor.getByTestId('booking-services-continue').click();
  const cell = visitor.locator(
    '[data-testid="booking-day"][data-day-key="' + day + '"]',
  );
  await expect(cell).toBeEnabled({ timeout: 60_000 });
  await expect(cell).not.toHaveAttribute('data-waitlist', '');
  try {
    await seedUserProfile(guest, {
      firstName: 'Надя',
      lastName: 'Единственова',
    });
    await seedUpcomingAppointment(
      visit,
      guest,
      day + 'T11:00:00',
      DEV_CHAIR.barberId,
      false,
      location,
    );
    const before = await storedVisit();
    await chooseHours(page);
    await page.getByTestId('hours-date').click();
    const month = page.getByTestId('hours-date-calendar');
    if (LocalDate.monthKey(today) !== LocalDate.monthKey(day)) {
      await month.getByTestId('ui-month-next').click();
    }
    await month.getByTestId('ui-month-day-' + day).click();
    await page.getByTestId('hours-add').click();
    await saveHours(page);
    expect(await closure()).toMatchObject({
      locationId: location,
      localDate: day,
    });
    await expect(cell).toBeDisabled({ timeout: 60_000 });
    await expect(cell).not.toHaveAttribute('data-waitlist', '');
    const attention = page.locator(
      '[data-testid="hours-attention"][href*="visit=' + visit + '"]',
    );
    await expect(attention).toBeVisible();
    await attention.click();
    await expect(page.getByTestId('staff-disruption-review')).toBeVisible({
      timeout: 30_000,
    });
    await page.getByTestId('staff-disruption-review').click();
    await expect(
      page.locator(
        '[data-testid="staff-disruption-visit"][data-appointment-id="' +
          visit +
          '"]',
      ),
    ).toBeVisible();
    expect(await storedVisit()).toEqual(before);
  } finally {
    await removeAppointment(visit);
    if (await closure()) {
      await chooseHours(page);
      await page.getByTestId('hours-remove-' + day).click();
      await saveHours(page);
    }
    expect(await closure()).toBeNull();
    expect((await readShop())?.['openingHours']).toEqual(
      original?.['openingHours'],
    );
    await expect(cell).toBeEnabled({ timeout: 60_000 });
    await expect(cell).not.toHaveAttribute('data-waitlist', '');
    await visitor.close();
  }
});
