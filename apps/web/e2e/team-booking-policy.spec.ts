import { expect, test } from '@playwright/test';
import { BookingPolicy } from '@creativo/domains/booking/components';
import {
  BOOKING_POLICY_DOC,
  Collections,
} from '@creativo/domains/contracts/entities';
import { Role } from '@creativo/domains/identity/components';
import { attemptKey } from './support/attempt-key';
import { readStoredBody, seedUserProfile } from './support/seed-firestore';
import { signInAs } from './support/sign-in';

test('an owner can reject, preview and discard a booking policy draft', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const owner = `e2e-policy-owner-${attemptKey(test.info())}`;
  await seedUserProfile(owner, {
    firstName: 'Собственик',
    lastName: 'Правила',
    roles: [Role.Admin],
  });
  const read = () => readStoredBody(Collections.Settings, BOOKING_POLICY_DOC);
  const stored = await read();
  const original = BookingPolicy.withDefaults(stored);
  const next = original.horizonMonths === 3 ? 4 : 3;

  // This settings document is shared by every parallel booking test. Fail
  // closed even if a future regression submits the preview automatically.
  let attemptedWrites = 0;
  await page.route('**/setBookingPolicy', async (route) => {
    attemptedWrites++;
    await route.abort();
  });
  await signInAs(page, owner, ['admin']);
  await page.goto('/admin/team');
  const open = page.getByTestId('admin-team-policy');
  const horizon = page.getByTestId('booking-policy-horizon');
  const review = page.getByTestId('booking-policy-review');
  const save = page.getByTestId('booking-policy-save');
  await open.click();
  await expect(horizon).toHaveValue(String(original.horizonMonths));
  await horizon.fill('0');
  await review.click();
  await expect(page.getByTestId('booking-policy-message')).toBeVisible();
  await expect(save).toHaveCount(0);

  await horizon.fill(String(next));
  const cancellation = page.getByTestId('booking-policy-window');
  await expect(cancellation).toHaveValue(
    String(original.cancellationWindowHours),
  );
  const notice = original.cancellationWindowHours === 6 ? 12 : 6;
  await cancellation.fill(String(notice));
  await review.click();
  await expect(page.getByTestId('booking-policy-preview')).toContainText(
    `${original.horizonMonths} → ${next}`,
  );
  await expect(save).toBeEnabled();
  await expect(page.getByTestId('booking-policy-preview')).toContainText(
    `${original.cancellationWindowHours} → ${notice}`,
  );
  await expect(page.getByTestId('booking-policy-preview')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(horizon).toHaveCount(0);
  await open.click();
  await expect(horizon).toHaveValue(String(original.horizonMonths));
  await expect(save).toHaveCount(0);
  expect(attemptedWrites).toBe(0);
  expect(await read()).toEqual(stored);
});
