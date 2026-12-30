import { expect, test, type Page } from '@playwright/test';
import {
  AttendanceState,
  BookingStatus,
} from '@creativo/domains/booking/primitives';
import {
  BarberId,
  LocalDate,
  Weekday,
} from '@creativo/domains/foundation/primitives';
import { Role } from '@creativo/domains/identity/components';
import { attemptKey } from './support/attempt-key';
import { bookingLane } from './support/booking-days';
import {
  readAppointmentsOwnedBy,
  removeAppointment,
  removeSeedCustomerRecord,
  removeUserProfile,
  runPhoneOf,
  seedUpcomingAppointment,
  seedUserProfile,
} from './support/seed-firestore';
import { shopToday } from './support/shop-clock';
import { signInAs } from './support/sign-in';

test('a barber edits and cancels only their own seat and reception can move either chair', async ({
  page,
  browser,
}) => {
  test.setTimeout(150_000);
  const run = attemptKey(test.info());
  const barber = 'seat-barber-' + run;
  const receptionist = 'seat-desk-' + run;
  const owner = 'seat-client-' + run;
  const id = 'seat-visit-' + run;
  const ivan = BarberId.of('ivan');
  const stefan = BarberId.of('stefan');
  // Both work at Center on Tuesday. Keep clear of the repeat and closure lanes.
  let day = LocalDate.addDays(
    shopToday(),
    120 + 7 * bookingLane(test.info(), 12),
  );
  while (LocalDate.weekday(day) !== Weekday.Tue)
    day = LocalDate.addDays(day, 1);

  const open = async (session: Page, chair: BarberId) => {
    await session.goto(
      `/staff/schedule?day=${day}&view=agenda&barber=${chair}`,
    );
    const row = session.locator(
      `[data-testid="staff-visit-row"][data-row-id="${id}#${chair}"]`,
    );
    await row.click({ timeout: 30_000 });
    const sheet = session.getByTestId('staff-visit-sheet');
    await expect(sheet).toBeVisible();
    return sheet;
  };
  const verify = async (revision: number, first: number, second: number) => {
    await expect
      .poll(() => readAppointmentsOwnedBy(owner), { timeout: 25_000 })
      .toMatchObject([
        {
          id,
          revision,
          seats: [
            { seatId: id + '-seat', barberId: ivan, startMinutes: first },
            { seatId: id + '-guest', barberId: stefan, startMinutes: second },
          ],
        },
      ]);
  };
  const move = async (
    sheet: Awaited<ReturnType<typeof open>>,
    current: string,
    next: string,
  ) => {
    const start = sheet.getByTestId('staff-visit-start');
    await expect(start).toHaveValue(current, { timeout: 20_000 });
    await start.fill(next);
    await sheet.getByTestId('staff-visit-save').click();
    await expect(sheet).toBeHidden({ timeout: 25_000 });
  };

  const desk = await browser.newPage();
  try {
    await seedUserProfile(owner, {
      firstName: 'Нина',
      lastName: 'Иванова',
      phone: runPhoneOf(owner),
    });
    await seedUserProfile(barber, {
      roles: [Role.Barber],
      linkedBarberId: ivan,
    });
    await seedUserProfile(receptionist, { roles: [Role.Receptionist] });
    await seedUpcomingAppointment(
      id,
      owner,
      day + 'T10:00:00',
      ivan,
      true,
      undefined,
      stefan,
    );
    await signInAs(page, barber, [Role.Barber]);
    const mine = await open(page, ivan);
    await expect(mine.getByTestId('staff-visit-start')).toHaveValue('10:00', {
      timeout: 20_000,
    });
    await expect(mine.getByTestId('staff-visit-add-note')).toHaveCount(0);
    await expect(mine.getByTestId('staff-visit-discount-row')).toHaveCount(0);
    await expect(mine.getByTestId('staff-visit-add-service')).toHaveCount(0);
    await move(mine, '10:00', '10:15');
    await verify(1, 615, 630);

    const other = await open(page, stefan);
    await expect(other.getByTestId('staff-visit-read-only')).toBeVisible();
    await expect(other.getByTestId('staff-visit-start')).toHaveCount(0);
    await expect(other.getByTestId('staff-visit-save')).toHaveCount(0);
    await expect(other.getByTestId('staff-visit-cancel')).toHaveCount(0);
    await verify(1, 615, 630);

    await signInAs(desk, receptionist, [Role.Receptionist]);
    await move(await open(desk, stefan), '10:30', '11:00');
    await verify(2, 615, 660);
    await move(await open(desk, ivan), '10:15', '10:30');
    await verify(3, 630, 660);

    // Ivan can cancel his own service, including when it belongs to the
    // account that made the booking. Stefan must still have a live guest.
    const updated = await open(page, ivan);
    await updated.getByTestId('staff-visit-cancel').click();
    await expect(page.getByTestId('staff-cancel-reason-other')).toHaveCount(0);
    await page.getByTestId('staff-cancel-confirm').click();
    await expect
      .poll(() => readAppointmentsOwnedBy(owner), { timeout: 25_000 })
      .toMatchObject([
        {
          id,
          bookingStatus: BookingStatus.Confirmed,
          seats: [
            {
              seatId: id + '-seat',
              barberId: ivan,
              startMinutes: 630,
              attendanceState: AttendanceState.Cancelled,
            },
            {
              seatId: id + '-guest',
              barberId: stefan,
              startMinutes: 660,
              attendanceState: AttendanceState.Scheduled,
            },
          ],
        },
      ]);
  } finally {
    await desk.close();
    await removeAppointment(id);
    await removeSeedCustomerRecord(owner);
    await Promise.all([barber, receptionist, owner].map(removeUserProfile));
  }
});
