# Client and front desk rehearsal

27 December 2026 · [Readiness tracker](2026-12-27-implementation.md) · [Shop till guide](2026-12-27-till-rehearsal.md) · [Deposits, refunds and daily reconciliation](2026-12-27-deposits.md) · [Resource, calendar, tier, stock and drawer checks](2026-12-28-local-workflows.md)

Use separate demo accounts for the client and the shop. The local browser tests create isolated visits and use real callable responses from the demo emulators. No client needs an email, a payment or a push subscription to take part.

## Personal information · G04 retired

Open **Profile → Personal information**. Check the portrait, name, birthday and contact details. Gift cards and packages belong in **Profile → Wallet**. Neither the personal page nor the staff client card offers a haircut questionnaire. [Privacy handling](2026-12-27-client-intake.md) still covers existing records.

## Verified feedback · G05

1. As an administrator, open **Visit feedback** in Reports and select **Become feedback lead**. Confirm that the customer sees the lead’s name before sending anything.
2. As the person who received a completed service, open that visit and choose **How was your visit?** Select the service, enter a rating and send a private message. Open the public service listing as a guest. It must contain neither the message nor the customer’s identity.
3. Select **Submit anonymous score for review**. Review the request as the named lead. Only an approved score contributes to the public summary. A private message stays private.
4. Edit the score. It leaves the public summary immediately. Confirm that it needs a fresh submission and moderation. Delete it and refresh the staff inbox.

The [three-session test](../../apps/web/e2e/visit-feedback.spec.ts) checks these transitions. The public view rechecks up to 30 recent approved scores against the underlying visits and customer records. A score from a corrected visit can drop out of the results.

## Rebooking reminders · G08

1. In **Notifications**, turn on **Rebooking reminder trial**. This setting is optional and separate from the device switch. It does not subscribe the device or send a message outside the app.
2. Open **My appointments** six weeks or more after the last worked service. An existing appointment suppresses the invitation. The app checks the account’s own seats among its latest 50 appointments. No verified worked service means no offer.
3. Eligible accounts are assigned consistently. Four in five can see the offer immediately. One in five waits another six weeks from the first eligible check, then gets a fresh eligibility check. The reminder links to booking and can be dismissed. A second device cannot claim another reminder.
4. In the whole-shop Reports view, check **Rebooking trial**. This comparison covers the latest 100 enrolled clients across dates. Both groups have the same 42-day observation window. A return must be booked after eligibility and marked worked within the window. An account counts at most once. Clients still in the window, withdrawals and incomplete samples are reported separately.
5. Turn the trial off. A stale request cannot undo the withdrawal. A failed save refreshes the displayed setting. The export includes the trial record, which is deleted during erasure.

The [browser test](../../apps/web/e2e/rebook-trial.spec.ts) covers consent, an existing booking, the booking link, the admin view and withdrawal. The [transaction test](../../apps/functions/src/integration/rebook-trial.integration.spec.ts) covers competing devices and a corrected return. Counts refer to offers reserved by the server. They cannot prove that a person saw the reminder or that the reminder caused a return.

## Walk-in queue · G09

1. From the staff schedule, open Add and choose **Walk-in queue**. Confirm the location before giving the visitor a number. The desk can speak the number or write it down. Visitors can use the queue without a phone or account.
2. Call a number. Skip it if the visitor stepped away. The desk can recall that number without moving other bookings.
3. Choose a chair and service and check availability. Seating checks the roster and occupied time again, then books and records arrival together. If a response is lost, retry the same action before issuing another ticket.
4. With the chair occupied, try to seat the next number there. A conflict should leave that ticket in the queue. Ticket numbers restart on the shop’s next local day.

The [queue journey](../../apps/web/e2e/staff-walk-in-queue.spec.ts) uses keyboard activation and drops the first issue and seating responses after commit. It verifies one ticket and one appointment after the retries. Only ticket numbers are needed at the desk.

The [phone tests](../../apps/web/e2e/staff-queue-access.spec.ts) exercise touch and keyboard entry, scan the open sheet and check that Escape returns focus to Add.

## Gift cards and visit packages · G06

1. On the named client’s staff card, open **Gift cards and visit packages**. Use only a demo receipt. Choose an issuing location and cash or external card. Review the amount, expiry and reference before confirming a payment already made at the till.
2. For a gift card, redeem part and check the remaining amount. For a package, choose one service and at least two visits. One visit covers that service alone at the agreed price and location. A discount or another service on the bill prevents that redemption.
3. Sign in as the recipient, open **Profile → Wallet** and check the code and balance. Confirm that Back returns to Profile and that opening Loyalty is unnecessary. At the desk, try the code on a different client first. Only the named holder can spend it. Save one eligible visit, then reopen the wallet. A two-visit package should show one visit left.
4. As a shop administrator, confirm the refund for an unused issue at the external till first. Record the refund against the original reference with a distinct refund reference. A spent code must not produce a full refund.

The [package journey](../../apps/web/e2e/prepaid.spec.ts) and [gift card journey](../../apps/web/e2e/prepaid-gift.spec.ts) use separate desk and recipient sessions. The [transaction suite](../../apps/functions/src/integration/prepaid.integration.spec.ts) submits competing receipts, refunds and redemptions from different devices. Only use references from the shop’s register. Never put card details or client information into a reference. There is no recurring charge. If the recipient account is blocked or erased, refer the balance and the original receipt to the owner for reconciliation. Do not issue replacement credit or transfer the code.

## Monthly till comparison · G10 prerequisite

1. As a whole-shop administrator, open **Reports** and choose **Compare a month with the till**. Select one location and a complete month. Reload after correcting an attendance outcome or receipt.
2. Reconcile services by visit date. Compare the shop’s cash and card figures after refunds, including tips. Exclude the opening float, voucher draws, retail and prepaid sales. Review missing, reversed, changed or excluded entries and visits awaiting an outcome by day.
3. Enter both figures on the page. A percentage requires a positive register total and complete data. Explain differences above €20 in the shop’s records even if the month is within 2%. Close and reopen the form to clear both figures.

The [month check](../../apps/web/e2e/till-month.spec.ts) verifies that entered totals stay in the browser. The report refuses an incomplete read above 2,000 visits or 2,000 payment marks. Before commissions can be calculated, the shop must reconcile a real month and approve the earnings basis and effective dates. This screen does not set pay or issue payouts.

## Products and stock · G11

1. On the staff schedule, open **Products and stock**. Choose the correct register. Receive five units at €12.50 each. Check the available count.
2. Select a completed visit at the same shop. Record the external card sale of three units. If the response is lost, retry the same entry. Expect two units remaining and €37.50 added to the register once.
3. Record the return of one unit against the original sale. The register should now show a net €25 and the shelf should have three units. The service bill stays unchanged.
4. Adjust down by one for damage, then enter a physical count of zero. Reload and verify the movements and final balance. These two changes leave the register total alone.

The [stock journey](../../apps/web/e2e/staff-retail.spec.ts) changes the roster while a sale response is missing. The [two-desk checks](../../apps/functions/src/integration/desk-races.integration.spec.ts) cover the last item, a return, the same ticket and the same chair. The external till handles the payment and refund and issues the receipts.
