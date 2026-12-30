import { text } from 'node:stream/consumers';
import { expect, test } from '@playwright/test';
import { LocalDate } from '@creativo/domains/foundation/primitives';
import { Role } from '@creativo/domains/identity/components';
import { attemptKey } from './support/attempt-key';
import { seedFundedTill, seedUserProfile } from './support/seed-firestore';
import { signInAs } from './support/sign-in';
import { pinBrowserClock, suiteDay } from './support/suite-clock';

test('admin rehearses an effective rate and exports one reconciled chair without client data', async ({
  page,
}) => {
  test.setTimeout(100_000);
  const key = attemptKey(test.info());
  const admin = 'earn-admin-' + key;
  const client = 'earn-client-' + key;
  const month = LocalDate.addMonths(LocalDate.startOfMonth(suiteDay()), -1);
  const second = LocalDate.addDays(month, 1);
  await seedUserProfile(admin, { roles: [Role.Admin] });
  await seedUserProfile(client, { firstName: 'Надя', lastName: 'Петрова' });
  const desk = await seedFundedTill('earn-' + key, client, second);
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
    await page.getByTestId('till-month-load').click();
    await expect(page.getByTestId('till-month-expected')).toContainText(
      /8[.,]00/,
      { timeout: 20_000 },
    );
    const disclosure = page.getByTestId('till-earnings');
    await disclosure.press('Enter');
    await expect(
      page.getByTestId('earn-single-barber').locator('ui-avatar'),
    ).toHaveCount(1);
    await expect(page.getByTestId('earn-barber')).toHaveCount(0);
    await expect(page.getByTestId('earn-basis-value')).toHaveText('Избери');
    await page.getByTestId('earn-basis').click();
    await expect(page.getByTestId('earn-clear-basis')).toHaveCount(0);
    await expect(page.getByTestId('earn-gross')).toBeVisible();
    await page.getByTestId('earn-gross').click();
    await page.getByTestId('earn-basis').click();
    await page.getByTestId('earn-clear-basis').click();
    await expect(page.getByTestId('earn-basis-value')).toHaveText('Избери');
    await page.getByTestId('earn-basis').click();
    await page.getByTestId('earn-net').click();
    await page.getByTestId('earn-tips').click();
    await page.getByTestId('earn-separate').click();
    await page.getByTestId('earn-tips').click();
    await page.getByTestId('earn-clear-tips').click();
    await expect(page.getByTestId('earn-tips-value')).toHaveText('Избери');
    await page.getByTestId('earn-tips').click();
    await page.getByTestId('earn-include').click();
    const rate = page.getByTestId('earn-rate-0');
    await rate.fill('101');
    await expect(page.getByTestId('earn-invalid')).toBeVisible();
    await rate.fill('37,50');
    const total = page.getByTestId('earn-total');
    await expect(total).toContainText(/3[.,]75/);
    const download = page.getByTestId('earn-export');
    await expect(download).toBeDisabled();
    await page.getByTestId('earn-add').click();
    await expect(page.getByTestId('earn-effective-1-value')).toHaveText(
      'Избери',
    );
    await page.getByTestId('earn-rate-1').fill('40');
    await expect(page.getByTestId('earn-invalid')).toBeVisible();
    await page.getByTestId('earn-effective-1').click();
    await page.getByTestId('earn-date-' + second).click();
    await expect(total).toContainText(/4[.,]00/);
    const save = async (control: string) => {
      const [downloaded] = await Promise.all([
        page.waitForEvent('download'),
        page.getByTestId(control).press('Enter'),
      ]);
      return text(await downloaded.createReadStream());
    };
    const schedule = await save('earn-save-rates');
    expect(schedule).toContain('NET_SERVICES;INCLUDE_TIPS;' + second + ';40');
    expect(schedule).not.toContain('Cents');
    await expect(page.getByTestId('earn-pay-template')).toHaveCount(0);
    await page.getByTestId('earn-undo').click();
    await expect(total).toContainText(/3[.,]75/);
    const cash = page.getByTestId('till-month-cash');
    await cash.fill('7,99');
    await page.getByTestId('till-month-card').fill('0');
    await expect(download).toBeDisabled();
    await cash.fill('8');
    await expect(download).toBeEnabled();
    const [file] = await Promise.all([
      page.waitForEvent('download'),
      download.press('Enter'),
    ]);
    expect(file.suggestedFilename()).toBe('creativo-draft-' + month + '.csv');
    const csv = await text(await file.createReadStream());
    expect(csv).toContain(
      'DRAFT;' +
        month +
        ';shop-' +
        desk.locationId +
        ';barber-' +
        desk.barberId +
        ';' +
        second,
    );
    expect(csv).toContain(';3750;1000;375;0;375');
    for (const secret of [client, desk.privateSession, desk.visitId, 'Надя'])
      expect(csv).not.toContain(secret);
    await disclosure.press('Enter');
    await expect(rate).toHaveCount(0);
    await disclosure.press('Enter');
    await expect(rate).toHaveValue('');
    await expect(total).toHaveCount(0);
    const upload = async (control: string, value: string) => {
      await expect(page.getByTestId(control)).toBeEnabled();
      const [picker] = await Promise.all([
        page.waitForEvent('filechooser'),
        page.getByTestId(control).press('Enter'),
      ]);
      await picker.setFiles({
        name: 'review.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from(value),
      });
    };
    const issue = page.getByTestId('earn-file-issue');
    await upload('earn-open-rates', schedule.replace('EUR', 'GBP'));
    await expect(issue).toBeVisible();
    await expect(rate).toHaveValue('');
    const restore = page.getByTestId('earn-restore');
    await upload('earn-open-rates', schedule);
    await expect(restore).toBeVisible();
    await page.getByTestId('earn-cancel').click();
    // The form starts empty, so waiting for an empty rate alone could
    // target the first preview again while the second file is still loading.
    await expect(restore).toHaveCount(0);
    await expect(rate).toHaveValue('');
    await upload('earn-open-rates', schedule);
    await expect(restore).toBeVisible();
    await restore.click();
    await expect(restore).toHaveCount(0);
    await expect(total).toContainText(/4[.,]00/);
    await expect(page.getByTestId('earn-rate-1')).toHaveValue('40');
    await expect(page.getByTestId('earn-reference')).toContainText(
      'barber-' + desk.barberId,
    );
    const template = await save('earn-pay-template');
    expect(template).toContain('barber-' + desk.barberId + ';\r\n');
    const result = page.getByTestId('earn-result');
    await upload('earn-compare', template);
    await expect(result).toHaveAttribute('data-match', 'false');
    await expect(page.getByTestId('earn-missing-amount')).toBeVisible();
    await expect(page.getByTestId('earn-reference')).toHaveCount(1);
    await expect(result.getByTestId('earn-reference')).toContainText(
      'barber-' + desk.barberId,
    );
    await expect(result.locator('ui-avatar')).toHaveCount(0);
    const row = template.split('\r\n')[1] ?? '';
    expect(row).toContain('shop-' + desk.locationId);
    await upload('earn-compare', template + row + '400\r\n');
    await expect(issue).toBeVisible();
    await expect(result).toHaveCount(0);
    await upload('earn-compare', template.trimEnd() + '399\r\n');
    await expect(result).toHaveAttribute('data-match', 'false');
    await expect(result).toContainText(/0[.,]01/);
    await upload('earn-compare', template.trimEnd() + '400\r\n');
    await expect(result).toHaveAttribute('data-match', 'true');
    await page.getByTestId('earn-rate-1').fill('41');
    await expect(result).toHaveCount(0);
    await upload('earn-compare', template.trimEnd() + '400\r\n');
    await expect(result).toHaveAttribute('data-match', 'false');
    await cash.fill('7,99');
    await expect(result).toHaveCount(0);
    await expect(page.getByTestId('earn-pay-template')).toHaveCount(0);
    for (const secret of [client, desk.privateSession, desk.visitId, 'Надя']) {
      expect(schedule + template).not.toContain(secret);
    }
    expect(sent).toHaveLength(1);
    expect(sent.join('')).not.toMatch(
      /percentage|commissionBasis|tipPolicy|37,50|recordedCents/,
    );
  } finally {
    await desk.cleanup();
  }
});
