import { expect, test, type TestInfo } from '@playwright/test';
import type { BookingCall } from '@creativo/domains/booking/components';
import { BookingStatus } from '@creativo/domains/booking/primitives';
import {
  BarberId,
  LocalDate,
  Weekday,
} from '@creativo/domains/foundation/primitives';
import { Role } from '@creativo/domains/identity/components';
import { DEV_CHAIR } from './support/appointment-seed-document';
import { attemptKey } from './support/attempt-key';
import { bookingLane } from './support/booking-days';
import {
  customerIdsForContact,
  readAppointmentsOwnedBy,
  readBarberBusyDay,
  removeAppointment,
  runPhoneOf,
  seedCustomerRecord,
  seedUpcomingAppointment,
  seedUserProfile,
} from './support/seed-firestore';
import { shopInstant } from './support/shop-clock';
import { signInAs } from './support/sign-in';
import { suiteDay } from './support/suite-clock';

/** Separate eight-week windows for concurrent workers. Wednesdays keep
 * the visits apart from the Monday client-card and staff closure cases. */
function firstWednesday(info: TestInfo): LocalDate {
  let date = LocalDate.addDays(suiteDay(), 180);
  while (LocalDate.weekday(date) !== Weekday.Wed) {
    date = LocalDate.addDays(date, 1);
  }
  return LocalDate.addDays(date, bookingLane(info, 12) * 56);
}

type Visits = Awaited<ReturnType<typeof readAppointmentsOwnedBy>>;

/** Only the first booking owns the original shop dates. A skipped week
 * and a conflict never become series members. */
function expectSeries(visits: Visits, dates: readonly LocalDate[]) {
  expect(visits).toHaveLength(dates.length);
  const slots = dates.map((localDate) => {
    const visit = visits.find((item) => item['localDate'] === localDate);
    if (!visit) throw new Error('Missing booking for ' + localDate);
    return { appointmentId: visit.id, localDate };
  });
  const anchor = slots[0]?.appointmentId;
  expect(anchor).toBeTruthy();
  for (const visit of visits) {
    expect(visit['repeatSeriesId']).toBe(anchor);
    if (visit.id === anchor) {
      expect(visit['repeatEveryWeeks']).toBe(1);
      expect(visit['repeatSlots']).toEqual(slots);
    } else {
      expect(visit).toHaveProperty('repeatEveryWeeks', null);
      expect(visit).toHaveProperty('repeatSlots', null);
    }
  }
}

test('a receptionist skips a conflict and a free week, moves only the last visit and continues the series', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const run = attemptKey(test.info());
  const desk = 'e2e-repeat-desk-' + run;
  const client = 'e2e-repeat-client-' + run;
  const other = 'e2e-repeat-other-' + run;
  const occupied = 'e2e-repeat-busy-' + run;
  const phone = runPhoneOf(client);
  const first = firstWednesday(test.info());
  const conflict = LocalDate.addDays(first, 7);
  const skipped = LocalDate.addDays(first, 14);
  const last = LocalDate.addDays(first, 21);
  // The desk rounds to the next five-minute tick. Let the clock run while
  // the editor opens, leaving room before 10:00 even on a cold emulator.
  await page.clock.setSystemTime(shopInstant(first, 9, 58));
  await seedUserProfile(desk, { roles: [Role.Receptionist] });
  await seedUserProfile(client, {
    firstName: 'Нина',
    lastName: 'Петрова',
    phone,
  });
  const customerId = await seedCustomerRecord(client);
  const visits = () => readAppointmentsOwnedBy(client);
  await seedUserProfile(other, { firstName: 'Мартин', lastName: 'Маринов' });
  try {
    await seedUpcomingAppointment(
      occupied,
      other,
      conflict + 'T10:00:00',
      DEV_CHAIR.barberId,
    );
    // A direct fixture write has no booking transaction. Wait for its
    // trigger to publish the conflict that a normal booking writes atomically.
    await expect
      .poll(
        () => readBarberBusyDay(BarberId.of(DEV_CHAIR.barberId), conflict),
        {
          timeout: 60_000,
        },
      )
      .toMatchObject({
        blocks: expect.arrayContaining([
          expect.objectContaining({ startMinutes: 600, endMinutes: 630 }),
        ]),
      });
    const original = await readAppointmentsOwnedBy(other);
    expect(original).toHaveLength(1);
    expect(await visits()).toEqual([]);
    await signInAs(page, desk, [Role.Receptionist]);
    await page.goto('/staff/clients');
    await page.getByTestId('staff-clients-query').fill('0' + phone.slice(4));
    await page.getByTestId('staff-client-' + customerId).click();
    await page.getByTestId('client-quick-book').click();
    const draft = page.getByTestId('staff-create-sheet');
    await expect(
      draft.getByTestId('staff-visit-client-row-' + client),
    ).toContainText('Нина Петрова', { timeout: 30_000 });
    await expect(
      draft.getByTestId('staff-visit-barber-' + DEV_CHAIR.barberId),
    ).toBeVisible();
    await draft.getByTestId('staff-visit-choose-service').click();
    await draft
      .getByTestId('staff-visit-service-' + DEV_CHAIR.serviceId)
      .click();
    await draft.getByTestId('staff-visit-service-apply').click();
    await expect(draft.getByTestId('staff-visit-start')).toHaveValue('10:00');
    await draft.getByTestId('staff-visit-repeat').click();
    const sheet = page.getByTestId('staff-repeat-sheet');
    // Wait for the entry focus handoff before sending the first key.
    await expect(sheet.locator('.ui-sheet__surface').first()).toBeFocused();
    await sheet.getByTestId('repeat-preview').press('Enter');
    await expect(sheet.getByTestId('repeat-summary')).toBeFocused();
    const day = (date: LocalDate) => sheet.getByTestId('repeat-day-' + date);
    await expect(day(first)).toHaveAttribute('data-state', 'AVAILABLE', {
      timeout: 30_000,
    });
    await expect(sheet.locator('[data-testid^="repeat-day-"]')).toHaveCount(4);
    await expect(day(conflict)).toHaveAttribute('data-state', 'UNAVAILABLE');
    await expect(day(conflict).getByRole('checkbox')).toHaveCount(0);
    for (const date of [first, skipped, last]) {
      await expect(day(date)).toHaveAttribute('data-state', 'AVAILABLE');
      await expect(day(date).getByRole('checkbox')).toBeChecked();
    }
    await expect(sheet.getByRole('switch')).toHaveCount(0);
    const skip = day(skipped).getByRole('checkbox');
    await skip.press('Space');
    await expect(skip).toBeFocused();
    await expect(skip).not.toBeChecked();
    await expect(sheet.getByTestId('repeat-save')).toContainText('2');
    expect(await visits()).toEqual([]);
    expect(await readAppointmentsOwnedBy(other)).toEqual(original);

    // Lose the last reply *after* the real callable has committed. Retrying
    // must resolve the same appointment and leave the first one alone.
    const sent: string[] = [];
    await page.route('**/commitBooking', async (route) => {
      const request = route.request();
      if (request.method() !== 'POST') return route.continue();
      const body = request.postDataJSON() as { data: { attemptId: string } };
      sent.push(body.data.attemptId);
      if (sent.length !== 2) return route.continue();
      const committed = await route.fetch();
      expect(committed.status()).toBe(200);
      await route.abort('failed');
    });
    await sheet.getByTestId('repeat-save').press('Enter');
    await expect(day(last)).toHaveAttribute('data-state', 'RETRY', {
      timeout: 30_000,
    });
    await expect(day(first)).toHaveAttribute('data-state', 'SAVED');
    await expect(sheet.getByRole('checkbox')).toHaveCount(0);
    expect(await visits()).toHaveLength(2);
    await sheet.getByTestId('repeat-save').press('Enter');
    for (const date of [first, last]) {
      await expect(day(date)).toHaveAttribute('data-state', 'SAVED', {
        timeout: 30_000,
      });
    }
    expect(sent).toHaveLength(3);
    expect(sent[1]).toBe(sent[2]);
    expect(sent[0]).not.toBe(sent[1]);
    await expect(sheet.getByTestId('repeat-summary')).toContainText('2');
    await expect(sheet.getByTestId('repeat-summary')).toBeFocused();
    await sheet.getByTestId('repeat-done').press('Enter');
    await expect(sheet).toHaveCount(0);
    await expect(draft).toHaveCount(0);
    await expect
      .poll(() => page.evaluate(() => document.body.style.overflow))
      .not.toBe('hidden');
    const saved = await visits();
    expectSeries(saved, [first, last]);
    expect(new Set(saved.map((visit) => visit.id)).size).toBe(2);
    for (const date of [first, last]) {
      expect(saved.find((visit) => visit['localDate'] === date)).toMatchObject({
        bookingStatus: BookingStatus.Confirmed,
        revision: 0,
        startMinutes: 600,
        endMinutes: 600 + DEV_CHAIR.durationMinutes,
        utcEpochMs: shopInstant(date, 10),
        locationId: DEV_CHAIR.locationId,
        ownerUserId: client,
        ownerCustomerId: customerId,
        subjectCustomerIds: [customerId],
        barberIds: [DEV_CHAIR.barberId],
        seats: [
          { serviceId: DEV_CHAIR.serviceId, barberId: DEV_CHAIR.barberId },
        ],
      });
    }
    const anchor = saved.find((visit) => visit['localDate'] === first);
    const tail = saved.find((visit) => visit['localDate'] === last);
    if (!anchor || !tail) throw new Error('Incomplete series');
    expect(anchor.id).toBe(sent[0]);
    expect(tail.id).toBe(sent[1]);
    await page.unroute('**/commitBooking');
    const series = page.getByTestId('staff-series-sheet');
    const openTail = async (time: string) => {
      await page.goto(
        `/staff/schedule?day=${last}&view=agenda&barber=${DEV_CHAIR.barberId}`,
      );
      const card = page.locator(
        `[data-testid="staff-visit-row"][data-row-id="${tail.id}#${DEV_CHAIR.barberId}"]`,
      );
      await expect(card).toBeVisible({ timeout: 30_000 });
      await expect(card).toHaveAccessibleName(/Част от поредица посещения/);
      await expect(card).toHaveAccessibleName(new RegExp(time));
      await expect(card.locator('[data-name="visit.repeat"]')).toBeVisible();
      await card.click();
      await page
        .getByTestId('staff-visit-sheet')
        .getByTestId('staff-visit-series')
        .click();
      await expect(series).toBeVisible();
      await expect(series.getByTestId('series-time')).toHaveValue(time, {
        timeout: 30_000,
      });
    };

    await openTail('10:00');
    await series.getByTestId('series-time').fill('11:00');
    await series.getByTestId('series-preview').click();
    const move = series.getByTestId('series-day-' + last);
    await expect(move).toHaveAttribute('data-state', 'AVAILABLE', {
      timeout: 30_000,
    });
    await expect(series.locator('[data-testid^="series-day-"]')).toHaveCount(1);
    const movedDate = move.getByRole('checkbox');
    await expect(movedDate).toBeChecked();
    await expect(movedDate).toHaveAccessibleName(/10:00.*11:00/);
    await movedDate.press('Space');
    await expect(series.getByTestId('series-save')).toBeDisabled();
    await movedDate.press('Space');
    await expect(series.getByTestId('series-save')).toBeEnabled();
    expect(await visits()).toEqual(saved);
    expect(await readAppointmentsOwnedBy(other)).toEqual(original);

    // Drop the reply after the server changes the chair. A retry must reuse
    // the whole intent, including its original revision and operation id.
    const edits: BookingCall.StaffEdit[] = [];
    await page.route('**/staffEditAppointment', async (route) => {
      const request = route.request();
      if (request.method() !== 'POST') return route.continue();
      const { data } = request.postDataJSON() as {
        data: BookingCall.StaffEdit;
      };
      edits.push(data);
      if (edits.length !== 1) return route.continue();
      const committed = await route.fetch();
      expect(committed.status()).toBe(200);
      await route.abort('failed');
    });
    await series.getByTestId('series-save').click();
    await expect(move).toHaveAttribute('data-state', 'RETRY', {
      timeout: 30_000,
    });
    expect(edits).toHaveLength(1);
    expect(edits[0]).toMatchObject({
      appointmentId: tail.id,
      repeatSeriesId: anchor.id,
      operationId: expect.any(String),
      expectedVersion: 0,
    });
    const moved = await visits();
    expect(moved).toHaveLength(2);
    expect(moved).toContainEqual(anchor);
    expect(moved.find((visit) => visit.id === tail.id)).toMatchObject({
      bookingStatus: BookingStatus.Confirmed,
      localDate: last,
      repeatSeriesId: anchor.id,
      revision: 1,
      writeOperationId: edits[0]?.operationId,
      startMinutes: 660,
      endMinutes: 660 + DEV_CHAIR.durationMinutes,
      utcEpochMs: shopInstant(last, 11),
    });
    await series.getByTestId('series-save').click();
    await expect(move).toHaveAttribute('data-state', 'SAVED', {
      timeout: 30_000,
    });
    expect(edits).toHaveLength(2);
    expect(edits[1]).toEqual(edits[0]);
    expect(await visits()).toEqual(moved);
    expect(await readAppointmentsOwnedBy(other)).toEqual(original);
    await series.getByTestId('series-done').click();
    await expect(series).toBeHidden();
    await expect(page.getByTestId('staff-visit-sheet')).toBeHidden();

    await openTail('11:00');
    await series.getByTestId('series-continue').click();
    await expect(sheet).toBeVisible();
    await sheet.getByTestId('repeat-preview').click();
    const following = [7, 14, 21, 28].map((days) =>
      LocalDate.addDays(last, days),
    );
    await expect(sheet.locator('[data-testid^="repeat-day-"]')).toHaveCount(4);
    for (const date of following) {
      await expect(day(date)).toHaveAttribute('data-state', 'AVAILABLE', {
        timeout: 30_000,
      });
      await expect(day(date).getByRole('checkbox')).toBeChecked();
    }
    expect(await visits()).toEqual(moved);
    await sheet.getByTestId('repeat-save').click();
    for (const date of following) {
      await expect(day(date)).toHaveAttribute('data-state', 'SAVED', {
        timeout: 30_000,
      });
    }
    await sheet.getByTestId('repeat-done').click();
    await expect(sheet).toBeHidden();
    const all = await visits();
    expect(all).toHaveLength(6);
    for (const visit of moved) expect(all).toContainEqual(visit);
    const next = all.filter((visit) => !moved.some((v) => v.id === visit.id));
    expectSeries(next, following);
    for (const date of following) {
      expect(next.find((visit) => visit['localDate'] === date)).toMatchObject({
        bookingStatus: BookingStatus.Confirmed,
        bookedFromAppointmentId: date === following[0] ? tail.id : null,
        startMinutes: 660,
        endMinutes: 660 + DEV_CHAIR.durationMinutes,
        utcEpochMs: shopInstant(date, 11),
        ownerCustomerId: customerId,
        locationId: DEV_CHAIR.locationId,
        barberIds: [DEV_CHAIR.barberId],
        seats: [
          { serviceId: DEV_CHAIR.serviceId, barberId: DEV_CHAIR.barberId },
        ],
      });
    }
    // Shift three visits together. The second keeps its original time.
    const firstNew = next.find((row) => row['localDate'] === following[0]);
    if (!firstNew) throw new Error('Missing continuation anchor');
    const openContinuation = async () => {
      await page.goto(
        `/staff/schedule?day=${following[0]}&view=agenda&barber=${DEV_CHAIR.barberId}`,
      );
      await page
        .locator(
          `[data-testid="staff-visit-row"][data-row-id="${firstNew.id}#${DEV_CHAIR.barberId}"]`,
        )
        .click();
      await page.getByTestId('staff-visit-series').click();
    };
    await openContinuation();
    await series.getByTestId('series-time').fill('11:30');
    await series.getByTestId('series-preview').click();
    await expect(series.locator('[data-state="AVAILABLE"]')).toHaveCount(4, {
      timeout: 30000,
    });
    await series
      .getByTestId('series-day-' + following[1])
      .getByRole('checkbox')
      .click();
    expect(await visits()).toEqual(all);
    await series.getByTestId('series-save').click();
    await expect(series.locator('[data-state="SAVED"]')).toHaveCount(3, {
      timeout: 30000,
    });
    await series.getByTestId('series-done').click();
    const shifted = await visits();
    for (const visit of moved) expect(shifted).toContainEqual(visit);
    for (const date of following) {
      const current = shifted.find((row) => row['localDate'] === date);
      if (date === following[1])
        expect(current).toEqual(next.find((row) => row['localDate'] === date));
      else
        expect(current).toMatchObject({
          repeatSeriesId: firstNew.id,
          startMinutes: 690,
          revision: 1,
          utcEpochMs: shopInstant(date, 11, 30),
        });
    }

    // Drop the first cancellation response after commit. Other dates
    // should still settle and only the unconfirmed one should retry.
    const cancellations: BookingCall.Transition[] = [];
    await page.route('**/transitionAppointment', async (route) => {
      const request = route.request();
      if (request.method() !== 'POST') return route.continue();
      const { data } = request.postDataJSON() as {
        data: BookingCall.Transition;
      };
      cancellations.push(data);
      if (cancellations.length !== 1) return route.continue();
      const committed = await route.fetch();
      expect(committed.status()).toBe(200);
      await route.abort('failed');
    });
    await openContinuation();
    await series.getByTestId('series-cancel').click();
    await expect(series.locator('[data-testid^="series-day-"]')).toHaveCount(4);
    await series
      .getByTestId('series-day-' + following[1])
      .getByRole('checkbox')
      .click();
    await expect(series.getByRole('checkbox', { checked: true })).toHaveCount(
      3,
    );
    await series.getByTestId('series-cancel-save').click();
    const confirm = page.getByRole('alertdialog');
    await expect(confirm).toBeVisible();
    expect(await visits()).toEqual(shifted);
    await confirm.getByRole('button', { name: /Отмени часовете/ }).click();
    await expect(series.locator('[data-state="SAVED"]')).toHaveCount(2, {
      timeout: 30000,
    });
    await expect(series.locator('[data-state="RETRY"]')).toHaveCount(1);
    expect(cancellations).toHaveLength(3);
    const beforeRetry = await visits();
    await series.getByTestId('series-save').click();
    await expect(series.locator('[data-state="SAVED"]')).toHaveCount(3, {
      timeout: 30000,
    });
    await series.getByTestId('series-done').click();
    const cancelled = await visits();
    expect(cancellations).toHaveLength(4);
    expect(cancellations[3]).toEqual(cancellations[0]);
    expect(cancelled).toEqual(beforeRetry);
    expect(cancelled).toHaveLength(6);
    for (const visit of moved) expect(cancelled).toContainEqual(visit);
    for (const visit of next) {
      const row = cancelled.find((item) => item.id === visit.id);
      if (visit['localDate'] === following[1]) expect(row).toEqual(visit);
      else
        expect(row).toMatchObject({
          bookingStatus: BookingStatus.Cancelled,
          repeatSeriesId: firstNew.id,
        });
    }
    expect(await customerIdsForContact(client, phone)).toEqual([customerId]);
    expect(await readAppointmentsOwnedBy(other)).toEqual(original);
  } finally {
    for (const visit of await visits()) await removeAppointment(visit.id);
    await removeAppointment(occupied);
  }
});
