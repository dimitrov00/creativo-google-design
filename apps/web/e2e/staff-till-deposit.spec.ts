import { text as downloadText } from 'node:stream/consumers';
import { expect, test, type Locator } from '@playwright/test';
import {
  TillAction,
  type TillCall,
} from '@creativo/domains/booking/components';
import { LocalDate } from '@creativo/domains/foundation/primitives';
import { suiteDay } from './support/suite-clock';
import { Role } from '@creativo/domains/identity/components';
import { attemptKey } from './support/attempt-key';
import { seedFundedTill, seedUserProfile } from './support/seed-firestore';
import { signInAs } from './support/sign-in';

/** A concurrent roster change closes an unconfirmed dialog. Reinspect
 * the same visit and amounts before proceeding. Only the read and opening
 * can repeat. The one confirmation click stays outside the retry block. */
async function confirmFundedVisit(
  item: Locator,
  action: Locator,
  wasPaid: boolean,
) {
  await expect(async () => {
    await expect(item).toHaveAttribute('data-paid', String(wasPaid));
    await expect(item).toContainText(/8[.,]00/);
    await expect(item.getByTestId('staff-till-deposit')).toContainText(
      /2[.,]00/,
    );
    await item.click({ timeout: 2_000 });
    await action.click({ trial: true, timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
  await action.click({ timeout: 5_000 });
}

/** The provider here is a local simulator fixture. The browser exercises
 * the desk's real role checks, callable transactions and drawer history. */
test('a changing deposit blocks a stale tender and only the funded balance is reversible', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const key = attemptKey(test.info());
  const staff = 'funded-desk-' + key;
  const client = 'funded-holder-' + key;
  await seedUserProfile(staff, { roles: [Role.Receptionist] });
  await seedUserProfile(client, { firstName: 'Надя', lastName: 'Георгиева' });
  // Other desks change yesterday's visit set while this tender is open.
  // Keep the deposit dispute as the only change during this confirmation.
  const desk = await seedFundedTill(
    key,
    client,
    LocalDate.addDays(suiteDay(), -10),
  );
  try {
    await signInAs(page, staff, [Role.Receptionist]);
    await page.goto(
      '/staff/schedule?day=' +
        desk.date +
        '&view=agenda&barber=' +
        desk.barberId,
    );
    await expect(page.locator('main[data-view="agenda"]')).toHaveAttribute(
      'data-load',
      'READY',
      { timeout: 30_000 },
    );
    await page.getByTestId('staff-till').click();
    const item = page.locator(
      `[data-testid="staff-till-item"][data-appointment-id="${desk.visitId}"]`,
    );
    const refresh = page.getByTestId('staff-till-refresh');
    await expect(item.getByTestId('staff-till-deposit')).toContainText(
      /2[.,]00/,
    );
    await expect(item).toContainText(/8[.,]00/);
    // Introduce the dispute between submission of the inspected amount and
    // the real transaction. Roster changes can safely dismiss an open dialog.
    const submissions: TillCall[] = [];
    await page.route('**/reviewTill', async (route) => {
      const request = route.request();
      if (request.method() !== 'POST') return route.continue();
      const { data } = request.postDataJSON() as { data: TillCall };
      if (data.tillAction === TillAction.Cash) {
        submissions.push(data);
        await desk.dispute();
      }
      return route.continue();
    });
    await confirmFundedVisit(item, page.getByTestId('staff-till-cash'), false);
    await expect(page.getByTestId('staff-till-failed')).toBeVisible({
      timeout: 20_000,
    });
    expect(submissions).toMatchObject([
      { appointmentId: desk.visitId, balanceDueCents: 800 },
    ]);
    await page.unroute('**/reviewTill');
    expect(await desk.drawer()).toBeUndefined();
    await refresh.click();
    await expect(item.getByTestId('staff-till-deposit-review')).toBeVisible();
    await expect(item).toBeDisabled();
    await desk.restore();
    await refresh.click();
    await expect(item).toBeEnabled();
    await confirmFundedVisit(item, page.getByTestId('staff-till-cash'), false);
    await expect(item).toHaveAttribute('data-paid', 'true', {
      timeout: 20_000,
    });
    expect(await desk.drawer()).toMatchObject({
      cashCents: 800,
      cardCents: 0,
      changes: 1,
    });
    await confirmFundedVisit(item, page.getByTestId('staff-till-undo'), true);
    await expect(item).toHaveAttribute('data-paid', 'false', {
      timeout: 20_000,
    });
    expect(await desk.drawer()).toMatchObject({
      cashCents: 0,
      cardCents: 0,
      changes: 2,
    });
    await page
      .locator(
        `[data-testid="staff-till-history"][data-appointment-id="${desk.visitId}"]`,
      )
      .click();
    const events = page.getByTestId('staff-till-receipt');
    await expect(events).toHaveCount(2, { timeout: 20_000 });
    await expect(events.first()).toContainText(/[-−]\s*€?\s*8[.,]00/);
    await expect(events.last()).toContainText(/8[.,]00/);
    for (const event of [events.first(), events.last()]) {
      await expect(event).toContainText(/2[.,]00/);
      await expect(event).not.toContainText(desk.privateSession);
      await expect(event).not.toContainText(client);
    }
    const [saved] = await Promise.all([
      page.waitForEvent('download', { timeout: 20_000 }),
      page.getByTestId('staff-till-save-history').press('Enter'),
    ]);
    const history = await downloadText(await saved.createReadStream());
    expect(history).toContain('Вътрешна справка');
    expect(history).toMatch(/[-−]\s*€?\s*8[.,]00/);
    expect(history).toMatch(/2[.,]00/);
    expect(history).not.toContain(desk.privateSession);
    expect(history).not.toContain(client);
    expect(history).not.toContain('Надя');

    await page.getByTestId('staff-shift').press('Enter');
    const read = page.locator(
      '[data-testid="staff-shift-read"][data-shop="' + desk.locationId + '"]',
    );
    await read.press('Enter');
    const sheet = read.locator('xpath=ancestor::lib-shift-close');
    const disclosure = sheet.getByTestId('register-statement');
    await expect(disclosure).toBeVisible();
    await disclosure.press('Enter');
    await expect(disclosure).toHaveAttribute('aria-expanded', 'true');
    await expect(sheet.getByTestId('register-template')).toBeVisible();
    const [downloaded] = await Promise.all([
      page.waitForEvent('download', { timeout: 20_000 }),
      sheet.getByTestId('register-template').press('Enter'),
    ]);
    const template = await downloadText(await downloaded.createReadStream());
    expect(template).toContain(desk.locationId);
    expect(template).not.toContain(client);
    const register = template.trim().split('\n')[1]?.split(';')[0];
    const csv = (second: string) =>
      [
        'register;receipt;tender;amountCents',
        register + ';EXT123;CASH;800',
        register + second,
      ].join('\n');
    const compare = (text: string) =>
      sheet.getByTestId('register-file').setInputFiles({
        name: 'register.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from(text),
      });
    const result = sheet.getByTestId('register-result');
    await compare(csv(';EXT123;CASH;-800'));
    await expect(sheet.getByTestId('register-error')).toBeVisible();
    // Equal net, count and tender cannot hide two wrong figures.
    await compare(csv(';EXT124;CASH;-900').replace(';800', ';900'));
    await expect(result).toHaveAttribute('data-match', 'false');
    const [differences] = await Promise.all([
      page.waitForEvent('download', { timeout: 20_000 }),
      sheet.getByTestId('register-differences').press('Enter'),
    ]);
    const review = await downloadText(await differences.createReadStream());
    expect(review.trim().split(/\r?\n/)).toEqual([
      'register;source;receipt;tender;amountCents',
      register + ';REGISTER;EXT123;CASH;900',
      register + ';REGISTER;EXT124;CASH;-900',
      register + ';CREATIVO;;CASH;800',
      register + ';CREATIVO;;CASH;-800',
    ]);
    await compare(csv(';EXT124;EXTERNAL_CARD;-800'));
    await expect(result).toHaveAttribute('data-match', 'false');
    await compare(csv(';EXT124;CASH;-800'));
    await expect(result).toHaveAttribute('data-match', 'true');
    await compare(csv(';EXT124;CASH;-800'));
    await expect(result).toHaveAttribute('data-match', 'true');
    await expect(sheet.getByTestId('register-differences')).toHaveCount(0);
    await expect(sheet.getByTestId('staff-shift-cash')).toHaveValue('');
    await expect(sheet.getByTestId('staff-shift-card')).toHaveValue('');
    expect(await desk.drawer()).toMatchObject({
      revision: 2,
      cashCents: 0,
      cardCents: 0,
      changes: 2,
    });
    expect(await desk.record()).toMatchObject({
      paidCents: 200,
      refundedCents: 0,
    });
  } finally {
    await desk.cleanup();
  }
});

test('a lost sale or reversal acknowledgement recovers from history without repeating the mark', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const key = attemptKey(test.info());
  // This test needs a stable day while both replies are interrupted.
  const day = LocalDate.addDays(suiteDay(), -11);
  const staff = 'lost-tender-desk-' + key;
  const client = 'lost-tender-client-' + key;
  await seedUserProfile(staff, { roles: [Role.Receptionist] });
  await seedUserProfile(client, { firstName: 'Надя', lastName: 'Георгиева' });
  const desk = await seedFundedTill(key, client, day);
  try {
    await signInAs(page, staff, [Role.Receptionist]);
    await page.goto(
      '/staff/schedule?day=' +
        desk.date +
        '&view=agenda&barber=' +
        desk.barberId,
    );
    await expect(page.locator('main[data-view="agenda"]')).toHaveAttribute(
      'data-load',
      'READY',
      { timeout: 30_000 },
    );
    const marks: TillAction[] = [];
    await page.route('**/reviewTill', async (route) => {
      const request = route.request();
      if (request.method() !== 'POST') return route.continue();
      const { data } = request.postDataJSON() as { data: TillCall };
      if (
        data.tillAction !== TillAction.Card &&
        data.tillAction !== TillAction.WrongTender
      )
        return route.continue();
      marks.push(data.tillAction);
      const ack = await route.fetch();
      expect(ack.status()).toBe(200);
      await route.abort('failed');
    });
    await page.getByTestId('staff-till').click();
    const item = page.locator(
      '[data-testid="staff-till-item"][data-appointment-id="' +
        desk.visitId +
        '"]',
    );
    for (const [command, paid, count] of [
      ['staff-till-card', true, 1],
      ['staff-till-undo', false, 2],
    ] as const) {
      await confirmFundedVisit(item, page.getByTestId(command), !paid);
      await expect(page.getByTestId('staff-till-failed')).toBeVisible({
        timeout: 20_000,
      });
      await expect(item).toHaveCount(0);
      await page.getByTestId('staff-till-refresh').click();
      await expect(item).toHaveAttribute('data-paid', String(paid), {
        timeout: 20_000,
      });
      expect(await desk.drawer()).toMatchObject({
        cashCents: 0,
        cardCents: paid ? 800 : 0,
        changes: count,
      });
      await page
        .locator(
          '[data-testid="staff-till-history"][data-appointment-id="' +
            desk.visitId +
            '"]',
        )
        .click();
      await expect(page.getByTestId('staff-till-receipt')).toHaveCount(count);
    }
    expect(marks).toEqual([TillAction.Card, TillAction.WrongTender]);
    expect(await desk.record()).toMatchObject({
      paidCents: 200,
      refundedCents: 0,
    });
  } finally {
    await desk.cleanup();
  }
});
