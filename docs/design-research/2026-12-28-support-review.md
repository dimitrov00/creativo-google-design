# D05 · Pause bookings for a shop day

## Shop Admin

A registered, active shop Admin, including the owner, can pause new bookings at one location for a local calendar day. The [hours editor](../../libs/features/team-management/src/lib/admin-team/location-hours-sheet.html) is in **Team → Hours, holidays and equipment**. Select the location, choose the date, review the affected appointments and save. Use **Reopen** for that date to restore the usual hours.

The [server](../../libs/domains/src/team/pipelines/set-location-hours.pipeline.ts) checks both the direct session and the stored account. Admin authority belongs to the shop. Support access, custom staff permissions and a read-as session cannot grant it. A person holding both roles may use their own shop Admin authority in a direct session.

The preview shows local dates and times, with no names or contact data. The save checks the review again. Changed hours, affected appointments or equipment conflicts require another review. The dated closure, location stamp and audit row are committed together. Existing appointments stay in place. No appointment is automatically moved or cancelled.

The [booking decision](../../libs/domains/src/booking/systems/booking-decision.system.ts) checks the dated pause even for a staff booking outside normal hours. Moving a visit into a paused day or adding a seat there also requires an open date. Staff can still correct an existing booking and arrange an alternative directly with its client.

After saving, each affected time opens that booking on the schedule. The [schedule review](../../libs/domains/src/scheduling/systems/schedule-filter.system.ts) checks for unresolved work at the paused location even when its barber works elsewhere that day. A group appears once. The flag is computed from current visits and closures and clears when the conflict is resolved. No duplicate visit records are kept.

## Support remains read-only

Direct support sign-in now opens the support page. The schedule, team and program editors are unavailable in that session. To inspect an issue, start an audited read-as session. Both direct support and read-as sessions are refused shop writes by [the callable gate](../../apps/functions/src/edge.ts), [Firestore](../../firestore.rules) and [Storage](../../storage.rules). A direct support sign-in retains personal account actions. The existing maintenance job for rebuilding derived records uses a separate audited operator check. It cannot move appointments or change policy.

The [support page](../../libs/features/team-management/src/lib/support/support.page.html) retains **Find an account** for the [audited read-only session](../designs/support-read-as.md). Support has no pause or bulk-edit control. The only remaining proposal is a single-use account recovery link after a real incident. The proposal sends no message, generates no link and grants no access.

1. In a direct support session, open **Review a recovery incident** and choose **Help with account access**. Try the usual sign-in and recovery steps first.
2. Enter counts for the last 30 days and a proposed window of 1–15 minutes. A rehearsal or a fully resolved workload offers no export. Changing either count clears the declaration that the figures came from shop records.
3. For an unresolved incident, confirm the counts from shop records. Save the draft locally for owner review. The declaration is the operator’s statement. It does not independently verify the incident. The draft contains only aggregate counts and predefined text. A saved file remains wherever the operator placed it.

A future single-use action still requires an owner decision, verified identity, an unchanged verified destination, expiry and an audit record. The draft does not change the existing session timer.

## Checks

- [Location hours](../../apps/web/e2e/location-hours.spec.ts) exercises pause, schedule attention, the unchanged visit, guest availability and reopening. [Server tests](../../libs/domains/src/team/pipelines/set-location-hours.pipeline.spec.ts) cover role overlap, denials, stale previews and the audit log.
- [Placement](../../libs/domains/src/booking/pipelines/book-appointment.pipeline.spec.ts) and [staff edits](../../libs/domains/src/booking/pipelines/edit-appointment.pipeline.spec.ts) verify that normal desk exceptions cannot bypass the pause. [Schedule checks](../../libs/domains/src/scheduling/systems/schedule-filter.system.spec.ts) cover mixed locations and resolved seats.
- [Support browser checks](../../apps/web/e2e/support-read-as.spec.ts) exercise the local draft, the missing pause control during read-as, denied writes and sign-out. [Emulator checks](../../apps/functions/src/integration/impersonation.integration.spec.ts) cover expiry and the audit record.
