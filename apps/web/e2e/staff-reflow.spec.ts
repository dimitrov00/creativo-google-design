import { devices, expect, test } from '@playwright/test';
import { LocalDate } from '@creativo/domains/foundation/primitives';
import { Role } from '@creativo/domains/identity/components';
import { attemptKey } from './support/attempt-key';
import {
  seedUpcomingAppointment,
  seedUserProfile,
  setVisitContact,
} from './support/seed-firestore';
import { shopToday } from './support/shop-clock';
import { signInAs } from './support/sign-in';

test.use({
  ...devices['Pixel 7'],
  deviceScaleFactor: 3,
  viewport: { width: 390, height: 844 },
  reducedMotion: 'reduce',
});

test('agenda cards keep the contact and clock on the phone at 200% text', async ({
  page,
}) => {
  const key = attemptKey(test.info());
  const staff = `e2e-reflow-staff-${key}`;
  const client = `e2e-reflow-client-${key}`;
  const visit = `e2e-reflow-visit-${key}`;
  const day = LocalDate.addDays(shopToday(), -92);
  const name = 'Константин-Александър Георгиев';
  const email = 'konstantin.pophristodulov-karageorgiev@test.local';
  await seedUserProfile(staff, { roles: [Role.Barber, Role.Admin] });
  await seedUserProfile(client, {
    firstName: 'Константин-Александър',
    lastName: 'Георгиев',
  });
  await seedUpcomingAppointment(visit, client, `${day}T09:00:00`, 'ivan');
  await setVisitContact(visit, { name, email, phone: '+359881234567' });
  await signInAs(page, staff, ['barber', 'admin']);
  await page.goto(`/staff/schedule?day=${day}&view=agenda`);
  const row = page.locator(`[data-row-id="${visit}#ivan"]`);
  await expect(row).toBeVisible();
  await expect(row).toContainText('09:00');
  const width = await page.evaluate(async () => {
    const root = document.documentElement;
    root.style.fontSize = '200%';
    await document.fonts.ready;
    return { page: root.scrollWidth, viewport: root.clientWidth };
  });
  expect(width.page).toBeLessThanOrEqual(width.viewport);
  const address = row.getByText(email, { exact: true });
  await expect(address).toBeVisible();
  expect(
    await address.evaluate(
      (element) => element.scrollWidth <= element.clientWidth,
    ),
  ).toBe(true);
});

test('wide schedules have separate view targets and keyboard access to offscreen dates', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const staff = `e2e-view-staff-${attemptKey(test.info())}`;
  await seedUserProfile(staff, { roles: [Role.Barber, Role.Admin] });
  await signInAs(page, staff, ['barber', 'admin']);
  await page.goto('/staff/schedule?view=agenda');
  const options = page.getByTestId('staff-view-segments').getByRole('radio');
  await expect(options).toHaveCount(4);
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  for (const option of await options.all()) {
    const covers = await option.evaluate((button) => {
      const box = button.getBoundingClientRect();
      return [-21, 21].every(
        (offset) =>
          button.contains(
            document.elementFromPoint(
              box.x + box.width / 2 + offset,
              box.y + box.height / 2,
            ),
          ) &&
          button.contains(
            document.elementFromPoint(
              box.x + box.width / 2,
              box.y + box.height / 2 + offset,
            ),
          ),
      );
    });
    expect(covers).toBe(true);
  }
  const strip = page.getByTestId('staff-week-strip');
  const farDay = strip.locator('button[data-day]').last();
  await expect(farDay).toHaveAccessibleName(/\p{L}{3,}/u);
  const date = await farDay.getAttribute('data-day');
  expect(date).toBeTruthy();
  await farDay.focus();
  await expect(farDay).toBeInViewport();
  await farDay.press('Enter');
  await expect(strip.locator('[aria-current="date"]')).toHaveAttribute(
    'data-day',
    date ?? '',
  );
});
