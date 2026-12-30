import { expect, test, type Page } from '@playwright/test';

// The same tab carries the local shop journal across persona changes.
const owner =
  '/frame?persona=owner&permissions=default&data=lived-in&lang=bg&theme=light#/admin/loyalty/rhythm';
const client =
  '/frame?persona=client&permissions=default&data=lived-in&lang=bg&theme=light#/account/loyalty';

async function edit(page: Page) {
  await page.goto(owner);
  await page.getByTestId('admin-pip-open').click();
  await expect(page.getByTestId('admin-pip-mode')).toBeVisible();
}

async function expectPreviews(page: Page) {
  const poses = page.locator(
    '#admin-pip-sheet [data-thumbnail] .ui-pass-companion__pose',
  );
  await expect(poses).toHaveCount(5);
  await expect
    .poll(() =>
      poses.evaluateAll((nodes) =>
        nodes.every(
          (node) =>
            node.clientWidth > 30 &&
            node.clientHeight > 30 &&
            getComputedStyle(node).backgroundImage !== 'none',
        ),
      ),
    )
    .toBe(true);
}

async function changeMode(page: Page, mode: 'automatic' | 'fixed' | 'off') {
  await page.getByTestId('admin-pip-mode').click();
  await page.getByTestId('admin-pip-' + mode).click();
}

async function save(page: Page) {
  await page.getByTestId('admin-pip-save').click();
  await expect(page.getByTestId('admin-pip-saved')).toBeVisible();
  await expect(page.getByTestId('admin-pip-mode')).toHaveCount(0);
}

async function checkClient(page: Page, look: string | null) {
  await page.goto(client);
  const pip = page.getByTestId('client-pass-companion');
  await expect(page.getByTestId('client-pass-figure')).toHaveText('358');
  await expect(page.getByTestId('client-pass-detail')).toContainText('608');
  await expect(page.getByTestId('pip-meter')).toHaveCount(0);
  if (look === null) {
    await expect(page.getByTestId('client-loyalty-rhythm')).toBeVisible();
    await expect(pip).toHaveCount(0);
    await page.getByTestId('loyalty-guide-points').click();
    await expect(page.getByTestId('loyalty-guide-points-body')).toBeVisible();
    return;
  }
  await expect(pip).toHaveAttribute('data-look', look);
  await pip.click();
  const sheet = page.getByTestId('companion-guide');
  await expect(sheet).toBeVisible();
  await expect(page.getByTestId('companion-preview')).toHaveAttribute(
    'data-look',
    look,
  );
  await expect(sheet).not.toContainText(/\d|нова визия/);
  await expect(sheet.locator('[data-thumbnail]')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(pip).toBeFocused();
}

test('Admin publishes changed thresholds, a fixed style and Off without changing the client wallet', async ({
  page,
}) => {
  await page.setViewportSize({ width: 389, height: 853 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await edit(page);
  const golden = page.getByTestId('admin-pip-golden');
  await expect(golden).toHaveValue('1000');
  await expectPreviews(page);
  await page.screenshot({
    path: test.info().outputPath('admin-automatic.png'),
  });
  await golden.fill('500');
  await expect(page.getByTestId('admin-pip-invalid')).toBeVisible();
  await expect(page.getByTestId('admin-pip-save')).toBeDisabled();
  await page.getByTestId('admin-pip-awake').fill('10');
  await page.getByTestId('admin-pip-styled').fill('90');
  await page.getByTestId('admin-pip-dapper').fill('450');
  await golden.fill('608');
  await save(page);
  await checkClient(page, 'golden');

  await edit(page);
  for (const [field, value] of [
    ['awake', '10'],
    ['styled', '90'],
    ['dapper', '450'],
    ['golden', '608'],
  ] as const) {
    await expect(page.getByTestId('admin-pip-' + field)).toHaveValue(value);
  }
  await changeMode(page, 'fixed');
  await page.getByTestId('admin-pip-look-sleeping').click();
  await expect(page.getByTestId('admin-pip-look-sleeping')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expectPreviews(page);
  await page.screenshot({ path: test.info().outputPath('admin-fixed.png') });
  await save(page);
  await checkClient(page, 'sleeping');

  await edit(page);
  await changeMode(page, 'off');
  await save(page);
  await checkClient(page, null);

  await edit(page);
  await changeMode(page, 'automatic');
  await expect(golden).toHaveValue('608');
  await save(page);
  await checkClient(page, 'golden');
});

test('Admin can keep editing or discard a draft at 320px with large text', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await edit(page);
  await page.addStyleTag({ content: 'html { font-size: 200% !important }' });
  const awake = page.getByTestId('admin-pip-awake');
  await awake.fill('65');
  await page.locator('#admin-pip-sheet button[data-role="close"]').click();
  await page.getByTestId('admin-pip-keep').click();
  await expect(page.getByTestId('admin-pip-keep')).toHaveCount(0);
  await expect(page.getByTestId('admin-pip-save')).toBeInViewport({ ratio: 1 });
  await expect(awake).toHaveValue('65');
  await expectPreviews(page);
  await awake.scrollIntoViewIfNeeded();
  await expect(awake).toBeInViewport();
  await page.screenshot({
    path: test.info().outputPath('admin-large-text.png'),
  });
  expect(
    await page.getByTestId('admin-pip-mode').evaluate((el) => {
      const body = el.closest('.modal-sheet__scroll');
      return !!body && body.scrollWidth <= body.clientWidth + 1;
    }),
  ).toBe(true);
  await page.locator('#admin-pip-sheet button[data-role="close"]').click();
  await page.getByTestId('admin-pip-confirm-discard').click();
  await expect(page.getByTestId('admin-pip-open')).toBeFocused();
  await page.getByTestId('admin-pip-open').click();
  await expect(awake).toHaveValue('1');
});

for (const look of ['sleeping', 'awake', 'styled', 'dapper', 'golden']) {
  test(
    'Home greets the client in the shop’s fixed look • ' + look,
    async ({ page }) => {
      await page.setViewportSize({ width: 389, height: 853 });
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await edit(page);
      await changeMode(page, 'fixed');
      await page.getByTestId('admin-pip-look-' + look).click();
      await save(page);
      await page.goto(client.replace('/account/loyalty', '/account'));
      const peek = page.getByTestId('pip-home-peek');
      const gesture = peek.locator('[data-gesture]');
      await expect(gesture).toHaveAttribute('data-gesture', look);
      await expect(gesture.locator('[data-thumbnail]')).toHaveAttribute(
        'data-look',
        look,
      );
      await expect(gesture).toHaveCSS('animation-name', /home-greeting/);
      await expect
        .poll(
          () =>
            gesture.evaluate((el) => {
              const t = el
                .getAnimations()[0]
                ?.effect?.getComputedTiming().progress;
              return (
                !!t &&
                t >= 0.3 &&
                !!getComputedStyle(el).getPropertyValue('--greeting')
              );
            }),
          { intervals: [40] },
        )
        .toBe(true);
      await page.screenshot({
        path: test.info().outputPath('peek-' + look + '.png'),
      });
      await expect(peek).toHaveCount(0);
      await expect(page.getByTestId('tab-home')).toHaveAttribute(
        'aria-current',
        'page',
      );
    },
  );
}

test('English editor preserves a new milestone when hiding Pip and restoring By points', async ({
  page,
}) => {
  await page.setViewportSize({ width: 768, height: 960 });
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' });
  const english = owner.replace('lang=bg&theme=light', 'lang=en&theme=dark');
  await page.goto(english);
  await page.getByTestId('admin-pip-open').click();
  const milestone = page.getByTestId('admin-pip-golden');
  await milestone.fill('1000001');
  await expect(page.getByTestId('admin-pip-save')).toBeDisabled();
  await milestone.fill('1000000');
  await changeMode(page, 'off');
  await expect(milestone).toHaveValue('1000000');
  await page.screenshot({ path: test.info().outputPath('admin-off-en.png') });
  await save(page);
  await checkClient(page, null);
  await page.goto(english);
  await page.getByTestId('admin-pip-open').click();
  await expect(page.getByTestId('admin-pip-mode')).toContainText('Off');
  await changeMode(page, 'automatic');
  await expect(milestone).toHaveValue('1000000');
  await save(page);
  await checkClient(page, 'dapper');
});
