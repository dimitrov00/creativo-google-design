import { expect, test, type Locator } from '@playwright/test';

test.use({ hasTouch: true, viewport: { width: 320, height: 720 } });

// The old links had three separate hit boxes even when the words ran
// together. Measure the actual text inside each one, including selected ink.
async function measure(tabs: Locator) {
  return tabs.evaluateAll((links) =>
    links.map((link) => {
      const target = link.getBoundingClientRect();
      const word = link.querySelector('.ui-tab-bar__word');
      if (!word) throw new Error('Missing tab label');
      const ink = document.createRange();
      ink.selectNodeContents(word);
      const label = ink.getBoundingClientRect();
      return {
        name: word.textContent?.trim() ?? '',
        width: target.width,
        height: target.height,
        left: label.left,
        right: label.right,
        inset: Math.min(label.left - target.left, target.right - label.right),
        lines: ink.getClientRects().length,
        visible: word.clientWidth > 1,
        font: parseFloat(getComputedStyle(word).fontSize),
      };
    }),
  );
}

async function keyboard(tab: Locator) {
  await tab.press('Enter');
  await expect(tab).toHaveAttribute('aria-current', 'page');
  await tab.focus();
  await expect(tab).toBeFocused();
  await expect(tab).toHaveCSS('outline-style', 'solid');
}

async function touch(tab: Locator) {
  await tab.tap();
  await expect(tab).toHaveAttribute('aria-current', 'page');
}

for (const [persona, route, first, second] of [
  ['client', '/account', 'home', 'visits'],
  ['owner', '/staff/schedule', 'schedule', 'analytics'],
] as const) {
  for (const [lang, theme] of [
    ['bg', 'dark'],
    ['en', 'light'],
  ] as const) {
    test(`${persona} tabs in ${lang} at 320px with normal and doubled text`, async ({
      page,
    }) => {
      await page.goto(
        `/frame?persona=${persona}&permissions=default&data=lived-in&lang=${lang}&theme=${theme}&acts=#${route}`,
      );
      const bar = page.getByTestId('tab-bar');
      const tabs = bar.getByRole('link');
      await expect(tabs).toHaveCount(3);
      await page.evaluate(() => document.fonts.ready);
      const caption = (await measure(tabs)).at(0)?.font ?? 0;
      for (const scale of [100, 200]) {
        await page.addStyleTag({
          content: `html { font-size: ${scale}% !important }`,
        });
        for (const [name, activate] of [
          [second, keyboard],
          ['profile', keyboard],
          [first, touch],
        ] as const) {
          const tab = bar.getByTestId('tab-' + name);
          await activate(tab);
          await expect(tab).toHaveAttribute('data-selected');
          await expect(bar).toBeInViewport({ ratio: 1 });
          await page.evaluate(() => document.fonts.ready);
          await page.screenshot({
            path: test.info().outputPath(`${name}-${scale}.png`),
            animations: 'disabled',
          });
          const sizes = await measure(tabs);
          expect(sizes).toHaveLength(3);
          let previousEnd = 0;
          for (const size of sizes) {
            expect(size.name).not.toBe('');
            expect(size.visible).toBe(true);
            expect(size.lines).toBe(1);
            expect(size.font).toBeCloseTo((caption * scale) / 100);
            expect(size.width).toBeGreaterThanOrEqual(44);
            expect(size.height).toBeGreaterThanOrEqual(44);
            expect(size.inset, size.name).toBeGreaterThan(0);
            expect(size.left - previousEnd, size.name).toBeGreaterThanOrEqual(
              6,
            );
            previousEnd = size.right;
            await expect(
              bar.getByRole('link', { name: size.name }),
            ).toHaveCount(1);
          }
        }
      }
      // When even a short word can't fit, the tab still has its name,
      // symbol and current-page state and remains keyboard operable.
      await page.addStyleTag({
        content: 'html { font-size: 250% !important }',
      });
      const dense = await measure(tabs);
      expect(dense).toHaveLength(3);
      for (const size of dense) {
        expect(size.visible).toBe(false);
        const link = bar.getByRole('link', { name: size.name });
        await expect(link.locator('ui-icon')).toBeVisible();
      }
      await keyboard(bar.getByTestId('tab-profile'));
    });
  }
}
