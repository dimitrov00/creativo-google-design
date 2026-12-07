# `/book` — booking flow architecture

> **Phase 4b (2026-10) — read `CLAUDE.md` Laws 1–9 for the current shape.** `libs/domain/*` and `libs/application/*` were deleted in Phase 4b (2026-10); links and paths into them below are dead history.

Design record for goal 6.5 (`docs/migration/goals/06-feature-slices.md`).
Written 2026-07-29 alongside the Phase 0/1 landing; the owner rulings in §1
are settled and should not be relitigated.

---

## 1. Owner rulings (2026-07-29)

| #   | Ruling                                                                                                                                                                                                                                                                        | Consequence                                                                                                                                                                                                                                                                |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Party arrangements are flexible, not a mode.** The engine returns BOTH parallel (all seats one start, different barbers) and sequential (chained starts, one barber can serve two seats) arrangements; the UI shows what exists rather than asking the user to pick a mode. | `AvailabilityOption { envelope, assignments[] }` with a per-seat slot. The only scheduling invariant is **two assignments naming the same barber must not overlap** — which makes "father & son, same barber, back to back" a first-class case instead of an error.        |
| 2   | **The booking write goes through a Cloud Function** — `onCall` + `runTransaction` + a server-side availability re-check, with a public `busy` projection feeding the slot grid.                                                                                               | The current client `setDoc` path allows double-booking; `slot_unavailable` becomes a real, typed error with a bounce-back to the schedule step.                                                                                                                            |
| 3   | **`/book` is unguarded.** Browse and build anonymously; "Sign in to confirm" on review, draft surviving the round trip.                                                                                                                                                       | `BookingParty.ownerId: UserId \| null` + a one-way `claim()`. HIG: pair the auth prompt with its benefit rather than wall off window-shopping.                                                                                                                             |
| 4   | **Payment / deposit / tip deferred, seam left open.**                                                                                                                                                                                                                         | Per-seat price snapshots into `Seat.terms` (needed for totals anyway) so a `Payment` VO slots in later without a Firestore migration. Rewards/promo still land — `libs/domain/engagement` already has coupons, `DiscountApplication` and reward programs built and tested. |

Ruling 1 is the one that shapes everything: it is why barber and variant move
from the appointment root onto the seat, and why availability is an
assignment problem rather than a single-barber slot query.

---

## 2. What already existed

Worth stating, because it is much more than the placeholder suggested:

- `libs/application/booking` — a pure `advanceBookingFlow` machine, `CreateBookingUseCase`, `CancelAppointmentUseCase`, `ObserveUpcomingUseCase`, a `BookingDraftStore` port with a `sessionStorage` adapter.
- `libs/domain/scheduling` — `Appointment` (aggregate, status transition matrix), `Seat`/`SeatSubject`, `BookingParty` (with the §7.7 monotonic-`GuestId` fix), `TimeSlot`, `SeatLabel`, `WorkingHours`.
- `libs/domain/catalog` — `Service` with the FULL terms matrix (`variants`, per-barber `offerings` with sparse per-variant overrides, `termsFor(barber, variant)`, `priceRange`), plus a `conflictsWith` list that nothing consulted.
- `libs/domain/engagement` — coupons, `CouponValue`, `CouponGrant`, `DiscountApplication` (with the §7.4 deterministic-ordering fix), reward programs, milestones, invitations.

The three real gaps were: per-seat barber/variant, any availability engine at
all (`WorkingHours` was orphaned and cannot generate a slot), and waitlist.

---

## 3. Phase plan

Each phase is independently shippable behind the already-live `/book` route
and ends green on `pnpm nx run-many -t lint typecheck test`.

### Phase 0 — unblock _(landed)_

`pnpm nx sync` (the workspace was out of sync; ~15 libs had drifted or stale
references, four naming a `libs/features/marketing/shell` that does not
exist). Seeded `locations` with real hours/timezone/geo, populated
`locationIds` on barbers, and authored a real `conflictsWith` haircut family
— `svc-finish` deliberately one-way so symmetric normalisation is exercised
against seeded data. Added the `booking.*` i18n namespace to both locales.

**Note:** the sync UNMASKED eight pre-existing type errors and two lint
errors that the "workspace is out of sync" abort had been hiding — all in
spec/test-support files, all fixed in the same pass. `run-many -t lint
typecheck test` had not actually been runnable before this.

### Phase 1 — the shell walks _(landed)_

`BookingParty` gains `createAnonymous()`, `claim()`, `renameGuest()` and a
nullable owner. New `BookingCart` domain (`SeatKey`, `CartLineId`,
per-seat lines, monotonic line ids, `dropSeat`). The flow carries the cart
from `guests` onward and its errors became `DomainError` subclasses with
`booking.flow.*` codes. `BookingDraft` rewritten as the aggregates' own
`reconstitute` props, so the storage adapter is a JSON round-trip and the
domain owns validation. `BookingFlowStore` + the `?step=` history contract.
The party step.

### Phase 2 — cart, services step, conflicts _(landed)_

**Domain.** `service-conflicts.ts` in `domain/catalog` with three rules:
authored conflicts normalised symmetrically (a manager writes one
direction, not both), bundle↔member derived from `composition`, and
conflicts INHERITED through bundle membership. That third rule was found by
exercising the flow against real seeded data — without it a second haircut
could be smuggled in inside a bundle. It needs the catalog to resolve
members, so the functions take an optional `catalog` and degrade to the
shallow rule without one.

`Seat` gained `variantId`, `barberId`, `terms` **and its own `slot`**;
`Appointment` dropped root `barberId` and now DERIVES `timeSlot` as the
envelope over its seats, so the party block and the seats cannot disagree.
The one new invariant is `AppointmentBarberDoubleBookedError` — two
assignments naming the same barber must not OVERLAP, which is what makes
"same barber, back to back" legal and "same barber, same moment"
impossible. Also `barberIds()`, `subtotal()`, `longestSeatMinutes()` and a
mixed-currency guard. `ServiceTerms.fromMinorUnits` was added so callers
outside catalog never construct a kernel `Money` themselves.

**Feature.** `OnboardingServiceCard` promoted to `cr-service-card` in
`features/shared/catalog` (onboarding switched, duplicate deleted);
`cr-service-detail-sheet` gained a `[sheet-configure]` slot and
`uiVariantsPresentation` so the SAME sheet becomes "add to bag" with live
variant + barber pickers and a price that moves with them. New
`CatalogContentService` extracted when booking became the third consumer of
the same catalog + media-cache loading. Services step with person-scope
chips, blocked-card treatment and the bag sheet.

**One service per person** (owner, 2026-07-30; confirmed 2026-11-06): a seat
holds a service at most once, and `BookingCart.addLine` refuses a second
(`SCHEDULING_BOOKING_CART_DUPLICATE_SERVICE`). The same service for two guests
stays ordinary. The card shows a plain check, never a number, and tapping a
held service reopens its line (§ 4). This replaces «Selection is a count, not
a boolean», under which a seat could hold two lines of one service and the
card showed a number past one.

### Phase 3 — availability

**Superseded by
[availability-and-statistics-design.md](./availability-and-statistics-design.md)**
(2026-07-29), which is the binding design after a research pass into how the
model survives changing service durations and changing barber schedules, and
how per-barber statistics fall out of the same artefact.

The one-line summary: **one document per (barber, calendar day), holding
rostered working windows plus typed busy intervals — never a slot list.**
Intervals are duration-agnostic, so a catalog edit cannot stale them; windows
are materialised from an immutable effective-dated schedule version, so an
hours edit cannot rewrite history. The same document answers "when can I
book?" and "why was Ivan busy?".

### Phase 4 — review, confirm, authoritative write

`createBooking` callable with `runTransaction` and a server-side re-check;
`BookingGateway` port + callable adapter; `slot_unavailable` bounce-back.
DS: `ui-labeled-content`, `ui-empty-state`. Review + confirmed steps.

### Phase 5 — the calendar, flexible days, waitlist _(landed 2026-08-01)_

**The schedule step is now one calendar.** A continuous run of months from
today to the booking horizon, scrolling under a pinned Mo–Su header, cells at
the Calendar-app scale, times moved into a sheet reached from a docked
toolbar. The paged grid it replaces asked "which month?" before it would
answer "which day?", and hid the boundary that matters most — the last week of
one month and the first of the next are the same fortnight to someone deciding
when to come in.

**Domain.** `LocalTimeRange` gained `onDay`/`normalize` rather than growing a
parallel `TimeWindow` — it already WAS the wall-clock span the plan described.
`DayWindows` (a day plus its spans; **empty means the whole day**, never no
time) and `FlexibleWhen` (the declaration). The plan's "monotonic ids" were
deliberately NOT ported: they are load-bearing for guests, where two people can
be indistinguishable, and meaningless for days, where the 26th re-added IS the
same 26th and its windows _should_ be replaced. `FlexibleWhen` keys by
`dayKey`, and §7.7's hazard cannot arise. `WaitlistRequest` is the aggregate,
with a transition graph whose most important edge is `matched → open`: being
notified is not the same as having acted, and a graph without it drops people
from the waitlist for being asleep.

**The engine takes a mask.** `AvailabilityQuery.withinMs` is applied to FREE
TIME inside `freeFor`, never to the returned options — the enumeration is
capped, so post-filtering spends the whole budget on the afternoon and then
reports "nothing" for a wide-open morning. It also constrains a party's
sequential seats, which post-filtering cannot.

**`BookingPolicy.horizonDays` became `horizonMonths`**, with a calendar-correct
`horizonEndFrom(today)` that lands on a month's last day (31 Jan + 2 months is
31 Mar, not the 28 Feb naive clamping produces). Months, because that is the
number a shop owner has an opinion about, and because a day-count horizon ends
mid-grid — half a month live, half dead, with no explanation. Loaded through
`BOOKING_POLICY_READER`, which falls back to the defaults on every failure
path: the alternative to a usable policy is a booking flow that will not open.

**The waitlist bell is a standing option** (owner, 2026-08-01). There is one
«Choose time» sheet, about one day, and its bar always carries the quiet
waitlist bell beside the confirm button, whatever that day holds; the
multi-date search is gone. This replaces «The waitlist is earned, not
offered», under which the flexible sheet's call to action stayed «find times»
until a search came back with days that had nothing.

**Delivery lane.** `requestWaitlist` (onCall, owner from the token) writes the
request; `matchWaitlistOnBusyChange` triggers on `barberBusy/{docId}` — the one
artefact that changes when a day's availability does — re-runs the same engine
with the request's own windows, and writes a `waitlist_match` notification into
the recipient's inbox, which `FirestoreNotificationReader` observes live. That
replaces `InMemoryNotificationReader`, which had been a declared stub: without
it the matcher was writing to a collection nothing read. No push and no email:
those need credentials, consent and a deliverability story that do not exist
yet, and this is a real delivery without pretending otherwise. The notification
says the slot is NOT held, because nothing reserves it — holds are Phase 7.

**The match's link restores the booking.** A `waitlist_match` notification
links to `/book?waitlist={id}&day={YYYY-MM-DD}`. Arriving there restores the
request's bag and shop and the link's day, and the schedule step opens the
times sheet unprompted (as built: `booking-flow.store.ts`, `client-booking.ts`
and `booking-schedule-step.ts`).

### Two DS changes this phase

1. **`ui-date-badge`: `today` stopped being a state.** Both consumers wrote the
   same ternary — _selected, else today, else plain_ — which silently DROPPED
   today-ness the moment the day was tapped. They are orthogonal facts, so
   selection/availability is the state and `uiToday` is its own flag. Today now
   reads as the number with an accent dot beneath it (the iOS treatment,
   quieter than the ring it replaces), and the dot flips to the on-accent ink
   when selected via `currentColor`.
2. **`ui-calendar-scroller`**, and `uiSize` on `ui-calendar-grid`. The grid
   publishes `--ui-date-badge-size` to its descendants, so a consumer sizes a
   month once instead of threading an input through forty-two badges.

Also `lib-booking-step-layout` gained `uiFill`, for a step whose body is itself
a scroll region. Its one subtlety is worth restating: the shell's column is
`min-height: 100svh` — a FLOOR — so a tall child grows it and the PAGE scrolls
instead of the region inside. The fix is `max-block-size`, not `block-size`,
because these are flex items with `flex: 1 1 0%` and flex-grow overrides a
plain height.

### Phase 6 — money

Wire `QuoteBookingUseCase` to the existing `ApplyDiscountsUseCase`. Two live
gaps to close there: `DiscountInput` needs `combinability` (an `exclusive`
coupon silently stacks today) and `Coupon` needs a `code` field so the
already-written `VoucherCode` VO has a redemption path.

---

## 4. UX decisions worth keeping

- **The party step opens already answered.** "How many guests?" is the wrong
  first question — the common answer is _just me_, and asking implies work.
  You appear alone on a list with one way to add someone. Adding opens no
  sheet: it appends a guest with a placeholder name and focuses an inline
  field. A modal to collect one word is the friction HIG asks us to remove.
- **The cap explains itself.** At `MAX_PARTY_SIZE` the add row is not
  rendered and a quiet `aria-live` counter states why. A disabled control
  that never says why is a defect (the onboarding services-cap precedent).
- **A blocked service mutes, and still opens** (owner, 2026-07-30). A service
  that does not combine with the bag is desaturated under a scrim, its
  captions drop to the secondary ink, and the «does not combine» glyph takes
  the selection ring's slot: no badge, and never opacity. It still OPENS,
  because the explanation has to be reachable. In its sheet a neutral notice
  names the blockers, and the primary button reads «Замени» and swaps the
  service in with one dispatch, rather than being disabled. This replaces
  «Conflicts do not disable the card», under which a blocked card dimmed
  through the foreground role and carried a badge.
- **Variant selection is inline in the sheet, not a menu.** `ui-menu`'s own
  docblock rules menus out for value selection, and the variant _changes the
  price on the CTA_ — a menu would hide that relationship behind a dismissal.
  _Superseded as built (owner, 2026-07-31): the variant and the option paired
  with it are two `ui-choice-menu` selects in the sheet's dock, just above the
  CTA whose price they change, because a list two screens up from the button
  makes a person scroll back to answer (`booking-services-step.html`)._
- **The waitlist bell is always in the «Choose time» sheet's bar** (owner,
  2026-08-01): a quiet bell beside the confirm button, watching the one day
  the sheet is about (Phase 5). This replaces «The waitlist is never offered
  before the user has seen there is nothing».
- **No confetti on the waitlist terminal.** Celebrating a non-booking is
  dishonest, and the confetti moment has to stay rare enough to mean
  something.
- **The collapsed title sits below the step dots** (owner). Once a step's
  large title scrolls under the bar, a headline title takes over in a row
  below the stepper, never in its place: the dots say where you are in the
  flow, the title says what this screen is (`client-booking.html`).
- **A held service reopens, and the forward button names the next person**
  (owner, 2026-07-30). Tapping a service the person already holds opens its
  line for editing, never a refused second add. The forward button hands over
  to the next person with no service yet, by name, and becomes «Напред»
  only once everyone has something (`booking-services-step.ts`, the edit path
  and `forwardLabel`).

---

## 5. Two DS changes made in Phase 1

1. **`lib-booking-step-layout`** (feature-local, not `libs/ui`): the shared
   measure column + spacer + action bar. It exists because
   `ui-page-action-bar` only pins as the last child of the full-height
   column, so the bar cannot live inside a step's content column. `/auth`
   solves this by repeating the wrapper in every `@switch` arm; five booking
   steps would make that five copies of one measure. **Every step using it
   must set `:host { display: contents }`** or its own host becomes the flex
   item and the bar strands under the last row.

2. **`nx typecheck` does NOT catch Angular template errors.** It runs
   `tsc --build`, not the Angular compiler, so a missing component import
   or a bad binding passes typecheck and only fails at build. Run
   `pnpm nx build web` as part of verifying any template change — two
   rounds of template errors reached the browser before this was noticed.

3. **`ui-list-row`'s trailing-slot ink now guards DS controls**
   (`:not(.ui-button):not([data-foreground-style])`) — the same guard the
   global bare-anchor rule already carries. Previously the slot's
   secondary-label colour outranked a button's own ink on equal specificity
   by mere import order, painting a `uiRole="destructive"` remove button
   grey. Trailing _detail_ is de-emphasised; controls are not.

---

## 6. Still open

- **Who authors barber schedules?** `barberSchedules` needs a write surface:
  a staff admin UI (new work), a `tools/` script, or derive from
  `Location.hours` until an admin exists. Also: are buffers per-barber (a
  fixed turnaround) or per-service (cleanup after a colour)? The
  `StaffSchedule` shape assumes per-barber.
- ~~**How does a waitlist match reach the user?**~~ ANSWERED (Phase 5): an
  in-app notification, written by the matcher into `users/{uid}/notifications`
  and observed live by `FirestoreNotificationReader`. A second channel (push,
  email) still needs credentials, a consent flow and an unsubscribe path; the
  seam for it is `FirestoreNotificationWriter`, not the matcher.
- **Do guests need real names?** If "Guest 2" is acceptable the inline rename
  is polish; if the barber's day-sheet needs real names, the party step needs
  required-field validation and review needs to surface what is missing.
- ~~**Waitlist as files in `libs/domain/scheduling` or its own lib?**~~
  SETTLED (Phase 5): files in scheduling. Every waitlist invariant turned out
  to be scheduling vocabulary, and `WaitlistRequest` reuses `BookingCart`'s own
  persistence shape and `FlexibleWhen`'s day set directly.

- **Who authors the booking policy?** `BOOKING_POLICY_READER` reads
  `settings/bookingPolicy` and falls back to `BookingPolicy.default()`, so the
  seam is typed and live — but nothing writes that document yet. A staff admin
  surface is the missing half, and the horizon is the field most worth exposing
  first since it is literally how far the calendar scrolls.
