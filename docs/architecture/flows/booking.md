# Committing a booking

The callable supplies the actor and command. The booking pipeline owns the order of reads and writes. Systems receive flat data and return a decision. A booking attempt uses its appointment ID as the replay key.

1. Load policy and account contacts together. Handle policy failure first. Derive customer IDs separately from authentication IDs. Only a staff placement can propose walk-in records. Read the clock once before the retry loop.
2. Run the read, decision and write plan through the commit port. With a valid location ID, `readBookingAttempt` batches the attempt, customer records, catalog, location, roster, exceptions and busy keys in one `getAll`. With an invalid location ID, read just the attempt to preserve replay priority.
3. If an appointment already exists, return its ID with `replayed: true` and an empty write plan. Never spend the offer, create another guest or append another audit row on replay.
4. For a fresh attempt, check the shop and wall-clock coordinates. The location supplies the zone. Judge the request against the loaded snapshot. An invalid request or refused placement returns its typed failure with no writes. Refusal diagnostics use the last attempted read.
5. On success, create the appointment. Close a claimed waitlist offer when present, merge the relevant busy days, create any missing customer and walk-in records, and append the audit rows in the same commit. Return the ID with `replayed: false`. Log unaudited facts after the commit. The downstream triggers observe the committed documents.

## Regression checks

The booking pipeline specs pin replay precedence, batched reads, refusals, walk-in identities, retries, audit rows and offer handling. The transaction adapter and emulator tests exercise the commit boundary. Keep `customerPath` with the customer transaction helpers, phone normalization with `PhoneSystem`, month enumeration with `LocalDate` and the upload staging path with `MediaSystem`.
