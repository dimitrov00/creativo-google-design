import { expect, test, type Page } from '@playwright/test';
import { expectNoAxeViolations } from '@creativo/shared/axe-scan';
import {
  seedUpcomingAppointment,
  seedUserProfile,
} from './support/seed-firestore';
import { signInAs } from './support/sign-in';
import { THEMES, pinTheme, type Theme } from './support/theme';

/**
 * The page's "now", pinned before the seeded visit — so its fixed
 * `2030-06-01`, printed in the baseline, stays the visit to come on any run
 * date (audit hardening Phase 3, flag 21; the picture shows no "today").
 * The clock RUNS from there (`setSystemTime`, `suite-clock.ts`
 * `pinBrowserClock`): a frozen `Date.now()` starves the Firestore channel's
 * watchdog. It sits before any real run, so the tokens the emulator mints
 * stay valid to the page — `appointments-screenshots.spec.ts`'s instant.
 */
const PINNED_NOW = new Date('2026-09-25T10:00:00+03:00');

async function gotoAccountWithTheme(
  page: Page,
  uid: string,
  theme: Theme,
): Promise<void> {
  await page.clock.setSystemTime(PINNED_NOW);
  await pinTheme(page, theme);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signInAs(page, uid, ['client']);
  await page.goto('/account');
  await expect(page.getByTestId('account-page')).toHaveAttribute(
    'data-state',
    'ready',
  );
}

/**
 * Goal 06.3 screenshot baseline (docs/migration/goals/06-feature-slices.md
 * — "Add a Playwright screenshot spec... per screen"), once per theme
 * (`support/theme.ts`).
 *
 * The profile is three quarters done (birthday in, no photo), so the page
 * ends in its «finish your profile» row — a complete profile shows none. The
 * row is half under the tab bar here; the axe scan still reads it.
 */
test.describe(
  'account dashboard — screenshot baseline',
  { tag: '@screenshot' },
  () => {
    for (const theme of THEMES) {
      test(`populated dashboard — ${theme}`, async ({ page }) => {
        const uid = `e2e-account-screenshot-${theme}-${test.info().testId}`;
        await seedUserProfile(uid, { birthDate: '1990-05-05' });
        await seedUpcomingAppointment(
          `appt-${uid}`,
          uid,
          '2030-06-01T10:00:00',
        );

        await gotoAccountWithTheme(page, uid, theme);
        // The next visit's state is the page's (`data-upcoming` on the host,
        // C1-1); the drawn card is the shared `lib-visit-card`.
        await expect(page.getByTestId('account-page')).toHaveAttribute(
          'data-upcoming',
          'populated',
        );
        await expect(page.getByTestId('account-upcoming')).toBeVisible();
        // The row waits for the photo lookup (a Storage round trip).
        await expect(page.getByTestId('account-page')).toHaveAttribute(
          'data-completion',
          'open',
        );
        await expect(page).toHaveScreenshot(
          `account-dashboard-populated-${theme}.png`,
        );
        // The same settled state, once per theme: contrast differs.
        await expectNoAxeViolations(page);
      });
    }
  },
);
