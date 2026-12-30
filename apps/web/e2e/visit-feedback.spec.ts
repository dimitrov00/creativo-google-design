import { expect, test, type Page } from '@playwright/test';
import { Role } from '@creativo/domains/identity/components';
import { DEV_CHAIR } from './support/appointment-seed-document';
import { attemptKey } from './support/attempt-key';
import {
  removeFeedbackFixture,
  seedUserProfile,
  seedWorkedAppointment,
} from './support/seed-firestore';
import { signInAs } from './support/sign-in';

async function openVisit(client: Page, appointmentId: string) {
  await client.goto('/account/appointments');
  const row = client.locator(
    '[data-testid="appointment-row"][data-appointment-id="' +
      appointmentId +
      '"]',
  );
  await expect(row).toHaveAttribute('data-status', 'COMPLETED', {
    timeout: 30_000,
  });
  await row.press('Enter');
  await client.getByTestId('feedback-open').click();
}

/** The owner, feedback lead and public reader have three separate sessions.
 * All moderation and client actions go through the emulated callables. */
test('a worked visit shares only a separately approved anonymous score and editing removes it', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(240_000);
  const suffix = attemptKey(test.info());
  const leadUid = 'feedback-lead-' + suffix,
    clientUid = 'feedback-client-' + suffix;
  const appointmentId = 'feedback-visit-' + suffix;
  const message = 'Private chair feedback ' + suffix;
  await seedUserProfile(leadUid, {
    firstName: 'Мила',
    lastName: 'Иванова',
    roles: [Role.Admin],
  });
  await seedUserProfile(clientUid, {
    firstName: 'Тест',
    lastName: 'Клиент',
    roles: [Role.Client],
  });
  await seedWorkedAppointment(appointmentId, clientUid, '2026-01-11T10:00:00');
  const admin = await browser.newPage({ baseURL });
  const guest = await browser.newPage({ baseURL });
  try {
    await signInAs(admin, leadUid, [Role.Admin]);
    await admin.goto('/staff/analytics');
    const inbox = admin.locator(
      'section[aria-labelledby="feedback-inbox-title"]',
    );
    await expect(inbox).toBeVisible({ timeout: 45_000 });
    const open = inbox.getByTestId('feedback-inbox-open');
    await expect(open).toBeVisible({ timeout: 20_000 });
    await open.press('Enter');
    await inbox.getByTestId('feedback-claim').click();
    await expect(inbox.getByTestId('feedback-lead')).toContainText(
      'Мила Иванова',
      { timeout: 20_000 },
    );
    await signInAs(page, clientUid, [Role.Client]);
    await openVisit(page, appointmentId);
    await expect(page.getByTestId('feedback-recipient')).toContainText(
      'Мила Иванова',
    );
    await page.getByTestId('feedback-score-4').click();
    await page.getByTestId('feedback-message').fill(message);
    await page.getByTestId('feedback-save').click();
    await expect(page.getByTestId('feedback-saved')).toContainText(message);
    await inbox.getByTestId('feedback-refresh').click();
    const thread = inbox
      .getByTestId('feedback-thread')
      .filter({ hasText: message });
    await thread.getByTestId('feedback-review').click();
    await expect(thread.getByTestId('feedback-approve')).toHaveCount(0);
    await guest.goto('/');
    await guest.getByTestId('service-tile-' + DEV_CHAIR.serviceId).click();
    await guest.getByTestId('ratings-open').click();
    await expect(guest.getByTestId('ratings-empty')).toBeVisible();
    const section = guest.getByTestId('ratings-open-content');
    const picker = guest.getByTestId('ratings-barber');
    await expect(picker).toBeVisible();
    await expect(section.locator('ui-avatar:visible')).toHaveCount(0);
    await picker.click();
    const barber = guest.getByTestId('ratings-for-' + DEV_CHAIR.barberId);
    await expect(barber.locator('ui-avatar[aria-hidden="true"]')).toHaveCount(
      1,
    );
    await barber.click();
    await expect(picker.locator('ui-avatar')).toHaveCount(1);
    await expect(guest.getByTestId('ratings-empty')).toBeVisible();
    await picker.click();
    await guest.getByTestId('ratings-all').click();
    await expect(picker.locator('ui-avatar')).toHaveCount(0);
    await expect(guest.getByTestId('ratings-empty')).toBeVisible();
    await guest.getByTestId('ratings-open').press('Enter');
    await expect(guest.getByTestId('ratings-open')).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    await guest.getByTestId('ratings-open').press('Enter');
    await expect(guest.getByTestId('ratings-empty')).toBeVisible();
    await page.getByTestId('feedback-request').click();
    await expect(page.getByTestId('feedback-hide')).toBeVisible();
    await inbox.getByTestId('feedback-refresh').click();
    await expect(thread.getByTestId('feedback-review')).toBeEnabled();
    await thread.getByTestId('feedback-review').click();
    await thread.getByTestId('feedback-approve').click();
    await expect(thread.getByTestId('thread-status')).toContainText(
      /включена|included/,
    );
    await guest.getByTestId('ratings-refresh').click();
    await expect(guest.getByTestId('ratings-summary')).toContainText(/4[.,]0/);
    await expect(guest.getByTestId('ratings-bucket-4')).toContainText('· 1');
    await expect(guest.locator('body')).not.toContainText(message);
    await expect(guest.locator('body')).not.toContainText('Тест Клиент');
    await openVisit(page, appointmentId);
    await expect(page.getByTestId('feedback-status')).toContainText(
      /включена|included/,
    );
    await page.getByTestId('feedback-edit').click();
    await expect(page.getByTestId('feedback-saved')).toHaveCount(0);
    await expect(page.getByTestId('feedback-recipient')).toContainText(
      'Мила Иванова',
    );
    await expect(
      page.getByTestId('visit-feedback').locator('ui-avatar'),
    ).toHaveCount(1);
    await page.getByTestId('feedback-score-3').click();
    await page.getByTestId('feedback-save').click();
    await expect(page.getByTestId('feedback-request')).toBeVisible();
    await guest.getByTestId('ratings-refresh').click();
    await expect(guest.getByTestId('ratings-empty')).toBeVisible();
    await page.getByTestId('feedback-delete').click();
    await page.getByTestId('feedback-confirm-delete').click();
    await expect(page.getByTestId('feedback-open')).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    await inbox.getByTestId('feedback-refresh').click();
    await expect(thread).toHaveCount(0);
    await inbox.getByTestId('feedback-release').click();
    await inbox.getByTestId('feedback-release-confirm').click();
    await expect(inbox.getByTestId('feedback-claim')).toBeVisible();
  } finally {
    await guest.close();
    await admin.close();
    await removeFeedbackFixture(leadUid, appointmentId);
  }
});
