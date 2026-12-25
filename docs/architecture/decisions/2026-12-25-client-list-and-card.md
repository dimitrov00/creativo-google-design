# The client list, and a client card for everyone (2026-12-25)

> **Status: RULED by the owner on 2026-12-25**, on the plan that followed the
> comparison with Fresha. The owner decided who opens the list (a) and which
> contact details win (b); the rest is the plan as they accepted it.

## The problem

Creativo kept a record of every client and could not show them. The card was
built and dark, it opened only from a visit, a walk-in had none, and the shop's
copy of a client's phone and email stayed as it was on the day of the first
booking.

## Decisions

| #   | Question                                      | Ruling                                                                                                                                                                                                              |
| --- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| a   | Who opens the client list?                    | Whoever works the book: the owner, the front desk and every barber. It is a permission of its own (`CLIENT_SEARCH`), so the owner can close it for a level on «Права».                                              |
| b   | A client edits their profile. Whose data win? | The client's. A save on their profile rewrites the name, phone and email on the shop's record of them.                                                                                                              |
| c   | Who is on the list?                           | Everyone with a record, whether or not they ever came. A guest who left only a name has no record and is not on it. An erased client is not either.                                                                 |
| d   | In which order?                               | By name, a page at a time. Sorting by last visit and «отдавна не е идвал» filters are later work.                                                                                                                   |
| e   | Is the card lit?                              | Yes, in staging and production (`client.profile`), for walk-ins too. Its loyalty modules stay dark there (`loyalty.*`), and so do export and erasure (`client.privacy`), which wait for the owner's legal review.   |
| f   | Can staff act from a card with no visit?      | Call, message, read the visits and the photos, and record a photo consent. Nothing that writes to a visit («Повтори», a reward to use, «Махни от посещението»): there is none. Booking from the card is later work. |

## How it is built

- `/staff/clients` (`libs/features/staff/clients`) is under «Профил», first in
  «Салонът», behind `RouteCapabilities.Clients`. The same cell is in
  `firestore.rules` (`searchesClients()`), on the two reads that list records;
  reading one record by its id is not.
- The page reads `CUSTOMER_LIST_PORTS` (`customers` by `searchName`, then id)
  and the figures of the rows on screen from `clientStats` by id. An erased
  record has an empty `searchName`, so the query leaves it out. The next visit
  is shown only while it is still ahead (`ClientDirectorySystem.nextVisitAhead`).
- The search asks the same index with the same keys and the same ranking as the
  add-client page. It covers client **records** only. An account that never
  booked and has no record is found where a client is added to a visit, by
  whoever may search accounts.
- A row is a link: the open client stands in the address (`?client=`), so Back
  closes the card and a reload brings it again. The card is
  `ClientCardSheet`, the visit sheet's own pages in a sheet of their own, given
  a context that names no visit (`clientCardWithoutVisit`).
- The record follows the account in `update-profile.pipeline.ts` and
  `complete-registration.pipeline.ts` (`CustomerRecordSystem.accountSync`), in
  the same transaction as the profile, and never on a record under erasure.

## Not decided here

Merging two records of one person, import and export of the clientele, notes
and tags on a client, and booking from the card. A record whose account changed
before this ruling is corrected the next time that person saves their profile;
there is no one-time pass over the old ones, because the product has no
production clients yet.
