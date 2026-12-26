import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });

test('the first menu example supports the keyboard in either sample language', async ({
  page,
}) => {
  await page.goto('/controls/menu');
  const example = page.locator('sc-ex-menu-trigger-and-items');
  const trigger = example.locator('button[uiMenuTrigger]');
  await trigger.press('Enter');
  const items = example.getByRole('menuitem');
  await expect(items).toHaveCount(3);
  await expect(items.first()).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(items.nth(1)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(example.getByRole('menu')).toBeHidden();
  await expect(trigger).toBeFocused();
  await expect(
    page.getByRole('group', { name: 'Code example' }).first(),
  ).toBeVisible();
});

test('the menu page fits a phone with text at 200%', async ({ page }) => {
  await page.goto('/controls/menu');
  await expect(page.locator('sc-ex-menu-trigger-and-items')).toBeVisible();
  const width = await page.evaluate(async () => {
    const root = document.documentElement;
    root.style.fontSize = '200%';
    await document.fonts.ready;
    return { page: root.scrollWidth, viewport: root.clientWidth };
  });
  expect(width.page).toBeLessThanOrEqual(width.viewport);
});
