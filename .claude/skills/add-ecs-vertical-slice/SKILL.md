---
name: add-ecs-vertical-slice
description: Add or change a Creativo domain workflow spanning ECS data, systems, ports, pipelines, and adapters. Use for entities, callables, or projections crossing those boundaries; not a local UI change or an isolated pure-system fix.
---

# Add an ECS vertical slice

Read the relevant file-kind rules from [AGENTS.md](../../../AGENTS.md) and the
active decisions in [CURRENT-STATE](../../../docs/architecture/CURRENT-STATE.md).
Start from the domain invariant and a nearby complete slice. Identify which
boundaries change; do not generate every layer for a local capability.

## Work from contracts outward

1. Define foreign-input validation, branded coordinates/ids, and flat failure
   values in existing primitive/error modules where possible.
2. Extend flat data slices and compose entities by intersection. Stored collection
   names live in `libs/domains/src/contracts/entities/collections.ts`. Update the entity
   type-spec to prove valid intersections and variant narrowing.
3. Implement the decision in pure systems using entities/slices directly. Prove
   determinism, unchanged inputs, and the relevant math boundaries. Inject time
   as data; keep shop-local placement separate from elapsed-time stamps.
4. Add only the focused function-type port bundles required by the workflow.
   Compose bundles with `&`; never carve dependencies out of a large catalog
   with `Pick`/`Omit`. Callable names live in `src/ports/callables.ts`.
5. Coordinate read → compute → atomic write in a pipeline. Transaction retries
   must re-run the pure decision against the transaction's reads. Test refusal
   paths and write plans, not only the happy path.
6. Extend the corresponding `src/testing/*.fakes.ts` and fixtures to preserve
   port/fake parity and actual query semantics. Test helpers are not production
   dependencies.

Respect the seven tier barrels and dependency direction in the constitution.
Avoid importing a tier through its own barrel or introducing a root barrel.

## Wire only the required composition roots

- **Server:** adapters under `apps/functions/src/adapters/` implement ports over
  SDKs, using the existing lazy Firebase helpers. Add Firestore bundles to
  `adapters/firestore-ports.ts` when appropriate. Decode requests in `wire/`,
  compose lazy bundles in `runtime.ts`, export endpoints in `main.ts`, and update
  endpoint/wiring assertions in `main.spec.ts` when that contract changes.
- **Browser:** adapters live under `libs/infrastructure/`; focused tokens in
  `libs/infrastructure/firebase-app/src/lib/ports.tokens.ts` are wired with
  `provideLazyPort(...)` under `apps/web/src/app/providers/`.
- **Persistence:** invoke
  [firestore-schema-change](../firestore-schema-change/SKILL.md) for changed
  stored shapes, queries, security, retention, or privacy coverage.
- **UI:** invoke [add-feature-screen](../add-feature-screen/SKILL.md) only when
  adding/restructuring a screen. Existing UI consumes domain decisions and pure
  presenters; it does not duplicate the system's math.

## Validate the changed boundaries

Use [nx-run-tasks](../nx-run-tasks/SKILL.md) to run affected typecheck, lint, and
tests. Always run `pnpm nx run verify-tools:layering` for cross-tier changes.
Include browser template checks/build when Angular wiring changes and the
functions build/dependency gate when server composition changes. Persistence
changes use the schema skill's conditional emulator and runbook gates.

Summarize the invariant, changed contracts/composition roots, proof of refusal
and atomicity behavior, and checks performed. Do not deploy or operate on live
data as part of this workflow.
