import { expect, test } from '@playwright/test';
import {
  BarberId,
  Locale,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { NotificationTopic } from '@creativo/domains/notifications/components';
import { NoticeDeliverySystem } from '@creativo/domains/notifications/systems';
import { WaitlistStatus } from '@creativo/domains/waitlist/primitives';
import { DEV_CHAIR } from '../support/appointment-seed-document';
import { attemptKey } from '../support/attempt-key';
import {
  bookUpToSchedule,
  centerWeekdayFrom,
  minutesOf,
} from '../support/booking-days';
import { closedAppPush } from '../support/closed-app-push';
import {
  readAppointmentsOwnedBy,
  readBarberBusyDay,
  readWaitlistOffer,
  readWaitlistStatuses,
  removeAppointment,
  seedCustomerRecord,
  seedUpcomingAppointment,
  seedUserProfile,
} from '../support/seed-firestore';
import { sure } from '../support/shop-clock';
import { signInAs } from '../support/sign-in';

test('a closed-app tap and the inbox reach the same exclusive offer, claimable once', async ({
  page,
  context,
  browser,
  baseURL,
}) => {
  test.setTimeout(150_000);
  const uid = 'e2e-push-' + attemptKey(test.info());
  const visit = 'gap-' + uid;
  // Separate chair days for the two projects, beyond the synthetic busy days.
  const key = centerWeekdayFrom(
    test.info().project.name === 'csp-pixel-7' ? 30 : 23,
  );
  await seedUserProfile(uid, {
    firstName: 'Eva',
    lastName: 'Offers',
    phone: '+359881112235',
  });
  await seedCustomerRecord(uid);
  await signInAs(page, uid, ['client']);
  await bookUpToSchedule(page, 1);
  const day = page.locator(
    `[data-testid="booking-day"][data-day-key="${key}"]`,
  );
  await expect(day).toBeEnabled({ timeout: 20_000 });
  await day.click();
  await page.getByTestId('booking-time-pick').click();
  const last = page.getByTestId('booking-time').last();
  await expect(last).toBeVisible({ timeout: 20_000 });
  const minutes = minutesOf(await last.innerText());
  const wall =
    String(Math.floor(minutes / 60)).padStart(2, '0') +
    ':' +
    String(minutes % 60).padStart(2, '0');
  await page.getByTestId('booking-time-join-link').click();
  await page.getByTestId('booking-watch-confirm').click();
  await expect(page.getByTestId('booking-waitlisted-appointments')).toBeVisible(
    {
      timeout: 20_000,
    },
  );
  await page.close();

  // Release a real chair while the reader has no app windows.
  await seedUserProfile('occupied-' + uid);
  try {
    await seedUpcomingAppointment(
      visit,
      'occupied-' + uid,
      `${key}T${wall}:00`,
    );
    await expect
      .poll(
        async () => {
          const busy = await readBarberBusyDay(
            BarberId.of(DEV_CHAIR.barberId),
            key,
          );
          const blocks = busy?.['blocks'] as
            { startMinutes: number; endMinutes: number }[] | undefined;
          return blocks?.some(
            (b) => b.startMinutes <= minutes && b.endMinutes > minutes,
          );
        },
        { timeout: 20_000 },
      )
      .toBe(true);
  } finally {
    await removeAppointment(visit);
  }
  await expect
    .poll(() => readWaitlistOffer(uid), { timeout: 30_000 })
    .toMatchObject({
      notificationTopic: NotificationTopic.WaitlistMatch,
      localDate: key,
      startMinutes: minutes,
    });
  const notice = await readWaitlistOffer(uid);
  if (notice?.notificationTopic !== NotificationTopic.WaitlistMatch) {
    throw new Error('Missing waitlist match');
  }
  expect(
    NoticeDeliverySystem.remainingPushSeconds(
      notice.notificationTopic,
      notice.sentAtUtcMs,
      sure(UtcEpochMs.of(Date.now()), 'now'),
    ),
  ).toBeGreaterThan(0);

  // The formatter's translations are pinned in the Functions adapter tests.
  const tap = await closedAppPush(
    context,
    NoticeDeliverySystem.pushPayload(notice, Locale.Bg, {
      title: 'Creativo',
      body: wall,
    }),
  );
  expect(tap.windows).toBe(0);
  expect(tap.shown).toMatchObject([
    { title: 'Creativo', options: { body: wall, tag: notice.id } },
  ]);
  expect(tap.closed).toBe(true);
  expect(tap.opened).toHaveLength(1);
  expect(tap.path).toBe(
    '/book?waitlist=' +
      encodeURIComponent(notice.waitlistRequestId) +
      '&day=' +
      key,
  );
  const reopened = await context.newPage();
  await reopened.goto(tap.path);
  await expect(reopened.getByTestId('booking-review-offer')).toBeVisible({
    timeout: 20_000,
  });

  // An expired session must preserve the offer, and a device that denies
  // notifications can still reach it through the ordinary inbox.
  const second = await browser.newContext({ baseURL, permissions: [] });
  try {
    const fallback = await second.newPage();
    await fallback.goto(tap.path);
    await expect(fallback).toHaveURL(
      (url) =>
        url.pathname === '/auth' &&
        url.searchParams.get('redirect') === tap.path,
    );
    expect(await fallback.evaluate(() => Notification.permission)).toBe(
      'denied',
    );
    await signInAs(fallback, uid, ['client']);
    await fallback.goto('/account/notifications');
    await fallback
      .locator('[data-testid="notifications-row"][data-topic="WAITLIST_MATCH"]')
      .click({ timeout: 20_000 });
    await expect(fallback.getByTestId('booking-review-offer')).toBeVisible({
      timeout: 20_000,
    });
    await reopened.getByTestId('booking-review-confirm').click();
    await expect(reopened.getByTestId('booking-machine')).toHaveAttribute(
      'data-state',
      'confirmed',
      { timeout: 30_000 },
    );
    await fallback.goto(tap.path);
    await expect(fallback.getByTestId('booking-machine')).toHaveAttribute(
      'data-state',
      'location',
      { timeout: 20_000 },
    );
    await expect(fallback.getByTestId('booking-review-offer')).toHaveCount(0);
    expect(await readAppointmentsOwnedBy(uid)).toMatchObject([
      { localDate: key, startMinutes: minutes },
    ]);
    expect(await readWaitlistStatuses(uid)).toEqual([WaitlistStatus.Booked]);
  } finally {
    await second.close();
  }
});
