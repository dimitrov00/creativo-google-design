# Verified email change rehearsal

This is the local F06 workflow. The previous migration removed an unused
contact adapter. The replacement is limited to email and to the isolated
Firebase emulators. There is no live mail or phone verification.

## Client journey

1. Sign in with an email and finish registration. Open Personal details
   and choose the current email address. A normal profile save cannot
   replace it. The action is absent for support read-as sessions.
2. Enter a different email. Both codes are required. The server takes the
   current owner and revision from the verified session. Each code has a
   different purpose. Codes from separate requests cannot be combined.
3. Confirm, then sign in again using the new address. Check the same
   profile and client record. Prior visits keep their original facts.
   Future delivery uses the account contact. Re-enable push on the devices
   that should receive future notices.
4. The emulator records one bilingual message on the old-inbox challenge.
   It contains neither address nor an OTP. Its presence proves the alert
   was addressed correctly in the simulation. It cannot prove delivery.

The [browser test](../../apps/web/e2e/profile-email-change.spec.ts) uses
synthetic addresses and checks both code inputs at 320 px. A second
browser session starts on the same personal details page. Both sessions
return to sign-in after the change. The second signs in with the replacement
address and sees the original name and account ID. The first stays signed out.

## Refusals and interruption

A wrong code charges that challenge's attempt budget. A consumed pair
cannot create a session or authorize a second change. An occupied address,
a pending invitation, a pending photo upload, an erased or mismatched
customer, a stale revision or disabled Auth account prevents a transfer.
An unresolved conflict needs a private review. Never merge histories or
reveal the owner of the other inbox.

The server checks ownership in a transaction before touching Auth and
again in the final transaction. A private marker reserves the account for
one change, even if other codes are verified at the same time.
Refresh tokens are retired and the new account revision invalidates
previously issued tokens. If Auth or the database refuses the operation,
the server reads the receipt and profile before attempting compensation.
A lost acknowledgment after commit must not reverse the change.

If the process stops, a private recovery record survives independently of
OTP expiry. While the record is active the server refuses a competing
transfer or login. After two minutes the next verified sign-in to the
original address or a new change request can claim recovery. It checks
the original user, revision, inbox ownership and exact Auth contact.
If the provider already changed the address, it restores the original
email, verifies the result and releases the record. A different or disabled
account stays locked for review. The stored codes never authorize a replay.

If completion is uncertain, sign out and use the ordinary email flow.
If an inbox is unavailable, follow [account recovery](../production-deploy.md).
Never ask for the codes or change the account manually.

## Release boundary

Keep this flow off in live environments. The [local sender rehearsal](2026-12-28-local-delivery.md)
checks distinct wording for both proofs. A real mailbox run and a delivery
receipt for the old-inbox alert remain outstanding. Before
activation, repeat the crash and recovery tests against the intended provider
with the owner present. Review outstanding recovery records, rule read costs
and trusted-device sign-out. The simulated mailbox has no live retry worker.

See the [Firestore contract](../architecture/firestore-runbook.md) for
index, access, erasure, retention and cost checks.
