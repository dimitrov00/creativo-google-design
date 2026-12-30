import { createHash } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { Role } from '@creativo/domains/identity/components';
import { attemptKey } from './support/attempt-key';
import { demoAccountByEmail, seedUserProfile } from './support/seed-firestore';
import { signInAs } from './support/sign-in';

/** Separate browser sessions, one address per attempt. Only the emulator
 * supplies the dev code. No provider, real recipient or copied token. */
test('a receptionist rejects a stale offer, accepts its replacement and loses access on removal', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(180_000);
  const key = attemptKey(test.info());
  const owner = `e2e-team-owner-${key}`;
  const email = `e2e-team-desk-${key}@example.com`;
  const digits = createHash('sha256').update(key).digest().readUInt32BE(0);
  const phone = `088${String(digits % 10_000_000).padStart(7, '0')}`;
  await seedUserProfile(owner, {
    firstName: 'Виктор',
    lastName: 'Петров',
    roles: [Role.Admin],
  });
  await signInAs(page, owner, [Role.Admin]);
  await page.goto('/admin/team');
  await page.getByTestId('admin-team-invite').click();
  await page.getByTestId('staff-invite-email').fill(email);
  await page.getByTestId('staff-invite-check').click();
  await page.getByTestId('staff-invite-name').fill('Нина');
  const role = page.getByTestId('staff-invite-role');
  await expect(role).toContainText('Избери');
  await role.click();
  await page.getByTestId('staff-invite-role-barber').click();
  await expect(page.getByTestId('staff-invite-send')).toBeVisible();
  await role.click();
  await page.getByTestId('staff-invite-role-receptionist').click();
  await expect(page.getByTestId('staff-invite-chair')).toHaveCount(0);
  await page.getByTestId('staff-invite-send').click();
  await expect(page.getByTestId('staff-invite-summary')).toContainText('Нина', {
    timeout: 30_000,
  });

  await page.getByTestId('staff-invite-revoke').click();
  await page.getByTestId('staff-invite-keep').click();
  await expect(page.getByTestId('staff-invite-summary')).toContainText('Нина');
  await expect(page.getByTestId('staff-invite-revoke')).toBeFocused();

  const recipient = await browser.newPage({ baseURL, reducedMotion: 'reduce' });
  try {
    await recipient.goto('/join');
    await recipient.getByTestId('staff-join-sign-in').click();
    await expect(recipient).toHaveURL(
      (url) => url.searchParams.get('redirect') === '/join',
    );
    await recipient.getByTestId('auth-identifier-input').fill(email);
    await recipient.getByTestId('auth-submit-identifier').click();
    await recipient.waitForFunction(
      () => typeof window.__e2eLastOtpCode === 'string',
    );
    const code = await recipient.evaluate(() => window.__e2eLastOtpCode);
    if (!code) throw new Error('Emulator email code was not issued');
    await recipient
      .locator('[data-testid="auth-otp"] .ui-otp-field__slot')
      .first()
      .click();
    await recipient.keyboard.type(code);
    await expect(recipient.getByTestId('onboarding-about')).toBeVisible({
      timeout: 30_000,
    });
    await recipient.getByTestId('onboarding-first-name').fill('Нина');
    await recipient.getByTestId('onboarding-last-name').fill('Василева');
    await recipient.getByTestId('phone-field-input').fill(phone);
    await recipient.getByTestId('phone-field-input').blur();
    await recipient.getByTestId('onboarding-submit-about').click();
    const accept = recipient.getByTestId('staff-join-accept');
    await expect(accept).toBeVisible({ timeout: 30_000 });
    await expect(recipient).toHaveURL(/\/join$/);

    // The open page still holds the first revision. A resend must defeat it.
    const resend = page.getByTestId('staff-invite-resend');
    await resend.click();
    await expect(resend).toBeEnabled({ timeout: 30_000 });
    await accept.click();
    await expect(
      recipient.getByTestId('staff-join').getByRole('alert'),
    ).toBeVisible();
    await recipient.reload();
    await accept.click();
    await expect(recipient).toHaveURL(/\/staff\/schedule(?:\?.*)?$/, {
      timeout: 30_000,
    });
    await recipient.goto('/join');
    await expect(recipient.getByTestId('staff-join-empty')).toBeVisible({
      timeout: 30_000,
    });

    // Both browsers stay signed in. Verify an actual staff read succeeds,
    // then repeat that identical read after the owner withdraws this role.
    const active = await demoAccountByEmail(email);
    expect(active.roles).toContain(Role.Receptionist);
    await recipient.goto('/staff/schedule?view=agenda');
    await recipient.getByTestId('staff-add-trigger').click();
    await expect(recipient.getByTestId('staff-add-trigger')).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    await expect(recipient.getByTestId('staff-add-queue')).toBeVisible();
    const [before] = await Promise.all([
      recipient.waitForResponse(
        (r) =>
          r.url().endsWith('/manageWalkInQueue') &&
          r.request().method() === 'POST',
        { timeout: 25_000 },
      ),
      recipient.getByTestId('staff-add-queue').click({ timeout: 15_000 }),
    ]);
    const queue = recipient.getByTestId('walk-in-queue');
    expect(before.status()).toBe(200);
    await expect(queue).toBeVisible({ timeout: 30_000 });

    await page.goto('/admin/team/account/' + active.uid);
    await expect(page.getByTestId('account-line')).toHaveText('Рецепция', {
      timeout: 30_000,
    });
    await page.getByTestId('account-remove').click();
    await page.getByTestId('account-remove-confirm').click();
    await expect(page).toHaveURL(/\/admin\/team$/, { timeout: 30_000 });
    const removed = await demoAccountByEmail(email);
    expect(removed.uid).toBe(active.uid);
    expect(removed.roles).toEqual([Role.Client]);
    expect(removed.sessionRevision).not.toBe(active.sessionRevision);
    expect(removed.revokedFrom).toBeDefined();
    expect(removed.revokedFrom).not.toBe(active.revokedFrom);
    const refused = await recipient.request.fetch(before.request());
    expect(refused.status()).toBe(401);
    await expect(recipient).toHaveURL(/\/auth(?:\?.*)?$/, { timeout: 30_000 });
    await expect(queue).toHaveCount(0);
    await expect(recipient.getByTestId('staff-add-trigger')).toHaveCount(0);
    // A real sign-in picks up the new revision and only the retained client role.
    await recipient.getByTestId('auth-identifier-input').fill(email);
    await recipient.getByTestId('auth-submit-identifier').click();
    await recipient
      .getByTestId('auth-otp-input')
      .locator('input')
      .first()
      .click();
    await recipient.keyboard.type('123456'); // Fixed Functions emulator code.
    await expect(recipient).toHaveURL(/\/account$/, { timeout: 30_000 });
    await recipient.goto('/account/profile/personal');
    await expect(recipient.getByTestId('profile-row-email')).toContainText(
      email,
    );
    await recipient.goto('/staff/schedule');
    await expect(recipient).toHaveURL(/\/forbidden$/, { timeout: 30_000 });
    await expect(recipient.getByTestId('staff-add-trigger')).toHaveCount(0);
  } finally {
    await recipient.close();
  }
});

test('withdrawing the reviewed invitation clears it on a fresh lookup', async ({
  page,
}) => {
  const key = attemptKey(test.info());
  const owner = `e2e-withdraw-owner-${key}`;
  const email = `e2e-withdraw-${key}@example.com`;
  await seedUserProfile(owner, {
    firstName: 'Виктор',
    lastName: 'Петров',
    roles: [Role.Admin],
  });
  await signInAs(page, owner, [Role.Admin]);
  await page.goto('/admin/team');
  const invite = (control: string) =>
    page.getByTestId('staff-invite-' + control);
  await page.getByTestId('admin-team-invite').click();
  await invite('email').fill(email);
  await invite('check').click();
  await invite('name').fill('Нина');
  await invite('role').click();
  await invite('role-receptionist').click();
  await invite('send').click();
  await expect(invite('summary')).toContainText('Нина', { timeout: 30_000 });
  await invite('revoke').click();
  await expect(invite('summary')).toContainText('Нина');
  await invite('withdraw').click();
  await expect(invite('message')).toHaveText('Поканата е оттеглена.');
  await expect(invite('summary')).toHaveCount(0);

  await page.reload();
  await page.getByTestId('admin-team-invite').click();
  await invite('email').fill(email);
  await invite('check').click();
  await expect(invite('name')).toHaveValue('');
  await expect(invite('role')).toContainText('Избери');
  await expect(invite('summary')).toHaveCount(0);
  await expect(invite('revoke')).toHaveCount(0);
});
