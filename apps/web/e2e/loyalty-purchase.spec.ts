import { expect, test } from '@playwright/test';
import { Collections } from '@creativo/domains/contracts/entities';
import {
  CouponGrantId,
  JournalEntryId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { Role } from '@creativo/domains/identity/components';
import { GrantStatus } from '@creativo/domains/loyalty/primitives';
import { attemptKey } from './support/attempt-key';
import {
  pilotReward,
  readStoredBody,
  seedUserProfile,
} from './support/seed-firestore';
import { signInAs } from './support/sign-in';

test('a worked visit funds one coupon across two signed-in devices', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const uid = 'reward-' + attemptKey(test.info());
  await seedUserProfile(uid, { firstName: 'Lynn', lastName: 'Lee' });
  const pilot = await pilotReward(uid);
  const account = () =>
    readStoredBody(Collections.LoyaltyAccounts, pilot.customerId);
  const devices = await Promise.all([browser.newPage(), browser.newPage()]);
  try {
    await expect.poll(account, { timeout: 120_000 }).toMatchObject({
      balance: 100,
      seq: 1,
      lifetimeEarned: 100,
    });
    for (const page of devices) {
      await signInAs(page, uid, ['client']);
      await page.goto('/account/loyalty');
      const offer = page.getByTestId('reward-buy-' + pilot.rewardId);
      await expect(offer).toContainText('100', { timeout: 20_000 });
      // The worked test visit is in 2095. Its rate is not today's promise.
      await page.getByTestId('loyalty-guide-points').click();
      const guide = page.getByTestId('loyalty-guide-points-body');
      await expect(guide).toContainText(/no active rate|няма обявени точки/);
      await page.keyboard.press('Escape');
      await expect(guide).toBeHidden();
      await offer.click();
      await page.getByTestId('reward-dismiss').click();
      await expect(page.getByTestId('reward-confirm')).toHaveCount(0);
      await offer.click();
    }
    expect(await account()).toMatchObject({ balance: 100, seq: 1 });
    await Promise.all(
      devices.map((page) => page.getByTestId('reward-confirm').click()),
    );
    for (const page of devices) {
      await expect(page.getByTestId('reward-feedback')).toBeVisible({
        timeout: 30_000,
      });
      await expect(page.getByTestId('client-loyalty-coupons')).toContainText(
        'Pilot trim',
        { timeout: 20_000 },
      );
      await expect(page.getByTestId('client-loyalty-coupons')).toContainText(
        /Bought with points|Получен срещу точки/,
      );
      await expect(page.getByTestId('reward-activity')).toContainText(
        /Spent 100 points|Използвани 100 точки/,
      );
      await expect(
        page.getByTestId('reward-buy-' + pilot.rewardId),
      ).toHaveCount(0);
    }
    await devices[0]!.reload();
    await expect(
      devices[0]!.getByTestId('client-loyalty-coupons'),
    ).toContainText('Pilot trim');
    expect(await account()).toMatchObject({
      balance: 0,
      seq: 3,
      lifetimeEarned: 100,
      lifetimeSpent: 100,
    });
    expect(
      await readStoredBody(Collections.RewardsCatalog, pilot.rewardId),
    ).toMatchObject({ redeemedCount: 1 });
    const receiptId = JournalEntryId.forEntry(pilot.customerId, 3);
    const receipt = await readStoredBody(Collections.ClientJournal, receiptId);
    const grantId = receipt?.['grantCouponGrantId'];
    if (!CouponGrantId.is(grantId))
      throw new Error('Purchase receipt lacks a coupon grant.');
    const grant = await readStoredBody(Collections.CouponGrants, grantId);
    const issued = grant?.['grantedAtUtcMs'];
    if (!UtcEpochMs.is(issued))
      throw new Error('The purchased coupon has no issue time.');
    const deadline = UtcEpochMs.plusDays(issued, 30);
    expect(grant).toMatchObject({
      customerId: pilot.customerId,
      holderUserId: uid,
      grantStatus: GrantStatus.Active,
      rewardReceiptId: receiptId,
      grantExpiresAtUtcMs: deadline,
      rewardCheckAtUtcMs: deadline,
    });
    const owner = 'owner-' + uid;
    await seedUserProfile(owner, {
      firstName: 'Alex',
      lastName: 'Owner',
      roles: [Role.Admin],
    });
    const desk = await browser.newPage();
    try {
      await signInAs(desk, owner, [Role.Admin]);
      await desk.goto('/staff/clients?client=' + pilot.customerId);
      await desk.getByTestId('client-loyalty-all').click({ timeout: 20_000 });
      await desk
        .getByTestId('rewards-action-history')
        .click({ timeout: 20_000 });
      const review = desk.getByTestId('review-return-3');
      await review.click({ timeout: 20_000 });
      await desk.getByTestId('cancel-return').click();
      expect(await account()).toMatchObject({ balance: 0, seq: 3 });
      await review.click();
      await desk.getByTestId('confirm-return').click();
      await expect(desk.getByTestId('return-feedback')).toBeVisible({
        timeout: 20_000,
      });
      await expect
        .poll(account)
        .toMatchObject({ balance: 100, seq: 5, lifetimeSpent: 0 });
      await expect(review).toHaveCount(0);
      expect(
        await readStoredBody(Collections.CouponGrants, grantId),
      ).toMatchObject({
        grantStatus: GrantStatus.Revoked,
        revokedByUserId: null,
      });
      expect(
        await readStoredBody(Collections.RewardsCatalog, pilot.rewardId),
      ).toMatchObject({ redeemedCount: 0 });
      await devices[1]!.reload();
      await expect(
        devices[1]!.getByTestId('reward-buy-' + pilot.rewardId),
      ).toBeVisible({ timeout: 20_000 });
      // It was the only coupon, so its section leaves with it.
      await expect(
        devices[1]!.getByTestId('client-loyalty-coupons'),
      ).toHaveCount(0);
      await expect(devices[1]!.getByTestId('reward-activity')).toContainText(
        /100 points returned|Върнати са 100 точки/,
      );
    } finally {
      await desk.close();
    }
  } finally {
    await Promise.all(devices.map((page) => page.close()));
    await pilot.dispose();
  }
});
