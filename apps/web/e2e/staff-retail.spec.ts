import { expect, test, type Page } from '@playwright/test';
import { RetailCall } from '@creativo/domains/booking/components';
import { Role } from '@creativo/domains/identity/components';
import { attemptKey } from './support/attempt-key';
import {
  removeUserProfile,
  seedRetailDesk,
  seedUserProfile,
} from './support/seed-firestore';
import { signInAs } from './support/sign-in';

test('a barber receives and counts stock without seeing the desk sale, return or till', async ({
  page,
  browser,
}) => {
  test.setTimeout(150_000);
  const key = 'barber-' + attemptKey(test.info());
  const barber = 'stock-' + key;
  const seller = 'seller-' + key;
  const client = 'client-' + key;
  const cashier = await browser.newPage();
  let desk: Awaited<ReturnType<typeof seedRetailDesk>> | undefined;
  try {
    await seedUserProfile(client, { firstName: 'Надя', lastName: 'Иванова' });
    desk = await seedRetailDesk(key, client);
    const { date, locationId, barberId, visitId } = desk;
    await seedUserProfile(barber, {
      roles: [Role.Barber],
      linkedBarberId: barberId,
    });
    await seedUserProfile(seller, { roles: [Role.Receptionist] });
    const open = async (viewer: Page) => {
      await viewer.goto(
        '/staff/schedule?day=' + date + '&view=agenda&barber=' + barberId,
      );
      await viewer
        .getByTestId('staff-retail')
        .press('Enter', { timeout: 30_000 });
      await expect(viewer.getByTestId('retail-register')).toBeEnabled({
        timeout: 20_000,
      });
      await viewer.getByTestId('retail-register').press('Enter');
      await viewer
        .getByTestId('retail-register-' + locationId + '-EUR')
        .click();
      await expect(viewer.getByTestId('retail-register-value')).toContainText(
        /Тестова каса|Stock test/,
      );
    };
    const confirm = async (units: string) => {
      await page.getByTestId('retail-units').fill(units);
      await page.getByTestId('retail-review').press('Enter');
      await page.getByTestId('retail-confirm').click();
    };
    await signInAs(page, barber, [Role.Barber]);
    await open(page);
    await expect(page.getByTestId('retail-empty')).toBeVisible();
    await expect(page.getByTestId('staff-till')).toHaveCount(0);
    await expect(page.getByTestId('staff-shift')).toHaveCount(0);
    await page.getByTestId('retail-code').fill('CLAY');
    await page.getByTestId('retail-price').fill('12,50');
    await confirm('5');
    const product = page.getByTestId('retail-product-CLAY');
    await expect(product).toContainText(/5 бр|5 on hand/);
    expect(await desk.drawer()).toBeUndefined();

    await signInAs(cashier, seller, [Role.Receptionist]);
    await open(cashier);
    await expect(cashier.getByTestId('retail-product-CLAY')).toBeVisible();
    await cashier.getByTestId('retail-mode').press('Enter');
    await cashier.getByTestId('retail-sell').click();
    await cashier.getByTestId('retail-product-CLAY').press('Enter');
    await cashier.getByTestId('retail-visit').press('Enter');
    await cashier.getByTestId('retail-visit-' + visitId).click();
    await cashier.getByTestId('retail-units').fill('1');
    await cashier.getByTestId('retail-review').press('Enter');
    await cashier.getByTestId('retail-card').click();
    await expect(cashier.getByTestId('retail-refund')).toBeVisible();
    const paid = await desk.drawer();
    expect(paid).toMatchObject({ cardCents: 1250, changes: 1 });

    await page.getByTestId('retail-refresh').press('Enter');
    await expect(product).toContainText(/4 бр|4 on hand/);
    await expect(page.getByTestId('retail-history-1')).toBeVisible();
    for (const id of ['history-2', 'refund', 'reference', 'lookup'])
      await expect(page.getByTestId('retail-' + id)).toHaveCount(0);
    await page.getByTestId('retail-mode').press('Enter');
    await expect(page.getByTestId('retail-count')).toBeVisible();
    await expect(page.getByTestId('retail-sell')).toHaveCount(0);
    await expect(page.getByTestId('retail-return')).toHaveCount(0);
    await page.getByTestId('retail-count').click();
    await product.press('Enter');
    await confirm('3');
    await expect(product).toContainText(/3 бр|3 on hand/);
    await expect(page.getByTestId('retail-history-2')).toHaveCount(0);
    expect(await desk.movements()).toHaveLength(3);
    expect(await desk.drawer()).toEqual(paid);
  } finally {
    await cashier.close();
    await desk?.cleanup({ removeIsolatedCustomer: true });
    await Promise.all([barber, seller, client].map(removeUserProfile));
  }
});

test('stock follows an external sale and its partial return exactly once, leaving the worked visit intact', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const run = attemptKey(test.info());
  const staff = 'stock-desk-' + run;
  const client = 'stock-client-' + run;
  const roles = [Role.Receptionist] as const;
  await seedUserProfile(staff, { roles });
  await seedUserProfile(client, { firstName: 'Мая', lastName: 'Стоянова' });
  const desk = await seedRetailDesk(run, client);
  const original = await desk.visit();
  const code = 'BALM-01';
  const pick = async (control: string, option: string) => {
    await page.getByTestId('retail-' + control).click();
    await page.getByTestId('retail-' + option).click();
  };
  const open = async () => {
    await page.getByTestId('staff-retail').click({ timeout: 30_000 });
    await pick('register', 'register-' + desk.locationId + '-EUR');
    await expect(page.getByTestId('retail-register-value')).toContainText(
      'Тестова каса',
    );
  };
  const product = page.getByTestId('retail-product-' + code);
  const units = page.getByTestId('retail-units');
  const review = page.getByTestId('retail-review');
  const apply = async (n: string) => {
    await units.fill(n);
    await review.press('Enter');
    await page.getByTestId('retail-confirm').click();
  };
  const saleIds: string[] = [];
  let newChair: Awaited<ReturnType<typeof seedRetailDesk>> | undefined;
  try {
    await signInAs(page, staff, roles);
    await page.route('**/manageRetail', async (route) => {
      const request = route.request();
      if (request.method() !== 'POST') return route.continue();
      const { data } = request.postDataJSON() as { data: RetailCall };
      if (data.retailAction !== RetailCall.action.Sell) return route.continue();
      saleIds.push(data.operationId);
      if (saleIds.length !== 1) return route.continue();
      const sent = await route.fetch();
      expect(sent.status()).toBe(200);
      await route.abort('failed');
    });
    await page.goto('/staff/schedule?day=' + desk.date + '&view=agenda');
    await open();
    await expect(page.getByTestId('retail-empty')).toBeVisible();
    await page.getByTestId('retail-code').fill(code);
    await page.getByTestId('retail-price').fill('12,50');
    await apply('5');
    await expect(product).toContainText('5 бр.');
    await pick('mode', 'transfer');
    await expect(page.getByTestId('retail-destination-value')).toHaveText(
      /Избери|Choose/,
    );
    await pick('mode', 'sell');
    await expect(page.getByTestId('retail-visit-value')).toHaveText(
      /Избери|Choose/,
    );
    await product.click();
    await pick('visit', 'visit-' + desk.visitId);
    await units.fill('3');
    await review.click();
    await page.getByTestId('retail-card').click();
    const retry = page.getByTestId('retail-retry');
    await expect(retry).toBeVisible({ timeout: 30_000 });
    expect(await desk.drawer()).toMatchObject({
      changes: 1,
      cashCents: 0,
      cardCents: 3750,
    });
    // A real roster refresh must not unmount the pending register. Wait
    // for a newly seeded chair's visit before retrying the original sale.
    const neighbor = 'stock-neighbor-' + run;
    await seedUserProfile(neighbor, {
      firstName: 'Никола',
      lastName: 'Иванов',
    });
    newChair = await seedRetailDesk('other-' + run, neighbor);
    await expect(
      page.locator(`[data-row-id^="${newChair.visitId}#"]`),
    ).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('main[data-load]')).toHaveAttribute(
      'data-load',
      'READY',
    );
    await expect(retry).toBeVisible();
    await retry.press('Enter');
    await expect(product).toContainText('2 бр.');
    expect(saleIds).toHaveLength(2);
    expect(saleIds[0]).toBe(saleIds[1]);
    expect(await desk.drawer()).toMatchObject({
      changes: 1,
      cashCents: 0,
      cardCents: 3750,
    });
    await expect(page.getByTestId('retail-reference')).toHaveText(
      saleIds[0] ?? '',
    );
    await page.getByTestId('retail-refund').click();
    await expect(page.getByTestId('retail-original')).toContainText(code);
    await apply('1');
    await expect(product).toContainText('3 бр.');
    expect(await desk.drawer()).toMatchObject({
      changes: 2,
      cashCents: 0,
      cardCents: 2500,
    });
    await pick('mode', 'adjust');
    await pick('reason', 'damage');
    await product.click();
    await apply('-1');
    await expect(product).toContainText('2 бр.');
    await pick('mode', 'count');
    await product.click();
    await apply('0');
    await expect(product).toContainText('0 бр.');
    await page.reload();
    await open();
    await expect(product).toContainText('0 бр.');
    await expect(page.getByTestId('retail-history-4')).toContainText('Повреда');
    await expect(page.getByTestId('retail-history-5')).toContainText(
      'Преброяване',
    );
    const entries = await desk.movements();
    expect(entries).toHaveLength(5);
    for (const entry of entries) {
      expect(entry).not.toHaveProperty('appointmentId');
      expect(entry).not.toHaveProperty('recordedBy');
      expect(JSON.stringify(entry)).not.toContain(client);
    }
    expect(await desk.drawer()).toMatchObject({
      changes: 2,
      cashCents: 0,
      cardCents: 2500,
    });
    expect(await desk.visit()).toEqual(original);
  } finally {
    await newChair?.cleanup();
    await desk.cleanup();
  }
});
