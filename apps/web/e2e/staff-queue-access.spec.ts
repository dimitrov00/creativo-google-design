import { expect, test } from '@playwright/test';
import { Role } from '@creativo/domains/identity/components';
import { expectNoAxeViolations } from '@creativo/shared/axe-scan';
import { attemptKey } from './support/attempt-key';
import { seedUserProfile } from './support/seed-firestore';
import { signInAs } from './support/sign-in';

/** Exercise the desk menu without issuing a ticket. Opening the menu by
 * touch and then activating an item by keyboard must work on a small device. */
for (const theme of ['light', 'dark'] as const) {
  test(
    'an admin opens and dismisses the walk-in sheet on a narrow phone in ' +
      theme,
    async ({ page }) => {
      await page.emulateMedia({ colorScheme: theme });
      await page.setViewportSize({ width: 390, height: 844 });
      const uid = 'queue-admin-' + attemptKey(test.info());
      const roles = [Role.Barber, Role.Admin] as const;
      await seedUserProfile(uid, { roles });
      await signInAs(page, uid, roles);
      await page.goto('/staff/schedule?view=agenda');
      const trigger = page.getByTestId('staff-add-trigger');
      await trigger.click();
      const item = page.getByTestId('staff-add-queue');
      await expect(item).toBeVisible();
      if (theme === 'light') await item.press('Enter');
      else await item.click();
      const sheet = page.getByTestId('walk-in-queue');
      await expect(sheet).toBeVisible({ timeout: 30_000 });
      await expect(sheet.getByTestId('queue-add')).toBeEnabled({
        timeout: 30_000,
      });
      // Measure the enabled picker once its ink has settled. The sheet's
      // scroll-linked animations may never finish while it stays open.
      const picker = sheet.getByTestId('queue-location');
      await expect(picker).toBeEnabled();
      const value = sheet.getByTestId('queue-location-value');
      await expect(value).toBeVisible();
      const ink = () => value.evaluate((node) => getComputedStyle(node).color);
      await expect
        .poll(async () => {
          const before = await ink();
          // Two readings a transition apart, as in settleShowcasePage.
          // eslint-disable-next-line playwright/no-wait-for-timeout
          await page.waitForTimeout(120);
          return before === (await ink());
        })
        .toBe(true);
      await expectNoAxeViolations(page, {
        include: '[data-testid="walk-in-queue"]',
      });
      await page.keyboard.press('Escape');
      await expect(sheet).toHaveCount(0);
      await expect(trigger).toBeFocused();
    },
  );
}
