import { expect, test } from '@playwright/test';
import { ServicePhotoStatus } from '@creativo/domains/catalog/components';
import { Collections } from '@creativo/domains/contracts/entities';
import {
  PhotoConsent,
  PhotoConsentSource,
} from '@creativo/domains/customers/components';
import { Role } from '@creativo/domains/identity/components';
import { attemptKey } from './support/attempt-key';
import {
  readStoredBody,
  seedGalleryConsent,
  seedUserProfile,
  storedObjectExists,
} from './support/seed-firestore';
import { signInAs } from './support/sign-in';

test('a client withdraws an in-person grant and the public gallery drops the photo even after a late private upload', async ({
  page,
  browser,
}) => {
  test.setTimeout(150_000);
  const key = attemptKey(test.info());
  const client = 'consent-client-' + key;
  await seedUserProfile(client, { firstName: 'Надя', lastName: 'Петрова' });
  const shot = await seedGalleryConsent(client, key);
  const visitor = await browser.newPage({
    baseURL: test.info().project.use.baseURL,
  });
  const gallery = () => readStoredBody(Collections.ServicePhotos, shot.id);
  const record = () => readStoredBody(Collections.Customers, shot.customerId);
  try {
    await expect.poll(gallery, { timeout: 40_000 }).toMatchObject({
      servicePhotoStatus: ServicePhotoStatus.Published,
      photoMediaPath: shot.copy,
    });
    await visitor.goto('/book?service=' + shot.serviceId);
    const picture = visitor
      .locator('cr-showcase-gallery img[src*="' + shot.id + '"]')
      .first();
    await expect(picture).toBeVisible({ timeout: 30_000 });
    const url = await picture.getAttribute('src');
    if (!url) throw new Error('Public gallery did not resolve its copy');
    expect(decodeURIComponent(url)).toContain(shot.copy);
    expect((await visitor.request.get(url)).ok()).toBe(true);
    await signInAs(page, client, [Role.Client]);
    await page.goto('/account/profile/personal');
    const toggle = page.getByTestId('profile-photo-consent-switch');
    await expect(toggle).toHaveAttribute('aria-checked', 'true', {
      timeout: 30_000,
    });
    await toggle.press('Space');
    await expect(page.getByTestId('profile-photo-withdrawn')).toBeVisible({
      timeout: 30_000,
    });
    await expect(toggle).toHaveCount(0);
    await expect.poll(record).toMatchObject({
      photoConsent: PhotoConsent.NotGiven,
      photoConsentSource: PhotoConsentSource.Client,
    });
    await expect.poll(gallery, { timeout: 30_000 }).toMatchObject({
      servicePhotoStatus: ServicePhotoStatus.AwaitingConsent,
      photoMediaPath: shot.source,
    });
    await expect
      .poll(() => storedObjectExists(shot.copy), { timeout: 30_000 })
      .toBe(false);
    await expect(picture).toHaveCount(0, { timeout: 20_000 });
    await expect(visitor.getByRole('dialog')).toBeVisible();
    expect((await visitor.request.get(url)).status()).toBe(404);

    await shot.latePhoto();
    // Opening the service consumes the query parameter. Reopen the same
    // public link after the late bytes arrive so we inspect that gallery.
    await visitor.goto('/book?service=' + shot.serviceId);
    await expect(visitor.getByRole('dialog')).toBeVisible({ timeout: 20_000 });
    expect(await storedObjectExists(shot.source)).toBe(true);
    expect(await storedObjectExists(shot.copy)).toBe(false);
    expect(await record()).toMatchObject({
      photoConsent: PhotoConsent.NotGiven,
    });
    expect(await gallery()).toMatchObject({
      servicePhotoStatus: ServicePhotoStatus.AwaitingConsent,
    });
    await expect(picture).toHaveCount(0);
  } finally {
    await visitor.close();
    await shot.dispose();
  }
});
