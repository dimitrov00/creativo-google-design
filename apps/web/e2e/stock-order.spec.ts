import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { RetailCall } from '@creativo/domains/booking/components';
import { Role } from '@creativo/domains/identity/components';
import { LocalDate } from '@creativo/domains/foundation/primitives';
import { suiteDay } from './support/suite-clock';
import { attemptKey } from './support/attempt-key';
import { seedRetailDesk, seedUserProfile } from './support/seed-firestore';
import { signInAs } from './support/sign-in';

test('replenishment suggests a quantity, exports it and reconciles a partial delivery after reload', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const key = 'order-' + attemptKey(test.info());
  const roles = [Role.Receptionist] as const;
  const staff = 'desk-' + key;
  const client = 'client-' + key;
  await seedUserProfile(staff, { roles });
  await seedUserProfile(client, { firstName: 'Надя', lastName: 'Петрова' });
  const day = LocalDate.addDays(suiteDay(), -8);
  const desk = await seedRetailDesk(key, client, day);
  const recipient = await seedRetailDesk('to-' + key, client, day);
  const item = (id: string) => page.getByTestId('retail-' + id);
  const product = item('product-OIL');
  // Drive the real controls by keyboard when the agenda pins its heading
  // over the scroll origin. Menu options and confirmations still use clicks.
  const activate = async (control: string) => {
    await expect(item(control)).toBeEnabled({ timeout: 15_000 });
    await item(control).press('Enter');
  };
  const open = async () => {
    await page.getByTestId('staff-retail').press('Enter', { timeout: 30_000 });
    await activate('register');
    await item('register-' + desk.locationId + '-EUR').click();
    await expect(item('register-value')).toContainText('Тестова каса');
  };
  const select = async (option: string) => {
    await activate('mode');
    await item(option).click();
    await activate('product-OIL');
  };
  const confirmUnits = async (units: string) => {
    await expect(item('units')).toHaveValue(units);
    await item('review').press('Enter');
    await item('confirm').click();
    await expect(item('units')).toHaveValue('');
  };
  const save = async (units: string, initial = '') => {
    await expect(item('units')).toHaveValue(initial);
    await item('units').fill(units);
    await confirmUnits(units);
  };
  try {
    await signInAs(page, staff, roles);
    await page.goto('/staff/schedule?day=' + desk.date + '&view=agenda');
    await open();
    await expect(item('empty')).toBeVisible();
    await item('code').fill('OIL');
    await item('price').fill('8,50');
    await save('2');
    await select('levels');
    await expect(item('units')).toHaveValue('0');
    await item('low').fill('2');
    await item('units').fill('2');
    await activate('review');
    await expect(page.getByTestId('retail-status')).toContainText(
      /прага|target/,
    );
    await save('7', '2');
    await expect(product).toContainText(/поръчайте 5|order 5/);
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 30_000 }),
      activate('export'),
    ]);
    const text = await readFile(await download.path(), 'utf8');
    expect(text.trim().split(/\r?\n/)).toEqual([
      'code;onHand;reorderAt;target;outstanding;suggested',
      'OIL;2;2;7;0;5',
    ]);
    await select('order');
    await confirmUnits('5');
    await expect(product).toContainText(/Очаквани 5|Awaiting 5/);
    await select('deliver');
    await save('3', '5');
    await page.reload();
    await open();
    await expect(product).toContainText(/Очаквани 2|Awaiting 2/);
    await select('cancel-order');
    await confirmUnits('2');
    await expect(product).toContainText(/5 бр|5 on hand/);
    await expect(item('export')).toHaveCount(0);
    await expect(item('history-5')).toContainText(
      /Отменен остатък|Remainder cancelled/,
    );
    expect(await desk.movements()).toHaveLength(5);
    // Lose the successful transfer's reply and then lose the read, too.
    const transfers: string[] = [];
    let interruptRead = false;
    await page.route('**/manageRetail', async (route) => {
      const req = route.request();
      if (req.method() !== 'POST') return route.continue();
      const { data } = req.postDataJSON() as { data: RetailCall };
      if (
        interruptRead &&
        data.locationId === desk.locationId &&
        data.retailAction === RetailCall.action.Inspect
      ) {
        interruptRead = false;
        return route.abort('failed');
      }
      if (data.retailAction !== RetailCall.action.Transfer)
        return route.continue();
      transfers.push(data.operationId);
      if (transfers.length > 1) return route.continue();
      expect((await route.fetch()).status()).toBe(200);
      await route.abort('failed');
    });
    await select('transfer');
    await activate('destination');
    await item('destination-' + recipient.locationId).click();
    await item('units').fill('2');
    await activate('review');
    await item('confirm').click();
    await expect(item('retry')).toBeVisible({ timeout: 30_000 });
    // Reopen the panel, including a failed automatic read of the source.
    await page.getByTestId('staff-retail').press('Enter');
    await expect(item('retry')).toHaveCount(0);
    interruptRead = true;
    await open();
    await expect(item('retry')).toBeVisible();
    await expect(item('refresh')).toBeEnabled();
    await activate('retry');
    await expect(product).toContainText(/3 бр|3 on hand/);
    expect(transfers).toHaveLength(2);
    expect(transfers[1]).toBe(transfers[0]);
    await expect(item('history-6')).toContainText(transfers[0] ?? '');
    await activate('register');
    await item('register-' + recipient.locationId + '-EUR').click();
    await expect(product).toContainText(/2 бр|2 on hand/);
    await expect(item('history-1')).toContainText(transfers[0] ?? '');
    expect(await desk.drawer()).toBeUndefined();
    expect(await recipient.drawer()).toBeUndefined();
  } finally {
    await recipient.cleanup();
    await desk.cleanup();
  }
});
