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
  const label = page.locator('sc-ex-menu-in-context .ui-list-row__label');
  await expect(label).toHaveText(/\S/);
  await expect(label).toBeVisible();
  expect(
    await label.evaluate(
      (element) => element.scrollWidth <= element.clientWidth,
    ),
  ).toBe(true);
});

test('menu documentation keeps adjacent controls and navigation links easy to target', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/controls/menu');
  const sidebar = page.locator('sc-sidebar');
  const toggle = sidebar.getByRole('button', { name: 'Collapse Components' });
  const chapter = sidebar.getByRole('link', {
    name: 'Components',
    exact: true,
  });
  const preview = page
    .getByRole('radio', { name: 'Preview', exact: true })
    .first();
  for (const control of [
    toggle,
    chapter,
    preview,
    page.getByRole('link', { name: 'Trigger and items', exact: true }).first(),
  ]) {
    await expect(control).toBeVisible();
    await control.scrollIntoViewIfNeeded();
    expect(
      await control.evaluate((element) => {
        const box = element.getBoundingClientRect();
        const x = box.left + box.width / 2;
        const y = box.top + box.height / 2;
        return [-21, 21].every(
          (offset) =>
            element.contains(document.elementFromPoint(x + offset, y)) &&
            element.contains(document.elementFromPoint(x, y + offset)),
        );
      }),
    ).toBe(true);
  }
  const filter = sidebar.getByRole('searchbox');
  await filter.focus();
  await page.keyboard.press('Tab');
  await expect(
    sidebar
      .getByRole('radiogroup', { name: 'Language of the samples' })
      .getByRole('radio', { checked: true }),
  ).toBeFocused();
});
