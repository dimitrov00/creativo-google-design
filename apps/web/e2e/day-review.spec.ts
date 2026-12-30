import { text as downloadText } from 'node:stream/consumers';
import { expect, test } from '@playwright/test';
import { LocalDate, Weekday } from '@creativo/domains/foundation/primitives';
import { Role } from '@creativo/domains/identity/components';
import { attemptKey } from './support/attempt-key';
import {
  readAppointmentsOwnedBy,
  removeAppointment,
  seedUpcomingAppointment,
  seedUserProfile,
} from './support/seed-firestore';
import { shopToday } from './support/shop-clock';
import { signInAs } from './support/sign-in';

test('the desk resolves a missed guest and a served client on the same chair', async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  const run = attemptKey(test.info());
  const client = `client-close-${run}`;
  const staff = `desk-close-${run}`;
  const id = `visit-close-${run}`;
  let date = LocalDate.addDays(shopToday(), -8);
  while (LocalDate.weekday(date) !== Weekday.Mon)
    date = LocalDate.addDays(date, -1);

  await seedUserProfile(client, { firstName: 'Lynn', lastName: 'Walker' });
  await seedUserProfile(staff, {
    firstName: 'Chris',
    lastName: 'Desk',
    roles: [Role.Receptionist],
  });
  await seedUpcomingAppointment(id, client, `${date}T10:00:00`, 'ivan', true);
  try {
    await signInAs(page, staff, [Role.Receptionist]);
    // Both clients are on Ivan's chair. Keep both desks scoped to this
    // chair so another shop adding a barber does not intentionally cancel
    // the second desk's stale-payment confirmation during the conflict.
    await page.goto(`/staff/schedule?day=${date}&view=agenda&barber=ivan`);
    const review = page.getByTestId('staff-day-review');
    await expect(review).toBeVisible({ timeout: 30_000 });
    await review.click();
    const rows = page.locator(
      `[data-testid="staff-review-item"][data-appointment-id="${id}"]`,
    );
    await expect(rows).toHaveCount(2);
    const guest = rows.filter({ hasText: 'Alex' });
    await guest.click();
    await page.getByTestId('staff-review-skip').click();
    await expect(rows).toHaveCount(2);
    await guest.click();
    await page.getByTestId('staff-review-missed').click();
    await expect(rows).toHaveCount(1, { timeout: 20_000 });
    await expect(guest).toHaveCount(0);
    await rows.first().click();
    await page.getByTestId('staff-review-worked').click();
    await expect
      .poll(() => readAppointmentsOwnedBy(client), { timeout: 20_000 })
      .toMatchObject([
        {
          id,
          bookingStatus: 'COMPLETED',
          seats: [
            { attendanceState: 'WORKED' },
            { attendanceState: 'NO_SHOW' },
          ],
        },
      ]);
    // Independent sessions for the other roles. Both see the same visit.
    // The barber has no money controls and the client sees their own service.
    const chair = await browser.newPage();
    const barber = 'chair-' + run;
    await seedUserProfile(barber, { roles: [Role.Barber] });
    await signInAs(chair, barber, [Role.Barber]);
    await chair.goto(page.url());
    await expect(chair.locator(`[data-row-id="${id}#ivan"]`)).toBeVisible({
      timeout: 20_000,
    });
    await expect(chair.getByTestId('staff-till')).toHaveCount(0);
    await expect(chair.getByTestId('staff-shift')).toHaveCount(0);
    await chair.close();
    const holder = await browser.newPage();
    await signInAs(holder, client, [Role.Client]);
    await holder.goto('/account/appointments');
    const history = holder.locator(
      `[data-testid="appointment-row"][data-appointment-id="${id}"]`,
    );
    await expect(history).toHaveAttribute('data-status', 'COMPLETED', {
      timeout: 20_000,
    });
    await history.click();
    await expect(holder.locator('#appointment-visit-title')).toBeVisible();
    await expect(holder.getByTestId('staff-till')).toHaveCount(0);
    await holder.close();
    await page.reload();
    await expect(page.locator(`[data-row-id="${id}#ivan"]`)).toBeVisible({
      timeout: 20_000,
    });
    if (await review.isVisible()) await review.click();
    await expect(rows).toHaveCount(0);

    // Check an external sale on the survivor only. Opening a completed visit
    // has no payment effect. Another tab cannot settle yesterday's bill twice.
    await page.getByTestId('staff-till').click();
    const item = page.locator(
      `[data-testid="staff-till-item"][data-appointment-id="${id}"]`,
    );
    await expect(item).toHaveAttribute('data-paid', 'false', {
      timeout: 20_000,
    });
    await expect(item).not.toContainText('Alex');
    const other = await browser.newPage();
    const colleague = `desk-check-${run}`;
    await seedUserProfile(colleague, { roles: [Role.Admin] });
    await signInAs(other, colleague, [Role.Admin]);
    await other.goto(page.url());
    await other.getByTestId('staff-till').click();
    await other
      .locator(`[data-testid="staff-till-item"][data-appointment-id="${id}"]`)
      .click();
    await item.click();
    await page.getByTestId('staff-till-cash').click();
    await expect(item).toHaveAttribute('data-paid', 'true', {
      timeout: 20_000,
    });
    await other.getByTestId('staff-till-card').click();
    await expect(other.getByTestId('staff-till-failed')).toContainText(
      /обнови|refresh/i,
      { timeout: 20_000 },
    );
    await other.close();
    const read = page.locator(
      '[data-testid="staff-shift-read"][data-shop="loc-center"]',
    );
    await page.getByTestId('staff-shift').click();
    await read.click();
    const sheet = read.locator('xpath=ancestor::lib-shift-close');
    await expect(sheet.getByTestId('staff-shift-expected')).toBeVisible();
    await sheet.getByTestId('staff-shift-cash').fill('10');
    await item.click();
    await page.getByTestId('staff-till-undo').click();
    await expect(item).toHaveAttribute('data-paid', 'false', {
      timeout: 20_000,
    });
    await expect(sheet.getByTestId('staff-shift-expected')).toHaveCount(0);
    await expect(item).toContainText(
      /грешен начин на плащане|wrong payment method/i,
    );
    const historyButton = page.locator(
      `[data-testid="staff-till-history"][data-appointment-id="${id}"]`,
    );
    const events = page.getByTestId('staff-till-receipt');
    await historyButton.click();
    await expect(events).toHaveCount(2, { timeout: 20_000 });
    await expect(events.first()).toContainText(/[-−]10[.,]00/);
    await expect(events.last()).toContainText(/в брой|cash/i);
    await item.click();
    await page.getByTestId('staff-till-card').click();
    await expect(item).toHaveAttribute('data-paid', 'true', {
      timeout: 20_000,
    });
    await page.reload();
    await page.getByTestId('staff-till').click();
    await expect(item).toContainText(/карта|card/i, { timeout: 20_000 });
    await expect(page.getByTestId('staff-till-total')).toBeVisible();
    await historyButton.click();
    await expect(events).toHaveCount(3, { timeout: 20_000 });
    await expect(events.first()).toContainText(/карта|card/i);
    await expect(events.nth(1)).toContainText(
      /грешен начин на плащане|wrong payment method/i,
    );
    await expect(events.last()).toContainText(/в брой|cash/i);
    await expect(page.getByTestId('staff-till-receipts')).not.toContainText(
      staff,
    );

    // A prior service date belongs to today's open register. A disagreement
    // needs an explicit reason and leaves an immutable close on reload.
    await page.getByTestId('staff-shift').click();
    await read.click();
    await expect(sheet.getByTestId('staff-shift-expected')).toContainText(
      /10[.,]00/,
    );
    await sheet.getByTestId('staff-shift-cash').fill('0');
    await sheet.getByTestId('staff-shift-card').fill('10,000');
    await expect(sheet.getByTestId('staff-shift-close')).toHaveCount(0);
    await sheet.getByTestId('staff-shift-card').fill('10.00');
    await expect(sheet.getByTestId('staff-shift-diff')).toContainText(
      /съвпадат|match/i,
    );
    await sheet.getByTestId('staff-shift-card').fill('9,50');
    await expect(sheet.getByTestId('staff-shift-diff')).toContainText(
      /[-−]0[.,]50/,
    );
    await sheet.getByTestId('staff-shift-close').click();
    await page.getByTestId('staff-shift-review').click();
    const receipt = sheet.getByTestId('staff-shift-receipt');
    await expect(receipt).toContainText(/[-−]0[.,]50/, { timeout: 20_000 });
    const text = await receipt.textContent();
    await page.reload();
    await page.getByTestId('staff-shift').click();
    await read.click();
    await expect(receipt).toHaveText(text ?? '');
    await expect(sheet.getByTestId('staff-shift-close')).toHaveCount(0);

    // Reconcile the journal against the immutable service entries. Even a
    // matching file must leave the separately counted €0.50 shortfall intact.
    const statement = receipt.getByTestId('register-statement');
    await expect(statement).toBeVisible();
    await statement.press('Enter');
    await expect(statement).toHaveAttribute('aria-expanded', 'true');
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 20_000 }),
      receipt.getByTestId('register-template').press('Enter'),
    ]);
    const template = await downloadText(await download.createReadStream());
    const register = template.trim().split('\n')[1]?.split(';')[0];
    expect(register).toContain('loc-center');
    await receipt.getByTestId('register-file').setInputFiles({
      name: 'journal.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(
        [
          'register;receipt;tender;amountCents',
          register + ';A1;CASH;1000',
          register + ';A2;CASH;-1000',
          register + ';A3;EXTERNAL_CARD;1000',
        ].join('\n'),
      ),
    });
    await expect(receipt.getByTestId('register-result')).toHaveAttribute(
      'data-match',
      'true',
    );
    await expect(receipt).toContainText(/[-−]0[.,]50/);
    await expect(sheet.getByTestId('staff-shift-close')).toHaveCount(0);
  } finally {
    await removeAppointment(id);
  }
});
