# Catalogue editor: the admin Services page

- **Author:** Dimitar Dimitrov (owner), drafted with Claude
- **Date:** 2026-12-17
- **Stage:** built. The production-readiness review of 2026-12-15 listed
  "the catalogue has no way in" as a product gap; this closes it for
  categories, services' own fields and their cover photos.

## Overview

Until now the service catalogue (`serviceCategories`, `services`) could
only be written from the Firebase console or a seed script. The rules keep
both collections `write: false` for clients, and nothing in the app wrote
them.

This adds **«Услуги»** (`/admin/services`), a page where an owner or a
content manager keeps the catalogue: the categories, each service's words
and terms, its cover photo, whether a service is offered or archived, and
the order of both.
Every change goes through one callable, `editCatalog`, which decides it on
the server inside a transaction. The rules stay as they were.

Who may use it: `Roles.CATALOG` (admin, sysadmin, content manager), the
same set as the rules' `isCatalogManager()`. The route guard, the menu row
and the callable all ask the same set.

## The acts

`editCatalog` takes one act per call (`CatalogEdit`, `catalog-call.data.ts`):

| Act                       | What it does                                                                                           |
| ------------------------- | ------------------------------------------------------------------------------------------------------ |
| `ADD_CATEGORY`            | A new category, named in every language, placed last.                                                  |
| `RENAME_CATEGORY`         | A category's name.                                                                                     |
| `REMOVE_CATEGORY`         | Deletes an empty category. Refused while any service sits in it, an archived one included.             |
| `ORDER_CATEGORIES`        | The categories' order.                                                                                 |
| `ADD_SERVICE`             | A new single service: its words, category, terms and add-on link; published now, as a draft, or later. |
| `CHANGE_SERVICE`          | The same fields of a stored service. Everything else on it (offerings, variants, cover) is untouched.  |
| `SET_SERVICE_STATUS`      | Archives a service (it leaves the booking page; its visits stay) or puts it back.                      |
| `ORDER_SERVICES`          | One category's services in a new order.                                                                |
| `SET_SERVICE_COVER`       | Names a picture the caller staged as the service's cover, replacing any it had.                        |
| `REMOVE_SERVICE_COVER`    | Clears the cover: the booking page draws the service's placeholder again.                              |
| `ADD_VARIANT`             | A new variant of a stored service, named in every language, with its icon and own terms, placed last.  |
| `CHANGE_VARIANT`          | A variant's name, icon and own terms. Barbers' own prices for it are untouched.                        |
| `REMOVE_VARIANT`          | Takes a variant off a service, and every barber's own price for it with it (see «Variants» below).     |
| `ORDER_VARIANTS`          | A service's variants in a new order.                                                                   |
| `SAVE_SERVICE_DRAFT`      | Keeps a stored service's own fields as its private draft (`serviceDrafts/{id}`), replacing any.        |
| `DISCARD_SERVICE_DRAFT`   | Throws the draft away. Nothing to discard writes nothing.                                              |
| `SCHEDULE_SERVICE_CHANGE` | Sets the service's own fields to take effect from a later shop day, replacing any change scheduled.    |
| `CANCEL_SERVICE_CHANGE`   | Calls a scheduled change off before its day.                                                           |
| `LAUNCH_SERVICE`          | A service not published yet, with its fields: published now, or from a later day.                      |
| `CANCEL_SERVICE_LAUNCH`   | An upcoming service kept back again, as a draft.                                                       |
| `DISCARD_SERVICE`         | Deletes a service not published yet. A published one is archived, never deleted.                       |

## Decisions

- **The act's id is the new document's id.** An added category or service
  takes the act's `operationId` as its id, so a retried call finds what its
  first run wrote and writes nothing (the `addBarber` precedent).
- **Only what changed is written,** at the root (Law 5). A save of what is
  stored writes nothing and leaves no audit row.
- **One audit row per written document,** in the same commit
  (`AuditContext.Catalog`: the action and the changed field names). A
  written service is stamped with the act (`writeOperationId`) so the
  governed trigger does not log it a second time.
- **Order is a permutation of places.** The documents named take, in the
  order sent, the `sortOrder` values they already hold between them. The
  rest of the catalogue keeps its own, so reordering one category's
  services never moves another's.
- **Bounds:** a name is at most 60 characters in each language and written
  in every language. A description is at most 500 characters, and is
  either left blank in every language or written in every one. The price
  is a non-negative amount, the duration positive, preparation and
  clean-up non-negative (`ServiceTerms.parse`).
- **One currency per service.** A service that barbers already perform,
  or that has variants, cannot change currency
  (`CATALOG_SERVICE_MIXED_CURRENCY_TERMS`), because every price on its
  terms matrix shares it. A variant is priced in its service's currency
  and refused in any other.
- **A new service** is a single service, everywhere (`locationIds: []`
  means every shop) and performed by no one in particular, which the
  booking page reads as "every barber, at the service's own terms". Giving
  it to particular barbers with their own prices stays on the team member's
  page.

### A service's cover

A service has ONE cover, the picture its card shows on the booking page and
the home page, stored in the flat `coverMedia*` root fields (a `MediaRef`).
It is set the way a barber's photo is (`changeBarberPhoto`, `setBarberPhoto`):

1. **The browser** (`changeServiceCover`) sizes the picture
   (`downscaleImage`), checks it is one the shop shows
   (`ServiceCoverSystem.admitObject`: JPEG, PNG or WebP, at most 5 MB) and
   that it could be measured, uploads it to the caller's own staging folder
   (`pending/{uid}/{stagedName}`, which `storage.rules` lets staff write),
   then calls `editCatalog` with `SET_SERVICE_COVER`: the staged name, the
   picture's pixel size and the act's `operationId`.
2. **The server** (`editCatalog`) first asks, in a transaction, whether the
   caller may and the service exists, so nothing is copied for a refusal.
   It then checks the staged object again and copies it to
   `media/services/{serviceId}/{operationId}`. The object is named after
   the act, so a retried call copies onto the same path. When that path
   already holds the picture (a retry, or the showcase's second phone), the
   staged upload is not needed. A transaction then names it on the
   service: only the cover fields that differ, one audit row
   (`CATALOG_SERVICE_CHANGED`, the fields named), stamped with the act.
3. **After the commit** the staged upload and the cover it replaced (when
   that was one of the service's own, under its folder) are deleted. A
   commit refused after the copy deletes the copy. A deletion that fails
   is logged (`catalog.cover_cleanup_failed`) and never the call's answer.

A replay of an act whose cover the service already holds answers at once.
`REMOVE_SERVICE_COVER` clears the seven fields and deletes the service's
own object. A cover is stored centred (focal point 0.5, 0.5) with no
blurhash.

In the sheet, a stored service shows its cover square, as the booking card
draws it. With none, the one action is the picker («Добави снимка»). With
one, a menu offers «Избери снимка» and «Премахни снимката» (the profile
photo's grammar). Each act is saved at once, and the sheet stays open. The
page resolves every listed service's cover, archived ones included,
through its own `mediaUrlCache`.

### Whose price the page shows

A client books a barber's **offering**: that barber's own price and time
for the service, stored on the service (`offerings[]`). The service's own
terms are what clients see only while no barber has an offering for it,
and what a barber starts from when given it.

So the page lists each service with the terms clients see, worded by the
booking page's own function (`formatServiceMeta` over
`CatalogPricingSystem.cardPrice` and `durationRange`, e.g.
«30 – 45 мин · от 28,00 €»). The sheet's price section's footer says whose
price it is. Changing it does not reprice barbers who already have their
own.

### The service sheet (2026-12-17)

The sheet's title names the task («Нова услуга», «Промяна на услугата»,
≙ Calendar's «Edit Event»), never the service's name: the name is a field
being typed. Under it stands the service **as clients see it**, the
booking card itself (cover, name, price tag), redrawn from what the sheet
holds as the owner types: the tag is `servicePreviewVm` over
`CatalogPricingSystem.cardPrice` of the typed terms and the stored
variants and offerings. There is no separate preview mode. Then one group
per kind of fact:

1. **What it is**: the name and description, one language at a time. The
   section stands on the large rung (`uiControlSize="large"`), so the
   language switch is as tall as the fields it switches.
2. **Category**: one picker row, alone.
3. **Price**: written large, typed or stepped a euro at a time
   (`ui-amount-field`, the visit sheet's tip and discount control).
4. **Time**: the duration row, and preparation and clean-up folded under
   one disclosure row whose value says what the chair is held for («Няма»,
   «5 + 10 мин»). Few services set them (HIG: progressive disclosure).

Whether a service reads as popular is counted from bookings, never set by
hand: the stored `popular` flag is gone (owner, 2026-12-17).

### Variants

A variant is a choice within a service that can move its terms: «Къса
коса» and «Дълга коса» on a haircut (`variants[]`). A service with
variants is only ever sold as one of them; the booking page asks which.

**A variant has terms of its own.** Each variant stores the five terms
fields beside its id, name and icon (`ServiceVariant = { variantId, name,
variantIcon } & ServiceTerms`), in the service's currency. They are that variant's
«Начална цена и време», one level below the service's own:

| Who performs it                  | A booking of a variant is charged                                   |
| -------------------------------- | ------------------------------------------------------------------- |
| A barber with an offering for it | Their override for the variant, else their own base. **Unchanged.** |
| Nobody, or a barber without one  | The variant's own terms (before: the service's own).                |

So a variant's own terms are what clients see for it while nobody
performs the service. They never reprice a barber: a barber's override
and base stay theirs, set on the team member's page, and the editor
writes neither. Adding a variant backfills no override (offerings stay
sparse), so a barber who performs the service charges their own base for
a new variant until they are given a price for it.

Without terms of its own, a variant of a service nobody performs would
cost exactly the service's price, whichever was chosen. The editor could
add «Дълга коса» but never price it.

`OfferingPriceSystem.termsFor` does the fallback, so the bag, the review,
the card's «от …» and the server's commit all read it.
`CatalogPricingSystem`'s bookable terms of a service nobody performs are
its variants' (never the bare service's, which cannot be booked).

**Removing a variant** (`REMOVE_VARIANT`) is a deletion, decided as
follows:

- **Barbers' overrides for it go with it,** in the same write of the same
  document (`variants` and `offerings` both). An override for a variant
  the service does not declare can never be booked, and the catalogue's
  guard refuses it (`CATALOG_SERVICE_UNKNOWN_VARIANT_TERMS`): left behind,
  it would stop the team page saving that barber's services. The sheet
  says how many barbers lose their own price before it asks.
- **Booked visits that name it are not rewritten.** A seat stores its
  `variantId` beside the terms it was sold at (price, currency, minutes),
  so every booked visit keeps its price and its time and happens as
  booked. Visits are callable-only and the catalogue never writes them.
- **What reads the catalogue afterwards treats the variant as retired,**
  as it already does today. A re-commit of such a seat (a staff edit, a
  client's move) must pick a variant the service still declares
  (`BOOKING_INVALID_INPUT: variantId`). A client's move is told to phone
  (`MoveSystem.carriedRefusalOf`), and «Запиши пак» counts the seat as
  gone (`SameAgainSystem`). A list that names visits by the catalogue
  shows the service's name alone.
- **Not refused while visits name it.** Asking would mean querying
  appointments inside the transaction, an unbounded read the catalogue
  never makes. Services themselves are archived without asking. The
  sheet's footer says to rename a variant rather than remove it to keep
  its name on booked visits.

A removed variant is not restored: adding it again makes a new id, and
barbers' old overrides are gone.

**Adding the first variant** to a service changes how it is sold: from
then on, a booking must choose a variant. Upcoming visits booked bare are
kept as they are. A re-commit of one must choose a variant unless staff
fixed its terms (a carried seat, `PartyAdmissionSystem`).

**Order.** The variants named take, in the order sent, the positions they
hold between them; any other variant keeps its own, so a concurrent add
is never undone (the services' and categories' rule, on an array).

**Bounds.** A variant's name is at most 60 characters in each language and
written in every language, like a service's. Its terms are read by
`ServiceTerms.parse`. A service holds at most 10 variants
(`CATALOG_SERVICE_VARIANT_LIMIT`). An added variant takes the act's
`operationId` as its `variantId`, so a replay finds it and writes nothing.

**Icon.** A variant may carry an icon, the way a calendar event may: a
`VariantIcon` tag or `null` for none. The set is fixed in code, in the
order the picker lists it after «Без икона»: `LENGTH`, `CURLY_HAIR`,
`CLIPPER`, `SCISSORS`, `COLOUR`, `WASH`, `BLOW_DRY`, `CARE`. One ruler
stands for every length, short or long (owner, 2026-12-18); Material
Symbols has no razor, comb or beard glyph, so the curly and clipper tags
draw faces. The tag is stored, never the glyph: the UI maps
it to an icon intent (`service.variant.*`). `ADD_VARIANT` and
`CHANGE_VARIANT` always send `variantIcon`; the callable refuses a missing
field or an unknown tag (`CATALOG_EDIT_INVALID_INPUT: variantIcon`). An icon
alone is a change; sending the stored one writes nothing.

**Audit.** A variant act writes one document, its service: one row,
`CatalogServiceChanged`, naming `variants` (and `offerings` when
overrides went).

**On the sheet.** A stored service's sheet has a «Варианти» section. Each
variant is a row with its own terms («45 мин · 35,00 €»), led by its
icon when it has one, that opens the variant's page inside the service's
sheet: its name one language at a time, its icon on a tile at the name's
leading edge, its four figures, and «Запази». The tile is a squircle on
the field's rung showing the icon, or a plus while there is none; pressed,
it hangs a grid from itself: «Без икона» across the top, then the set four
by two, each its glyph alone (its word is its name and hover tip), the
chosen one washed and ringed in the accent. A press closes the grid on its
choice; the arrow keys move the choice and leave it open. «Добави вариант» sits under the rows while
the service may take one more; at the limit the footer says so instead.
The heading's «Подреди» arranges them in place with the page's grammar: a
place menu and a handle on each row, each move saved at once. A stored
variant's sheet offers «Премахни варианта», asked first in an alert that
says how many barbers lose their own price for it. A service not yet
stored has no variants section.

### Gallery

A service has a GALLERY besides its one cover: the photos clients see
under it when they book, in an order staff choose. Each photo is its own
document in the top-level `servicePhotos` collection (`ServicePhoto`, its
picture flat in `photoMedia*`), never an array on the service, so adding
one never rewrites the catalogue. Its one write is a callable of its own,
`editServiceGallery` (`ServiceGalleryCall`), decided by
`ServicePhotoSystem`:

| Act               | What it does                                                                          |
| ----------------- | ------------------------------------------------------------------------------------- |
| `ADD_UPLOAD`      | A picture the caller staged, copied into the gallery and published at once.           |
| `ADD_VISIT_PHOTO` | A visit's photo of that service (the staff visit's «Добави в галерията на услугата»). |
| `REMOVE_PHOTO`    | Takes a photo out, and its public copy with it.                                       |
| `ORDER_PHOTOS`    | The photos named, put in the order sent (the places they hold between them).          |

**Who (owner, 2026-12-17).** The owner and a content editor
(`Roles.managesCatalog`) add to, remove from and arrange any gallery. A
barber adds to the gallery of a service they perform (their linked barber
record has an offering for it) and removes only what they added; they
edit nothing else of the shared service, and the order is the
catalogue's (`mayAdd`, `mayRemove`, `mayOrder`).

**At most 12 photos** a gallery (`ServicePhotoSystem.MAX_PER_SERVICE`),
waiting ones counted: a gallery read is then a bounded query, and a
client swipes a strip, not an album. The thirteenth is refused
(`CATALOG_SERVICE_PHOTO_LIMIT`). The sheet sends no more pictures than
the gallery has room for (`ServicePhotoSystem.roomLeft`) and says when
some were left out.

**The bytes.** An upload goes as a cover does: the browser
(`addServicePhoto`) sizes the picture (`downscaleImage`), checks it
(an image, at most 5 MB, measured), stages it under the caller's own
`pending/{uid}/`, and names it to `ADD_UPLOAD` with the act's
`operationId`, which is the photo's id. The server copies it to
`media/services/{serviceId}/gallery/{photoId}` (apart from the covers),
creates the photo after every other one with one audit row, and deletes
the staged file. Several pictures picked at once go one call at a time,
in the order picked; a refusal stops the rest.

**Waiting for consent.** A photo taken from a visit shows its client, so
it is public only while that client's record says yes
(`ServicePhotoSystem.consentHolds`; `customers.photoConsent*`, recorded
by the client on their account or by staff on the client card). Without
it the photo is added `AWAITING_CONSENT`, pointing at the visit's own
staff-only picture (`appointmentPhotos/{appointmentId}/{photoId}`), and
no public copy exists. The link to the visit and the client stays for as
long as the photo does. When the client agrees, a trigger copies the
picture to the gallery's folder and publishes the photo; when they
withdraw (or are erased), it goes back to waiting and the public copy is
deleted. Anyone reads a `PUBLISHED` photo; staff read them all.

**On the sheet.** A stored service's sheet has a «Галерия» section right
after the card: the photos three to a row, in their order, read live
through `SERVICE_GALLERY_STAFF_READ_PORTS`. A waiting photo carries the
mark «Чака съгласие», and its tile is read as «…, чака съгласие на
клиента». Its picture is the visit's, which only the shop's chair staff
may read (`storage.rules`), so a content editor sees its placeholder
instead. Each photo is its own menu (≙ a photo's context menu in
Photos): its place («Най-напред», «С едно напред», «С едно назад»,
«Най-назад»), for whoever may arrange the gallery, and «Премахни от
галерията» last, in red. A grid has no handle to drag, so a place is
picked by name, as a row's place menu picks it elsewhere on the page; a
move shows at once, is saved whole, and a refused one puts the order
back. «Добави снимки» under the grid takes several pictures at a time
while the gallery has room; at twelve the footer says the gallery is
full instead. Each act is saved at once and the sheet stays open, as
the cover's. A service not yet stored has no gallery.

**Refusals** of `editServiceGallery`, worded as `errors.<code>`:
`CATALOG_SERVICE_PHOTO_FORBIDDEN` (the caller may not, for that service
or photo), `CATALOG_SERVICE_PHOTO_LIMIT` (twelve already),
`CATALOG_SERVICE_PHOTO_NOT_FOUND` (the photo is gone),
`CATALOG_SERVICE_PHOTO_UPLOAD_MISSING` (the staged picture is not
there), `CATALOG_SERVICE_PHOTO_INVALID` (not a picture the shop shows,
or not measured), and, for a visit's photo,
`CATALOG_SERVICE_PHOTO_VISIT_PHOTO_NOT_FOUND`,
`CATALOG_SERVICE_PHOTO_VISIT_MISMATCH` (the visit had no seat of the
service, or none of the barber's own) and
`CATALOG_SERVICE_PHOTO_NO_CLIENT` (nobody to agree to it).

### Drafts and scheduled changes (2026-12-17)

Owner ruling «Drafts and a start date» (2026-12-17): the owner or a
content editor can keep changes to a service as a **private draft**, and
can give a **day the changes take effect**. Visits booked before keep
their price. Visits on or after that day use the new terms, including
visits booked today for a later day. Clients see the change only from
then.

**What it covers.** The fields the service sheet edits, together
(`ServiceFields`): the name and description, the category, and the five
terms (price, currency, duration, preparation, clean-up). A service's
variants and barbers' own prices are not drafted or scheduled; each still
changes at once from its own sheet or the team member's page. While a
barber performs the service at their own price, clients are quoted that
price, so a scheduled price reaches only the barbers who have none
(`CatalogPricingSystem.quotesOwnTerms`). The schedule sheet says which.

**The draft** is a top-level document, `serviceDrafts/{serviceId}`: at
most one per service, its body the draft fields flat plus
`draftedByUserId` and `draftedAtUtcMs` (`ServiceDraftRecord`). Only the
callable writes it; only the catalogue staff (`isCatalogManager()`) read
it, so a client never sees one. «Запази» on a drafted service publishes it:
`CHANGE_SERVICE` removes the draft in the same commit, as does
`SCHEDULE_SERVICE_CHANGE`. Each act that writes or removes a draft leaves
its own audit row (`CATALOG_SERVICE_DRAFT_SAVED` / `_DISCARDED`).

**The scheduled change** lives on the service document itself, as a flat
slice of nine root fields (`ServiceSchedule`): `scheduledFromLocalDate`
and `scheduledName`, `scheduledDescription`, `scheduledCategoryId`,
`scheduledPriceCents`, `scheduledCurrency`, `scheduledDurationMinutes`,
`scheduledSetupMinutes`, `scheduledCleanupMinutes`. All are `null`
together or set together; `ServiceSchedule.changeOf` is the one guard, and
it reads a partial or absent slice as nothing scheduled. One change at a
time: scheduling again replaces it. None of these fields is queried, so
each has its single-field index turned off (`firestore.indexes.json`).

**The day must be after today on every shop's wall clock**
(`ServiceScheduleSystem.startsAfterToday`, refused as
`CATALOG_SCHEDULE_NOT_AFTER_TODAY`). A change for today is a save. With
shops in more than one zone, the latest shop's today counts, so no shop
has already reached the day when it is set. The sheet's month offers
nothing before the day after the default shop's today
(`earliestStart`); the server asks again with every shop.

**Booking reads the service as of the visit's day**
(`ServiceScheduleSystem.asOf(service, localDate)`): the stored fields
before the change's day, the change's fields on and after it. It is the
one projection every price and duration is read through: the server's
booking decision (`booking-decision.system.ts`), the browser cart and
its total (`booking-cart.system.ts`, `booking-total.system.ts`, the review
step), the waitlist match and the staff visit editor's catalogue price
(`staff-day-chrome.presenter.ts`). A visit already booked keeps the price
stored on its seat: moving it carries the seat as sold, and only a new
line is priced as of its day.

**The fold.** `foldServiceChangesDaily` runs at 00:05 in the cron zone
(`foldServiceChanges`, `fold-service-changes.pipeline.ts`). Each service
whose change is due is rewritten to what `asOf` answers on its day: the
changed own fields at the root, the slice emptied, stamped with the run's
operation and one `CATALOG_SERVICE_CHANGED` audit row credited to the
scheduled job. The write plan is `ServiceFoldSystem.foldPlan`, a pure
system. A change is due only once **every** shop's today has reached its
day (`isDue`, the earliest shop's today): a shop whose clock is behind
keeps pricing by `asOf` until then. Booking never waits for the fold,
because `asOf` already prices by the visit's day. The fold only moves the
stored fields, so the booking page's catalogue card, which shows the
stored terms, shows the new ones from the first run after the day.

**The screens.** The service sheet keeps one primary answer, «Запази»,
which saves now. Beside it, on a stored service, a secondary button opens
a menu with the two ways to save for later: «Запази като чернова» and
«Насрочи…». «Насрочи…» stacks a short sheet over the service sheet, with
one date row («От дата») and «Насрочи». A service with a draft opens on
the draft under a notice that offers «Откажи черновата». A service with a
change scheduled says from when and what («От 1 март: 32,00 €»), with
«Откажи промяната». The services list marks either quietly under the
name («Чернова», «Промяна от 1 март»).

### A new service before it is published (2026-12-18)

#239's one stated limit, «a service not saved yet can't be drafted», is
lifted by a lifecycle on the service document itself
(`docs/architecture/decisions/2026-12-18-a-new-service-before-it-is-published.md`):
`serviceStatus` gains `DRAFT` (kept back, only the catalogue staff read it)
and `UPCOMING` with `launchLocalDate` (listed from that shop day). Both come
only before a service's first publication; once `ACTIVE`, its changes are
a draft of a change or a scheduled change, as above. Every client read
already filters `serviceStatus == 'ACTIVE'`, the read rule keeps the two
new tags from everyone but the catalogue staff, and `CatalogListingSystem`
drops them again. The launch day follows the change's rule (after today on
every shop), and the nightly fold lists an upcoming service once every
shop has reached its day (`ServiceLaunchSystem.isDue`), with one
`CATALOG_SERVICE_CHANGED` row by the job.

**The screens.** On a new service the menu beside «Запази» keeps it as a
draft or schedules its launch; the stacked sheet is titled «Насрочи
пускането». A draft opens under a notice that only the team sees it, and
its answer is «Публикувай». An upcoming service says «Нова от 1 март»
with «Откажи пускането»; «Запази» keeps the day, and the menu publishes it
now or moves the day. Neither has a gallery yet (a gallery photo is
public), and neither is archived: «Изтрий черновата» / «Изтрий услугата»
deletes it after a question (`DISCARD_SERVICE`, one
`CATALOG_SERVICE_DISCARDED` row naming every field, its own cover removed
after the commit). The list marks them «Чернова» and «Нова от 1 март».

### Add-ons (2026-12-18)

An ADD-ON is a service sold only beside another, in the same visit, from
the same barber, right after it: styling with pomade, a face massage,
eyebrows, ears. The owner ruled where the link lives and what «every»
means (2026-12-18):

- **On the add-on.** `ServiceAddOn` (`service-add-on.data.ts`) puts
  `upsellOnly` and `offeredWith: ServiceId[]` at the service's root. The
  link is one id array on the add-on, as `conflictsWith` is, so a main
  service never changes when an add-on is made or narrowed.
- **Empty means every.** `offeredWith: []` on an add-on is every service
  sold on its own, those added later included (as empty `locationIds` is
  every location). It is the normal case: an add-on stands on its own and
  goes with anything, and turning the switch on starts there; naming
  services narrows it. A service that is no add-on stores `[]` too.
- **Written now, never drafted or scheduled.** Booking offers add-ons
  before a day is picked, so the link cannot depend on a day. It is not one
  of `ServiceFields`: `ADD_SERVICE`, `CHANGE_SERVICE` and `LAUNCH_SERVICE`
  carry it; `SAVE_SERVICE_DRAFT` and `SCHEDULE_SERVICE_CHANGE` do not. A
  `CHANGE_SERVICE` that only turns the switch or narrows the list writes
  those two fields and names them in its `CATALOG_SERVICE_CHANGED` row; the
  same set in another order writes nothing.
- **One level.** An add-on is offered only with services sold on their
  own, never with itself or another add-on, and a service another add-on
  names cannot become one. `CatalogEditSystem.addOnOf` refuses each
  (below). `AddOnSystem` answers the reads: which listed add-ons a service
  offers (`offeredWith`), and which services an add-on may name
  (`mainServices`: not itself, not an add-on, not archived).

**The sheet.** Under the category, «Само като добавка» is a switch with a
footer that says what it means. Turned on, «Предлага се с» appears under
it, valued «Всички услуги» or «2 услуги», and pushes a page of the sheet as
«Преводи» does: the round ‹ in the bar, the ✓ in the dock. The page is a
`ui-check-list` headed «Всички услуги»; every service ticked is stored as
`[]`, and none ticked turns the rings red with «Избери поне една услуга.»
On a published service, while the switch or the list differs from what is
stored, «Запази като чернова» and «Насрочи…» wait in the dock's menu and
the footer adds that the add-on is saved only with «Запази». An add-on's
row in the list says «Добавка» on its quiet line.

**Booking.** Add-ons have a step of their own, `ADD_ONS`, between the
services and the time (owner, 2026-12-18). It stands only when the bag's
services offer one (`CartAddOnSystem.stepOffer`); otherwise the flow walks
past it both ways and the stepper counts one step fewer. Each add-on is the
services step's cover card, its press the toggle, with its minutes and price
on the barber of the service it joins; the dock holds the bag's total and
«Пропусни», which reads «Напред» once something is ticked. A ticked add-on
joins the last of its person's services that offers it, right after it, on
that service's barber. With more than one person in the bag, each person's
add-ons stand under their face and name, as the bag heads them. The service
sheet prices the service alone, and an add-on is never a card of the
services grid. In the bag an add-on is a line of its own with its own
remove; it has no barber pull-down (it moves with its service) and does not
open the service sheet. Removing its service removes it too.

## Refusals

Each is worded as `errors.<code>` in both languages:

| Code                                   | Wire status           | When                                                                                 |
| -------------------------------------- | --------------------- | ------------------------------------------------------------------------------------ |
| `CATALOG_EDIT_UNAUTHENTICATED`         | `unauthenticated`     | Nobody is signed in.                                                                 |
| `CATALOG_EDIT_FORBIDDEN`               | `permission-denied`   | The caller is not in `Roles.CATALOG`.                                                |
| `CATALOG_EDIT_INVALID_INPUT`           | `invalid-argument`    | A field could not be read (it names the field).                                      |
| `CATALOG_LOCALIZED_TEXT_FIELD_EMPTY`   | `invalid-argument`    | A name is missing in a language.                                                     |
| `CATALOG_TEXT_TOO_LONG`                | `invalid-argument`    | A name or description is over its bound.                                             |
| `CATALOG_SERVICE_INVALID_DURATION`     | `invalid-argument`    | The duration is not positive.                                                        |
| `CATALOG_SERVICE_MIXED_CURRENCY_TERMS` | `invalid-argument`    | A performed service, or one with variants, changes currency; or a variant's differs. |
| `CATALOG_SERVICE_VARIANT_LIMIT`        | `failed-precondition` | The service already holds the most variants.                                         |
| `CATALOG_SERVICE_NOT_FOUND`            | `not-found`           | The service is gone.                                                                 |
| `CATALOG_SERVICE_VARIANT_NOT_FOUND`    | `not-found`           | The variant is gone (removed meanwhile).                                             |
| `CATALOG_CATEGORY_NOT_FOUND`           | `not-found`           | The category is gone (the form also checks it first).                                |
| `CATALOG_CATEGORY_IN_USE`              | `failed-precondition` | A category still holds services.                                                     |
| `CATALOG_SERVICE_COVER_MISSING`        | `failed-precondition` | The staged picture is not there (never uploaded, or already used).                   |
| `CATALOG_SERVICE_COVER_INVALID`        | `invalid-argument`    | The picture is not a JPEG, PNG or WebP of at most 5 MB, or could not be measured.    |
| `CATALOG_SCHEDULE_NOT_AFTER_TODAY`     | `invalid-argument`    | A change or a launch is set for a day some shop has already reached.                 |
| `CATALOG_SERVICE_NOT_PUBLISHED`        | `failed-precondition` | Archive, draft, scheduled change or gallery photo, on a service not published yet.   |
| `CATALOG_SERVICE_ALREADY_PUBLISHED`    | `failed-precondition` | Launch, cancel a launch or delete, on a service clients may have booked.             |
| `CATALOG_ADD_ON_SERVICE_NOT_FOUND`     | `not-found`           | An add-on names a service that is gone.                                              |
| `CATALOG_ADD_ON_OF_ADD_ON`             | `invalid-argument`    | An add-on names another add-on.                                                      |
| `CATALOG_ADD_ON_OF_ITSELF`             | `invalid-argument`    | An add-on names itself.                                                              |
| `CATALOG_ADD_ON_HAS_ADD_ONS`           | `failed-precondition` | A service another add-on names is made an add-on.                                    |

## Where it lives

- **Domain:** `catalog-edit.system.ts` (the decisions), `edit-catalog.pipeline.ts`
  (one transaction: read every service and category, decide, write; a cover
  is copied in Storage first and cleaned up after),
  `service-cover.system.ts` (a cover's checks, path and fields),
  `change-service-cover.pipeline.ts` (the browser's half of a cover),
  `catalog.error.ts`, `catalog-action.data.ts`, `catalog-call.data.ts`.
- **Server:** `editCatalog` in `booking-and-team.endpoints.ts`, decoded by
  `wire/catalog.wire.ts`, App Check standard, read-as closed. It runs on
  the photo ports (`root.photo`), which add Storage's stat, copy and delete.
- **Web:** `libs/features/admin/services` (page, service sheet, category
  sheet, schedule sheet, store, presenters). It reads every service,
  archived ones included, through
  `CATALOG_EDITOR_READ_PORTS.observeEveryService`, every draft through
  `observeServiceDrafts`, and categories through `CATALOG_PORTS`.
- **Drafts and scheduled changes:** `service-schedule.data.ts` (the slice),
  `service-draft-record.entity.ts`, `service-fields.system.ts` (the one
  comparison), `service-schedule.system.ts` (`asOf` and the day rules),
  `service-fold.system.ts` (the fold's write plan, apart so the browser's
  booking never carries the audit planner), `fold-service-changes.pipeline.ts` and
  `foldServiceChangesDaily` (`projections-and-waitlist.endpoints.ts`).
- **Showcase:** `/screens/services`, with saves run through the same
  pipeline over the in-memory shop. Its Storage is the tab's own
  (`shop-bucket.ts`: data URLs in `sessionStorage`), so a cover set on the
  admin phone is drawn on the booking and home phones.

## Not in this change

Each is a follow-up of its own:

- **A cover's focal point and blurhash.** A cover is stored centred with
  no blurhash; choosing where the card crops it is its own change.
- **A barber's overrides** for a variant: set on the team member's page,
  never here. The editor only removes them with their variant.
- **Bundles:** `compositionKind`, `bundleServiceIds`, `conflictsWith`. The
  editor writes single services only and leaves these as stored. Add-ons
  are above.
- **Shop scoping** (`locationIds`) for a tenant with more than one shop.
- **The booking policy** (`settings/bookingPolicy`).
