# What a complete Creativo visit should look like

[Audit findings](2026-12-22-showcase-readiness-audit.md) · [Current coverage](2026-12-22-showcase-coverage.md) · [Open the showcase](http://localhost:4201/screens?lang=en&theme=light)

This is a proposed acceptance plan for the requested product. Counts, limits and rewards labelled **example** are choices for the studio to approve. The existing app already has booking, calendar, notification, waitlist matching, loyalty math and content tools worth reusing. A capability counts as ready when the intended person can find it, complete it, see its consequences and recover from failure.

## Booking

Keep **Book** prominent for a visitor, **Book again** for a returning client and **Manage visit** beside the next appointment. Put **Waitlist** alongside these entry points and in Visits. A deep link should return to the same decision after sign-in. Every numbered step below should have a directly openable showcase example.

1. **Start.** Offer nearest available, a named shop, or repeat a previous visit. Show address, directions, opening hours, accessibility and next bookable time. A repeat names the prior service and barber, highlighting changes in availability, price or duration.
2. **Choose services.** Show photographs, description, duration and price or price range. Support any eligible barber, a named barber, and a guest with their own choices. Explain whether a group is simultaneous or sequential. Keep per-person items editable and display total cost plus actual time at the shop.
3. **Choose time.** Default to the earliest exact fit. Distinguish checking, available, full, closed, outside policy and an unavailable data source. Keep a Full day actionable. Offer alternatives that change only one constraint and say which. Place optional extras alongside services, or announce the extra step before the counter changes.
4. **Identify.** Preserve selections across sign-in, code resend, wrong or expired code, registration, existing account, redirect, reload and Back. If a slot is lost, keep personal details and the bag and return to the time choices. Optional birthday or photo can wait.
5. **Review.** Show shop-local date, start/end per person, barber, address, price, discounts, deposit or amount due, contact, note and the exact free-change deadline. Make each editable value reloadable. Recheck all chairs, eligibility, price and policy. One attempt produces one receipt even on a double tap or a lost response.
6. **Confirm.** Show a booking reference, status, directions, Add to calendar, notification choices, next reminder if eligible, manage and share. An approval request has its own pending, accepted, refused and timed-out examples. A refused request restores alternatives.
7. **Change.** Show the old and proposed values together, any price or deadline difference and who will be told. Keep the original reservation until the change succeeds. Include reassignment, one seat in a group, all seats, client note, explicit clear, staff-only note, competing edit, undo and a failed undo.
8. **Cancel.** Preview the affected people, reason, policy consequence, any deposit handling and notification recipients. Show cancellation, availability restored, waitlist matching and rebook from the same visit. Offer a contact route beyond the cutoff.
9. **Close.** Record served items and each client's outcome. Reconcile amounts due, discount, voucher, tip and receipt. Resolve no-show and correction explicitly. Show the resulting history, rewards and review to the eligible person.

**History** belongs on the visit. The client sees original and revised dates, status, reason safe to share, price changes, reminder status and a contact route. Authorized staff see who did what, when, previous and new values, reason, affected seats, delivery outcome and linked correction. Keep internal notes and staff identities with restricted visibility out of client messages. Existing backend audit records are a starting point. Verify an actual move and restoration across both views.

## Waitlist

### Joining and returning

1. **Join waitlist** from Home, Visits, a full date, no exact group fit, or “I'd prefer another time” on a booked visit. Preserve the current booking until the replacement succeeds.
2. Confirm shop, party, service and barber flexibility. Offer **This day**, **Choose days**, **This week**, day parts or specific windows, minimum notice and last acceptable date. Start with one date. Cap the picker to the active policy, currently [seven flexible days by default](../../libs/ecs-core/src/components/booking-policy.data.ts#L58). Explain any past, closed or ineligible dates skipped from a week.
3. Show a plain-language preview of the dates, time zone, eligible alternatives, notification destination, claim policy and expiry. Explain how to receive an offer if push is off. Ask the client to confirm once. Detect a duplicate and offer to edit it.
4. Give a receipt and a durable **My waitlist** view. Include Watching, Offer available, Booked, Missed, Expired and Left. Show next eligible window, edit, pause or leave, contact settings and an expiry or renewal action. A rank is misleading across overlapping service, chair and duration constraints. Explain who is eligible and how offers are prioritized.
5. A notification opens the exact option with time, price, barber and any deadline. Use **Book this time** if the reviewed terms remain unchanged. Ask for review if price, party, shop, policy or barber changed. On success remove the fulfilled request and refresh all calendars. On loss explain what happened, preserve the request where possible and show the next fit.

The [single-day picker](../../libs/features/client/booking/src/lib/schedule-step/booking-schedule-step.ts#L710) reflects a 1 August decision to simplify ordinary search. Keep ordinary booking simple and put flexible dates inside Join waitlist. Multi-date watching is a product change.

### What the barber sees

Keep a labelled **Waitlist** action in the schedule toolbar in List, Day, 3 days and Week. Use the visible shop dates, location, permitted staff and active barber filters. Show a badge of **unique people with active requests** across the visible range. The sheet separately names request count and party size. Hide the badge at zero and keep the action available for adding someone. Give loading, stale and failed counts distinct states.

| Example                                                            | Tuesday  | Wednesday | Week                           |
| ------------------------------------------------------------------ | -------- | --------- | ------------------------------ |
| Ana watches both days. Boris watches Wednesday for a party of two. | 1 person | 2 people  | 2 people, 2 requests, 3 guests |
| Ana books Tuesday and her request closes.                          | 0        | 1 person  | 1 person, 1 request, 2 guests  |

Daily counts can overlap. Use one row per request in the range summary with date chips, plus expandable day groups in chronological order. Group membership must never generate a second invitation. A person with two different requests counts once in the badge. Show offer status, age, acceptable windows, services, party duration, suitable staff and last contact. Keep PII inside authorized details.

Select a free gap to see **Fits this gap** with full party checks and reasons for excluded requests. Staff need add with consent, edit, contact, offer, book on behalf, mark declined, release, extend if allowed, and a reasoned priority override. Every action updates the counter, offers and history. Include one example where a new client or staff booking fills the opening while the sheet is open.

### Who wins an opening

The [current matcher](../../libs/ecs-core/src/pipelines/match-waitlist.pipeline.ts) issues exclusive five-minute offers. See the [walkthrough and implemented limits](2026-12-23-schedule-booking-verification.md#test-the-handoff). The recommendations below describe the wider target.

**Recommended for a predictable queue** — offer one suitable party a short exclusive hold. An **example** is five minutes, shortened or skipped close to the visit. The studio still needs to confirm the duration and near-start policy. A countdown is valid only when all booking paths honor the hold.

1. Match the exact service, seats, padding, hours, shop and notice window. Order eligible requests by original join time and a stable tie break. Explain whether an edit keeps priority. Skip a request with another live offer.
2. In one transaction check the request, every required chair, current bookings and competing holds. Reserve the complete interval or none. Record one offer and expiry using the server clock. Emit one notification after commit using a stable identifier. Retried jobs return the same offer.
3. Client, front desk, drag, walk-in and normal web booking all consult the same capacity guard. Only the intended holder can claim before expiry. Validate again at commit and atomically convert the hold, close the request and retire conflicting offers. A repeated tap returns the original appointment.
4. At or after expiry, or on decline, release immediately and advance to the next eligible person. Ignore late jobs and stale links. A delay in the cleanup job cannot extend authority. If nobody qualifies, release to the public. Limit repeated offers, expose missed offers and reconcile delivery failures.
5. Test two simultaneous match workers, two customers, public booking against a hold, a competing desk edit, a party needing two chairs with one occupied, claim exactly at expiry, stale push, cancellation while offered, retry after a network loss and a device clock set ahead. Require one winner, no partial party, no orphan hold, no duplicate message, and an explanation for everyone else.

## Notifications and traceability

These are proposed delivery contracts. Today the [appointment decision](../../libs/ecs-core/src/systems/appointment-notice.system.ts#L124), [reminders](../../libs/ecs-core/src/systems/reminder.system.ts#L32) and match notices cover only part of the list.

| Event                                                                  | Client                         | Staff or owner                                         | Destination                     |
| ---------------------------------------------------------------------- | ------------------------------ | ------------------------------------------------------ | ------------------------------- |
| Booked, requested, accepted, refused                                   | Status and next action         | Relevant barber and desk, pending queue                | Current visit or alternatives   |
| Moved, reassigned, changed service, cancelled                          | Before and after, consequence  | Old and new chair, affected desk                       | Visit history or released gap   |
| Reminder, cutoff, disruption                                           | Time, directions, manage, help | Unresolved disruption list                             | Current visit and conflicts     |
| Waitlist joined, edited, left                                          | Receipt and expiry             | Selected eligible barber or assigned desk, range badge | Request or filtered queue       |
| Offer, claim, decline, missed, expired                                 | Deadline and action, outcome   | Offer status and next candidate                        | Exact option or preserved watch |
| Worked, no-show, correction, receipt                                   | Outcome, dispute or review     | Exceptions and corrections                             | Visit, receipt and audit        |
| Rhythm at risk, protection used, level, badge, points, expiring reward | Why, amount, deadline and use  | Failed awards and disputed adjustments                 | Specific ledger entry           |
| New review or report, scheduled publication failure, expiring invite   | Status if relevant             | Responsible moderator, editor or owner                 | Relevant management item        |

Use a durable inbox with unread count, read state, locale, availability of push on each device, opt-in channel choices, quiet hours for nonurgent alerts, and a warning when a time-sensitive offer cannot reach the client. Deduplicate by event, version and recipient. Suppress redundant actor alerts. Keep confirmation in the acting screen. Log queued, sent, failed and retry outcomes separately from user read state. A moved or cancelled visit must invalidate pending reminders. Old links explain the current status. A match for any barber should not alert an entire organization.

## Progression

### Establish what counts

Reuse [the per-customer visit outcome](../../libs/ecs-core/src/systems/client-stats.system.ts#L282). A worked cut and beard on one appointment for one client produce one visit and two service contributions. Two served clients on the same booking have independent outcomes. Credit the recipient of the service. Decide how an unlinked guest can claim a visit once. A reservation, reschedule, cancellation or no-show earns no completed-visit credit. Show any booking commitment separately from actual earnings.

Agree how a worked seat is established without resurrecting obligatory arrival and finish buttons. Prefer an existing closeout action plus an exceptions list. Keep uncertain visits pending. Record the visit, recipient, worked seats, rule version, event time and reason on each award. Repeated events must produce the same result. A correction writes a linked reversal and recalculates dependent progress. Define financial refund treatment separately from whether the service took place.

### Rhythm a client can understand

[The current streak system](../../libs/ecs-core/src/systems/streak.system.ts#L33) has due dates, grace, protection, booking holds, closure handling and excuses. [The editor](http://localhost:4201/screens/rhythm?lang=en&theme=light) exposes fixed or adaptive intervals, eligible services, grouping close visits, grace, hold, protection earning and cap, excuses, recovery and break behavior. Those are useful foundations.

- Show **24 qualifying visits in a row · next visit by Tue 2 Feb** with a precise year at a year boundary, shop time, grace deadline, any held appointment, protection balance, actual unlocked benefit and Book a qualifying service. Replace ambiguous dates such as “02/2”.
- Tapping opens the run history, longest run, qualifying services, the next milestone and the reason each recent visit counted, grouped or failed. Explain which terms applied if the rule changed. A booking can protect time without adding to the count. A no-show by itself does not add to or break the existing run.
- **Example using six weeks and seven days of grace.** A qualifying visit on 22 Dec 2026 gives a nominal due date of 2 Feb 2027 and grace through 9 Feb. On 10 Feb, with no excluded days or other adjustments, check a qualifying booked hold first, then an earned protection, then the configured break behavior. A worked visit on 9 Feb still counts. Show how a cancelled hold, a shop closure, an excused absence and a pause alter that result.
- Staff need a per-client explanation, authorized correction with reason, preview of the impact and history. Owners need draft, simulation on representative clients, approval, effective date, current and pending versions, withdrawal and notification preview. Existing terms for open periods should remain inspectable. A run with zero benefits must say so. Benefits could be an XP bonus or a redeemable perk.

### Rules the studio can configure

There are [visit-based tiers](../../libs/ecs-core/src/systems/tier.system.ts), [badges](../../libs/ecs-core/src/systems/badge.system.ts), [seasons](../../libs/ecs-core/src/systems/season.system.ts), [rewards](../../libs/ecs-core/src/systems/reward.system.ts) and [referral decisions](../../libs/ecs-core/src/systems/referral.system.ts). I found no complete owner tool for composing XP rules or a demonstrated production award path from a completed appointment through to a visible level-up. A fixture with badges is insufficient evidence of this path.

**Example rule in the proposed editor**

```text
WHEN a client's visit becomes worked
BASE   +100 XP and +10 spendable points per qualifying visit
BONUS  +50 XP once when ALL of
  Registered after 1 October 2026, shop date
  ANY of
    ALL of
      Rhythm active before this visit
      Consecutive visits >= 5
      Consecutive visits < 10
    Referred friends with a verified first worked visit >= 2
SERVICE  +1 Classic cut progress if that service was worked
```

A customer registered 2 October with an active run of five and two qualifying referrals earns **150 XP, 10 points and one Classic cut credit** for a worked cut. Satisfying both branches still gives one bonus. A run of ten and one referral earns 100 XP. Registration on 1 October fails the strict date check. With neither condition satisfied, base credit still applies. Timing matters. If the run starts at four and ends at five, this rule uses four. Show the explanation in both the owner's simulator and the customer's receipt.

| Capability                | Required management and customer proof                                                                                                                                                                                                                                                    |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rules                     | Choose a trigger, nested ALL/ANY groups, typed fields, inclusive/exclusive comparisons, dates, service and location scope, invite sent vs accepted vs first visit, thresholds and time windows. Validate empty or impossible groups. Preview matches and near misses in natural language. |
| Award controls            | Define priority, cumulative vs best-only, rounding, caps per visit/day/season, excluded test accounts, duplicate handling, effective dates and backfill policy. Draft, simulate, approve, publish a version, pause and revert prospectively. Show who changed it.                         |
| XP and points             | Separate lifetime XP, seasonal XP and spendable points. Spending a coupon must leave lifetime levels alone. Show balance changes, reason, expiry, redemption limits, progress to next level, max level and available benefits.                                                            |
| Service mastery           | Keep a track for each service. A worked Classic cut advances that track. A Skin fade does not. Show milestones, progress, next reward and a matching Book again action. State whether repeated units in one visit count once. Preserve history if the service is renamed or retired.      |
| Achievements              | Owner sets title, localized description, artwork, qualifying event, goal, stages, season, visibility, unlock and reward. Client sees locked, in progress, earned, claimed, expired and corrected states with dates. Show a one-time unlock even across two devices.                       |
| Referrals and corrections | Share an invite, explain both people's rewards, show progression without exposing friends' visits and prevent self or duplicate credit. Link any manual adjustment or reversal to a reason and original event. Define what happens when an already-spent reward is reversed.              |

## Publishing and trust

**Blog** — [Programs](http://localhost:4201/screens/programs?lang=en&theme=light) covers positions, courses and events. [The existing rich-text decision](../architecture/decisions/2026-11-27-rich-text-for-programs-and-posts.md) anticipates posts. No article index, article detail or editorial workflow appeared in the route inventory. Reuse the editor and media handling.

1. An editor creates a draft with author, localized title and body, stable address, summary, category, tags, cover, inline images, alt text, captions, credits and related service link. Include upload progress, failure, retry, replace, reorder, autosave and unsaved change recovery.
2. Preview phone, desktop and both languages. Support review, scheduled publication in shop time, publish, corrections, version history, rollback, unpublish and archive. Specify language fallback and conflict handling for two editors.
3. Link a public index from the landing page and signed-in navigation. Test browse, search, topic filters, article detail, sharing, related posts and Book from this article. Verify a visitor, client and staff member see the same published article. Check draft visibility, old links, withdrawn posts and broken images.

**Reviews** — no complete verified-visit rating workflow was visible. After a worked visit, provide a private feedback route and an explicit choice to publish. Show what name and service appear publicly. Support a rating, optional text, edit or withdrawal, one submission per eligible customer visit and clear handling of several barbers. Allow a reply, report, moderation reason and appeal. Show public count, distribution and recency on relevant shop, barber and service pages, including a no-reviews state. Prevent double submissions and rating a cancelled visit. Test how correction of an outcome affects eligibility. Avoid incentives tied to a positive score.

## Studio operations

For full readiness, verify these jobs explicitly. Some have individual controls today. The table describes outcomes still needing an end-to-end demonstration. Financial or inventory extensions depend on the studio's operating model.

| Role                      | Required outcome                                                                                                                                                                                                                                              |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Owner                     | Manage locations, contact, opening and holiday hours, time zone, chair capacity, buffers, service eligibility and prices, booking horizon, lead time, party size, approval and cancellation policy. Preview the impact of a change on booked visits.          |
| Desk and barber           | Open a client from search or a visit, see permitted history, preferences, consent, photos and waitlist. Rebook, reconcile duplicates, add a walk-in, handle breaks, absence and recurring shifts, reassign affected work and check unresolved items at close. |
| Manager                   | Invite, resend, expire or revoke access, activate only when bookable, inspect effective permissions, temporarily cover a colleague, transfer future work on departure and audit overrides. Include failed and expired invitations.                            |
| Checkout and owner        | Confirm served items, coupon and voucher use, amount due, tip, payment record, receipt, reversal and daily reconciliation. If the studio takes deposits, sells stock or pays commission, add those specific settlements and reports.                          |
| Operations and support    | See demand, lost bookings, waitlist conversion and time to fill, no-shows, utilization and loyalty costs. Drill down to source records and export within role. Demonstrate read-only support entry, reason, time limit and exit.                              |
| Customer and privacy lead | Correct contact details with reverification, control alerts, access data and request deletion with understandable consequences. Finish public studio identity, contacts, policies and consent language and obtain owner review before launch.                 |

## Showcase

### One reproducible environment per example

- Default to **independent**. Each example owns a seed, explicit shop date and zone, clock, roles, permissions, feature flags, data condition, saved history, pending tasks, inbox and media. Include journey step zero even when there are no preceding actions. Navigation within one phone keeps its state. Opening an unrelated example always starts clean.
- Provide **linked walkthrough** as an explicit mode. A customer, a competing customer, a barber and reception can share one simulated shop. Use the same booking and eligibility decisions as the app. A saved action updates all subscribed roles. Each preview in a static strip independently replays the prior actions. Editing one preview forks it and cannot rewrite the others.
- Put **Reset example**, **Replay to here**, **Next action**, **Change person**, **Advance time** and **Copy scenario link** outside the phone. Show the shop date, current actor, pending changes and which frames share data. Include jumps to reminder, next opening, hold expiry, midnight, grace expiry and season end. Use real shop-local placement and elapsed-time rules through injected clocks.
- Make failures deliberate. Simulate a slow or failed read, rejected save, stale version, duplicate submission, offline retry, failed media upload, push disabled and revoked access. Display explicit simulation limitations for unimplemented behavior. Never show Saved unless the value can be re-read after leaving and returning.
- Extend [the manifest checks](../../apps/showcase/src/app/screens/screens.spec.ts#L123) beyond paths. For each stage assert visible heading, selected date, role, enabled primary action, expected next state, saved data, other role's view, recovery and isolation. Include error sheets, dialogs, destructive confirmations and result states. Check mobile, desktop, keyboard, enlarged text, both languages and both themes.

### First journeys to add

| Order | Scenario and individually reachable frames                                                                                                                                        |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | Solo, party, repeat and reschedule through every [booking step](#booking), including auth return, changed price, lost slot, cancel and original restored after failure            |
| 2     | Day, 3 days, Week and List → edit another visible day → conflicting drag → legal move → undo → all-day closure → eight affected visits → resolve → lift                           |
| 3     | Full day → flexible waitlist → staff week and day counts → cancellation → offer → concurrent claim → expiry or decline → next candidate → booking and removal                     |
| 4     | Walk-in → assign client and staff → save note → reopen → checkout → no-show correction → receipt → XP and review eligibility → reversal                                           |
| 5     | Rhythm rule → preview → effective version → qualifying and excluded visits → grace → protection → missed period → recovery, with the client view beside each decision             |
| 6     | XP rule → nested conditions → simulation → publish → invite qualifies → service milestone → level and badge → redeem → correction                                                 |
| 7     | Service, program and blog editor → image failure and retry → preview → publication → public detail → update and withdrawal. Review submission → reply → report → moderated result |
| 8     | Draft barber → hours and prices → invite → activation → appears in booking → changed permissions → departure. Support lookup → read-only session → expiry → exit                  |

Start by proving one booking survives a move and a cancellation across roles. Use that cancellation to drive the waitlist race, then let the successful claimant complete the visit. This one linked story tests schedule integrity, notifications, eligibility and trust in the showcase together.
