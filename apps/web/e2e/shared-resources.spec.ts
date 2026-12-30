import { expect, test } from '@playwright/test';
import { Collections } from '@creativo/domains/contracts/entities';
import { Role } from '@creativo/domains/identity/components';
import { attemptKey } from './support/attempt-key';
import {
  readStoredBody,
  seedUserProfile,
  seedWalkInDesk,
} from './support/seed-firestore';
import { signInAs } from './support/sign-in';

test('an owner assigns a service to a shared room, rechecks an edit and removes the constraint after reload', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const run = 'resource-' + attemptKey(test.info());
  const owner = 'owner-' + run;
  await seedUserProfile(owner, { roles: [Role.Admin] });
  const shop = await seedWalkInDesk(run, true);
  const field = (name: string) => page.getByTestId(name);
  const open = async () => {
    await page.goto('/admin/team');
    await field('admin-team-hours').click();
    await field('hours-location-' + shop.locationId).click();
  };
  const save = async () => {
    await field('hours-review').click();
    await expect(field('hours-preview')).toBeFocused({ timeout: 30_000 });
    await field('hours-save').click();
    await expect(field('location-hours-saved')).toBeVisible({
      timeout: 30_000,
    });
  };
  try {
    await signInAs(page, owner, [Role.Admin]);
    await open();
    await field('resource-add').click();
    await expect(field('resource-name-0')).toBeFocused();
    await field('resource-name-0').fill('Treatment room');
    await field('hours-review').click();
    await expect(field('hours-message')).toBeVisible();
    await field('resource-service-0-' + shop.serviceId).press('Space');
    await field('hours-review').click();
    await expect(field('hours-preview')).toBeFocused({ timeout: 30_000 });
    await field('resource-units-0').fill('2');
    await expect(field('hours-save')).toHaveCount(0);
    await save();
    expect(
      await readStoredBody(Collections.Locations, shop.locationId),
    ).toMatchObject({
      sharedResources: [
        { label: 'Treatment room', units: 2, serviceIds: [shop.serviceId] },
      ],
      resourceRevision: 1,
    });
    await open();
    await expect(field('resource-name-0')).toHaveValue('Treatment room');
    await expect(field('resource-service-0-' + shop.serviceId)).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await field('resource-remove-0').click();
    await expect(field('resource-add')).toBeFocused();
    await save();
    expect(
      await readStoredBody(Collections.Locations, shop.locationId),
    ).toMatchObject({
      sharedResources: [],
      resourceRevision: 2,
    });
  } finally {
    await shop.cleanup();
  }
});
