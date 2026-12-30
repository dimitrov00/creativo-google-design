import { expect, test } from '@playwright/test';

for (const [lang, theme, width, height] of [
  ['bg', 'light', 389, 853],
  ['en', 'dark', 768, 1024],
  ['en', 'dark', 1280, 800],
] as const) {
  test(`Personal information and Wallet open separately from Profile at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.goto(
      `/frame?persona=client&permissions=default&data=lived-in&lang=${lang}&theme=${theme}&acts=#/account/profile/personal`,
    );
    const personal = page.getByTestId('profile-page');
    await expect(personal.getByTestId('profile-row-name')).toBeVisible();
    await expect(personal.getByTestId('profile-intake')).toHaveCount(0);
    await expect(personal.getByTestId('prepaid-wallet')).toHaveCount(0);
    await expect(page.getByTestId('wallet-code')).toHaveCount(0);

    await page.screenshot({
      path: test.info().outputPath('personal.png'),
      fullPage: true,
      animations: 'disabled',
    });
    const size = await page.addStyleTag({
      content: 'html { font-size: 200% !important }',
    });
    const expectReadable = (selector: string) =>
      expect
        .poll(() =>
          page
            .locator(selector)
            .evaluateAll((nodes) =>
              nodes
                .filter(
                  (node) =>
                    node.clientWidth && node.scrollWidth > node.clientWidth + 1,
                )
                .map((node) => [
                  node.getAttribute('data-testid') ?? node.className,
                  node.textContent,
                  node.scrollWidth,
                  node.clientWidth,
                ]),
            ),
        )
        .toEqual([]);
    await expectReadable(
      '[data-testid="profile-page"], ui-sheet-header [uititle], .ui-list-row__label, .profile-edit__value',
    );
    await page.getByTestId('profile-personal-back').click();

    const label = lang === 'bg' ? 'Портфейл' : 'Wallet';
    const link = page.getByTestId('profile-menu-client-wallet');
    await expect(link).toHaveAccessibleName(label);
    await expect(link).toHaveAttribute('href', /\/account\/wallet$/);
    await expectReadable(
      '[data-testid="profile-menu-client-wallet"], [data-testid="profile-menu-destinations"] .ui-list-row__label',
    );
    await link.press('Enter');
    await expect(page.getByTestId('wallet-title')).toHaveText(label);
    await expect(personal).toHaveCount(0);
    await expect(page.getByTestId('wallet-empty')).toBeVisible();
    await expect(page.getByTestId('wallet-code')).toHaveCount(0);
    await expectReadable(
      'html, ui-sheet-header [uititle], [data-testid="wallet-title"], [data-testid="wallet-empty"], [data-testid="wallet-refresh"]',
    );
    await size.evaluate((node) => node.remove());
    await page.evaluate(async () => {
      await document.fonts.ready;
      await document.activeViewTransition?.finished;
    });
    await expect(page.getByTestId('tab-bar')).toBeVisible();
    await expect(page.getByTestId('wallet-title')).toBeInViewport();
    await expect(page.getByTestId('wallet-title')).toHaveCSS('opacity', '1');
    await expect(page.locator('ui-sheet-header [uititle]')).toHaveCSS(
      'opacity',
      '0',
    );
    await page.screenshot({
      path: test.info().outputPath('wallet.png'),
      fullPage: true,
    });
    await page.getByTestId('wallet-back').press('Enter');
    await expect(link).toBeVisible();
    await expect(page.getByTestId('wallet-title')).toHaveCount(0);
    await page.screenshot({
      path: test.info().outputPath('hub.png'),
      fullPage: true,
      animations: 'disabled',
    });
  });

  test(`an account has one identity and independent role choices at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.goto(
      `/frame?persona=owner&permissions=default&data=lived-in&lang=${lang}&theme=${theme}&acts=#/admin/team`,
    );
    await page.getByTestId('team-member-u-desk').click();
    const account = page.getByTestId('admin-team-account');
    await expect(account.locator('ui-avatar:visible')).toHaveCount(1);
    const roles = page.getByTestId('account-roles');
    await expect(roles.getByRole('checkbox')).toHaveCount(3);
    const choice = page.getByTestId('account-role-content_manager');
    await expect(choice).not.toBeChecked();
    await choice.press('Space');
    await expect(choice).toBeChecked();
    await expect(page.getByTestId('account-save')).toBeEnabled();
    await expect(page.getByTestId('account-remove')).toBeHidden();
    await choice.press('Space');
    await expect(choice).not.toBeChecked();
    await expect(page.getByTestId('account-save')).toBeHidden();
    await expect(page.getByTestId('account-remove')).toBeVisible();
    await page.addStyleTag({ content: 'html { font-size: 200% !important }' });
    await expect
      .poll(() =>
        account
          .locator('.ui-list-row__label, .ui-check-list__label')
          .evaluateAll((labels) =>
            labels
              .filter((label) => label.scrollWidth > label.clientWidth + 1)
              .map((label) => [
                label.textContent,
                label.scrollWidth,
                label.clientWidth,
                getComputedStyle(label).whiteSpace,
              ]),
          ),
      )
      .toEqual([]);
  });
}

for (const state of ['empty', 'loading', 'error'] as const) {
  test(`Wallet distinguishes ${state} on direct entry with reduced motion`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 389, height: 853 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(
      `/frame?persona=client&permissions=default&data=${state}&lang=en&theme=light&acts=#/account/wallet`,
    );
    await expect(page.getByTestId('wallet-title')).toHaveText('Wallet');
    await expect(page.getByTestId('wallet-code')).toHaveCount(0);
    if (state === 'loading') {
      await expect(page.getByText('Checking balances…')).toBeVisible();
      await expect(page.getByTestId('wallet-empty')).toHaveCount(0);
    } else {
      await expect(
        page.getByTestId(state === 'empty' ? 'wallet-empty' : 'wallet-failed'),
      ).toBeVisible();
      await expect(page.getByTestId('wallet-refresh')).toBeEnabled();
    }
    await page.getByTestId('wallet-back').click();
    await expect(page).toHaveURL(/#\/account\/profile$/);
  });
}

for (const [language, label, prompt, answer] of [
  ['bg', 'Брои се', 'Избери', 'Всяко завършено посещение'],
  ['en', 'Counts', 'Choose', 'Any completed visit'],
] as const) {
  test(`choice menu names its visible prompt and selection in ${language}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 389, height: 853 });
    await page.addInitScript((lang) => {
      localStorage.setItem('showcase-sample-language', lang);
    }, language);
    await page.goto('/controls/choice-menu');
    const trigger = (value: string) =>
      page.getByRole('button', { name: `${label}: ${value}`, exact: true });
    await expect(trigger(prompt)).toHaveText(prompt);
    await trigger(prompt).press('Enter');
    const choices = page.getByRole('menu').getByRole('menuitemradio');
    await expect(choices).toHaveCount(2);
    await expect(choices.first()).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(trigger(answer)).toHaveText(answer);
    await expect(trigger(answer)).toBeFocused();
  });
}

test('locked locations keep their explanation', async ({ page }) => {
  await page.setViewportSize({ width: 389, height: 853 });
  await page.goto('/controls/check-list');
  const group = page
    .locator('ui-check-list')
    .filter({
      has: page.getByRole('checkbox', { disabled: true, checked: true }),
    })
    .first();
  const locked = group.getByRole('checkbox').first();
  await expect(locked.locator('.ui-check-list__description')).toBeVisible();
  await expect(locked).toBeDisabled();
  await expect(locked).toBeChecked();
  const other = group.getByRole('checkbox').last();
  await other.press('Space');
  await expect(other).toBeChecked();
  await expect(locked).toBeChecked();
  await expect(group.getByRole('checkbox')).toHaveCount(2);
});
