import { expect, test, type Page } from '@playwright/test';
import { DepositCall } from '@creativo/domains/booking/components';
import { BookingStatus } from '@creativo/domains/booking/primitives';
import { LocalDate } from '@creativo/domains/foundation/primitives';
import { Role } from '@creativo/domains/identity/components';
import { attemptKey } from './support/attempt-key';
import {
  readBookingStatus,
  seedPrepaidDesk,
  seedUserProfile,
} from './support/seed-firestore';
import { signInAs } from './support/sign-in';
import { suiteDay } from './support/suite-clock';

const { action, state } = DepositCall;
const checkoutReturn = '/account/appointments?deposit=return';
const open = (id: string) =>
  '/account/appointments?visit=' + encodeURIComponent(id);
const status = (page: Page, expected: DepositCall.State) =>
  expect(page.getByTestId('deposit-state')).toHaveAttribute(
    'data-state',
    expected,
    { timeout: 30_000 },
  );

/** Real emulator gateway and a separate register, shop, chair and principal for
 * every attempt. Never visit Stripe or enter payment credentials in CI. */
test('a deposit needs consent and server proof, survives a lost reply and returns on cancellation', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(180_000);
  const key = attemptKey(test.info());
  const holder = 'deposit-owner-' + key;
  const admin = 'deposit-admin-' + key;
  const appointment = 'deposit-visit-' + key;
  const day = LocalDate.addDays(suiteDay(), 45);
  await seedUserProfile(holder, { roles: [Role.Client] });
  await seedUserProfile(admin, { roles: [Role.Admin] });
  const desk = await seedPrepaidDesk('deposit-' + key);
  const staff = await browser.newPage({ baseURL });
  try {
    await desk.visit(appointment, holder, day + 'T11:00:00');
    await signInAs(page, holder, [Role.Client]);
    const starts: string[] = [];
    let webhook = '';
    await page.route('**/manageDeposit', async (route) => {
      const request = route.request();
      if (request.method() !== 'POST') return route.continue();
      const { data } = request.postDataJSON() as { data: DepositCall };
      if (data.depositAction !== action.Start) return route.continue();
      starts.push(data.operationId);
      webhook = request.url().replace(/manageDeposit$/, 'stripeTestWebhook');
      if (starts.length !== 1) return route.continue();
      // Lose the answer only after the actual operation has completed.
      const committed = await route.fetch();
      expect(committed.status()).toBe(200);
      await route.abort('failed');
    });
    await page.goto(open(appointment));
    await status(page, state.Ready);
    await expect(page.getByTestId('deposit-amount')).toContainText(/2[.,]00/);
    await page.getByTestId('deposit-start').press('Enter');
    await page.getByTestId('deposit-back').click();
    expect(starts).toHaveLength(0);
    await page.getByTestId('deposit-start').click();
    await page.getByTestId('deposit-confirm').click();
    await page.getByTestId('deposit-retry').click({ timeout: 30_000 });
    await status(page, state.Open);
    expect(starts).toHaveLength(2);
    expect(starts[0]).toBe(starts[1]);
    // The local simulator must reject even a plausible looking checkout event.
    expect(new URL(webhook).hostname).toMatch(/^(localhost|127\.0\.0\.1)$/);
    const forged = await page.request.post(webhook, {
      data: {
        type: 'checkout.session.completed',
        livemode: false,
        data: { object: { payment_status: 'paid' } },
      },
      maxRedirects: 0,
    });
    expect(forged.status()).toBe(400);
    expect(await forged.text()).toBe('');
    // A forged return only reopens the authenticated visitor's own sheet.
    await page.evaluate(
      (id) => sessionStorage.setItem('creativo.deposit.return', id),
      appointment,
    );
    await page.goto(checkoutReturn + '&success=true');
    await status(page, state.Open);
    await expect(page.getByTestId('deposit-paid')).toHaveCount(0);
    await expect(page.getByTestId('deposit-resume')).toHaveCount(0);
    await page.getByTestId('deposit-pay').click();
    await expect(page).toHaveURL(/\/account\/appointments\?deposit=return$/);
    await status(page, state.Paid);
    expect(
      await page.evaluate(() =>
        sessionStorage.getItem('creativo.deposit.return'),
      ),
    ).toBeNull();
    await expect(page.getByTestId('deposit-due')).toContainText(/8[.,]00/);
    await expect(page.getByTestId('deposit-refund')).toHaveCount(0);
    await expect(page.getByTestId('deposit-dispute')).toHaveCount(0);
    await expect(page.locator('body')).not.toContainText('checkout.stripe.com');

    await signInAs(staff, admin, [Role.Admin]);
    await staff.goto(
      '/staff/schedule?day=' + day + '&view=agenda&barber=' + desk.barberId,
    );
    await staff
      .locator('[data-row-id="' + appointment + '#' + desk.barberId + '"]')
      .click({ timeout: 30_000 });
    await status(staff, state.Paid);
    await expect(staff.getByTestId('deposit-dispute')).toBeVisible();
    const refund = staff.getByTestId('deposit-refund-amount');
    await expect(refund).toHaveValue(/2[.,]00/);
    await refund.fill('2.01');
    await expect(staff.getByTestId('deposit-refund')).toBeDisabled();
    await refund.fill('0.50');
    await staff.getByTestId('deposit-refund').click();
    await staff.getByTestId('deposit-confirm').click();
    await status(staff, state.PartiallyRefunded);
    await expect(refund).toHaveValue(/1[.,]50/);
    await page.getByTestId('deposit-refresh').click();
    await status(page, state.PartiallyRefunded);
    await expect(page.getByTestId('deposit-refunded')).toContainText(/0[.,]50/);
    await expect(page.getByTestId('deposit-due')).toContainText(/8[.,]50/);
    expect(await readBookingStatus(appointment)).toBe(BookingStatus.Confirmed);

    await page.getByTestId('appointment-cancel-trigger').click();
    await page.getByTestId('appointment-cancel-confirm').click();
    await expect
      .poll(() => readBookingStatus(appointment), { timeout: 30_000 })
      .toBe(BookingStatus.Cancelled);
    await page.goto(open(appointment));
    await expect(page.getByTestId('deposit-cancelled')).toBeVisible({
      timeout: 30_000,
    });
    await expect(async () => {
      await page.getByTestId('deposit-refresh').click();
      await expect(page.getByTestId('deposit-state')).toHaveAttribute(
        'data-state',
        state.Refunded,
      );
    }).toPass({ timeout: 30_000 });
    await expect(page.getByTestId('deposit-refunded')).toContainText(/2[.,]00/);
    await expect(page.getByTestId('deposit-start')).toHaveCount(0);
    await expect(page.getByTestId('deposit-due')).toHaveCount(0);
    expect(await desk.drawer()).toBeUndefined();
  } finally {
    await staff.close();
    await desk.cleanup();
  }
});

test('closing or expiring checkout leaves the visit recoverable, a disputed payment pauses settlement', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(180_000);
  const key = attemptKey(test.info());
  const holder = 'expiry-owner-' + key;
  const admin = 'expiry-admin-' + key;
  const appointment = 'expiry-visit-' + key;
  const day = LocalDate.addDays(suiteDay(), 46);
  await seedUserProfile(holder, { roles: [Role.Client] });
  await seedUserProfile(admin, { roles: [Role.Admin] });
  const desk = await seedPrepaidDesk('expiry-' + key);
  const staff = await browser.newPage({ baseURL });
  try {
    await desk.visit(appointment, holder, day + 'T12:00:00');
    await signInAs(page, holder, [Role.Client]);
    await page.goto(open(appointment));
    await status(page, state.Ready);
    const start = async () => {
      await page.getByTestId('deposit-start').click();
      await page.getByTestId('deposit-confirm').click();
      await status(page, state.Open);
    };
    for (const close of ['deposit-abandon', 'deposit-expire']) {
      await start();
      await page.getByTestId(close).click();
      await status(page, state.Expired);
      await expect(page.getByTestId('deposit-paid')).toHaveCount(0);
      expect(await readBookingStatus(appointment)).toBe(
        BookingStatus.Confirmed,
      );
    }
    await start();
    await page.reload();
    await status(page, state.Open);
    await page.getByTestId('deposit-pay').press('Enter');
    await expect(page).toHaveURL(/\/account\/appointments\?deposit=return$/);
    await status(page, state.Paid);

    await signInAs(staff, admin, [Role.Admin]);
    await staff.goto(
      '/staff/schedule?day=' + day + '&view=agenda&barber=' + desk.barberId,
    );
    await staff
      .locator('[data-row-id="' + appointment + '#' + desk.barberId + '"]')
      .click({ timeout: 30_000 });
    await status(staff, state.Paid);
    await staff.getByTestId('deposit-dispute').click();
    await staff.getByTestId('deposit-confirm').click();
    await status(staff, state.Disputed);
    await expect(staff.getByTestId('deposit-refund')).toHaveCount(0);
    await expect(staff.getByTestId('deposit-dispute')).toHaveCount(0);
    await page.getByTestId('deposit-refresh').click();
    await status(page, state.Disputed);
    await expect(page.getByTestId('deposit-due')).toHaveCount(0);
    await expect(page.getByTestId('deposit-resolve')).toHaveCount(0);
    await staff.getByTestId('deposit-resolve').click();
    await staff.getByTestId('deposit-confirm').click();
    await status(staff, state.Paid);
    await page.getByTestId('deposit-refresh').click();
    await status(page, state.Paid);
    await expect(page.getByTestId('deposit-due')).toContainText(/8[.,]00/);
    await expect(page.getByTestId('deposit-start')).toHaveCount(0);
    expect(await readBookingStatus(appointment)).toBe(BookingStatus.Confirmed);
    expect(await desk.drawer()).toBeUndefined();
  } finally {
    await staff.close();
    await desk.cleanup();
  }
});

test('a full refund survives a lost acknowledgement and leaves the confirmed service payable once', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const key = attemptKey(test.info());
  const holder = 'full-owner-' + key;
  const admin = 'full-admin-' + key;
  const appointment = 'full-visit-' + key;
  const day = LocalDate.addDays(suiteDay(), 47);
  await seedUserProfile(holder, { roles: [Role.Client] });
  await seedUserProfile(admin, { roles: [Role.Admin] });
  const desk = await seedPrepaidDesk('full-' + key);
  const staff = await browser.newPage({ baseURL });
  try {
    await desk.visit(appointment, holder, day + 'T11:00:00');
    await signInAs(page, holder, [Role.Client]);
    await page.goto(open(appointment));
    await status(page, state.Ready);
    await page.getByTestId('deposit-start').click();
    await page.getByTestId('deposit-confirm').click();
    await status(page, state.Open);
    await page.getByTestId('deposit-pay').click();
    await status(page, state.Paid);
    const requests: string[] = [];
    await signInAs(staff, admin, [Role.Admin]);
    await staff.route('**/manageDeposit', async (route) => {
      const request = route.request();
      if (request.method() !== 'POST') return route.continue();
      const { data } = request.postDataJSON() as { data: DepositCall };
      if (data.depositAction !== action.Refund) return route.continue();
      requests.push(data.operationId);
      if (requests.length > 1) return route.continue();
      const reply = await route.fetch();
      expect(reply.status()).toBe(200);
      await route.abort('failed');
    });
    await staff.goto(
      '/staff/schedule?day=' + day + '&view=agenda&barber=' + desk.barberId,
    );
    await staff
      .locator('[data-row-id="' + appointment + '#' + desk.barberId + '"]')
      .click({ timeout: 30_000 });
    await status(staff, state.Paid);
    await staff.getByTestId('deposit-refund').click();
    await staff.getByTestId('deposit-confirm').click();
    await staff.getByTestId('deposit-retry').click({ timeout: 30_000 });
    await status(staff, state.Refunded);
    expect(requests).toHaveLength(2);
    expect(requests[0]).toBe(requests[1]);
    await expect(staff.getByTestId('deposit-refund')).toHaveCount(0);
    await page.getByTestId('deposit-refresh').click();
    await status(page, state.Refunded);
    await expect(page.getByTestId('deposit-refunded')).toContainText(/2[.,]00/);
    await expect(page.getByTestId('deposit-due')).toContainText(/10[.,]00/);
    expect(await readBookingStatus(appointment)).toBe(BookingStatus.Confirmed);
    expect(await desk.drawer()).toBeUndefined();
  } finally {
    await staff.close();
    await desk.cleanup();
  }
});
