---
name: firestore-schema-change
description: Change Creativo Firestore document shapes, collections, queries/indexes, rules, retention, or privacy coverage. Use when persisted data or access semantics change; not for presentation-only models or unchanged read-port consumers.
---

# Change a Firestore contract

Read the Firestore rule listed in [AGENTS.md](../../../AGENTS.md) and applicable
decisions in [CURRENT-STATE](../../../docs/architecture/CURRENT-STATE.md). Inspect
the entity, stored-document guard, writer, readers, rules, and indexes together.
The repository is greenfield: update one coherent shape instead of adding dual
readers or migration scaffolding without a real need.

## Change checklist

| Boundary                | Required investigation and change                                                                                                                                                                                                                |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Stored shape            | The document remains the flat entity minus `id`. Keep 1-to-1 fields at the root; reserve nested objects/arrays for true 1-to-N data or third-party audit blobs. Preserve branded coordinates, amounts, and ids; the location owns the time zone. |
| Registration and guards | Update `libs/domains/src/contracts/entities/collections.ts` for new collections and the relevant `StoredDocumentSystem` guard. Maintain entity type-spec coverage and variant narrowing.                                                         |
| Reads and writes        | Find every adapter/query using changed fields. Update browser/server implementations and matching port fakes. Writes address root fields directly.                                                                                               |
| Access                  | Update `firestore.rules` plus adversarial emulator coverage for changed permissions. Preserve callable-only sensitive writes and ownership/privacy boundaries.                                                                                   |
| Indexes                 | Declare composite indexes with the query change in `firestore.indexes.json`; emulator success does not prove a production index exists. Disable single-field indexes on unqueried blob arrays.                                                   |
| Retention               | Declare TTL for ephemeral records/projections where applicable and verify the retention contract. Avoid adding open-ended generated occurrence grids.                                                                                            |
| Fixtures                | Update relevant seed/test fixtures under `tools/seed/` and `libs/domains/src/*/testing/`. Do not run a seed against external data merely to validate fixture shape.                                                                              |

For personal data, trace export, erasure, and sentinel leak coverage through
`client-export.system.ts`, `client-erasure.system.ts`, `privacy.port.ts`,
`firestore-privacy.adapter.ts`, `privacy.fakes.ts`, and `privacy.fixtures.ts`.
Update only the surfaces affected, but account for every new personal-data
collection and field.

## Evidence before completion

Use [nx-run-tasks](../nx-run-tasks/SKILL.md) for domain/adapter tests, affected
typecheck/lint, and `verify-tools:test` structural contracts. Run the existing
emulator suite for rules or query semantics; include the existing P0 gate when
its security/privacy guarantees are affected. Read
[the Firestore runbook](../../../docs/architecture/firestore-runbook.md) before
running `verify-tools:runbook-gates`: run it alone because it writes transient
canaries, and follow its dirty-tree procedure without cleaning others' work.

Discover current Nx targets and their prerequisites rather than bypassing
build/emulator wrappers. Report the new shape/query, access and privacy impact,
indexes/retention included, and evidence obtained. Do not deploy, apply an
operations script, change credentials, or access live projects.
