import { expect, test, type Page } from '@playwright/test';
import { Collections } from '@creativo/domains/contracts/entities';
import { LocalDate } from '@creativo/domains/foundation/primitives';
import { Role } from '@creativo/domains/identity/components';
import { attemptKey } from './support/attempt-key';
import {
  readStoredBody,
  seedPrepaidDesk,
  seedUserProfile,
} from './support/seed-firestore';
import { signInAs } from './support/sign-in';
import { pinBrowserClock, suiteDay } from './support/suite-clock';

async function gift(page: Page, shop: string, receipt: string, amount: string) {
  const desk = page.getByTestId('client-card');
  await desk.getByTestId('prepaid-sell-gift').click();
  await expect(desk.getByTestId('prepaid-shop-value')).toHaveText(
    /Избери|Choose/,
  );
  await desk.getByTestId('prepaid-shop').click();
  await page.getByTestId('prepaid-shop-' + shop).click();
  await desk.getByTestId('prepaid-amount').fill(amount);
  await expect(desk.getByTestId('prepaid-method-value')).toHaveText(
    /Избери|Choose/,
  );
  await desk.getByTestId('prepaid-method').press('Enter');
  await desk.getByTestId('prepaid-CASH').click();
  await desk.getByTestId('prepaid-validity').click();
  await desk.getByTestId('prepaid-never').click();
  await expect(desk.getByTestId('prepaid-date')).toHaveCount(0);
  await expect(desk.getByTestId('prepaid-validity-value')).toHaveText(
    /Без срок|No expiry/,
  );
  await desk.getByTestId('prepaid-receipt').fill(receipt);
  await desk.getByTestId('prepaid-review').click();
  await desk.getByTestId('prepaid-confirm').click();
}

test('counter refuses conflicting gift receipt reuse, refunds untouched value and keeps a partial balance for the client', async ({
  page,
  browser,
}) => {
  test.setTimeout(150000);
  const key = attemptKey(test.info());
  const client = 'gift-client-' + key,
    admin = 'gift-admin-' + key,
    visit = 'gift-visit-' + key;
  const receipt = 'GIFT-' + key,
    unused = 'UNUSED-' + key;
  const day = LocalDate.addDays(suiteDay(), 50);
  await seedUserProfile(client, { firstName: 'Миро', lastName: 'Тодоров' });
  await seedUserProfile(admin, { roles: [Role.Admin] });
  const location = await seedPrepaidDesk('prepaid-gift-' + key);
  try {
    await location.visit(visit, client, day + 'T14:00:00');
    await signInAs(page, admin, [Role.Admin]);
    const open = async () => {
      await page.goto('/staff/schedule?day=' + day + '&view=agenda');
      await page
        .locator('[data-row-id="' + visit + '#' + location.barberId + '"]')
        .click({ timeout: 30000 });
    };
    const desk = page.getByTestId('client-card');
    const account = async () => {
      await open();
      await page.getByTestId('staff-visit-client-row-' + client).click();
      await desk.getByTestId('prepaid-desk').click();
    };
    const recorded = desk.getByTestId('prepaid-success');
    await account();
    await gift(page, location.locationId, receipt, '15');
    await expect(recorded).toBeVisible({ timeout: 20000 });
    await gift(page, location.locationId, receipt, '18');
    await expect(desk.getByTestId('prepaid-error')).toBeVisible({
      timeout: 20000,
    });
    await expect(recorded).toHaveCount(0);
    await account();
    await expect(desk.getByTestId('prepaid-entry')).toHaveCount(1);
    await gift(page, location.locationId, unused, '7');
    await expect(recorded).toBeVisible({ timeout: 20000 });
    await desk.getByTestId('prepaid-refund').click();
    await expect(desk.getByTestId('prepaid-validity')).toHaveCount(0);
    await desk.getByTestId('prepaid-receipt').fill(unused);
    await desk.getByTestId('prepaid-reverse').fill('REV-' + key);
    await desk.getByTestId('prepaid-review').click();
    await desk.getByTestId('prepaid-confirm').click();
    await expect(recorded).toBeVisible({ timeout: 20000 });
    await expect(desk.getByTestId('prepaid-refund')).toHaveCount(0);
    const wallet = await browser.newPage({
      baseURL: new URL(page.url()).origin,
    });
    try {
      await pinBrowserClock(wallet);
      await signInAs(wallet, client, [Role.Client]);
      const checkEntries = async () => {
        await expect(wallet.getByTestId('wallet-entry')).toHaveCount(2);
        await expect(wallet.getByTestId('wallet-code')).toHaveCount(1);
      };
      await wallet.goto('/account/wallet');
      await checkEntries();
      const code = (await wallet.getByTestId('wallet-code').innerText()).trim();
      expect(code).toMatch(/^PP-[A-F0-9]{20}$/);
      await open();
      await page.getByTestId('staff-visit-discount-row').click();
      await page.getByTestId('staff-visit-discount-kind').click();
      await page.getByTestId('staff-visit-discount-kind-coupon').click();
      await page.getByTestId('staff-visit-discount-code').fill(code);
      await page.getByTestId('staff-visit-discount-apply').click();
      await expect(page.getByTestId('staff-visit-discount-code')).toHaveValue(
        '',
      );
      await page.getByTestId('staff-visit-page-done').click();
      await page.getByTestId('staff-visit-save').click();
      await expect
        .poll(() => readStoredBody(Collections.Appointments, visit), {
          timeout: 20000,
        })
        .toMatchObject({
          voucherRedemptions: [
            expect.objectContaining({
              amountCents: 1000,
              balanceAfterCents: 500,
              code: expect.stringMatching(/^HELD-/),
            }),
          ],
        });
      await wallet.getByTestId('wallet-refresh').click();
      await checkEntries();
      const active = wallet
        .getByTestId('wallet-entry')
        .filter({ has: wallet.getByTestId('wallet-code') });
      await expect(active.getByTestId('wallet-code')).toHaveText(code);
      await expect(active.getByTestId('wallet-balance')).toContainText(
        /\b5[,.]00/,
      );
      await account();
      await expect(desk.getByTestId('prepaid-entry')).toHaveCount(2);
      await expect(desk.getByTestId('prepaid-refund')).toHaveCount(0);
    } finally {
      await wallet.close();
    }
    expect(await location.drawer()).toMatchObject({
      revision: 3,
      cashCents: 1500,
      cardCents: 0,
    });
  } finally {
    await location.cleanup();
  }
});
