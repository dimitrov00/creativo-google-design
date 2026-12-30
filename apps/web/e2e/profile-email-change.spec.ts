import { createHash } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { attemptKey } from './support/attempt-key';
import { Role } from '@creativo/domains/identity/components';
import {
  contactNoticeReceipt,
  demoAccountByEmail,
} from './support/seed-firestore';
import { signInAs } from './support/sign-in';

// Only the Functions emulator issues this fixed OTP. Never extract a code
// from the UI, the database, logs or a real address.
const emulatorCode = '123456';

async function code(page: Page, group: string) {
  const first = page.getByTestId(group).locator('input').first();
  await first.click();
  await page.keyboard.type(emulatorCode);
}

async function signIn(page: Page, address: string) {
  await page.getByTestId('auth-identifier-input').fill(address);
  await page.getByTestId('auth-submit-identifier').click();
  await code(page, 'auth-otp-input');
}

test('both sessions sign out after an email change and the second signs back into the same profile', async ({
  page,
  browser,
  baseURL,
}) => {
  // Two real OTP sign-ins plus registration and the two-inbox challenge.
  test.slow();
  const key = attemptKey(test.info());
  const current = `profile-before-${key}@example.com`;
  const replacement = `profile-after-${key}@example.com`;
  const suffix = createHash('sha256').update(key).digest().readUInt32BE(0);
  const phone = `088${String(suffix % 10_000_000).padStart(7, '0')}`;
  await page.goto('/auth');
  await signIn(page, current);
  await expect(page.getByTestId('onboarding-about')).toBeVisible({
    timeout: 15_000,
  });
  await page.getByTestId('onboarding-first-name').fill('Nora');
  await page.getByTestId('onboarding-last-name').fill('Petrova');
  await page.getByTestId('phone-field-input').fill(phone);
  await page.getByTestId('phone-field-input').blur();
  await page.getByTestId('onboarding-submit-about').click();
  await expect(page.getByTestId('onboarding-reward')).toBeVisible({
    timeout: 20_000,
  });
  await page.getByTestId('onboarding-enter-app').click();
  await expect(page).toHaveURL(/\/account$/, { timeout: 15_000 });

  // A separate previously signed-in browser must lose its open profile.
  // Seed that session with the existing demo account. The replacement
  // sign-in below uses the real UI and the fixed emulator code.
  const before = await demoAccountByEmail(current);
  const second = await browser.newPage({ baseURL, reducedMotion: 'reduce' });
  await signInAs(second, before.uid, [Role.Client]);
  await second.goto('/account/profile/personal');
  const otherEmail = second.locator('button[data-testid="profile-row-email"]');
  await expect(otherEmail).toContainText(current, { timeout: 20_000 });
  await page.goto('/account/profile/personal');
  const email = page.locator('button[data-testid="profile-row-email"]');
  await expect(email).toContainText(current);
  await email.click();
  const input = page.getByTestId('profile-email-input');
  const save = page.getByTestId('profile-sheet-save');
  await input.fill(current);
  await expect(save).toBeDisabled();
  await input.fill(replacement);
  await save.click();
  const old = page.getByTestId('profile-current-code');
  await expect(old).toBeVisible({ timeout: 15_000 });
  const original = page.viewportSize();
  await page.setViewportSize({ width: 320, height: 740 });
  for (const id of ['profile-current-code', 'profile-replacement-code']) {
    const field = page.getByTestId(id);
    // Let Playwright wait for the resized sheet to be stable. A slot can
    // be on screen and still be clipped by its own column.
    await field.scrollIntoViewIfNeeded();
    const slots = field.locator('input');
    await expect(slots).toHaveCount(6);
    for (const slot of await slots.all()) {
      await expect(slot).toBeVisible();
      await expect(slot).toBeInViewport({ ratio: 1 });
    }
    const bounds = await field.evaluate((element) => {
      const box = element.getBoundingClientRect();
      return Array.from(element.querySelectorAll('input'), (slot) => {
        const rect = slot.getBoundingClientRect();
        return {
          left: rect.left,
          right: rect.right,
          fits:
            rect.left >= Math.max(0, box.left) &&
            rect.right <=
              Math.min(document.documentElement.clientWidth, box.right),
        };
      });
    });
    expect(bounds.filter((slot) => !slot.fits)).toEqual([]);
  }
  if (original) await page.setViewportSize(original);
  await code(page, 'profile-current-code');
  await expect(save).toBeDisabled();
  await code(page, 'profile-replacement-code');
  await save.click();
  await expect(page.getByTestId('auth-identify')).toBeVisible({
    timeout: 15_000,
  });
  expect(await contactNoticeReceipt(current)).toEqual([
    {
      previousInbox: true,
      consumed: true,
      stamped: true,
      bulgarian: true,
      english: true,
      containsAddressOrCode: false,
    },
  ]);
  expect(await contactNoticeReceipt(replacement)).toEqual([]);
  await expect(second.getByTestId('auth-identify')).toBeVisible({
    timeout: 25_000,
  });
  await expect(otherEmail).toHaveCount(0);
  const after = await demoAccountByEmail(replacement);
  expect(after.uid).toBe(before.uid);
  expect(after.sessionRevision).not.toBe(before.sessionRevision);
  await signIn(second, replacement);
  await expect(second).toHaveURL(/\/account$/, { timeout: 15_000 });
  await second.goto('/account/profile/personal');
  await expect(otherEmail).toContainText(replacement);
  await expect(second.getByTestId('profile-row-name-value')).toContainText(
    'Nora Petrova',
  );
  await expect(page.getByTestId('auth-identify')).toBeVisible();
  await second.close();
});
