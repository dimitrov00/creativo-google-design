# Booking links · G07

In **Reports**, select the whole team and all shops. A shop admin can see **Booking links** for the selected dates within the last 31 shop days, including today. The date label shows the part of the range the report covers. The default shop's time zone determines the opening day. A location or individual staff selection hides this report because a visitor can open a link before choosing a location.

## Reading the numbers

Each row measures a service link, a barber link, or a link naming both.

- **Opened** counts valid link landings. The server checks whether an active shop offers the public choice. An add-on that cannot be booked alone does not qualify.
- **Booked** counts openings that led to a matching confirmed booking within 24 hours. The booking stays with the date the link opened, even when the customer finishes after midnight. For a pair, the service and barber must appear together on one seat.
- **Unavailable** counts links with a readable target that the server verifies is unavailable. Malformed or repeated query keys can show the fallback catalogue without recording a measurement.
- **Percentage** divides booked by opened. Four valid openings, one matching booking and two unavailable links give 25%. A day with no valid openings has no rate.

An opening measures an attempt. Different people and repeat visitors can each open links more than once. Two tabs cannot credit the same booking twice. The report measures booking completion. Later attendance, cancellations, revenue and campaign sources are outside this measure.

## Rehearsal on local emulators

1. Share a public service and barber. Check that the copied link contains only the intended public IDs. Open it signed out and add the service. Reload the current step, sign in and complete checkout. The pair row should gain one open and one booking. Reloading the same attempt does not add another open.
2. Open a link with a removed service ID. Continue with an available service. Only the unavailable count should increase for that link.
3. Reopen a valid pair, then choose a different barber or another service. The original link receives an open without a booking credit.
4. Sign in as a shop admin. Select the whole team and all shops, then a smaller scope. Verify that only the first view shows these totals. Support read-as and non-admin callers must receive no report.
5. Interrupt tracking and finish a valid appointment. Checkout must still work. A network failure, interrupted browser, rate limit or unavailable catalogue may leave an opening or credit unmeasured.

## Data handling

The existing tab's booking draft carries a random attempt key, the public selection and the opening stamp through normal sign-in and reload. A fresh public link excludes the prior contact and private appointment sources. No profile, referrer, campaign or contact data is sent as a measurement. The server obtains the verified caller from the authentication token. A confirmation supplies the appointment ID for a private server check. Existing callable security and operational logging still apply.

The server checks the original appointment's owner, placement, booking time, confirmation status, revision and matching seat. Pre-existing visits, staff placements, rebookings and edited appointments cannot qualify. The server updates daily totals and duplicate protection in one transaction. Direct client access to the three measurement collections is denied.

Daily totals contain the shop date, channel and counts. They expire after 35 days. Temporary duplicate protection uses digests, including a digest derived from the visit ID. Treat these as private for their 48-hour lifetime. The server enforces the 24-hour conversion window even while expired documents await deletion. The admin report reads only day totals and has no customer-level history. See the [Firestore retention table](../architecture/firestore-runbook.md#21-the-fourteen-policies).

The tracking callable limits each instance to a burst of 20 requests and refills one request every half second, with at most two instances. Standard App Check follows the configured environment. Public opens and unavailable counts can still include automated traffic. Only a verified matching booking can earn a credit. The report uses first-party measurements only.
