# Local delivery rehearsal

28 December 2026 · R05, R09, F06 and F07

All participants are synthetic. Mail uses recorded provider responses and the
Firebase emulators. No recipient, device subscription or live credential is
needed for this rehearsal.

## R09 · Reception handles launch requests

The owner chose manual contact for launch. The [shared manifest](../../config/feature-flags.json)
keeps `waitlist.timedOffers` off in staging and production. Only development
enables it. Functions default to off if `WAITLIST_TIMED_OFFERS` is missing.

1. A client submits dates and time windows. The [request confirmation](../../libs/features/customer-booking/src/lib/schedule-step/booking-schedule-step.spec.ts)
   explains that no time is reserved. In Visits, clients can check live
   availability, book an available time normally or leave the list.
2. Reception reviews requests on the schedule, checks availability and
   contacts the client. The [contact action](../../libs/features/staff-calendar/src/lib/staff-dashboard/dashboard-waitlist.spec.ts)
   opens the phone dialer or, when there is no phone, the email app.
   It requires reception or shop admin access and permission to search
   clients. Support and read-as sessions have no contact action. If no
   contact is available, the sheet says so. Opening the action sends
   nothing and never reserves a chair.
3. Confirm the booking with the client. Ask them to withdraw the request
   in Visits if they no longer need it. An ordinary booking does not
   automatically close a separate request.

With the flag off, the [function handlers](../../apps/functions/src/main.spec.ts)
skip automatic matching and pending offer delivery, and reject a booking
that submits a timed claim. Staff still receive ordinary request notices.
The [inbox](../../libs/features/inbox/src/lib/inbox.store.spec.ts) excludes
old offer messages and their unread badges. An [old push link](../../libs/features/routes/src/lib/app.routes.spec.ts)
opens Visits after sign-in. A link from an availability preview still
opens the schedule. The expiry sweep keeps releasing old holds when due.
Releasing one cannot trigger a new hold while matching is disabled.

### Reproduce the reception check locally

On the isolated demo workspace, temporarily set only the development
`waitlist.timedOffers` entry to `false`. Set `CREATIVO_E2E_MANUAL_WAITLIST=1`
and use the entire `e2e:web` wrapper with its inner Nx command filtered to
the [client join, recheck and leave test](../../apps/web/e2e/booking-core.spec.ts).
Use the line number of that test as the Playwright filter. This check also
follows an old offer link, checks that no appointment was created and
inspects the reception phone link without placing a call. Restore the
development flag, unset the test variable and use the standard wrapper for
a full run. Each wrapper run regenerates the demo Functions settings.

## R09 · Development-only closed-app offer rehearsal

Run `pnpm run verify:csp` for the [desktop and Pixel 7 journeys](../../apps/web/e2e/csp/waitlist-push.spec.ts).
Each client watches a different day. Close the app, occupy and release a chair,
then read the matcher's actual inbox notice. Its five-minute hold must still
have time left.

The [local harness](../../apps/web/e2e/support/closed-app-push.ts) serves the
installed Angular worker on a temporary loopback port. OR-31 keeps the
Hosting build free of worker registration. The harness injects a push and a
tap with zero app windows. It uses the sender's payload builder with test
display words, captures the OS display and open-window calls, then opens the
worker's chosen path against the Hosting emulator. A second session checks
the sign-in return path and reaches the same review through the inbox with
notifications denied. After confirmation, reopening the link must show no
claim and the account must have one appointment.

The first run exposed a cold-start issue on both screen sizes. IndexedDB
could return the pre-offer request before the live query answered. The
booking page now reads the tapped document directly from the server and
verifies its owner against the current session. A denied or missing document
falls back to ordinary booking. The [adapter tests](../../libs/infrastructure/firebase/firestore/src/scheduling/waitlist.adapter.spec.ts)
check the stale cache and denied read.

The [matcher integration suite](../../apps/functions/src/integration/match-waitlist.integration.spec.ts)
covers two competing tabs, a foreign claimant, exact expiry, withdrawal and
competing sweeps. The [sweep tests](../../libs/domains/src/waitlist/pipelines/match-waitlist.pipeline.spec.ts)
also skip a run and check that the next client gets one offer. Customers can
check Visits for an active hold or open Profile → Notifications when a push
doesn't arrive. An expired message never reserves a new slot.

Before considering a future rollout of timed offers, repeat the tap on
opted-in physical devices with the app closed. Measure the actual arrival
time and test permission denial and stale delivery. The local simulation
cannot confirm provider transport, OS display or device wake-up.

## R05, F06 and F07 · Email and recovery

- Use `pnpm run e2e:web` for [sign-in](../../apps/web/e2e/auth-onboarding.spec.ts),
  [email replacement](../../apps/web/e2e/profile-email-change.spec.ts) and
  [invitation acceptance](../../apps/web/e2e/staff-invitation.spec.ts).
  The previous address receives a simulated bilingual alert. With a lost
  inbox, follow [account recovery](../production-deploy.md#lost-sign-in-email-or-disputed-contact).
- `pnpm nx run functions:test` checks the sender requests against recorded
  responses. The two email-change messages identify the current and new
  addresses by purpose without reproducing either address in the message.
  Appointment and invitation links require a secure app origin. Disabled
  credentials prevent a provider call. The staff invitation uses a neutral
  `/join` link. The server still checks the recipient and current revision.
- Keep real contact changes disabled. A controlled mailbox rehearsal must
  verify delivery, code expiry and retry, each side of an address change,
  the previous-address alert, invitation resend and revocation, and
  appointment reminders, moves and cancellations against Visits. The local
  emulator simulates staff delivery and has no live alert retry worker.

## What to do when a person cannot sign in

| What the person reports                  | What to check                                                                                                                                                                                                                   | When to stop                                                                                                                                                                                       |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The sign-in code is missing or expired.  | Confirm the spelling on the code screen, check spam and use Resend after the countdown. The person enters the new code privately. Check that the booking bag returns.                                                           | Respect the daily limit. Avoid sending more messages after a provider refusal.                                                                                                                     |
| They control both addresses.             | In the local flow, open Personal details, choose the email and enter the two codes in the corresponding fields. Sign in again with the new address. Verify the same profile and appointments, then re-enable push where wanted. | A conflict or stale session requires a fresh check. Never disclose who controls the other address.                                                                                                 |
| Only one change code arrived.            | Check the current and proposed inboxes. Request a fresh pair after the wait. Codes from separate pairs cannot be combined.                                                                                                      | Never substitute a login code for either proof.                                                                                                                                                    |
| The change was interrupted.              | Check whether the new sign-in works. If uncertain, sign out and use the [recovery rehearsal](2026-12-27-verified-email.md#refusals-and-interruption). Keep the original account intact.                                         | Escalate a disputed change or unresolved lock privately. A booking contact edit cannot fix account ownership.                                                                                      |
| They cannot access the original address. | Direct them to their email provider's recovery flow immediately. The sign-in screen also shows this guidance after the third send and countdown. A different sign-in can start a separate account.                              | Follow the [lost-address procedure](../production-deploy.md#lost-sign-in-email-or-disputed-contact). Staff must never ask for a code, confirm account existence or move visits to another account. |

For an unresolved incident, record only a case reference, time and non-sensitive
error code. Keep inbox addresses, codes, screenshots and identity documents
out of logs. The [transfer tests](../../apps/functions/src/integration/contact-transfer.integration.spec.ts)
and [recovery tests](../../libs/domains/src/identity/pipelines/contact-recovery.pipeline.spec.ts)
cover simultaneous proofs, address conflicts, lost acknowledgments and an
interruption between Auth and Firestore.
