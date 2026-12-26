import { expect, test } from '@playwright/test';
import { Role } from '@creativo/domains/identity/components';
import { attemptKey } from './support/attempt-key';
import { seedUserProfile, seedWalkInRecord } from './support/seed-firestore';
import { signInAs } from './support/sign-in';

/**
 * THE CLIENT LIST (`/staff/clients`, owner ruling 2026-12-25) against the
 * real rules and the real queries: whoever works the book reads the shop's
 * records by name, finds one by the number they are reached on, and opens
 * its card with no visit behind it. Every attempt seeds its OWN walk-in (a
 * run-unique record and phone), so nothing here depends on who else is on
 * the list.
 */
test.describe('the client list', () => {
  test('a barber finds a walk-in by their number and opens their card; Back is the list', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const run = attemptKey(test.info());
    const barberUid = `e2e-clients-barber-${run}`;
    const walkIn = await seedWalkInRecord(`e2e-clients-${run}`, {
      firstName: 'Калоян',
      lastName: 'Ненов',
    });
    await seedUserProfile(barberUid, {
      firstName: 'Барбер',
      lastName: 'Салонов',
      roles: [Role.Barber],
    });
    await signInAs(page, barberUid, [Role.Barber]);

    // ── From «Профил», the first row of «Салонът» ──
    await page.goto('/account/profile');
    await page.locator('a[href="/staff/clients"]').click();
    const list = page.getByTestId('staff-clients');
    await expect(list).toHaveAttribute('data-load', 'READY', {
      timeout: 30_000,
    });

    // ── The number finds the record, and the row says who it is ──
    await page.getByTestId('staff-clients-query').fill(walkIn.dialled);
    const row = page.getByTestId(`staff-client-${walkIn.customerId}`);
    await expect(row).toContainText('Калоян Ненов', { timeout: 20_000 });
    await expect(
      page.getByTestId(`staff-client-${walkIn.customerId}-facts`),
    ).toHaveText(/Още няма посещения|No visits yet/);
    await expect(page.locator('a[data-testid^="staff-client-"]')).toHaveCount(
      1,
    );

    // ── The card, by the record; a reload brings it again ──
    await row.click();
    const card = page.getByTestId('client-card-sheet');
    await expect(card.getByTestId('client-head')).toContainText('Калоян', {
      timeout: 30_000,
    });
    await expect(page).toHaveURL(
      new RegExp(`/staff/clients\\?client=${walkIn.customerId}$`),
    );
    // Nothing on it writes to a visit: there is none.
    await expect(card.getByTestId('client-remove')).toHaveCount(0);
    await expect(card.getByTestId('client-quick-same')).toHaveCount(0);
    await page.reload();
    await expect(card.getByTestId('client-head')).toContainText('Калоян', {
      timeout: 30_000,
    });

    await page.goBack();
    await expect(page).toHaveURL(/\/staff\/clients$/);
    await expect(card).toHaveCount(0);
    await expect(list).toBeVisible();
  });

  test('a client is turned away', async ({ page }) => {
    const uid = `e2e-clients-client-${attemptKey(test.info())}`;
    await seedUserProfile(uid, { firstName: 'Клиент', lastName: 'Един' });
    await signInAs(page, uid, [Role.Client]);
    await page.goto('/staff/clients');
    await expect(page).toHaveURL(/\/forbidden$/, { timeout: 30_000 });
  });
});
