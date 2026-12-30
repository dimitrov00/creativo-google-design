import { expect, test } from '@playwright/test';
import { WalkInCall } from '@creativo/domains/booking/components';
import { BookingStatus } from '@creativo/domains/booking/primitives';
import { Role } from '@creativo/domains/identity/components';
import { attemptKey } from './support/attempt-key';
import { seedUserProfile, seedWalkInDesk } from './support/seed-firestore';
import { signInAs } from './support/sign-in';

test('staff issue, call, skip and seat a numbered ticket without displacing another booking', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const run = attemptKey(test.info());
  const staff = 'queue-desk-' + run;
  const roles = [Role.Receptionist] as const;
  await seedUserProfile(staff, { roles });
  const desk = await seedWalkInDesk(run);
  try {
    await signInAs(page, staff, roles);
    const issued: string[] = [];
    const seated: string[] = [];
    // Lose the first response only after the actual transaction lands.
    await page.route('**/manageWalkInQueue', async (route) => {
      const request = route.request();
      if (request.method() !== 'POST') return route.continue();
      const { data } = request.postDataJSON() as { data: WalkInCall };
      const sent =
        data.queueAction === WalkInCall.action.Add
          ? issued
          : data.queueAction === WalkInCall.action.Seat
            ? seated
            : null;
      if (!sent) return route.continue();
      sent.push(data.operationId);
      if (sent.length !== 1) return route.continue();
      const committed = await route.fetch();
      expect(committed.status()).toBe(200);
      await route.abort('failed');
    });
    await page.goto('/staff/schedule?view=agenda');
    await page.getByTestId('staff-add-trigger').click();
    await expect(page.getByTestId('staff-add-queue')).toBeVisible();
    await page.getByTestId('staff-add-queue').press('Enter');
    const queue = page.getByTestId('walk-in-queue');
    await expect(queue).toBeVisible({ timeout: 30_000 });
    await queue.getByTestId('queue-location').click();
    await page.getByTestId('queue-location-' + desk.locationId).click();
    await expect(queue.getByTestId('queue-location-value')).toContainText(
      'Тестова опашка',
    );
    await expect(queue.getByTestId('queue-empty')).toBeVisible();
    const add = queue.getByTestId('queue-add');
    const retry = queue.getByTestId('queue-retry');
    const first = queue.getByTestId('queue-ticket-1');
    const second = queue.getByTestId('queue-ticket-2');
    await add.press('Enter');
    await expect(retry).toBeVisible({ timeout: 30_000 });
    expect(await desk.board()).toMatchObject({
      tickets: [{ ticketNumber: 1, ticketState: 'WAITING' }],
    });
    await retry.press('Enter');
    await expect(first).toHaveAttribute('data-state', 'WAITING');
    expect(issued).toHaveLength(2);
    expect(issued[0]).toBe(issued[1]);
    await first.getByTestId('queue-call').press('Enter');
    await expect(first).toHaveAttribute('data-state', 'CALLED');
    await first.getByTestId('queue-skip').click();
    await expect(first).toHaveAttribute('data-state', 'SKIPPED');
    await add.click();
    await expect(second).toHaveAttribute('data-state', 'WAITING');
    await first.getByTestId('queue-call').click();
    const choose = async () => {
      await expect(queue.getByTestId('queue-chair-value')).toHaveText(
        /Избери|Choose/,
      );
      await queue.getByTestId('queue-chair').click();
      await page.getByTestId('queue-barber-' + desk.barberId).click();
      await expect(queue.getByTestId('queue-service-value')).toHaveText(
        /Избери|Choose/,
      );
      await queue.getByTestId('queue-service').click();
      await page.getByTestId('queue-service-' + desk.serviceId).click();
      const selectedService = await queue
        .getByTestId('queue-service-value')
        .innerText();
      await expect(
        queue.getByTestId('queue-service-details'),
      ).not.toContainText(selectedService);
      await queue.getByTestId('queue-check').click();
      await expect(queue.getByTestId('queue-availability')).toBeVisible({
        timeout: 30_000,
      });
    };
    await first.getByTestId('queue-choose').click();
    await choose();
    expect(await desk.appointments()).toEqual([]);
    await queue.getByTestId('queue-seat').click();
    await expect(retry).toBeVisible({ timeout: 30_000 });
    const saved = await desk.appointments();
    expect(saved).toMatchObject([
      {
        id: seated[0],
        localDate: desk.localDate,
        locationId: desk.locationId,
        ownerUserId: null,
        ownerCustomerId: null,
        contactPhone: null,
        contactEmail: null,
        bookingStatus: BookingStatus.Confirmed,
        arrivedAtUtcMs: expect.any(Number),
        seats: [
          {
            guestLabel: '№ 1',
            barberId: desk.barberId,
            serviceId: desk.serviceId,
          },
        ],
      },
    ]);
    await retry.click();
    await expect(second).toHaveAttribute('data-state', 'WAITING');
    await expect(first).toHaveCount(0);
    expect(seated).toHaveLength(2);
    expect(seated[0]).toBe(seated[1]);
    await second.getByTestId('queue-call').click();
    await second.getByTestId('queue-choose').click();
    await choose();
    await expect(queue.getByTestId('queue-seat')).toHaveCount(0);
    await expect(queue.getByTestId('queue-availability')).toContainText(
      'Няма достатъчно',
    );
    expect(await desk.appointments()).toEqual(saved);
    expect(await desk.board()).toMatchObject({
      tickets: [{ ticketState: 'SEATED' }, { ticketState: 'CALLED' }],
    });
    expect(JSON.stringify(await desk.board())).not.toContain(staff);
  } finally {
    await desk.cleanup();
  }
});
