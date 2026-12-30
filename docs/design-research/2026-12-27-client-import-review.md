# F05 · When an import can update a client

An administrator can import one new walk-in or add a missing email to a
single identified walk-in. The latter is a deterministic merge of an incoming
row into one existing record. The administrator compares exact matches in
the staff directory, checks the name, contact, completed visits, last visit
and photo consent, confirms the address with the person and selects the
change. Every row starts unselected.

## What makes the update safe

- [OR-26](../architecture/decisions/2026-10-26-owner-rulings.md#L683)
  keys a walk-in by the normalized phone, falling back to email. The
  [server decision](../../libs/domains/src/customers/systems/client-import.system.ts)
  requires the same keyed record, phone and label, a missing email and no
  account link. Neither channel may belong to another record or sign-in.
  Conflicts within the input and protected records cannot be approved.
- The [comparison](../../libs/domains/src/customers/pipelines/review-client-import.pipeline.ts)
  reads the directory on demand. A partial lookup or failed history read
  cannot authorize a change. A successful comparison shows each record's
  own history and consent. The
  [commit](../../libs/domains/src/customers/pipelines/import-clients.pipeline.ts)
  rechecks the administrator and all candidate keys inside one transaction.
  It updates the email, search fields and operation marker only. Repeating
  the import then reports an existing record.
- [Client profile edits take precedence](../architecture/decisions/2026-12-25-client-list-and-card.md).
  The import never changes sign-in details, consistent with
  [D12(b)](../../libs/domains/src/identity/ports/identity.port.ts).

## Why two existing histories stay separate

A shared family number can resolve to two different people. Even two
unlinked records with the same name can have different keyed ids when
one was booked by email and the other by phone. Matching a name and a
contact cannot establish which appointments, notes or photos belong to
which person. A record's photo authorization also cannot be transferred to
another person by inference.

OR-26 explicitly defers adopting a walk-in at registration to a separate
merge policy. Before combining two existing records, an owner decision is
needed on identity evidence, which id survives, how the other deterministic
key resolves on the next booking, and how to adjudicate conflicting consent
and erasure requests. An implementation would also need a reversible,
audited way to reconcile historical seat references, photos, visits, loyalty
and derived statistics. The import leaves these relationships intact.

## Local checks

- [Domain decisions](../../libs/domains/src/customers/systems/client-import.system.spec.ts),
  [read boundary](../../libs/domains/src/customers/pipelines/review-client-import.pipeline.spec.ts)
  and [transaction](../../libs/domains/src/customers/pipelines/import-clients.pipeline.spec.ts)
  cover ambiguous, erased, stale, linked and replayed records.
- The [sheet tests](../../libs/features/customer-directory/src/lib/staff-clients/client-import-sheet.spec.ts)
  exercise separate answers for family members, retry after a read failure,
  selection and reset. The [staff journey](../../apps/web/e2e/staff-clients.spec.ts)
  compares conflicting names, adds a confirmed email and verifies a repeat
  leaves the same id.
