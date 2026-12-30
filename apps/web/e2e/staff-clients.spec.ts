import { expect, test } from '@playwright/test';
import { Role } from '@creativo/domains/identity/components';
import { attemptKey } from './support/attempt-key';
import {
  customerIdsForContact,
  runPhoneOf,
  seedUserProfile,
  seedWalkInRecord,
} from './support/seed-firestore';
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
    await expect(page.getByTestId('staff-clients-import')).toHaveCount(0);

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

  test('a receptionist starts a visit for the selected walk-in and Back restores the private search', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const run = attemptKey(test.info());
    const uid = `e2e-clients-reception-${run}`;
    const walkIn = await seedWalkInRecord(`e2e-clients-book-${run}`, {
      firstName: 'Ива',
      lastName: 'Колева',
    });
    await seedUserProfile(uid, { roles: [Role.Receptionist] });
    await signInAs(page, uid, [Role.Receptionist]);
    await page.goto('/staff/clients');
    const search = page.getByTestId('staff-clients-query');
    await search.fill(walkIn.dialled);
    await page.getByTestId(`staff-client-${walkIn.customerId}`).click();
    await page.getByTestId('client-quick-book').click();
    const draft = page.getByTestId('staff-create-sheet');
    await expect(draft).toBeVisible({ timeout: 30_000 });
    await expect(
      draft.getByTestId(`staff-visit-client-row-guest-${walkIn.customerId}`),
    ).toContainText('Ива Колева');
    await expect(page).toHaveURL(/\/staff\/schedule(?:\?.*)?$/);
    expect(page.url()).not.toContain(walkIn.dialled);
    await page.goBack();
    await expect(page).toHaveURL(/\/staff\/clients$/);
    await expect(search).toHaveValue(walkIn.dialled);
    await expect(page.locator('a[data-testid^="staff-client-"]')).toHaveCount(
      1,
    );
    await page.goForward();
    await expect(page).toHaveURL(/\/staff\/schedule(?:\?.*)?$/);
    await expect(draft).toHaveCount(0);
  });

  test('an admin previews an import, approves one safe row and rechecks without duplicates', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const run = attemptKey(test.info());
    const uid = `e2e-clients-import-${run}`;
    const email = `import-${run}@example.test`;
    const family = `family-${run}@example.test`;
    await seedUserProfile(uid, { roles: [Role.Admin] });
    await signInAs(page, uid, [Role.Admin]);
    await page.goto('/staff/clients');
    await page.getByTestId('staff-clients-import').click();
    const sheet = page.getByTestId('client-import');
    await sheet
      .getByTestId('client-import-source')
      .fill(
        [
          `Ана,,${email}`,
          `Ана,,${email}`,
          `Борис,,${family}`,
          `Ива,,${family}`,
        ].join('\n'),
      );
    const submit = sheet.getByTestId('client-import-submit');
    await submit.click();
    const approve = sheet.getByTestId('client-import-select-0');
    await expect(approve).toBeVisible({ timeout: 30_000 });
    await expect(
      sheet.locator('[data-testid^="client-import-select-"]'),
    ).toHaveCount(1);
    await expect(submit).toBeDisabled();
    await approve.click();
    await submit.click();
    await expect(sheet.getByTestId('client-import-summary')).toContainText(
      /Добавени клиенти 1|Created 1/,
      { timeout: 30_000 },
    );
    await sheet.getByTestId('client-import-edit').click();
    await submit.click();
    await expect(sheet).toContainText(
      /Записът вече съществува|Already recorded/,
    );
    await expect(submit).toBeDisabled();
    await expect(sheet.getByTestId('client-import-summary')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    expect(page.url()).not.toContain(email);
    await page.getByTestId('staff-clients-query').fill(email);
    const matches = page.locator('a[data-testid^="staff-client-"]');
    await expect(matches).toHaveCount(1, { timeout: 20_000 });
    await expect(matches.first()).toContainText('Ана');
  });

  test('an admin compares a shared phone and explicitly adds email to one verified walk-in', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const uid = `e2e-review-${attemptKey(test.info())}`;
    const phone = runPhoneOf(uid);
    const email = `${uid}@example.test`;
    await seedUserProfile(uid, { roles: [Role.Admin] });
    await signInAs(page, uid, [Role.Admin]);
    await page.goto('/staff/clients');
    await page.getByTestId('staff-clients-import').click();
    const sheet = page.getByTestId('client-import');
    const source = sheet.getByTestId('client-import-source');
    const submit = sheet.getByTestId('client-import-submit');
    const select = sheet.getByTestId('client-import-select-0');
    const edit = sheet.getByTestId('client-import-edit');
    const compare = sheet.getByTestId('client-import-review-0');
    const matches = sheet.getByTestId('client-import-matches-0');
    await source.fill(`Лия,${phone},`);
    await submit.click();
    await select.click();
    await submit.click();
    await expect(sheet.getByTestId('client-import-summary')).toContainText(
      /Добавени клиенти 1|Created 1/,
      { timeout: 30_000 },
    );
    const ids = await customerIdsForContact(uid, phone);
    expect(ids).toHaveLength(1);

    await edit.click();
    await source.fill(`Иво,${phone},${email}`);
    await submit.click();
    await compare.click();
    await expect(matches).toContainText('Лия');
    await expect(select).toHaveCount(0);
    await expect(submit).toBeDisabled();

    await edit.click();
    await source.fill(`Лия,${phone},${email}`);
    await submit.click();
    await expect(compare).toBeVisible();
    await expect(select).toHaveCount(0);
    await compare.click();
    await expect(matches).toContainText(
      /Не е поискано съгласие|Photo consent not requested/,
    );
    await expect(submit).toBeDisabled();
    await select.click();
    await submit.click();
    await expect(sheet.getByTestId('client-import-summary')).toContainText(
      /добавени имейли 1|added email 1/,
      { timeout: 30_000 },
    );
    await edit.click();
    await submit.click();
    await expect(sheet).toContainText(
      /Записът вече съществува|Already recorded/,
    );
    await expect(submit).toBeDisabled();
    await compare.click();
    await expect(matches).toContainText(email);
    expect(await customerIdsForContact(uid, phone)).toEqual(ids);
    expect(page.url()).not.toContain(phone);
    expect(page.url()).not.toContain(email);
  });

  test('a client is turned away', async ({ page }) => {
    const uid = `e2e-clients-client-${attemptKey(test.info())}`;
    await seedUserProfile(uid, { firstName: 'Клиент', lastName: 'Един' });
    await signInAs(page, uid, [Role.Client]);
    await page.goto('/staff/clients');
    await expect(page).toHaveURL(/\/forbidden$/, { timeout: 30_000 });
  });
});
