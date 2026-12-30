import { expect, test, type Page } from '@playwright/test';

const home =
  '/frame?persona=client&permissions=default&data=lived-in&lang=bg&theme=light&acts=#/account';

async function observeAppearances(page: Page) {
  await page.addInitScript(() => {
    document.addEventListener('animationstart', (event) => {
      if (
        !(event.target instanceof Element) ||
        !event.target.closest('lib-home-peek')
      )
        return;
      const root = document.documentElement;
      root.dataset['greetings'] = String(
        Number(root.dataset['greetings'] ?? '0') + 1,
      );
    });
  });
}

test.use({
  reducedMotion: 'no-preference',
  viewport: { width: 389, height: 853 },
  hasTouch: true,
});

test('Pip peeks just above Home, leaves, and stays away on return and reload', async ({
  page,
}) => {
  await observeAppearances(page);
  await page.goto(home);
  const peek = page.getByTestId('pip-home-peek');
  const bar = page.getByTestId('tab-bar');
  const start = page.getByTestId('tab-home');
  await expect(peek).toBeVisible();
  await expect(peek).toHaveAttribute('aria-hidden', 'true');
  await expect(peek).toHaveCSS('pointer-events', 'none');
  await expect(peek.locator('[data-gesture]')).toHaveAttribute(
    'data-gesture',
    'dapper',
  );
  await expect(bar.getByRole('link')).toHaveCount(3);
  const [cap, stage, tab] = await Promise.all([
    bar.boundingBox(),
    peek.boundingBox(),
    start.boundingBox(),
  ]);
  if (!cap || !stage || !tab) throw new Error('Missing Home greeting geometry');
  expect(Math.abs(stage.y + stage.height - cap.y)).toBeLessThan(1);
  expect(
    Math.abs(stage.x + stage.width / 2 - tab.x - tab.width / 2),
  ).toBeLessThan(1);
  await expect(page.locator('html')).toHaveAttribute('data-greetings', '1');
  await expect
    .poll(() =>
      peek.evaluate((element) => {
        const art = element.querySelector('ui-pass-companion');
        return art
          ? element.getBoundingClientRect().bottom -
              art.getBoundingClientRect().top
          : 0;
      }),
    )
    .toBeGreaterThan(20);
  await page.screenshot({ path: test.info().outputPath('greeting.png') });
  await expect(peek).toHaveCount(0);
  await page.getByTestId('tab-visits').tap();
  await expect(page.getByTestId('tab-visits')).toHaveAttribute(
    'aria-current',
    'page',
  );
  await start.tap();
  await expect(start).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('lib-home-peek')).toHaveCount(1);
  await expect(page.locator('html')).toHaveAttribute('data-greetings', '1');
  await page.reload();
  await expect(page.locator('lib-home-peek')).toHaveCount(1);
  await expect(page.locator('html')).not.toHaveAttribute('data-greetings');
  await expect(peek).toHaveCount(0);
});

test('the tab remains available during the greeting on a narrow phone', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto(home);
  await expect(page.getByTestId('pip-home-peek')).toBeVisible();
  await page.getByTestId('tab-profile').tap();
  await expect(page.getByTestId('tab-profile')).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(page.getByTestId('pip-home-peek')).toHaveCount(0);
});

test('reduced motion and the device switch suppress greetings without spending the turn', async ({
  page,
}) => {
  await observeAppearances(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(home);
  await expect(page.locator('lib-home-peek')).toHaveCount(1);
  await expect(page.getByTestId('pip-home-peek')).toHaveCount(0);
  await page.evaluate(() => localStorage.setItem('client.pip.motion', 'off'));
  await page.reload();
  await expect(page.locator('lib-home-peek')).toHaveCount(1);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(page.getByTestId('account-rhythm')).toBeVisible();
  await expect(page.locator('html')).not.toHaveAttribute('data-greetings');
  await page.evaluate(() => localStorage.removeItem('client.pip.motion'));
  await page.reload();
  await expect(page.getByTestId('pip-home-peek')).toBeVisible();
  await page.mouse.wheel(0, 160);
  await expect(page.getByTestId('pip-home-peek')).toHaveCount(0);
});
