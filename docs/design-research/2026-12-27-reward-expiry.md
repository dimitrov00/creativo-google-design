# Purchased rewards in the local rehearsal

Use synthetic accounts only. The [browser rehearsal](../../apps/web/e2e/loyalty-purchase.spec.ts) uses one worked visit and a 20% coupon valid for 30 days. Dismissing the purchase confirmation leaves points and stock untouched. Confirming on two devices should produce one debit, one receipt and one single-use coupon. The server recognizes retries with the original operation ID. After an interrupted purchase, reload the wallet and check the ledger before making another purchase.

## What the client should see

Open **Loyalty**. **Exchange points** offers funded, single-use discounts without a public promo code. Free-service offers stay hidden because the bill covers the whole party. The shop checks stock, price, validity, account ownership and personal limits again at confirmation. If the wallet and balance disagree, retry the read. When the history exceeds 200 redemption events the wallet withholds offers that need a personal limit check.

**Recent exchanges** shows the last ten purchase, return and expiry entries with their balance at the time. This view strips staff and visit identifiers. Reload it after a desk correction or expiry. A returned purchase restores points. An expired coupon leaves the balance unchanged.

## What the desk should see

- **Reserve a coupon.** Saving a visit bill consumes its single use. The desk needs current booking access and the coupon must reduce the bill. A second visit cannot spend it. Removing the line, canceling the visit or recording a no-show returns that use only to the client whose coupon the visit held. Reopening the visit requires adding the discount again.
- **Check a returned coupon.** It keeps its original deadline. After that instant the desk cannot apply it, even while the ledger still awaits the expiry worker. A bill that already used it retains the discount. Returning the coupon does not refund the purchase points.

## Correct a purchase as a shop administrator

1. Open the client's staff card, go to loyalty and open **Activity**. Load the relevant receipts. Below the list, select **Review purchase** for the receipt number and original points amount. Check the client and receipt before proceeding.
2. Choose **Keep purchase** to dismiss the confirmation without changing the account. Choose **Return points** to revoke an unused, unexpired coupon. The [transaction](../../libs/domains/src/loyalty/pipelines/settle-reward.pipeline.ts) checks the current administrator, the grant and both original journal entries. It restores the original cost and stock once and appends the correction.
3. Check the updated balance and coupon status. An already spent, expired or unverifiable purchase cannot be returned. If the result is uncertain, refresh Activity and check the coupon before retrying. Escalate disputed balances and preserve the original entries.

## Expiry and recovery

While both loyalty points and coupon grants are enabled, [the worker](../../libs/domains/src/loyalty/pipelines/sweep-reward-expiry.pipeline.ts) checks up to 20 due purchases every 15 minutes. Its index uses `couponGrants.grantStatus` and `rewardCheckAtUtcMs`. The latter schedules a check. Only `grantExpiresAtUtcMs` sets the deadline, inclusive to the millisecond. The worker verifies `rewardReceiptId`, expires the grant and appends one explanation in the client's ledger. Points and stock stay spent.

The scheduler retries transport failures up to three times. For `loyalty.reward_expiry_deferred`, inspect the grant and matching original receipt and debit in the authorized environment. An unresolved order waits one day before another check. Preserve all records and escalate a repeated mismatch. [The emulator test](../../apps/functions/src/integration/reward-expiry.integration.spec.ts) checks concurrent delivery and a missing catalogue item.

This workflow covers purchases of single-use coupons issued with the receipt link. It does not expire ordinary promotional coupons, points balances or gift vouchers. Production activation and refund policy remain owner decisions.
