import { text as downloadText } from 'node:stream/consumers';
import { expect, test } from '@playwright/test';
import { SupportProposal } from '@creativo/domains/governance/systems';
import { Role } from '@creativo/domains/identity/components';
import { seedUserProfile } from './support/seed-firestore';
import { signInAs } from './support/sign-in';

/*
 * THE SUPPORT READ-AS, END TO END (OR-24, docs/designs/support-read-as.md):
 * the vendor's sysadmin finds the shop's owner on «Поддръжка», gives a
 * reason, and lands in the app AS the owner — the banner on every page, a
 * save refused (the edge closes every write to a read-as token), and
 * «Край» ending it all at the sign-in. The owner's admin may not start one.
 */

/** A family name no other spec seeds, so the lookup finds this owner alone. */
const FAMILY = 'Четирсторасков';

test.describe('support read-as', () => {
  test('support can save only a single-use recovery proposal after reporting an unresolved incident', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const uid = 'review-support-' + test.info().testId;
    await seedUserProfile(uid, {
      roles: [Role.Sysadmin],
      firstName: 'Четирстопетдесет',
    });
    await signInAs(page, uid, [Role.Sysadmin]);
    await page.goto('/admin');
    await expect(page).toHaveURL(/\/support$/);
    await page.goto('/staff/schedule');
    await expect(page).toHaveURL(/\/forbidden$/);
    await page.goto('/admin/programs');
    await expect(page).toHaveURL(/\/forbidden$/);
    await page.goto('/support');
    await expect(page.getByTestId('support-review')).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByTestId('support-case-PAUSE')).toHaveCount(0);
    await expect(page.getByTestId('support-case-BULK')).toHaveCount(0);
    await test.step('Review the single-use proposal', async () => {
      const proposal = SupportProposal.ClientHelp;
      const section = page.getByTestId('support-case-' + proposal);
      const row = page.getByTestId('support-review-' + proposal);
      await row.click();
      const preview = section.getByTestId('review-preview');
      const recovered = section.getByTestId('review-recovered');
      const save = section.getByTestId('review-save');
      await expect(section.getByTestId('review-incidents')).toHaveValue('');
      await section.getByTestId('review-incidents').fill('4');
      await recovered.fill('5');
      await section.getByTestId('review-minutes').fill('10');
      await expect(save).toHaveCount(0);
      await recovered.fill('1');
      await expect(preview).toContainText('Само за упражнение');
      await section.getByTestId('review-observed').click();
      await expect(section.getByTestId('review-observed')).toHaveRole(
        'checkbox',
      );
      await expect(section.getByTestId('review-observed')).toBeChecked();
      await expect(preview).toContainText('Салонът има нерешени случаи');
      await recovered.fill('2');
      await expect(preview).toContainText('Само за упражнение');
      await expect(preview).toContainText('едно съобщение за възстановяване');
      await expect(preview).toContainText('нерешени 2');
      await expect(save).toHaveCount(0);
      await section.getByTestId('review-observed').click();
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        save.click(),
      ]);
      expect(download.suggestedFilename()).toBe(
        'creativo-support-' + proposal + '.txt',
      );
      const content = await downloadText(await download.createReadStream());
      expect(content.trim().split(/\r?\n/)).toEqual(
        await preview.locator('p').allInnerTexts(),
      );
      expect(content).not.toContain(uid);
      expect(content).not.toContain('Четирстопетдесет');
      await section.getByTestId('review-clear').click();
      await expect(preview).toHaveCount(0);
      await page.keyboard.press('Escape');
      await expect(section).toHaveCount(0);
      await expect(row).toBeFocused();
    });
    await expect(page.getByTestId('read-as-banner')).toHaveCount(0);
    await expect(page.getByTestId('support-find')).toBeEnabled();
  });

  test('the sysadmin reads the app as the owner — read-only, the banner on — and «Край» signs out', async ({
    page,
  }) => {
    // Two sign-ins, a lookup, a server mint and a refused save.
    test.setTimeout(120_000);
    const id = test.info().testId;
    const supportUid = `e2e-support-${id}`;
    const ownerUid = `e2e-readas-owner-${id}`;
    await seedUserProfile(ownerUid, {
      firstName: 'Александър',
      lastName: FAMILY,
      roles: [Role.Client, Role.Barber, Role.Admin],
    });
    await seedUserProfile(supportUid, {
      firstName: 'Поддръжка',
      lastName: 'Вендор',
      roles: [Role.Sysadmin],
    });
    await signInAs(page, supportUid, [Role.Sysadmin]);

    // «Поддръжка» → the one lookup sheet → the owner's row.
    await page.goto('/support');
    await page.getByTestId('support-find').click();
    await page.getByTestId('support-lookup-query').fill(FAMILY);
    const row = page.getByTestId(`support-account-${ownerUid}`);
    await expect(row).toContainText(`Александър ${FAMILY}`, {
      timeout: 30_000,
    });
    await row.click();

    // The reason, then «Започни»: the browser's one session becomes the owner's.
    await expect(page.getByTestId('read-as-start')).toBeDisabled({
      timeout: 30_000,
    });
    await page.getByTestId('read-as-reason').fill('e2e support ticket 42');
    await page.getByTestId('read-as-start').click();
    await expect(page).toHaveURL(/\/account$/, { timeout: 30_000 });

    const banner = page.getByTestId('read-as-banner');
    await expect(banner).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('read-as-title')).toContainText(
      'Действаш като',
    );
    await page.goto('/admin/team');
    await expect(page.getByTestId('admin-team-title')).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByTestId('admin-team-hours')).toHaveCount(0);
    await page.goto('/staff/schedule?view=agenda');
    await expect(page.locator('main[data-view="agenda"]')).toHaveAttribute(
      'data-load',
      'READY',
      { timeout: 30_000 },
    );
    await expect(banner).toBeVisible();
    for (const control of ['staff-till', 'staff-retail', 'staff-shift']) {
      await expect(page.getByTestId(control)).toHaveCount(0);
    }

    // The operator cannot query the wallet or see the account's codes.
    const walletReads: string[] = [];
    page.on('request', (request) => {
      if (
        request.method() === 'POST' &&
        request.url().endsWith('/managePrepaid')
      ) {
        walletReads.push(request.url());
      }
    });
    await page.goto('/account/wallet');
    await expect(banner).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('wallet-private')).toBeVisible();
    await expect(page.getByTestId('wallet-entry')).toHaveCount(0);
    await expect(page.getByTestId('wallet-code')).toHaveCount(0);
    await expect(page.getByTestId('wallet-refresh')).toHaveCount(0);
    await page.getByTestId('wallet-back').click();
    await expect(page).toHaveURL(/\/account\/profile$/);
    expect(walletReads).toEqual([]);

    // A write is refused: the profile's save goes to a callable the
    // read-as table closes.
    await page.goto('/account/profile/personal');
    await expect(banner).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('profile-row-name').click();
    await page.getByTestId('profile-first-name').fill('Променено');
    await page.getByTestId('profile-sheet-save').click();
    await expect(page.getByTestId('profile-sheet-error')).toBeVisible({
      timeout: 30_000,
    });
    // The sheet is modal — the page behind it, the banner included, waits.
    await page.getByRole('button', { name: 'Затвори' }).click();
    await expect(page.getByTestId('profile-sheet-error')).toHaveCount(0);

    // «Край»: ended on the server, signed out, at the sign-in.
    await page.getByTestId('read-as-end').click();
    await expect(page).toHaveURL(/\/auth/, { timeout: 30_000 });
    await expect(banner).toHaveCount(0);
  });

  test('the shop’s admin finds no «Поддръжка» — the page is the sysadmin’s alone', async ({
    page,
  }) => {
    const uid = `e2e-readas-admin-${test.info().testId}`;
    await seedUserProfile(uid, { roles: [Role.Admin] });
    await signInAs(page, uid, [Role.Admin]);
    await page.goto('/support');
    await expect(page).toHaveURL(/\/forbidden$/);
  });
});
