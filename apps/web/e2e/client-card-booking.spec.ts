import { expect, test, type TestInfo } from '@playwright/test';
import { BookingStatus } from '@creativo/domains/booking/primitives';
import { LocalDate, Weekday } from '@creativo/domains/foundation/primitives';
import { Role } from '@creativo/domains/identity/components';
import { DEV_CHAIR } from './support/appointment-seed-document';
import { attemptKey } from './support/attempt-key';
import { bookingLane } from './support/booking-days';
import {
  customerIdsForContact,
  readAppointmentsOwnedBy,
  removeAppointment,
  runPhoneOf,
  seedCustomerRecord,
  seedUserProfile,
} from './support/seed-firestore';
import { shopInstant } from './support/shop-clock';
import { signInAs } from './support/sign-in';
import { suiteDay } from './support/suite-clock';

/**
 * Monday morning at the Center, beyond client availability and the other
 * desk tests. Staff may book outside the client horizon. Each simultaneous
 * worker and retry gets a separate Monday on the shop's calendar.
 */
function deskDay(info: TestInfo): LocalDate {
  let day = LocalDate.addDays(suiteDay(), 150);
  while (LocalDate.weekday(day) !== Weekday.Mon) {
    day = LocalDate.addDays(day, 1);
  }
  return LocalDate.addDays(day, bookingLane(info, 52) * 7);
}

test('a receptionist books from a standalone client card and a transport retry keeps one visit and one customer', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const run = attemptKey(test.info());
  const desk = `e2e-card-book-desk-${run}`;
  const client = `e2e-card-book-owner-${run}`;
  const phone = runPhoneOf(client);
  const day = deskDay(test.info());
  await page.clock.setSystemTime(shopInstant(day, 10));
  await seedUserProfile(desk, { roles: [Role.Receptionist] });
  await seedUserProfile(client, {
    firstName: 'Рая',
    lastName: 'Димова',
    phone,
  });
  const customerId = await seedCustomerRecord(client);
  const visits = () => readAppointmentsOwnedBy(client);
  const records = () => customerIdsForContact(client, phone);
  expect(await records()).toEqual([customerId]);
  expect(await visits()).toEqual([]);

  await signInAs(page, desk, [Role.Receptionist]);
  await page.goto('/staff/clients');
  await page.getByTestId('staff-clients-query').fill(`0${phone.slice(4)}`);
  await page.getByTestId(`staff-client-${customerId}`).click();
  await page.getByTestId('client-quick-book').click();
  const draft = page.getByTestId('staff-create-sheet');
  await expect(
    draft.getByTestId(`staff-visit-client-row-${client}`),
  ).toContainText('Рая Димова', { timeout: 30_000 });
  await expect(draft.getByTestId('staff-visit-shop-value')).toContainText(
    /Център|Center/,
  );
  await draft.getByTestId('staff-visit-choose-service').click();
  await draft.getByTestId(`staff-visit-service-${DEV_CHAIR.serviceId}`).click();
  await draft.getByTestId('staff-visit-service-apply').click();

  // Lose the first successful response at the transport boundary. Both
  // POSTs reach the real emulator with the editor's exact attempt id.
  // Only the second response reaches the editor. No mocked commit.
  const acknowledgements: string[] = [];
  let posted = 0;
  await page.route('**/commitBooking', async (route) => {
    const request = route.request();
    if (request.method() !== 'POST') {
      await route.continue();
      return;
    }
    posted++;
    const body = request.postDataJSON() as { data: { attemptId: string } };
    const attempt = body.data.attemptId;
    expect(attempt).toEqual(expect.any(String));
    const first = await route.fetch();
    expect(first.status()).toBe(200);
    expect(await first.json()).toMatchObject({
      result: { appointmentId: attempt },
    });
    acknowledgements.push(attempt);
    const retry = await route.fetch();
    expect(retry.status()).toBe(200);
    expect(await retry.json()).toMatchObject({
      result: { appointmentId: attempt },
    });
    acknowledgements.push(attempt);
    await route.fulfill({ response: retry });
  });
  try {
    await draft.getByTestId('staff-visit-save').click();
    await expect(draft).toHaveCount(0, { timeout: 30_000 });
    expect(posted).toBe(1);
    expect(acknowledgements).toHaveLength(2);
    const saved = await visits();
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      id: acknowledgements[0],
      bookingStatus: BookingStatus.Confirmed,
      localDate: day,
      locationId: DEV_CHAIR.locationId,
      ownerUserId: client,
      ownerCustomerId: customerId,
      subjectCustomerIds: [customerId],
      seats: [{ serviceId: DEV_CHAIR.serviceId }],
    });
    expect(await records()).toEqual([customerId]);
  } finally {
    for (const visit of await visits()) await removeAppointment(visit.id);
  }
});
