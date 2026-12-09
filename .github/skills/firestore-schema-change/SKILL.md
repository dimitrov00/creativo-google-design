---
name: firestore-schema-change
description: Checklist for adding or modifying Firestore collections, document shapes, security rules, composite indexes, TTL policies, or GDPR privacy footprints in Creativo (Law 5, Law 6, and runbook gates).
---

# Changing Firestore Schema, Rules, or Indexes in Creativo

Read `.claude/rules/firestore-layout.md` before editing any schema, rule, index, adapter, or seed fixture. Remember the repo's **greenfield stance**: never write dual shapes or fallback readers; update schema + rules + seed + tests together.

## 1. Archetype & Type-Spec Invariants (Laws 5, 6, 7)

1. **Flat root fields only (`libs/ecs-core/src/entities/*.entity.ts`):** Zero-mapper layout (`doc` body === entity minus `id`). Never nest 1-to-1 fields or dynamic map keys (`Record<BarberId, ...>`); reserve arrays/sub-objects for true 1-to-N lists.
2. **Time & money primitives:** Store `UtcEpochMs` (`*UtcMs`), `LocalDate`, `MinuteOfDay` (`*Minutes`), `DurationMinutes`, `PriceCents` + `Currency`, and `SCREAMING_SNAKE` tags. Keep `timeZone` on `ShopLocation` only.
3. **Collection & read guard:** Register collections/subcollections in `libs/ecs-core/src/entities/collections.ts`, keep `StoredDocumentSystem` read guards aligned, and ensure every `*.entity.ts` is covered by a `libs/ecs-core/src/entities/*.type-spec.ts` (`IsNever` + `NoNested` + discriminator narrowing, enforced by `entity-type-spec.spec.mjs`).

## 2. Rules, Indexes & TTL (`firestore.rules` & `firestore.indexes.json`)

- **Access rules:** Appointments, roles, permissions, and sensitive writes stay callable-only in `firestore.rules` (no direct client writes). Query top-level fields only.
- **Composite indexes:** Every multi-field or sorted query added in `libs/infrastructure/firestore/**` or `apps/functions/src/adapters/**` must declare its composite index in `firestore.indexes.json` in the same change (the emulator does not enforce missing indexes).
- **Blob array exclusions:** Unqueried 1-to-N blob/history arrays get a `fieldOverrides` entry disabling single-field indexes in `firestore.indexes.json`.
- **Retention:** Ephemeral collections (`otps`, `notifications`, busy/capacity rollups, lead-time samples, impersonation sessions) declare TTL policy configuration.

## 3. Adapters, Privacy & Seed Parity

- Update browser adapters (`libs/infrastructure/firestore/`) and server adapters (`apps/functions/src/adapters/` + `runtime.ts` if new ports are needed). Never duplicate Firestore adapters as fake data — mirror any query semantics into `libs/ecs-core/src/testing/<port>.fakes.ts`.
- **GDPR Export & Erasure (WS-C / WS-D):** If a collection stores user/customer PII, update `client-export.system.ts`, `client-erasure.system.ts`, `privacy.port.ts`, `firestore-privacy.adapter.ts`, `privacy.fakes.ts`, and `privacy.fixtures.ts` (sentinel leak proofs).
- Update `tools/seed/` fixtures so `pnpm run seed:dev` produces valid current-schema documents.

## 4. Verification Gates

```bash
pnpm nx test ecs-core --skip-nx-cache
pnpm nx test verify-tools --skip-nx-cache
pnpm nx run verify-tools:runbook-gates   # run alone on clean tree
pnpm run test:emulator                   # Firestore rules & emulator integration
pnpm run verify:p0
```
