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

async function openVisit(
  page: Page,
  day: LocalDate,
  id: string,
  barberId: string,
) {
  await page.goto('/staff/schedule?day=' + day + '&view=agenda');
  await page
    .locator('[data-row-id="' + id + '#' + barberId + '"]')
    .click({ timeout: 30000 });
  await expect(page.getByTestId('staff-visit-discount-row')).toBeVisible();
}
async function present(page: Page, code: string) {
  await page.getByTestId('staff-visit-discount-row').click();
  await page.getByTestId('staff-visit-discount-kind').click();
  await page.getByTestId('staff-visit-discount-kind-coupon').click();
  await page.getByTestId('staff-visit-discount-code').fill(code);
  await page.getByTestId('staff-visit-discount-apply').click();
}

test('Wallet requires sign-in even from a direct link', async ({ page }) => {
  await page.goto('/account/wallet');
  await expect(page).toHaveURL(/\/auth(?:\?|$)/);
  await expect(page.getByTestId('wallet-code')).toHaveCount(0);
});

test('Wallet retries a failed lookup without showing a false empty state', async ({
  page,
}) => {
  const uid = 'wallet-retry-' + attemptKey(test.info());
  await seedUserProfile(uid);
  await signInAs(page, uid, [Role.Client]);
  await page.route('**/managePrepaid', (route) => route.abort('failed'));
  await page.goto('/account/wallet');
  await expect(page.getByTestId('wallet-failed')).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByTestId('wallet-empty')).toHaveCount(0);
  await expect(page.getByTestId('wallet-code')).toHaveCount(0);
  await page.unroute('**/managePrepaid');
  await page.getByTestId('wallet-refresh').click();
  await expect(page.getByTestId('wallet-empty')).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByTestId('wallet-failed')).toHaveCount(0);
  await page.getByTestId('wallet-back').click();
  await expect(page).toHaveURL(/\/account\/profile$/);
});

test('counter records a paid pair of visits, denies another guest and redeems one for the holder', async ({
  page,
  browser,
}) => {
  test.setTimeout(150000);
  const key = attemptKey(test.info());
  const uid = 'prepaid-owner-' + key,
    other = 'prepaid-other-' + key,
    admin = 'prepaid-admin-' + key;
  const appointment = 'prepaid-a-' + key,
    wrong = 'prepaid-b-' + key;
  const day = LocalDate.addDays(suiteDay(), 43);
  await seedUserProfile(uid, { firstName: 'Моника', lastName: 'Георгиева' });
  await seedUserProfile(other, { firstName: 'Рая', lastName: 'Петрова' });
  await seedUserProfile(admin, { roles: [Role.Admin] });
  const location = await seedPrepaidDesk('prepaid-' + key);
  try {
    await location.visit(appointment, uid, day + 'T11:00:00');
    await location.visit(wrong, other, day + 'T13:00:00');
    await signInAs(page, admin, [Role.Admin]);
    await openVisit(page, day, appointment, location.barberId);
    await page.getByTestId('staff-visit-client-row-' + uid).click();
    const desk = page.getByTestId('client-card');
    await desk.getByTestId('prepaid-desk').click();
    await expect(desk.getByTestId('client-intake')).toHaveCount(0);
    await desk.getByTestId('prepaid-sell-package').click();
    await expect(desk.getByTestId('prepaid-shop-value')).toHaveText(
      /Избери|Choose/,
    );
    await expect(desk.getByTestId('prepaid-service')).toBeDisabled();
    await desk.getByTestId('prepaid-shop').click();
    await page.getByTestId('prepaid-shop-' + location.locationId).click();
    await expect(desk.getByTestId('prepaid-service-value')).toHaveText(
      /Избери|Choose/,
    );
    await desk.getByTestId('prepaid-service').click();
    await page.getByTestId('prepaid-service-svc-beard').click();
    await desk.getByTestId('prepaid-units').fill('2');
    await desk.getByTestId('prepaid-amount').fill('20');
    await expect(desk.getByTestId('prepaid-method-value')).toHaveText(
      /Избери|Choose/,
    );
    await desk.getByTestId('prepaid-method').press('Enter');
    await desk.getByTestId('prepaid-EXTERNAL_CARD').click();
    await desk.getByTestId('prepaid-validity').click();
    await desk.getByTestId('prepaid-expires').click();
    await expect(desk.getByTestId('prepaid-date')).toBeVisible();
    await desk.getByTestId('prepaid-validity').click();
    await desk.getByTestId('prepaid-never').click();
    await expect(desk.getByTestId('prepaid-date')).toHaveCount(0);
    await expect(desk.getByTestId('prepaid-validity-value')).toHaveText(
      /Без срок|No expiry/,
    );
    await desk.getByTestId('prepaid-receipt').fill('SALE-' + key);
    await desk.getByTestId('prepaid-review').click();
    await desk.getByTestId('prepaid-confirm').click();
    await expect(desk.getByTestId('prepaid-success')).toBeVisible({
      timeout: 20000,
    });
    const wallet = await browser.newPage({
      baseURL: new URL(page.url()).origin,
    });
    try {
      await pinBrowserClock(wallet);
      await signInAs(wallet, uid, [Role.Client]);
      await wallet.goto('/account/profile/personal');
      await expect(wallet.getByTestId('profile-row-name')).toBeVisible();
      await expect(wallet.getByTestId('prepaid-wallet')).toHaveCount(0);
      await expect(wallet.getByTestId('profile-intake')).toHaveCount(0);
      await expect(wallet.getByTestId('wallet-code')).toHaveCount(0);
      await wallet.getByTestId('profile-personal-back').click();
      const link = wallet.getByTestId('profile-menu-client-wallet');
      await expect(link).toHaveAttribute('href', '/account/wallet');
      await link.click();
      await expect(wallet).toHaveURL(/\/account\/wallet$/);
      const visits = wallet.getByTestId('wallet-visits');
      await expect(visits).toHaveText(/·\s*2\s*$/);
      const field = wallet.getByTestId('wallet-code');
      await expect(field).toHaveText(/^PP-[0-9A-F]{20}$/);
      const code = (await field.innerText()).trim();
      await expect(desk).not.toContainText(code);
      await openVisit(page, day, wrong, location.barberId);
      await present(page, code);
      await expect(
        page.getByTestId('staff-visit-discount-code-note'),
      ).toHaveAttribute('role', 'alert');
      expect(
        await readStoredBody(Collections.Appointments, wrong),
      ).toMatchObject({ voucherRedemptions: [] });
      await openVisit(page, day, appointment, location.barberId);
      await present(page, code);
      await expect(page.getByTestId('staff-visit-discount-code')).toHaveValue(
        '',
      );
      await page.getByTestId('staff-visit-page-done').click();
      await page.getByTestId('staff-visit-save').click();
      await expect
        .poll(() => readStoredBody(Collections.Appointments, appointment), {
          timeout: 20000,
        })
        .toMatchObject({
          voucherRedemptions: [
            expect.objectContaining({
              amountCents: 1000,
              code: expect.stringMatching(/^HELD-/),
            }),
          ],
        });
      expect(
        JSON.stringify(
          await readStoredBody(Collections.Appointments, appointment),
        ),
      ).not.toContain(code);
      await wallet.getByTestId('wallet-refresh').click();
      await expect(visits).toHaveText(/·\s*1\s*$/);
      await expect(field).toHaveText(code);
      await wallet.reload();
      await expect(visits).toHaveText(/·\s*1\s*$/);
      await expect(field).toHaveText(code);
      await wallet.setViewportSize({ width: 389, height: 853 });
      await wallet.evaluate(async () => {
        document.documentElement.style.fontSize = '200%';
        await document.fonts.ready;
      });
      await expect
        .poll(() =>
          field.evaluate((element) =>
            [document.documentElement, element].every(
              (node) => node.scrollWidth <= node.clientWidth + 1,
            ),
          ),
        )
        .toBe(true);
      await wallet.getByTestId('wallet-back').click();
      await expect(link).toBeVisible();
      await expect(field).toHaveCount(0);
      await expect(wallet.locator('body')).not.toContainText(code);
    } finally {
      await wallet.close();
    }
    expect(await location.drawer()).toMatchObject({
      revision: 1,
      cashCents: 0,
      cardCents: 2000,
    });
  } finally {
    await location.cleanup();
  }
});
