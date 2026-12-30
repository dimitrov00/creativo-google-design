import { expect, test } from '@playwright/test';
import { LocalDate } from '@creativo/domains/foundation/primitives';
import { Role } from '@creativo/domains/identity/components';
import { attemptKey } from './support/attempt-key';
import {
  seedFundedTill,
  seedUserProfile,
  seedWorkedAppointment,
} from './support/seed-firestore';
import { signInAs } from './support/sign-in';
import { pinBrowserClock, suiteDay } from './support/suite-clock';

test('an admin compares a complete service month and both register counts stay on the page', async ({
  page,
}) => {
  test.setTimeout(100_000);
  const key = attemptKey(test.info());
  const admin = 'month-admin-' + key;
  const client = 'month-client-' + key;
  const month = LocalDate.addMonths(LocalDate.startOfMonth(suiteDay()), -1);
  await seedUserProfile(admin, { roles: [Role.Admin] });
  await seedUserProfile(client, { firstName: 'Надя', lastName: 'Петрова' });
  await seedWorkedAppointment('month-bill-' + key, client, month + 'T11:00:00');
  const sent: string[] = [];
  page.on('request', (request) => {
    if (
      request.method() === 'POST' &&
      request.url().endsWith('/readTillMonth')
    ) {
      sent.push(request.postData() ?? '');
    }
  });
  await pinBrowserClock(page);
  await signInAs(page, admin, [Role.Admin]);
  await page.goto('/staff/analytics');
  await expect(page.locator('main[data-load]')).toHaveAttribute(
    'data-load',
    'READY',
    { timeout: 45_000 },
  );
  const button = page.getByTestId('till-month');
  await button.press('Enter');
  const form = page.locator('lib-till-month');
  await expect(form).toContainText(/предплатени пакети|prepaid sales/);
  await page.getByTestId('till-month-shop').click();
  await page.getByTestId('till-shop-loc-center').click();
  expect(sent).toHaveLength(0);
  await page.getByTestId('till-month-load').click();
  await expect(page.getByTestId('till-month-expected')).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByTestId('till-month-review')).toBeVisible();
  expect(sent).toHaveLength(1);
  expect(sent[0]).toContain(month);
  expect(sent[0]).toContain('loc-center');
  await expect(form).not.toContainText('Надя');
  await page.getByTestId('till-month-details').click();
  await expect(page.getByTestId('till-month-details')).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  const cash = page.getByTestId('till-month-cash');
  const card = page.getByTestId('till-month-card');
  await cash.fill('12,345');
  await card.fill('0');
  await expect(page.getByTestId('till-month-invalid')).toBeVisible();
  await cash.fill('98765,43');
  await expect(page.getByTestId('till-month-diff')).toBeVisible();
  await expect(page.getByTestId('till-month-explain')).toBeVisible();
  await button.click();
  await expect(form).toHaveCount(0);
  await button.click();
  await expect(cash).toHaveCount(0);
  await page.getByTestId('till-month-shop').click();
  await page.getByTestId('till-shop-loc-center').click();
  await page.getByTestId('till-month-load').click();
  await expect(cash).toHaveValue('');
  await expect(card).toHaveValue('');
  expect(sent).toHaveLength(2);
  expect(sent.join('')).not.toMatch(/98765|countedCash|countedCard/);
});

test('daily register differences stay visible when a later refund offsets a funded service', async ({
  page,
}) => {
  test.setTimeout(100_000);
  const key = attemptKey(test.info());
  const admin = 'register-admin-' + key;
  const client = 'register-client-' + key;
  const month = LocalDate.addMonths(LocalDate.startOfMonth(suiteDay()), -1);
  const second = LocalDate.addDays(month, 1);
  await seedUserProfile(admin, { roles: [Role.Admin] });
  await seedUserProfile(client, { firstName: 'Надя', lastName: 'Петрова' });
  const desk = await seedFundedTill('month-' + key, client, month);
  try {
    await desk.receipt(admin);
    const sent: string[] = [];
    page.on('request', (request) => {
      if (
        request.method() === 'POST' &&
        request.url().endsWith('/readTillMonth')
      )
        sent.push(request.postData() ?? '');
    });
    await pinBrowserClock(page);
    await signInAs(page, admin, [Role.Admin]);
    await page.goto('/staff/analytics');
    await expect(page.locator('main[data-load]')).toHaveAttribute(
      'data-load',
      'READY',
      { timeout: 45_000 },
    );
    await page.getByTestId('till-month').press('Enter');
    await page.getByTestId('till-month-shop').click();
    await page.getByTestId('till-shop-' + desk.locationId).click();
    const load = page.getByTestId('till-month-load');
    await load.click();
    await expect(page.getByTestId('till-month-expected')).toContainText(
      /8[.,]00/,
      { timeout: 20_000 },
    );
    await expect(page.getByTestId('till-month-deposits')).toContainText(
      /2[.,]00/,
    );
    const form = page.locator('lib-till-month');
    await expect(form).not.toContainText('Надя');
    await expect(form).not.toContainText(desk.privateSession);
    const daily = page.getByTestId('till-month-by-day');
    await daily.click();
    const cash = page.getByTestId('register-cash');
    const card = page.getByTestId('register-card');
    const confirm = page.getByTestId('register-confirm');
    const outcome = page.getByTestId('till-month-diff');
    await cash.fill('29,01');
    await expect(page.getByTestId('register-invalid')).toBeVisible();
    await expect(confirm).toHaveCount(0);
    await card.fill('0');
    await page.getByTestId('register-date').click();
    await page.getByTestId('register-pick-' + second).click();
    await expect(page.getByTestId('register-only')).toBeVisible();
    await expect(cash).toHaveValue('');
    await cash.fill('-21.01');
    await card.fill('0');
    await expect(outcome).toHaveCount(0);
    await confirm.click();
    await expect(confirm).toHaveRole('checkbox');
    await expect(confirm).toBeChecked();
    await expect(outcome).toContainText(/within 2%|до 2%/i);
    await expect(page.getByTestId('till-month-explain')).toBeVisible();
    await expect(page.getByTestId('register-diff-' + month)).toContainText(
      /21[.,]01/,
    );
    await expect(page.getByTestId('register-diff-' + second)).toContainText(
      /[-−]\s*€?\s*21[.,]01/,
    );
    await page
      .getByTestId('register-diff-' + month)
      .getByRole('button')
      .press('Enter');
    await expect(cash).toBeFocused();
    await expect(cash).toHaveValue('29,01');
    await cash.fill('30');
    await expect(outcome).toHaveCount(0);
    await expect(confirm).toHaveAttribute('aria-checked', 'false');
    await confirm.click();
    await expect(outcome).toContainText(/more than 2%|над 2%/i);
    expect(sent).toHaveLength(1);
    await load.click();
    await expect(page.getByTestId('till-month-cash')).toHaveValue('');
    await daily.click();
    await expect(cash).toHaveValue('');
    await expect(card).toHaveValue('');
    await expect(outcome).toHaveCount(0);
    expect(sent).toHaveLength(2);
    expect(sent.join('')).not.toMatch(/29,01|21[.]01|countedCash|countedCard/);
  } finally {
    await desk.cleanup();
  }
});
