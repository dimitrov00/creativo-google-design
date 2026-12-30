import { expect, test, type Page } from '@playwright/test';

test.use({ hasTouch: true, reducedMotion: 'reduce' });

async function openExample(page: Page, example: string) {
  const trigger = page.locator(`sc-demo sc-ex-modal-sheet-${example} > button`);
  await trigger.tap();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toHaveAttribute('aria-modal', 'true');
  const panel = dialog.locator('.ui-sheet__surface');
  await expect(panel).toBeInViewport({ ratio: 0.99 });
  await expect(dialog.locator('button[aria-expanded]')).toBeHidden();
  return { trigger, dialog, panel };
}

test('A quick picker adapts to a short phone without losing the choice or covering its actions', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto('/controls/modal-sheet');
  const example = page.locator('sc-demo sc-ex-modal-sheet-inline-title');
  const trigger = example.getByRole('button', { name: /^(Barber|Бръснар)$/ });
  await trigger.tap();
  const dialog = page.getByRole('dialog', { name: /^(Barber|Бръснар)$/ });
  const panel = dialog.locator('.ui-sheet__surface');
  const resize = dialog.getByRole('button', { name: 'Resize sheet' });
  const height = () =>
    panel.evaluate((el) => el.getBoundingClientRect().height);
  await expect.poll(height).toBeCloseTo(720 * 0.48, 0);
  await resize.tap();
  await expect.poll(height).toBeCloseTo(720 * 0.96, 0);
  await resize.tap();
  await page.setViewportSize({ width: 720, height: 320 });
  await expect(resize).toBeHidden();
  await expect.poll(height).toBeCloseTo(320 * 0.96, 0);
  await dialog.getByRole('button', { name: /Martin Iliev|Мартин Илиев/ }).tap();
  await expect(example.locator('p[scCaption]')).toContainText(
    /Martin Iliev|Мартин Илиев/,
  );
  await expect(trigger).toBeFocused();
});

for (const [width, height, large] of [
  [320, 720, 0.96],
  [1280, 800, 0.9],
] as const) {
  test(`Form, fitted filter and full-screen sheet keep distinct sizes at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/controls/modal-sheet');

    const form = await openExample(page, 'usage');
    const formHeight = () =>
      form.panel.evaluate((el) => el.getBoundingClientRect().height);
    await expect.poll(formHeight).toBeCloseTo(height * large, 0);
    await form.dialog.getByRole('textbox').fill('Alex');
    await expect.poll(formHeight).toBeCloseTo(height * large, 0);
    await page.keyboard.press('Escape');
    await expect(form.trigger).toBeFocused();

    const filter = await openExample(page, 'fitted-with-a-docked-bar');
    const switches = filter.dialog.getByRole('switch');
    await expect(switches).toHaveCount(3);
    const filterHeight = await filter.panel.evaluate(
      (el) => el.getBoundingClientRect().height,
    );
    expect(filterHeight).toBeLessThan(height * large - 1);
    await switches.first().tap();
    const apply = filter.dialog.locator('button[uiPrimaryAction]');
    await expect(apply).toBeInViewport();
    await expect(switches.last()).toBeInViewport();
    await apply.tap();
    await expect(filter.trigger).toBeFocused();

    const full = await openExample(page, 'full-screen');
    await expect
      .poll(() =>
        full.panel.evaluate((el) => {
          const { x, y, width, height } = el.getBoundingClientRect();
          return [x, y, width, height].map(Math.round);
        }),
      )
      .toEqual([0, 0, width, height]);
    await full.dialog.getByRole('button').tap();
    await expect(full.trigger).toBeFocused();
  });
}
