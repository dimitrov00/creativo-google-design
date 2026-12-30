import { expect, test, type Locator } from '@playwright/test';
import { Role } from '@creativo/domains/identity/components';
import { attemptKey } from './support/attempt-key';
import { seedUserProfile } from './support/seed-firestore';
import { signInAs } from './support/sign-in';

async function activate(button: Locator): Promise<void> {
  await expect(button).toBeVisible({ timeout: 30_000 });
  await expect(button).toBeEnabled();
  await button.press('Enter');
}

test('an admin saves a private draft, previews both languages and withdraws a live article', async ({
  page,
  browser,
}) => {
  test.setTimeout(150_000);
  const key = attemptKey(test.info());
  const id = 'articles-' + key;
  const titleBg = 'Новини ' + key;
  const titleEn = 'News ' + key;
  const bodyBg = 'Добре дошли!\nЛятна програма.';
  const bodyEn = 'Welcome!\nSummer <b>schedule</b>.';
  await seedUserProfile(id, { roles: [Role.Admin] });
  await signInAs(page, id, [Role.Admin]);
  await page.goto('/admin/programs');
  await activate(page.getByTestId('articles-admin'));
  await activate(page.getByTestId('article-new'));
  const save = page.getByTestId('article-save');
  const review = page.getByTestId('article-review');
  await expect(save).toBeDisabled();
  await page.getByTestId('article-title-bg').fill(titleBg);
  await activate(save);
  await expect(page.getByTestId('article-saved')).toBeVisible();
  await expect(review).toBeDisabled();
  await activate(page.getByTestId('article-back'));
  const row = page.getByTestId('article-row').filter({ hasText: key });
  await activate(row);
  await expect(page.getByTestId('article-title-bg')).toHaveValue(titleBg);
  await page.getByTestId('article-title-en').fill(titleEn);
  await page.getByTestId('article-body-bg').fill(bodyBg);
  await page.getByTestId('article-body-en').fill(bodyEn);
  await expect(review).toBeDisabled();
  await activate(save);
  await activate(review);
  await expect(page.getByTestId('article-preview-en').locator('p')).toHaveText(
    bodyEn,
  );
  await expect(page.getByTestId('article-preview-bg').locator('p')).toHaveText(
    bodyBg,
  );

  const guest = await browser.newPage({
    reducedMotion: 'reduce',
    viewport: { width: 390, height: 844 },
  });
  const reader = await browser.newPage({ reducedMotion: 'reduce' });
  try {
    await guest.addInitScript(() => localStorage.setItem('ui-lang', 'en'));
    await reader.addInitScript(() => localStorage.setItem('ui-lang', 'bg'));
    const events = new URL('/events', page.url()).href;
    await Promise.all([guest.goto(events), reader.goto(events)]);
    for (const context of [guest, reader]) {
      await expect(context.getByTestId('public-articles')).toBeVisible({
        timeout: 30_000,
      });
      await expect(
        context.getByTestId('public-article').filter({ hasText: key }),
      ).toHaveCount(0);
    }
    await activate(page.getByTestId('article-confirm'));
    await expect(page.getByTestId('article-withdraw')).toBeEnabled();
    const en = guest.getByTestId('public-article').filter({ hasText: titleEn });
    const bg = reader
      .getByTestId('public-article')
      .filter({ hasText: titleBg });
    await activate(en.getByRole('button'));
    await activate(bg.getByRole('button'));
    await expect(en.locator('p')).toHaveText(bodyEn);
    await expect(en.locator('b')).toHaveCount(0);
    await expect(bg.locator('p')).toHaveText(bodyBg);
    await activate(page.getByTestId('article-withdraw'));
    await activate(page.getByTestId('article-confirm'));
    await expect(page.getByTestId('article-title-en')).toHaveValue(titleEn);
    await expect(en).toHaveCount(0);
    await expect(bg).toHaveCount(0);
    await expect(guest.getByTestId('public-articles')).toBeVisible();
    await activate(page.getByTestId('article-back'));
    await activate(row);
    await expect(page.getByTestId('article-body-en')).toHaveValue(bodyEn);
  } finally {
    await guest.close();
    await reader.close();
  }
});
