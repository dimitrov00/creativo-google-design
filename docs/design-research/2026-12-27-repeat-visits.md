# Repeat visits at the desk

## Make the first series

Open a new visit for a client. Choose the shop, time, services and team. Choose **Repeat visit** and select weekly, every two weeks or every four weeks. The two to twelve dates include the first visit. **Check dates** runs the normal booking decision without writing a visit or reserving a chair. Unavailable times cannot be selected. Switch off any other dates to omit, then book.

Dates use the shop's wall clock across daylight saving changes. The server checks availability again on each save. Only the dates marked booked have been reserved. If just one date was selected, it is an individual appointment. A saved visit with a repeat symbol belongs to a series.

## Review a change

Open a visit from the calendar. The ordinary editor still changes just that visit. For a group, save or discard any individual changes, then choose **Manage repeat visits**.

- A change starts with the selected visit in the original sequence. Earlier visits, past starts, arrivals and closed visits stay in place. The desk can keep the day or shift up to six days earlier or later and choose a new local start. **Check dates** shows each original and proposed time. Unchanged visits are omitted. Turn off individual rows to preserve exceptions.
- To cancel, choose a reason if known. **Review cancellations** lists the remaining eligible appointments. Switch off any dates to keep. Confirm the selected count in the alert. This cancels all seats on those visits. Use the individual editor for a single seat.
- To continue, choose **Continue with more dates**. This starts a new bounded series after the last applicable visit. Review the new dates and prices. The system never books an open-ended schedule in advance. If the team has to collect separate contact details again, create a new draft for that group.

The desk may see a partial result. A new conflict or another staff member's edit can prevent a change. Check the per-date result before leaving the sheet. Use **Retry** for missing replies. The browser reuses each unresolved operation ID. After leaving the sheet, check the calendar before repeating a request. A move between days may remove the original calendar row while the review is still open.

## Storage and reconciliation

The first selected booking that commits holds the bounded pattern, using `repeatEveryWeeks` and an unindexed `repeatSlots` array of planned appointment IDs and shop dates. Each saved member, including the first, has `repeatSeriesId` pointing to the first. The list records intent. Never count an empty slot as a booking. A rejected or interrupted save can leave a reference without an appointment. The editor reads at most twelve document keys from the server and checks membership. It waits for the current version of every occurrence, even when the device has a cached copy. A failed read offers a retry and blocks bulk changes. There is no client write permission, new collection or additional composite query.

A staff-authorized child commit reads the anchor inside the transaction. It must match the planned ID and date, shop and subjects. A lost anchor reply pauses related commits until resolved. Subsequent edits keep the original sequence when dates change. Each whole-visit move checks the reviewed revision, refuses overlap overrides and uses the existing edit ledger. A cancellation checks membership and revision again before releasing the chair. Normal appointment writes retain their audit, busy-day and notification paths. The first visit of a continuation links back to the preceding visit through the existing rebooking reference.

[Staff browser rehearsal](../../apps/web/e2e/staff-repeat.spec.ts) · [Scheduling decision](../architecture/decisions/2026-11-07-truth-is-a-pattern.md)
