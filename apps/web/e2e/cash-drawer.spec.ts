import { expect, test } from '@playwright/test';
import {
  TillAction,
  TillShift,
  type TillCall,
} from '@creativo/domains/booking/components';
import { Role } from '@creativo/domains/identity/components';
import { LocalDate } from '@creativo/domains/foundation/primitives';
import { suiteDay } from './support/suite-clock';
import { attemptKey } from './support/attempt-key';
import { seedRetailDesk, seedUserProfile } from './support/seed-firestore';
import { signInAs } from './support/sign-in';

test('a float survives a lost response and the physical count closes separately from sales', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const key = 'drawer-' + attemptKey(test.info());
  const roles = [Role.Receptionist] as const;
  const staff = 'desk-' + key;
  const client = 'client-' + key;
  await seedUserProfile(staff, { roles });
  await seedUserProfile(client, { firstName: 'Надя', lastName: 'Петрова' });
  const desk = await seedRetailDesk(
    key,
    client,
    LocalDate.addDays(suiteDay(), -9),
  );
  const read = page.locator(
    '[data-testid="staff-shift-read"][data-shop="' + desk.locationId + '"]',
  );
  const sheet = read.locator('xpath=ancestor::lib-shift-close');
  const open = async () => {
    await page.getByTestId('staff-shift').click({ timeout: 30_000 });
    await read.click();
  };
  const entry = sheet.getByTestId('staff-move-amount');
  const move = async (reason: TillShift.MovementReason, amount: string) => {
    await entry.fill(amount);
    await sheet.getByTestId('staff-move-' + reason).press('Enter');
    await page.getByTestId('staff-move-record').click();
  };
  const requests: string[] = [];
  let interruptRead = false;
  try {
    await signInAs(page, staff, roles);
    await page.route('**/reviewTill', async (route) => {
      const req = route.request();
      if (req.method() !== 'POST') return route.continue();
      const { data } = req.postDataJSON() as { data: TillCall };
      if (interruptRead && data.tillAction === TillAction.Inspect) {
        interruptRead = false;
        return route.abort('failed');
      }
      if (data.tillAction !== TillAction.Move) return route.continue();
      requests.push(data.operationId);
      if (requests.length > 1) return route.continue();
      const sent = await route.fetch();
      expect(sent.status()).toBe(200);
      await route.abort('failed');
    });
    await page.goto('/staff/schedule?day=' + desk.date + '&view=agenda');
    await open();
    const { Float, Add, Safe, Expense } = TillShift.movement;
    await move(Float, '20,00');
    const retry = sheet.getByTestId('staff-move-retry');
    await expect(retry).toBeVisible({ timeout: 30_000 });
    // A remount and a failed read must retain the original command and amount.
    await page.reload();
    await page.getByTestId('staff-shift').click({ timeout: 30_000 });
    await expect(retry).toBeVisible();
    interruptRead = true;
    await read.click();
    await expect(sheet.getByTestId('staff-shift-failed')).toBeVisible();
    await retry.click();
    const expected = sheet.getByTestId('staff-shift-expected');
    await expect(expected).toContainText(/20[.,]00/);
    expect(requests).toHaveLength(2);
    expect(requests[0]).toBe(requests[1]);
    await expect(sheet.getByTestId('staff-move-' + Float)).toHaveCount(0);
    await entry.fill('20,01');
    await sheet.getByTestId('staff-move-' + Safe).click();
    await expect(sheet.getByTestId('staff-move-invalid')).toBeVisible();
    await move(Add, '10');
    await expect(expected).toContainText(/30[.,]00/);
    await move(Safe, '12');
    await expect(expected).toContainText(/18[.,]00/);
    await move(Expense, '1,50');
    await expect(expected).toContainText(/16[.,]50/);
    await expect(sheet.getByTestId('register-statement')).toHaveCount(0);
    expect(await desk.drawer()).toMatchObject({
      cashCents: 0,
      cardCents: 0,
      changes: 4,
    });
    await sheet.getByTestId('staff-shift-cash').fill('-1');
    await sheet.getByTestId('staff-shift-card').fill('0');
    await expect(sheet.getByTestId('staff-shift-close')).toHaveCount(0);
    await sheet.getByTestId('staff-shift-cash').fill('16,50');
    await sheet.getByTestId('staff-shift-close').click();
    await page.getByTestId('staff-shift-confirm').click();
    await expect(sheet.getByTestId('staff-move-closed')).toHaveCount(4);
    await page.reload();
    await open();
    await expect(sheet.getByTestId('staff-move-closed')).toHaveCount(4);
    await expect(sheet.getByTestId('staff-shift-receipt')).toContainText(
      /16[.,]50/,
    );
    await expect(sheet.getByTestId('staff-shift-receipt')).not.toContainText(
      staff,
    );
    await expect(sheet.getByTestId('register-statement')).toHaveCount(0);
    expect(await desk.drawer()).toMatchObject({
      cashMovements: [],
      changes: 0,
    });
  } finally {
    await desk.cleanup();
  }
});
