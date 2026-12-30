import { text as downloadText } from 'node:stream/consumers';
import { expect, test } from '@playwright/test';
import {
  BarberId,
  LocalDate,
  Weekday,
} from '@creativo/domains/foundation/primitives';
import { Role } from '@creativo/domains/identity/components';
import { attemptKey } from './support/attempt-key';
import {
  readAppointmentsOwnedBy,
  readScheduleException,
  readSeatCancellation,
  removeAppointment,
  removeTestClosure,
  seedUpcomingAppointment,
  seedUserProfile,
  visitNoticeTopics,
} from './support/seed-firestore';
import { shopToday } from './support/shop-clock';
import { signInAs } from './support/sign-in';

test('resolve a closed chair by reassignment and cancellation and retry only the inbox check', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const info = test.info();
  const run = attemptKey(info);
  const turn = info.repeatEachIndex * (info.project.retries + 1) + info.retry;
  let day = LocalDate.addDays(shopToday(), 70 + 7 * turn);
  while (LocalDate.weekday(day) !== Weekday.Mon)
    day = LocalDate.addDays(day, 1);
  const barber = BarberId.of('ivan');
  const staff = `closure-desk-${run}`;
  const roles = [Role.Admin, Role.Receptionist] as const;
  const moved = `closure-replace-${run}`;
  const cancelled = `closure-cancel-${run}`;
  const first = `closure-one-${run}`;
  const second = `closure-two-${run}`;
  expect(await readScheduleException(barber, day)).toBeNull();
  await seedUserProfile(staff, { roles });
  await seedUserProfile(first, { firstName: 'Lynn', lastName: 'Miller' });
  await seedUserProfile(second, { firstName: 'Robin', lastName: 'Fox' });
  try {
    await seedUpcomingAppointment(moved, first, `${day}T10:00:00`, barber);
    await seedUpcomingAppointment(cancelled, second, `${day}T11:00:00`, barber);
    await signInAs(page, staff, roles);
    await page.goto(`/staff/schedule?day=${day}&view=agenda&barber=${barber}`);
    const review = page.getByTestId('staff-disruption-review');
    const visits = page.getByTestId('staff-disruption-visit');
    // The toolbar can render before the subscribed day has its first answer.
    // Establish both live visits on the intended chair before changing it.
    const seeded = page.locator(
      [moved, cancelled]
        .map(
          (id) =>
            `[data-testid="staff-visit-row"][data-row-id="${id}#${barber}"]`,
        )
        .join(','),
    );
    await expect(seeded).toHaveCount(2, { timeout: 30_000 });
    await expect(review).toHaveCount(0);
    // Compare the selected chair with a separate diary, then close it.
    await page.getByTestId('schedule-check').press('Enter');
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 20_000 }),
      page.getByTestId('schedule-download').press('Enter'),
    ]);
    const snapshot = await downloadText(await download.createReadStream());
    expect(snapshot).not.toContain('Lynn');
    expect(snapshot).not.toContain(first);
    expect(snapshot).toContain(';occupiedStartMinutes;occupiedEndMinutes');
    expect(snapshot).toMatch(/;HOURS;\d+;\d+;shop\/[^;]+;;;/);
    expect(snapshot).toContain(
      ';VISIT;600;630;shop/loc-center;service/svc-beard;;',
    );
    const upload = (data: string) =>
      page.getByTestId('schedule-file').setInputFiles({
        name: 'previous.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from(data),
      });
    const comparison = page.getByTestId('schedule-result');
    await upload(snapshot.replace(day, '2000-01-01'));
    await expect(page.getByTestId('schedule-error')).toBeVisible();
    // The earlier diary also assigned a shift to another shop and included
    // preparation and cleanup around the changed service.
    await upload(
      snapshot
        .replace(/(;HOURS;\d+;\d+;)shop\/[^;]+;/, '$1shop/previous;')
        .replace(
          ';VISIT;600;630;shop/loc-center;service/svc-beard;;',
          ';VISIT;615;645;shop/loc-center;service/svc-beard;605;655',
        ),
    );
    await expect(comparison).toHaveAttribute('data-match', 'false');
    const [file] = await Promise.all([
      page.waitForEvent('download', { timeout: 20_000 }),
      page.getByTestId('schedule-differences').press('Enter'),
    ]);
    const delta = await downloadText(await file.createReadStream());
    expect(delta).toContain('CREATIVO;' + day + ';chair/ivan;VISIT;600;630;');
    expect(delta).toContain(
      'OTHER;' +
        day +
        ';chair/ivan;VISIT;615;645;shop/loc-center;service/svc-beard;605;655',
    );
    expect(delta).toContain('CREATIVO;' + day + ';chair/ivan;HOURS;');
    expect(delta).toContain(';shop/previous;;;');
    await upload(snapshot);
    await expect(comparison).toHaveAttribute('data-match', 'true');
    await expect(seeded).toHaveCount(2);
    await page.getByTestId('staff-add-trigger').click();
    await page.getByTestId('staff-add-block').click();
    const sheet = page.getByTestId('staff-block-sheet');
    await expect(sheet.getByTestId('staff-block-barber-ivan')).toBeVisible();
    await sheet.getByTestId('staff-block-all-day').click();
    await sheet.getByTestId('staff-block-save').click();
    await expect(sheet).toBeHidden({ timeout: 20_000 });
    expect(await readScheduleException(barber, day)).toMatchObject({
      barberId: barber,
      localDate: day,
      exceptionEffect: 'CLOSED',
    });
    await expect(review).toBeVisible({ timeout: 20_000 });
    await expect(comparison).toHaveCount(0);
    await review.click();
    await expect(visits).toHaveCount(2);
    await expect(visits.first()).toHaveAttribute('data-appointment-id', moved);
    await expect(visits.last()).toHaveAttribute(
      'data-appointment-id',
      cancelled,
    );
    await visits.first().click();
    await page.getByTestId('staff-visit-barber-ivan').click();
    await page.getByTestId('staff-visit-barber-pick-stefan').click();
    await page.getByTestId('staff-visit-save').click();
    await expect
      .poll(() => readAppointmentsOwnedBy(first), { timeout: 20_000 })
      .toMatchObject([
        {
          id: moved,
          barberIds: ['stefan'],
          revision: 1,
          startMinutes: 600,
          bookingStatus: 'CONFIRMED',
        },
      ]);
    // Interrupt only the verification call. The retry must not resubmit a save.
    let unavailable = true;
    await page.route('**/checkVisitNotice', (route) =>
      unavailable && route.request().method() === 'POST'
        ? route.abort('failed')
        : route.continue(),
    );
    const verify = page.getByTestId('staff-disruption-check');
    await verify.click();
    await expect(verify).toHaveText(/отново|Retry/i, { timeout: 20_000 });
    unavailable = false;
    await verify.click();
    await expect(verify).toBeHidden({ timeout: 20_000 });
    await expect
      .poll(() => visitNoticeTopics(first, moved))
      .toEqual(['APPOINTMENT_CHANGED']);
    await page.getByTestId('staff-disruption-dismiss').click();
    await review.click();
    await expect(visits).toHaveCount(1);
    await expect(visits).toHaveAttribute('data-appointment-id', cancelled);
    await visits.click();
    await page.getByTestId('staff-visit-cancel').click();
    await page.getByTestId('staff-cancel-reason-staff_shop_closure').click();
    await page.getByTestId('staff-cancel-confirm').click();
    await expect(review).toBeHidden({ timeout: 20_000 });
    await verify.click();
    await expect(verify).toBeHidden({ timeout: 20_000 });
    await expect
      .poll(() => visitNoticeTopics(second, cancelled))
      .toEqual(['APPOINTMENT_CANCELLED']);
    expect(await readSeatCancellation(cancelled)).toMatchObject({
      cancellationReason: 'STAFF_SHOP_CLOSURE',
    });
    await page.reload();
    await expect(page.getByTestId('staff-add-trigger')).toBeVisible({
      timeout: 20_000,
    });
    await expect(review).toBeHidden();
    expect(await readAppointmentsOwnedBy(first)).toMatchObject([
      { id: moved, barberIds: ['stefan'], revision: 1, startMinutes: 600 },
    ]);
    expect(await visitNoticeTopics(first, moved)).toEqual([
      'APPOINTMENT_CHANGED',
    ]);
  } finally {
    await removeAppointment(moved);
    await removeAppointment(cancelled);
    await removeTestClosure(barber, day);
  }
});
