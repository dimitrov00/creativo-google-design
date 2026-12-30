import { createHash } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { RebookAction } from '@creativo/domains/analytics/components';
import { RebookTrialSystem } from '@creativo/domains/analytics/systems';
import { Callables } from '@creativo/domains/contracts/ports';
import { LocalDate } from '@creativo/domains/foundation/primitives';
import { Role } from '@creativo/domains/identity/components';
import { attemptKey } from './support/attempt-key';
import {
  customerIdFor,
  removeAppointment,
  seedUpcomingAppointment,
  seedUserProfile,
  seedWorkedAppointment,
} from './support/seed-firestore';
import { signInAs } from './support/sign-in';
import { suiteDay } from './support/suite-clock';

/** Pick the immediate arm in a clean local account, without changing any
 * real trial decisions or substituting a response in the browser. */
function immediateClient(key: string) {
  for (let i = 0; i < 100; i++) {
    const uid = 'e2e-rebook-' + i + '-' + key;
    const digest = createHash('sha256')
      .update('rebook/v1:' + customerIdFor(uid))
      .digest('hex');
    if (!RebookTrialSystem.delayed(digest)) return uid;
  }
  throw new Error('No immediate participant in fixture set');
}

async function check(page: Page, offer: boolean) {
  const checked = page.waitForResponse(
    (res) =>
      res.request().method() === 'POST' &&
      res.url().endsWith('/' + Callables.RebookReminder) &&
      res.request().postDataJSON().data.rebookAction === RebookAction.Check,
    { timeout: 45000 },
  );
  await page.goto('/account/appointments');
  const response = await checked;
  expect(response.ok()).toBe(true);
  expect(await response.json()).toMatchObject({ result: { offer } });
  await expect(page.getByTestId('rebook-offer')).toHaveCount(offer ? 1 : 0);
  const reminder = page.locator('lib-rebook-offer');
  if (offer) await expect(reminder).toBeVisible();
  else await expect(reminder).toHaveCSS('display', 'none');
}

test('rebooking trial requires consent, skips an existing booking, offers once and respects withdrawal', async ({
  page,
  browser,
}) => {
  test.setTimeout(180000);
  const key = attemptKey(test.info());
  const uid = immediateClient(key);
  const source = 'rebook-source-' + key;
  const next = 'rebook-next-' + key;
  const preferences = '/account/notifications';
  await seedUserProfile(uid, {
    firstName: 'Сия',
    lastName: 'Андреева',
    phone: '+359881112244',
  });
  await seedWorkedAppointment(
    source,
    uid,
    LocalDate.addDays(suiteDay(), -50) + 'T11:00:00',
  );
  await signInAs(page, uid, [Role.Client]);
  try {
    await check(page, false);
    await page.goto(preferences);
    const toggle = page.getByTestId('rebook-consent');
    await expect(toggle).toHaveAttribute('aria-checked', 'false');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', 'true');
    await seedUpcomingAppointment(
      next,
      uid,
      LocalDate.addDays(suiteDay(), 730) + 'T11:00:00',
    );
    await check(page, false);
    await removeAppointment(next);
    await check(page, true);
    await page.getByTestId('rebook-book').click();
    await expect(page).toHaveURL(/\/book(?:\?|$)/);
    await check(page, false);

    const adminUid = 'e2e-rebook-owner-' + key;
    await seedUserProfile(adminUid, {
      firstName: 'Ева',
      lastName: 'Петрова',
      roles: [Role.Admin],
    });
    const admin = await browser.newPage({
      baseURL: new URL(page.url()).origin,
    });
    try {
      await signInAs(admin, adminUid, [Role.Admin]);
      await admin.goto('/staff/analytics');
      const section = admin.locator(
        'section[aria-labelledby="rebook-report-title"]',
      );
      await expect(section).toBeVisible({ timeout: 45000 });
      await section.scrollIntoViewIfNeeded();
      await expect(admin.getByTestId('rebook-report')).toContainText(
        /(?:Все още участват|Still in the trial) · [1-9]/u,
        { timeout: 45000 },
      );
      await expect(admin.getByTestId('rebook-report')).not.toContainText(uid);
    } finally {
      await admin.close();
    }
    await page.goto(preferences);
    await expect(toggle).toHaveAttribute('aria-checked', 'true');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', 'false');
    await page.reload();
    await expect(toggle).toHaveAttribute('aria-checked', 'false');
    await check(page, false);
  } finally {
    await removeAppointment(source);
    await removeAppointment(next);
  }
});
