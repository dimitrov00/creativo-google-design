---
name: add-ecs-vertical-slice
description: Step-by-step recipe for adding or modifying a domain vertical slice in Creativo across libs/ecs-core (7 tiers + testing), libs/infrastructure, apps/functions, Firestore rules/indexes, and libs/features. Use whenever introducing a new entity, callable, projection, or domain workflow.
---

# Adding an ECS Vertical Slice in Creativo

Use this checklist whenever a feature spans domain data, pure math, ports, pipelines, adapters, Cloud Functions, Firestore, and Angular UI. Follow `AGENTS.md` (Laws 1–10) and read the matching `.claude/rules/*.md` template before editing each file kind.

## 1. Domain Core (`libs/ecs-core/src/`) — Bottom-Up (Law 8)

Work strictly left-to-right across the 7 tiers (no upward imports, no `../`, re-export from each tier's `index.ts`):

1. **Primitives (`@core/primitives`)** — read `.claude/rules/ecs-primitives.md`:
   - Branded IDs in `ids.primitive.ts` (or domain `*.primitive.ts`) with `Result` smart constructor `parse(raw)`. Never cast brands outside their own file.
   - Base tag dictionaries (`SCREAMING_SNAKE` `as const` objects) in `<domain>-<field>.data.ts`.
2. **Errors (`@core/errors`)** — read `.claude/rules/ecs-primitives.md`:
   - `<domain>.error.ts`: `*ErrorCode` / `*RefusalCode` dictionary + flat struct union + factory companion. Context fields are scalars/brands only (never component types).
3. **Components (`@core/components`)** — read `.claude/rules/ecs-components.md`:
   - Flat slices (`*.data.ts`) with domain-prefixed discriminators (`bookingStatus`, never `type`/`kind`/`status`). Export root type + `as const` companion + type-only `namespace` under ONE name.
4. **Entities (`@core/entities`)** — read `.claude/rules/ecs-components.md`:
   - Flat `&` intersection (`*.entity.ts`), register collection name in `collections.ts` if stored in Firestore, and add a compile-time `*.type-spec.ts` proving `IsNever` is false and every variant narrows cleanly.
5. **Ports (`@core/ports`)** — read `.claude/rules/ecs-ports.md`:
   - Focused bundle records of plain function types (`*.port.ts`), composed bottom-up with `&` (Law 9 — never `Pick`/`Omit` on `*Ports`). Register callable names in `callables.ts` if adding a callable.
6. **Systems (`@core/systems`)** — read `.claude/rules/ecs-systems.md`:
   - Pure deterministic math (`*.system.ts`), zero I/O/clock/randomness/mutation, zero inbound mapping. Add a colocated `*.system.spec.ts` proving purity + boundary cases.
7. **Pipelines (`@core/pipelines`)** — read `.claude/rules/ecs-pipelines.md`:
   - Impure-pure-impure sandwich factories (`(ports: BundleA & BundleB) => async (cmd) => ...`). Add a colocated `*.pipeline.spec.ts`.
8. **Test Doubles (`@core/testing`)**:
   - Add in-memory port fakes in `libs/ecs-core/src/testing/<name>.fakes.ts` matching `src/ports/<name>.port.ts` 1:1 (re-exported from `testing/index.ts`, enforced by `port-fakes-parity.spec.mjs`; importable from specs/test-support only).

## 2. Backend (`apps/functions/src/`)

- **Adapter (`adapters/*.adapter.ts`)**: implement server port bundle(s) over `firebase-admin` (use `adminFirestore()` / `adminAuth()` / `adminBucket()` from `lib/firebase-admin.ts`; never eagerly import `firebase-admin/*` at module load). Wire into `adapters/firestore-ports.ts` if Firestore-backed.
- **Wire (`wire/*.wire.ts` + `*.spec.ts`)**: decode raw request into branded command via Law 7 smart constructors and map refusals cleanly.
- **Runtime & Root (`runtime.ts` + `main.ts` + `main.spec.ts`)**: wire lazy `once()` port bundle in `runtime.ts`; export `onCall` / `onDocumentWritten` / `onSchedule` in `main.ts` after `setGlobalOptions(...)`; pin endpoint options and pipeline wiring in `main.spec.ts`.

## 3. Firestore Rules & Indexes (Law 5)

Read `.claude/rules/firestore-layout.md`:

- Declare every composite query index and any unqueried-array `fieldOverrides` (`indexes: []`) in `firestore.indexes.json`.
- Update `firestore.rules` (appointments and sensitive writes remain callable-only) and add rules emulator specs.
- Declare TTL (`ttl: true`) on projections/ephemeral records.

## 4. Web Infrastructure & Feature UI

- **Ports & Adapters (`libs/infrastructure/*`)**: add browser adapter (`*.adapter.ts`), register `InjectionToken` in `libs/infrastructure/firebase-app/src/lib/ports.tokens.ts`, and wire via `provideLazyPort(...)` in `apps/web/src/app/app.config.ts` so Firestore/Storage stay off the initial bundle.
- **Feature (`libs/features/<surface>/<name>/`)**: read `.claude/rules/angular-ui.md` and `.claude/rules/presenters.md`.
  - Pure presenters (`*.presenter.ts`) + display structs (`*.vm.ts`) + words (`*.words.ts`) — Law 10: presenters word what systems decided.
  - Signal-first `*.store.ts` + `ChangeDetectionStrategy.OnPush` components; import DS controls directly from `@creativo/ui/{controls,icons,layout,patterns}` after looking them up in `docs/ui-elements.md`.

## 5. Verification

Run through Nx (never raw tools):

```bash
pnpm nx sync:check
pnpm nx run verify-tools:layering --skip-nx-cache
pnpm nx run-many -t typecheck
pnpm nx run-many -t lint
pnpm nx run-many -t test --parallel=3
pnpm nx build web
pnpm nx build functions && node tools/verify/p0/check-functions-deps.mjs
```
