import { expect, test } from '@playwright/test';
import {
  seedProfilePhoto,
  seedUpcomingAppointment,
  seedUserProfile,
} from './support/seed-firestore';
import { signInAs } from './support/sign-in';
import { farVisitDay } from './support/suite-clock';

/**
 * Goal 06.3 exit gate (docs/migration/goals/06-feature-slices.md) — the
 * account dashboard renders live from `AccountStateService`/
 * `observeUpcomingFor` against emulators. `signInAs` skips the real OTP
 * round-trip; `seed-firestore.ts` writes the `users/{uid}`/`appointments/{id}`
 * docs (and the profile photo) directly via the Admin SDK the way a completed
 * onboarding / booking would have.
 */
test.describe('account dashboard', () => {
  // The device on UTC+14, eleven hours ahead of the shop in summer: a visit
  // at 10:00 Sofia is 21:00 on this phone, so an hour read in the device's
  // zone instead of the shop's cannot pass for the right one.
  test.use({ timezoneId: 'Pacific/Kiritimati' });

  test('shows the honest empty state and an open profile-completion item for a fresh profile', async ({
    page,
  }) => {
    const uid = `e2e-account-empty-${test.info().testId}`;
    await seedUserProfile(uid, { birthDate: null });
    await signInAs(page, uid, ['client']);

    await page.goto('/account');
    await expect(page.getByTestId('account-page')).toHaveAttribute(
      'data-state',
      'ready',
    );
    await expect(page.getByTestId('account-upcoming')).toHaveAttribute(
      'data-state',
      'empty',
    );
    // Nothing to book again: «Запази час» is the page's primary
    // action, and the only way to book on screen.
    const book = page.getByTestId('account-book');
    await expect(book).toHaveCount(1);
    await expect(book).toHaveAttribute('href', '/book');
    await expect(page.getByTestId('account-book-else')).toHaveCount(0);

    await expect(page.getByTestId('account-page')).toHaveAttribute(
      'data-completion',
      'open',
    );
    await expect(page.getByTestId('finish-profile')).toHaveAttribute(
      'href',
      '/onboarding?phase=personalize&step=birthday',
    );
    await book.click();
    await expect(page.getByTestId('booking-location-continue')).toBeVisible();
    await expect(page).toHaveURL(
      (url) =>
        url.pathname === '/book' &&
        url.searchParams.get('step') === 'location' &&
        !url.searchParams.has('repeat'),
    );
  });

  test('shows the upcoming appointment once one is live and a complete profile', async ({
    page,
  }) => {
    const uid = `e2e-account-populated-${test.info().testId}`;
    await seedUserProfile(uid, { birthDate: '1990-05-05' });
    await seedProfilePhoto(uid);
    await seedUpcomingAppointment(
      `appt-${uid}`,
      uid,
      `${farVisitDay()}T10:00:00`,
    );
    await signInAs(page, uid, ['client']);

    await page.goto('/account');
    // The next visit's state is the PAGE's (`data-upcoming` on the host,
    // C1-1): the card itself is the shared `lib-visit-card`'s button and
    // carries no state of its own once drawn; the waiting card keeps
    // `data-state` for its empty, loading and error states.
    await expect(page.getByTestId('account-page')).toHaveAttribute(
      'data-upcoming',
      'populated',
    );
    const upcoming = page.getByTestId('account-upcoming');
    await expect(upcoming).toBeVisible();
    // The visit as the shop booked it: its hour in shop time (the device
    // reads 21:00), and its status in words rather than the stored enum.
    await expect(upcoming).toContainText('10:00');
    await expect(upcoming).not.toContainText('21:00');
    await expect(page.getByTestId('account-upcoming-status')).toHaveText(
      /Потвърден|Confirmed/,
    );

    // Complete — birthday and photo both in — so the nudge row has left
    // (owner ruling 2026-07-27: a finished profile shows no nudge at all).
    await expect(page.getByTestId('account-page')).toHaveAttribute(
      'data-completion',
      'complete',
    );
    await expect(page.getByTestId('finish-profile')).toHaveCount(0);

    await expect(page.getByTestId('account-same-again-book')).toHaveCount(1);
    await upcoming.click();
    await expect(page).toHaveURL(
      (url) =>
        url.pathname === '/account/appointments' &&
        url.searchParams.get('visit') === 'appt-' + uid,
    );
  });

  test('opens the selected follow-up, all visits and a fresh booking from the grouped dashboard', async ({
    page,
  }) => {
    const uid = `e2e-account-group-${test.info().testId}`;
    await seedUserProfile(uid);
    for (const hour of [16, 11, 12, 14, 15]) {
      await seedUpcomingAppointment(
        `appt-${hour}-${uid}`,
        uid,
        `${farVisitDay()}T${hour}:00:00`,
      );
    }
    await signInAs(page, uid, ['client']);
    await page.goto('/account');
    const card = page.getByTestId('account-upcoming-section');
    await expect(card.getByTestId('account-upcoming')).toContainText('11:00');
    const rows = card
      .getByTestId('account-upcoming-more')
      .locator('button[data-appointment-id]');
    await expect(rows).toHaveCount(3);
    await expect(rows).toHaveText([/12:00/, /14:00/, /15:00/]);
    await rows.nth(1).click();
    await expect(page).toHaveURL(
      (url) =>
        url.pathname === '/account/appointments' &&
        url.searchParams.get('visit') === `appt-14-${uid}`,
    );
    await page.goto('/account');
    await card.getByTestId('account-upcoming-all').click();
    await expect(page).toHaveURL(/\/account\/appointments$/);
    await page.goto('/account');
    await page.getByTestId('account-book-else').click();
    await expect(page.getByTestId('booking-location-continue')).toBeVisible();
    await expect(page).toHaveURL(
      (url) =>
        url.pathname === '/book' &&
        url.searchParams.get('step') === 'location' &&
        !url.searchParams.has('repeat'),
    );
  });

  test('signing out returns to the marketing landing page', async ({
    page,
  }) => {
    const uid = `e2e-account-signout-${test.info().testId}`;
    await seedUserProfile(uid);
    await signInAs(page, uid, ['client']);

    await page.goto('/account');
    await expect(page.getByTestId('account-page')).toHaveAttribute(
      'data-state',
      'ready',
    );
    // Sign-out lives at the foot of «Профил», the third tab (2026-12-21).
    await page.getByTestId('tab-profile').click();
    await page.getByTestId('profile-menu-sign-out').click();
    await expect(page).toHaveURL(/\/$/, { timeout: 10_000 });

    // Signed out, not merely sent home: the header offers the login again,
    // and the account is behind the auth gate.
    await expect(page.getByTestId('site-login-pill')).toBeVisible();
    await page.goto('/account');
    await expect(page).toHaveURL(/\/auth(\?|$)/);
  });
});
