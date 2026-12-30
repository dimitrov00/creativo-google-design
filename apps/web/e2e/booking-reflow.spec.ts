import { devices, expect, test } from '@playwright/test';
import { DEV_CHAIR } from './support/appointment-seed-document';
import { pinTheme } from './support/theme';

test.use({
  ...devices['Pixel 7'],
  viewport: { width: 390, height: 844 },
  reducedMotion: 'reduce',
});

for (const language of ['bg', 'en'] as const) {
  test(`service names, prices and actions fit 200% text in ${language}`, async ({
    page,
  }) => {
    await pinTheme(page, language === 'bg' ? 'light' : 'dark');
    await page.addInitScript((lang) => {
      localStorage.setItem('ui-lang', lang);
    }, language);
    await page.goto('/book');
    await page
      .locator(
        `[data-testid="booking-location-row"][data-location="${DEV_CHAIR.locationId}"]`,
      )
      .click();
    await page.getByTestId('booking-location-continue').click();
    const service = page.getByTestId(`service-card-${DEV_CHAIR.serviceId}`);
    await expect(service).toBeVisible();
    await page.evaluate(async () => {
      document.documentElement.style.fontSize = '200%';
      await document.fonts.ready;
    });
    await service.focus();
    await page.keyboard.press('Enter');
    await page.getByTestId('booking-barber-menu').click();
    await page.getByTestId(`booking-barber-${DEV_CHAIR.barberId}`).click();
    await page.getByTestId('booking-add-to-bag').click();
    await expect(page.getByTestId('booking-bag-count')).toHaveText('1');

    const forward = page.getByTestId('booking-services-continue');
    const guest = page.getByTestId('booking-add-guest');
    const bag = page.getByTestId('booking-bag-trigger');
    await expect(forward).toHaveText(language === 'bg' ? 'Напред' : 'Continue');
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await expect(service).toBeVisible();
      const bounds = await page.evaluate(() => {
        const root = document.documentElement;
        return { width: root.scrollWidth, viewport: root.clientWidth };
      });
      expect(bounds.width).toBeLessThanOrEqual(bounds.viewport);

      // Check the rendered words, not only the grid's own bounding box.
      // A caption clipped inside a photo can leave page width unchanged.
      const cards = page.getByTestId('booking-catalog').getByRole('button');
      await expect(cards.first()).toBeVisible();
      const clipped = await cards.evaluateAll((elements) =>
        elements
          .filter((element) => {
            const box = element.getBoundingClientRect();
            const text = document.createTreeWalker(
              element,
              NodeFilter.SHOW_TEXT,
            );
            const range = document.createRange();
            while (text.nextNode()) {
              if (!text.currentNode.textContent?.trim()) continue;
              range.selectNodeContents(text.currentNode);
              for (const rect of range.getClientRects()) {
                if (
                  rect.left < box.left - 1 ||
                  rect.right > box.right + 1 ||
                  rect.top < box.top - 1 ||
                  rect.bottom > box.bottom + 1
                )
                  return true;
              }
            }
            return false;
          })
          .map((element) => element.textContent),
      );
      expect(clipped).toEqual([]);
      for (const action of [guest, bag, forward]) {
        await expect(action).toBeInViewport({ ratio: 1 });
        expect(
          await action.evaluate((el) => el.scrollWidth <= el.clientWidth),
        ).toBe(true);
      }
    }

    await guest.focus();
    await page.keyboard.press('Tab');
    await expect(bag).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(forward).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('booking-machine')).toHaveAttribute(
      'data-state',
      'schedule',
    );
  });
}
