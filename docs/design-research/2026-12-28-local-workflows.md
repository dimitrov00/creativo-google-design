# Local workflow rehearsal

28 December 2026 · [Readiness tracker](2026-12-27-implementation.md#further-local-workflows) · [Comparison and goals](2026-12-27-delivery-backlog.md#local-comparison-with-fresha)

Use the development build with the local demo emulators and synthetic records. Each section names what the operator can verify. The shop’s existing register still handles physical payments and receipts. These exercises do not contact calendar providers, suppliers or payment services.

## D01 · Shared equipment and rooms

In **Team**, open the owner’s location hours editor. Add a public room label, set one available unit and choose the services that need it. Review before saving. Changing a quantity or a service invalidates the review. A conflict with an existing visit must be resolved before saving a lower capacity. A service uses a unit during setup and cleanup as well as the service itself.

Book overlapping services with different barbers at the same shop. Only one can reserve the last unit. Move the successful visit and check that another client can book the original time. Cancel the moved visit and verify that the new time is free. Removing the room in the editor should remove the restriction without changing appointments. Each shop can define 12 groups with up to 100 interchangeable units and 100 services per group. Names must be suitable for public display. The month view indicates chair availability. The exact time choices and the final booking check shared capacity and pending waitlist offers.

- [Owner editor, saved assignment and removal](../../apps/web/e2e/shared-resources.spec.ts)
- [Booking, contention and release](../../apps/functions/src/integration/book-appointment.integration.spec.ts)
- [Resource occupancy and boundaries](../../libs/domains/src/scheduling/systems/shared-resource.system.spec.ts)

## D02 · Personal calendar conflicts

From **Schedule**, use the add menu and open **Personal calendar** for a chair you can manage. Import a complete calendar file. Review busy intervals and any conflicting visits. A conflict or stale review stops the change. Remove the conflicting event in the source or resolve the visit separately, then review again. Import a revised file to replace the previous snapshot. Remove the import to clear those blocks while preserving unrelated time off.

The file is parsed in the browser. The server receives busy dates and minutes without titles, descriptions, guests or account credentials. The file limit is 512 KiB, with up to 500 events and 180 merged intervals in the 90-day window. Daily, weekly, monthly and yearly repeats support exclusions. A series with a calendar UID can repeat without an end date. Each import expands only a rolling snapshot. A count, if specified, is limited to 366. Export the original series alongside each moved or cancelled instance. An orphaned or duplicate exception stops the import. Monthly events can use a single date or the first, second, third, fourth or last occurrence of a weekday. Dates that do not exist in a month are skipped. Timed repeats preserve elapsed duration across clock changes. An inclusive cutoff uses the actual instant even during the repeated hour. A time range that folds back to the same or an earlier wall time, or ends inside the repeated hour in a way that would expose occupied minutes, stops the import. Review it manually. Export individual occurrences for unsupported patterns or open repeats without a UID.

Where the browser supports choosing a linked file, select it once for this chair and location. Refresh it after an edit or when the window rolls forward. Confirming reads the file again. If its busy intervals changed, review the new file before saving. A refresh that finds only cancelled or free events offers a separate removal review. Deleting the last event can also trigger this review when the linked file is a complete calendar with `VERSION:2.0` and a product identifier. An empty first import cannot establish a link. Confirmation rechecks the linked file, so an event added after review stops deletion. Forgetting the file drops the local handle and leaves the saved blocks in place. Remove the import separately to clear them. Leaving the schedule or changing accounts ends the link. Ordinary uploads remain available without this browser feature. Live account linking, two-way sync and token revocation remain open.

- [Phone import, conflict review and removal](../../apps/web/e2e/staff-calendar-import.spec.ts)
- [File parsing, dates and exclusions](../../libs/domains/src/scheduling/systems/calendar-file.system.spec.ts)
- [Permission and transaction checks](../../apps/functions/src/integration/set-day-exceptions.integration.spec.ts)

## D04 · Membership tiers

With the development loyalty pilot on, open the administrator’s rhythm page. Check the current thresholds and preview a client with six visits. Change the Silver threshold from six to seven. Confirm the preview before scheduling it for the next shop day. Reload and verify that current and scheduled thresholds remain distinct. A second editor cannot replace the scheduled version.

Open the client’s loyalty page and check the next level. Correct a worked visit to missed attendance. Reopen the client page and staff card and compare the recalculated tier. The pilot counts a completed appointment once per served client across 365 shop days. It does not award extra points, money or discounts. Turning off the pilot hides tier progress and editing.

- [Owner, member and staff journey](../../apps/web/e2e/loyalty-tiers.spec.ts)
- [Concurrent publishing, authorization and corrections](../../apps/functions/src/integration/tier-rules.integration.spec.ts)

## D07 · Replenishment and stock orders

Open **Products and stock** on the staff schedule. Select the location and receive two units of a product. In **Set stock levels**, select the product, enter a low level of two and a target of seven, then review. The product should suggest five units. Export the replenishment CSV and check its suggested and outstanding columns. A low level and target of zero turn off the suggestion.

Use **Log stock order** only after arranging the order with the supplier. One order may be open for each product at each location. Select the product to fill the suggested amount. Confirm five units, then **Receive from order** for three. Reload and check that five units are on hand and two are outstanding. Receive the final two or cancel the remainder. Neither action changes the selling price or cash balance. The app does not contact the supplier. Each location can hold 300 products. A product can have up to 99,999 units on hand and on order combined. The panel shows the 20 most recent movements.

When both shops confirm a physical handoff, choose **Transfer stock**, select the receiving location, then review and confirm two units. In the example with the remainder cancelled, check that the source has three units and the new destination has two. Match the reference in both histories. Retrying a lost reply must leave those counts unchanged. An existing product keeps its price at the receiving shop. A new product takes the source price. An inactive destination or insufficient capacity, including outstanding orders, must leave both shops unchanged. This records a completed handoff in EUR. It does not track goods in transit.

- [Stock levels, CSV, partial receipt, cancellation and transfer](../../apps/web/e2e/stock-order.spec.ts)
- [Competing deliveries and withdrawals](../../apps/functions/src/integration/desk-races.integration.spec.ts)
- [Refusing stale orders and replaying the same receipt](../../libs/domains/src/booking/pipelines/retail.pipeline.spec.ts)

## D08 · Cash movements

Follow the [drawer rehearsal](2026-12-27-till-rehearsal.md#record-cash-outside-sales--d08). Record a float, add cash, transfer some to the safe and record an expense. Check the count, compare it with net cash sales, close and reload. The [browser test](../../apps/web/e2e/cash-drawer.spec.ts) also retries an interrupted response. A shift accepts up to 100 non-sale cash movements. Close and reconcile the shift before starting another.

## Recover an interrupted transfer or drawer entry

Use the same account, shop and browser tab. If confirmation is interrupted, reopen the panel. Check the stock history or inspect the current drawer and last close. If the operation is already visible, verify the quantity or amount and finish. If a retry is offered, check the displayed details and retry that entry. A retry sends the original operation ID and revision. It never runs automatically.

Only pending stock transfers and non-sale cash commands use this recovery path. They contain no appointment, client or payment card data. The tab stores the command temporarily by operator, shop and currency. If session storage is disabled, recovery lasts only until the page reloads. If the tab is lost or another person continues the task, reconcile both shop journals or the physical register before entering anything again.

## Scope of this comparison

The [vendor comparison](2026-12-27-delivery-backlog.md#local-comparison-with-fresha) covers specific shop workflows. D03 still needs an editorial owner or a course sales decision. The [support review](2026-12-28-support-review.md) and [booking channel journal](2026-12-28-channel-review.md) collect evidence for separate owner decisions. The register hardware, payroll basis, Stripe sandbox, release configuration, legal text and performance review remain outside this rehearsal.
