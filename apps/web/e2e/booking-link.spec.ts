import { expect, test, type Page } from '@playwright/test';
import { Role } from '@creativo/domains/identity/components';
import { BookingLinkEvent } from '@creativo/domains/analytics/components';
import { Callables } from '@creativo/domains/contracts/ports';
import { DEV_CHAIR } from './support/appointment-seed-document';
import { attemptKey } from './support/attempt-key';
import { bookableDays, bookingLane } from './support/booking-days';
import {
  readAppointmentsOwnedBy,
  removeAppointment,
  seedCustomerRecord,
  seedUserProfile,
} from './support/seed-firestore';
import { signInAs } from './support/sign-in';

const service = '/book?service=' + DEV_CHAIR.serviceId;
const barber = '/book?barber=' + DEV_CHAIR.barberId;
const both = service + '&barber=' + DEV_CHAIR.barberId;

async function marks(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    performance
      .getEntriesByType('mark')
      .map((entry) => entry.name)
      .filter((name) => name.startsWith('booking-link.')),
  );
}

async function reportedPairs(admin: Page) {
  await admin.goto('/staff/analytics');
  const report = admin.getByTestId('analytics-booking-links');
  await expect(report).toBeVisible({ timeout: 45_000 });
  await report.scrollIntoViewIfNeeded();
  const row = report.getByTestId('analytics-links-BOTH');
  const empty = report.getByTestId('analytics-links-empty');
  await expect(row.or(empty)).toBeVisible({ timeout: 30_000 });
  if (await empty.isVisible()) return { opened: 0, booked: 0 };
  const counts = await row.innerText();
  const pair =
    /(?:Отворени|Opened)\s+(\d+)\s+·\s+(?:Записани|Booked)\s+(\d+)/u.exec(
      counts,
    );
  if (!pair)
    throw new Error(
      'Missing opening or booking figures in the service and barber row',
    );
  return { opened: Number(pair[1]), booked: Number(pair[2]) };
}

/** Observe the real emulated callable, including its acknowledgement. */
async function accepted(page: Page, event: BookingLinkEvent) {
  const response = await page.waitForResponse(
    (res) =>
      res.request().method() === 'POST' &&
      res.url().endsWith('/' + Callables.TrackBookingLink) &&
      res.request().postDataJSON().data.event === event,
    { timeout: 45_000 },
  );
  expect(response.ok()).toBe(true);
  expect(await response.json()).toMatchObject({ result: { accepted: true } });
  return response.request().postDataJSON().data as {
    attemptId: string;
    appointmentId: string | null;
  };
}

test('a shared service and barber link converts once across sign-in and reload in the shop report', async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  // Capture the browser handoff only. The add, slot, confirmation and
  // stored appointment below all use the real local services.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async (data: ShareData) => {
        document.documentElement.dataset['shared'] = data.url;
      },
    });
  });
  await page.goto(service + '&campaign=never-forward');
  const sheet = page.getByRole('dialog', {
    name: /Оформяне на брада|Beard trim/,
  });
  await expect(sheet).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('booking-add-to-bag')).toBeDisabled();
  await sheet.getByTestId('share-booking-link').click();
  const origin = new URL(page.url()).origin;
  await expect(page.locator('html')).toHaveAttribute(
    'data-shared',
    origin + service,
  );
  expect(await marks(page)).toEqual(['booking-link.service.open']);
  await page.getByTestId('booking-barber-menu').click();
  await page.getByTestId('booking-barber-' + DEV_CHAIR.barberId).click();
  await sheet.getByTestId('share-booking-link').click();
  await expect(page.locator('html')).toHaveAttribute(
    'data-shared',
    origin + both,
  );
  const link = await page.locator('html').getAttribute('data-shared');
  if (!link) throw new Error('Booking link was not shared');

  const uid = 'e2e-link-' + attemptKey(test.info());
  await seedUserProfile(uid, {
    firstName: 'Ива',
    lastName: 'Петрова',
    phone: '+359881112235',
  });
  await seedCustomerRecord(uid);
  const adminUid = 'e2e-link-admin-' + attemptKey(test.info());
  await seedUserProfile(adminUid, {
    firstName: 'Админ',
    lastName: 'Салонов',
    roles: [Role.Admin],
  });
  const admin = await browser.newPage({ baseURL: origin });
  await signInAs(admin, adminUid, [Role.Admin]);
  const baseline = await reportedPairs(admin);
  const opening = accepted(page, BookingLinkEvent.Open);
  await page.goto(link);
  await expect(page.getByTestId('booking-barber-menu')).toContainText('Иван');
  const open = await opening;
  expect(open.appointmentId).toBeNull();
  expect(await marks(page)).toEqual(['booking-link.both.open']);
  await expect(page.getByTestId('booking-bag-count')).toHaveCount(0);
  await page.getByTestId('booking-add-to-bag').click();
  await expect(page.getByTestId('booking-bag-count')).toHaveText('1');
  await signInAs(page, uid, [Role.Client]);
  await expect(page).toHaveURL(/[?&]step=/);
  await page.reload();
  await expect(page.getByTestId('booking-bag-count')).toHaveText('1');
  await page.getByTestId('booking-services-continue').click();
  const days = bookableDays(page);
  const workers = Math.max(1, test.info().config.workers);
  await expect(days.nth(2 * workers - 1)).toBeVisible({ timeout: 60_000 });
  const day = days.nth(
    workers + bookingLane(test.info(), (await days.count()) - workers),
  );
  const date = await day.getAttribute('data-day-key');
  await day.click();
  await page.getByTestId('booking-time-pick').click();
  await page.getByTestId('booking-time').last().click();
  await page.getByTestId('booking-time-continue').click();
  await page.getByTestId('booking-schedule-continue').click();
  const confirming = accepted(page, BookingLinkEvent.Confirmed);
  await page.getByTestId('booking-review-confirm').click();
  await expect(page.getByTestId('booking-machine')).toHaveAttribute(
    'data-state',
    'confirmed',
    {
      timeout: 30_000,
    },
  );
  const booked = await readAppointmentsOwnedBy(uid);
  try {
    expect(booked).toMatchObject([
      {
        bookingStatus: 'CONFIRMED',
        localDate: date,
        seats: [
          { serviceId: DEV_CHAIR.serviceId, barberId: DEV_CHAIR.barberId },
        ],
      },
    ]);
    const confirmation = await confirming;
    expect(confirmation.attemptId).toBe(open.attemptId);
    expect(confirmation.appointmentId).toBe(booked[0]?.id);
    expect(await marks(page)).toEqual(['booking-link.both.confirmed']);
    expect(await reportedPairs(admin)).toEqual({
      opened: baseline.opened + 1,
      booked: baseline.booked + 1,
    });
    const report = admin.getByTestId('analytics-booking-links');
    await expect(report.getByTestId('analytics-links-BOTH')).toContainText('%');
    await expect(report).not.toContainText(uid);
    await expect(report).not.toContainText('never-forward');
    await expect(report).not.toContainText('+359881112235');
  } finally {
    await admin.close();
    for (const appointment of booked) await removeAppointment(appointment.id);
  }
});

test('a stale pair recovers to the live service picker and keeps the existing bag', async ({
  page,
}) => {
  await page.goto(barber);
  await expect(page.getByTestId('booking-link-filter')).toContainText('Иван');
  expect(await marks(page)).toEqual(['booking-link.barber.open']);
  await page.getByTestId('service-card-' + DEV_CHAIR.serviceId).click();
  await expect(page.getByTestId('booking-barber-menu')).toContainText('Иван');
  await page.getByTestId('booking-add-to-bag').click();
  await expect(page.getByTestId('booking-bag-count')).toHaveText('1');
  const stale = accepted(page, BookingLinkEvent.Stale);
  await page.goto('/book?service=removed-service&barber=former-barber');
  await expect(page.getByTestId('booking-link-stale')).toBeVisible();
  expect((await stale).appointmentId).toBeNull();
  expect(await marks(page)).toEqual(['booking-link.both.stale']);
  await expect(page.getByTestId('booking-bag-count')).toHaveText('1');
  await page.getByTestId('service-card-' + DEV_CHAIR.serviceId).click();
  await expect(page.getByTestId('booking-barber-menu')).toContainText('Иван');
  await page.getByTestId('booking-add-to-bag').click();
  await expect(page.getByTestId('booking-bag-count')).toHaveText('1');
  await page.getByTestId('booking-services-continue').click();
  await expect(bookableDays(page).first()).toBeVisible({ timeout: 60_000 });
  await bookableDays(page).first().click();
  await page.getByTestId('booking-time-pick').click();
  await expect(page.getByTestId('booking-time').first()).toBeVisible();
});
