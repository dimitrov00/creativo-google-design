import { expect, test, type Page } from '@playwright/test';

const rhythm =
  '/frame?persona=owner&permissions=default&data=lived-in&lang=bg&theme=light&acts=#/admin/loyalty/rhythm';
const stops = [
  'admin-rhythm-hold-days',
  'admin-rhythm-min-gap',
  'admin-rhythm-grace',
  'admin-rhythm-row-afterMiss',
  'admin-pip-open',
];

async function reach(page: Page, id: string, key: 'Tab' | 'Shift+Tab') {
  const target = page.getByTestId(id);
  for (let count = 0; count < 20; count++) {
    await page.keyboard.press(key);
    if (await target.evaluate((el) => el === document.activeElement)) break;
  }
  await expect(target).toBeFocused();
  // Check real geometry without asking Playwright to scroll the stop into view.
  await expect
    .poll(
      () =>
        target.evaluate((el) => {
          const bounds = el.getBoundingClientRect();
          const header = document
            .querySelector('.admin-rhythm__bar')
            ?.getBoundingClientRect();
          const dock = document
            .querySelector('[data-testid="admin-rhythm-dock"]')
            ?.getBoundingClientRect();
          const tabs = document
            .querySelector('[data-testid="tab-bar"]')
            ?.getBoundingClientRect();
          const floor = Math.min(
            dock?.top ?? innerHeight,
            tabs?.top ?? innerHeight,
          );
          return bounds.top >= (header?.bottom ?? 0) && bounds.bottom <= floor;
        }),
      { message: id + ' is clear of the header, Save and tabs' },
    )
    .toBe(true);
}

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
]) {
  test(
    'Rhythm keyboard focus stays visible above Save at ' +
      viewport.width +
      'px',
    async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.goto(rhythm);
      await expect(page.getByTestId('admin-pip-open')).toBeVisible();
      await expect(page.getByTestId('admin-rhythm-dock')).toBeVisible();
      await expect(page.getByTestId('tab-bar')).toBeVisible();
      await page.getByTestId('admin-rhythm-back').focus();
      for (const id of stops) await reach(page, id, 'Tab');
      for (const id of stops.slice(0, -1).reverse())
        await reach(page, id, 'Shift+Tab');
    },
  );
}
