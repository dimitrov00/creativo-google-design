import { expect, test } from '@playwright/test';
import { Role } from '@creativo/domains/identity/components';
import { attemptKey } from './support/attempt-key';
import { seedUserProfile, tierFixture } from './support/seed-firestore';
import { signInAs } from './support/sign-in';

test('a shop owner previews tomorrow’s thresholds and a corrected visit changes today’s tier', async ({
  browser,
}) => {
  test.setTimeout(150_000);
  const uid = 'tier-' + attemptKey(test.info());
  const admin = 'owner-' + uid;
  await seedUserProfile(uid, { firstName: 'Tina', lastName: 'Member' });
  await seedUserProfile(admin, {
    firstName: 'Toni',
    lastName: 'Owner',
    roles: [Role.Admin],
  });
  const rig = await tierFixture(uid, admin);
  const owner = await browser.newPage();
  const client = await browser.newPage({
    viewport: { width: 320, height: 720 },
  });
  try {
    await signInAs(owner, admin, [Role.Admin]);
    await owner.goto('/admin/loyalty/rhythm');
    await owner.getByTestId('tier-open').click({ timeout: 20_000 });
    const field = owner.getByTestId('tier-silver');
    await expect(field).toHaveValue('6', { timeout: 20_000 });
    await field.fill('12');
    await expect(owner.getByTestId('tier-invalid')).toBeVisible();
    await expect(owner.getByTestId('tier-schedule')).toHaveCount(0);
    await owner.getByTestId('tier-discard').click();
    await expect(field).toHaveValue('6');
    await field.fill('7');
    await expect(owner.getByTestId('tier-preview')).toContainText(
      /Bronze|Бронз/,
    );
    await owner.getByTestId('tier-schedule').press('Enter');
    await expect(owner.getByTestId('tier-planned')).toContainText(
      /Silver 7|Сребро 7/,
      { timeout: 20_000 },
    );
    await owner.reload();
    await owner.getByTestId('tier-open').click();
    await expect(owner.getByTestId('tier-planned')).toContainText(
      /Silver 7|Сребро 7/,
    );
    await expect(owner.getByTestId('tier-active')).toContainText(
      /Silver 6|Сребро 6/,
    );

    await signInAs(client, uid, [Role.Client]);
    await client.goto('/account/loyalty');
    await expect(client.getByTestId('client-loyalty-tier')).toHaveText(
      /Silver|Сребро/,
      { timeout: 20_000 },
    );
    await expect(client.getByTestId('client-loyalty-progress')).toContainText(
      /Gold|Злато/,
    );
    await rig.reverseVisit();
    await client.reload();
    await expect(client.getByTestId('client-loyalty-tier')).toHaveText(
      /Bronze|Бронз/,
      { timeout: 20_000 },
    );
    await expect(client.getByTestId('client-loyalty-progress')).toContainText(
      /Silver|Сребро/,
    );
    await owner.goto('/staff/clients?client=' + rig.customerId);
    await expect(owner.getByTestId('client-head-tier')).toHaveText(
      /Bronze|Бронз/,
      { timeout: 20_000 },
    );
  } finally {
    await Promise.all([owner.close(), client.close()]);
    await rig.dispose();
  }
});
