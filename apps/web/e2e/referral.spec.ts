import { expect, test, type Page } from '@playwright/test';
import { attemptKey } from './support/attempt-key';
import {
  seedUpcomingAppointment,
  seedUserProfile,
  seedWorkedAppointment,
} from './support/seed-firestore';
import { signInAs } from './support/sign-in';

/**
 * Refer a friend, end to end over the real functions: one person shares
 * their link from Home, another opens it and says yes, books and comes, and
 * the first one's card follows — to the points it promised. The visit is
 * seeded as the desk leaves it; what is proven here is everything around it:
 * the two calls, the trigger, and that the inviter's own reads are allowed.
 */

/**
 * How long a seeded visit may take to reach the inviter's row. The emulator
 * runs its background triggers one at a time, and the analytics spec's
 * rebuild holds that queue for seconds a step: the visit's trigger waits
 * behind it, so it gets what `waitForAnalyticsRecompute` allows.
 */
const VISIT_FOLLOWED_TIMEOUT_MS = 120_000;

/** The share sheet belongs to the phone: this one keeps what it was handed. */
async function withShareSheet(page: Page): Promise<void> {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async (data: ShareData) => {
        document.documentElement.dataset['shared'] = data.url;
      },
    });
  });
}

test('an invitation is shared, accepted, followed and paid', async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const run = attemptKey(test.info());
  const inviter = `e2e-inviter-${run}`;
  const friend = `e2e-friend-${run}`;
  await seedUserProfile(inviter, { firstName: 'Иван' });
  await seedUserProfile(friend, { firstName: 'Мария' });

  const inviterContext = await browser.newContext();
  const home = await inviterContext.newPage();
  await withShareSheet(home);
  await signInAs(home, inviter, ['client']);
  await home.goto('/account');
  await expect(home.getByTestId('referral-invite')).toBeVisible();
  await expect(home.getByTestId('referral-friends')).toHaveCount(0);
  await home.getByTestId('referral-share').click();
  const root = home.locator('html');
  await expect(root).toHaveAttribute('data-shared', /\/invite\/.+/, {
    timeout: 30_000,
  });
  const link = new URL((await root.getAttribute('data-shared')) ?? '');

  const friendContext = await browser.newContext();
  const invite = await friendContext.newPage();
  // Anybody may read what the link offers; a yes needs a profile.
  await invite.goto(link.pathname);
  await expect(invite.getByTestId('invite-offer')).toBeVisible();
  await invite.getByTestId('invite-accept').click();
  await expect(invite).toHaveURL(/\/auth\?redirect=/);

  await signInAs(invite, friend, ['client']);
  await invite.goto(link.pathname);
  await expect(invite.getByTestId('invite-offer')).toBeVisible();
  await invite.getByTestId('invite-accept').click();
  await expect(invite.getByTestId('invite-accepted')).toContainText('Иван', {
    timeout: 30_000,
  });
  await expect(invite.getByTestId('invite-book')).toHaveAttribute(
    'href',
    '/book',
  );

  // The inviter's page, still open, follows each step on its own.
  const row = home.getByTestId('referral-friend');
  await expect(row).toContainText('Мария');
  await expect(row).toContainText(/Остава да запази час|Still to book/);

  const visit = `appt-${friend}`;
  await seedUpcomingAppointment(visit, friend, '2030-06-01T10:00:00');
  await expect(row).toContainText(
    /Остава първото посещение|First visit still ahead/,
    { timeout: VISIT_FOLLOWED_TIMEOUT_MS },
  );

  await seedWorkedAppointment(visit, friend, '2026-09-01T10:00:00');
  await expect(row).toContainText(/\+30 (точки|points)/, {
    timeout: VISIT_FOLLOWED_TIMEOUT_MS,
  });
  await row.click();
  await expect(home.getByTestId('referral-sheet')).toContainText(
    /Точките са при вас|You both have your points/,
  );

  await inviterContext.close();
  await friendContext.close();
});
