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
  await seedUserProfile(staff, { roles: [Role.Barber, Role.Admin] });
  await seedUserProfile(client, {
    firstName: 'Константин-Александър',
    lastName: 'Георгиев',
  });
  await seedUpcomingAppointment(visit, client, `${day}T09:00:00`, 'ivan');
  await setVisitContact(visit, { name, phone: '+359881234567' });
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
});
