# Creativo — repository constitution

This file is law for every coding agent session and sub-agent. `CLAUDE.md` and
`AGENTS.md` are byte-for-byte mirrors (pinned by
`tools/verify/ci/agents-parity.spec.mjs`) — edit both together.

Path-scoped templates and checklists live in `.claude/rules/*.md`. Claude Code
loads them automatically; other agent harnesses should read the matching file
before editing:

| When editing                                     | Read first                          |
| ------------------------------------------------ | ----------------------------------- |
| `*.primitive.ts`, `*.error.ts`                   | `.claude/rules/ecs-primitives.md`   |
| `*.data.ts`, `*.entity.ts`                       | `.claude/rules/ecs-components.md`   |
| `*.system.ts`                                    | `.claude/rules/ecs-systems.md`      |
| `*.port.ts`                                      | `.claude/rules/ecs-ports.md`        |
| `*.pipeline.ts`, `*.adapter.ts`                  | `.claude/rules/ecs-pipelines.md`    |
| Cross-tier imports in `libs/domains/**`          | `.claude/rules/ecs-layering.md`     |
| Firestore schema, `firestore.rules`, indexes     | `.claude/rules/firestore-layout.md` |
| `*.presenter.ts`, `*.vm.ts`, `*.words.ts`        | `.claude/rules/presenters.md`       |
| Angular components, stores, templates, `libs/ui` | `.claude/rules/angular-ui.md`       |

## 0. Stance

- **Greenfield.** No production users, no backward compatibility, no schema
  deprecation duty. Overhaul schemas, delete dead code, move directories and
  rewrite files from scratch when the result is cleaner. Preserve the _intent_
  of existing tests.
- **Architecture: pure ECS / Data-Oriented Design (DOD).** Plain data structs,
  pure mathematical systems, impure-pure-impure sandwich pipelines, zero-mapper
  Firestore. The goal is mechanical sympathy with V8 (monomorphic plain
  objects, flat arrays, no hidden-class churn, no prototype chains) and with
  Firestore's pricing and indexing mechanics.
- **No 3-tier OOP.** Never introduce rich domain classes (`private constructor`
  - `static create()`), class-based `Result`/`DomainError`,
    `reconstitute()`/`toDocument()` mappers, or `@Injectable` application
    use-case classes. A web `InjectionToken` typed against an `@creativo/domains/<owner>/ports`
    bundle (Law 9.1, `libs/infrastructure/ports/src/tokens/*.tokens.ts`) is the lawful Angular wiring.

## 1. The ten laws

### Law 1 — Components are plain data (`*.data.ts`)

- Never `class` for a component or value object. No prototypes, no `new`, no
  `Object.freeze` in production code, no getters, no methods on data.
- Each component file exports exactly three things under ONE name:
  1. the root type — a **flat slice**: a discriminated union of flat variants
     when there are variants (Law 6);
  2. a runtime companion object `export const Name = { … } as const` holding
     pure factories, guards and helper math;
  3. a single type-only `export namespace Name { export type Variant = … }`
     where every variant is declared **once**. Never declare a variant at top
     level and re-alias it inside the namespace.
- Discriminator values are SCREAMING_SNAKE literals declared once in an
  `as const` dictionary named after the field (`BookingStatus.Confirmed` →
  `'CONFIRMED'` for `bookingStatus`), never bare literals at use sites. Compare
  with `===` on the discriminator field.
- A data name never ends in `Component` (reserved for Angular).
- Failures are values (Law 7): `Result<T, E>` is a plain
  `{ ok: true; value } | { ok: false; error }` union (`Result.ok` is a wrapper
  flag, never intersected into an archetype — the one sanctioned non-prefixed
  discriminator). Errors are flat `{ errorCode: 'BOOKING_SLOT_UNAVAILABLE'; … }`
  structs translated as `errors.<errorCode>`, declared in a `*.error.ts` file
  of `@creativo/domains/<owner>/errors` — never in a component, system or pipeline file. No `Error`
  subclasses; `throw` only for programmer defects.

### Law 2 — Entities are flat intersections with branded ids (`*.entity.ts`)

- Ids are branded primitives (Law 7):
  `export type AppointmentId = Brand<string, 'AppointmentId'>;` via
  `primitives/brand.ts`. Its companion's smart constructor
  `AppointmentId.parse(raw): Result<AppointmentId, PrimitiveError>` is the only
  way a raw string becomes an id.
- An entity is the **intersection** of its flat slices (Law 6):
  `export type Appointment = AppointmentMeta & TimeCoordinate & BookingLifecycle & PaymentRecord;`
  where `AppointmentMeta` holds the id and plain identity fields. Every 1-to-1
  field sits at the root.
- No logic, no `assemble()` shallow-copy/freeze boilerplate — rely on
  structural typing. A cross-component validator exists only when an invariant
  genuinely spans two or more slices.

### Law 3 — Business logic is pure math (`*.system.ts`)

- Deterministic `state_in → state_out`. No I/O, no queries, no network, no
  `Date.now()`/`new Date()`/`Math.random()`, no mutation of inputs, no imports
  of ports, adapters, Firebase or Angular.
- **Zero inbound mapping.** A system accepts the slice it needs
  (`readonly TimeCoordinate[]`) or the whole entity by structural typing. Never
  `.map()` to strip or rename properties before calling a system.
- Narrow with TypeScript's control flow on the domain discriminator
  (`if (apt.bookingStatus === BookingStatus.Cancelled) apt.cancellationReason`).
- Prefer linear `for` scans over flat struct arrays for collision and range
  work; sort once, scan once. No per-element allocations in hot loops.
- Lazy evaluation: compute availability windows, free times and other derived
  views on demand from the stored pattern and its departures; never
  pre-generate or persist slot grids. Store a derived value only as a Law 5
  projection.
- Every system has a spec proving purity (same input → same output, inputs
  unchanged) and covering the boundary cases of its math.

### Law 4 — Orchestration is the Impure-Pure-Impure sandwich (`*.pipeline.ts`)

1. **Impure read** — fetch raw documents through a read port.
2. **Pure compute** — hand plain entities or slices to systems; get a decision
   and a write plan back.
3. **Impure write** — commit the plan atomically through a write port; enqueue
   background tasks through a task port.

- When atomicity needs a Firestore transaction, the transaction _is_ the
  sandwich: the port takes the pure decision function as a parameter and runs
  reads → decide → writes inside one `runTransaction`.
- Ports are plain function types (`*.port.ts`), grouped in focused bundles
  composed bottom-up with `&` (Law 9). Dependencies arrive as closure
  parameters:
  `export const bookAppointment = (ports: BookAppointmentPorts) => async (cmd) => …`,
  where `BookAppointmentPorts` is an intersection of named bundles. No IoC
  container, no abstract classes, no `InjectionToken` outside Angular UI wiring.
- Adapters (`*.adapter.ts`) implement ports over an SDK and contain no business
  logic. Telemetry adapters sit only in the backend composition root
  (`apps/functions/src/main.ts`).

### Law 5 — Firestore mirrors the archetypes (zero-mapper layout)

- A document body **is** the flat entity minus `id`: `/appointments/{id}` →
  `{ locationId, ownerUserId, ownerCustomerId, subjectCustomerIds, barberIds, busyKeys, localDate, startMinutes, endMinutes, utcEpochMs, bookingStatus: 'CONFIRMED', confirmedAtUtcMs, contactName, bookedAtUtcMs, seats: [ { …, priceCents, currency } ], … }`
  (money lives on the seats) — every value a branded primitive (Law 7), and no
  time-zone field (the zone belongs to the location). Firestore documents, wire
  JSON and TypeScript structs share the identical flat layout. No
  `fromFirestore`/`toFirestore`/`reconstitute` layer. A read port returns the
  entity or `null`; a write port takes the same type.
- Writes target **root fields directly**, never dot paths
  (`update(ref, { bookingStatus: 'CANCELLED', cancellationReason: 'ILLNESS', cancelledAtUtcMs })`).
  Security rules and composite indexes query top-level keys (`bookingStatus`,
  `startMinutes`, `utcEpochMs`).
- Store what systems compute on as branded primitives (Law 7): `UtcEpochMs`
  instants (`*UtcMs`), `LocalDate` shop days, `MinuteOfDay` times of day
  (`*Minutes`), `DurationMinutes`, `PriceCents` with a `currency`,
  SCREAMING_SNAKE tags. Formatting happens in the UI.
- **Truth is a pattern plus its departures**
  (`docs/architecture/decisions/2026-11-07-truth-is-a-pattern.md`). Store a
  repeating pattern once plus one document per day that departs from it; never
  write an open-ended repeat ahead day by day. A bounded series writes at most
  366 days, once. Store a derived value only when a privacy boundary, read
  fan-out or transaction conflict set requires it, as a trigger-rebuilt,
  TTL-expired projection.
- **No unbounded dynamic map keys** inside a document (`Record<BarberId, …>`,
  `Record<DayKey, …>`). Sub-objects and arrays exist only for true 1-to-N
  relationships (`seats`, `serviceIds`) or a third-party audit blob.
- Unqueried blob arrays get a `fieldOverrides` entry in
  `firestore.indexes.json` disabling single-field indexes.
- Unbounded entities (appointments, clients, photos, journal) live in their own
  top-level collections — never embedded in a shop or barber document.
- Appointments stay callable-only in `firestore.rules` (no direct client
  writes), and every composite query declares its index before deploy.

### Law 6 — Flat archetypes and domain-prefixed discriminators

1. **Flat struct policy.** Every 1-to-1 component and attribute lives at the
   root of the entity and its document. Never nest a 1-to-1 component under a
   wrapper (`appointment.timing.startMinutes`, `appointment.pricing.amountCents`
   are forbidden). Sub-objects and arrays are allowed only for true 1-to-N
   relationships or third-party audit blobs.
2. **Domain-prefixed discriminators.** Never `type`, `kind` or `status` as a
   discriminator. Name every state-machine field after its domain:
   `bookingStatus`, `paymentMethod`, `attendanceState`. Variant-only fields
   carry their own domain prefix (`cancelledAtUtcMs`, `cancellationReason`) so
   intersecting slices never collide into `never`.
3. **Composition.** Define each component as a union of flat variant slices and
   compose entities by intersection (`&`). Each slice owns disjoint field
   names; a type-spec per entity proves the intersection is not `never` and
   every variant narrows.
4. **Execution.** Systems take slices or entities as they are (Law 3) and
   narrow on the discriminator; Firestore writes and queries touch root keys
   only (Law 5).

### Law 7 — Data-oriented primitives, time governance and error structs

1. **No date classes, anywhere.** `ZonedDateTime`, Luxon `DateTime`, Moment,
   date-fns/dayjs wrappers and custom date classes are banned; `domains` never
   constructs a `Date`.
2. **The physical chair invariant.** A haircut happens on the shop's wall
   clock. The IANA time zone lives on the **shop location only** —
   `ShopLocation = { id: LocationId; name; timeZone: TimeZone }` — never on an
   appointment, exception, busy day, waitlist request or other temporal entity.
3. **Asymmetric time duality (integers only).** Every temporal entity carries:
   - the **shop wall clock**: `localDate: LocalDate` (`YYYY-MM-DD`) plus
     `MinuteOfDay` integers in `[0, 1440)` (`startMinutes`, `endMinutes`). ALL
     collision math, schedule packing, availability sweeps and calendar grids
     run on local coordinates only (immune to DST shifts); and
   - the **absolute point**: `utcEpochMs: UtcEpochMs`, computed **once at the
     ingestion boundary** from the shop's `timeZone` with native `Intl` via
     `ZonedTimeSystem`, used for Firestore range indexes, reminder crons
     (`where('utcEpochMs', '>=', now)`), `.ics` generation, lifecycle stamps
     and **elapsed-time rules on those stamps** (`flatten-spec.md` §2.3 T2:
     TTLs/expiries, cancellation window, lateness/lead-time stats, staleness
     budgets, cooldowns, stamp ordering — compared/added only via
     `UtcEpochMs.compare` / `UtcEpochMs.plus*`) — **never for placement math**.
   - **DST at ingestion:** spring-forward gap returns `DST_GAP_INVALID_TIME`;
     ambiguous fall-back repeat resolves deterministically to the **earlier
     offset**.
   - **"Now":** systems stay time-zone-blind and receive shop-local
     `ShopNow = { localDate: LocalDate; currentMinute: MinuteOfDay; utcEpochMs: UtcEpochMs }`
     derived once at the boundary (`localDate` + `currentMinute` for placement,
     `utcEpochMs` for lifecycle stamps and elapsed-time rules).
4. **Universal branded primitives.** Never a raw `number` or `string` for a
   coordinate, amount of money or id. One helper,
   `libs/domains/src/foundation/primitives/brand.ts`:
   `declare const BrandSymbol: unique symbol; export type Brand<T, B extends string> = T & { readonly [BrandSymbol]: B };`.
   Core set: `LocalDate`, `MinuteOfDay`, `DurationMinutes` (positive integer),
   `UtcEpochMs`, `PriceCents` (minor units), `TimeZone` (IANA), and every id
   (`TenantId`, `LocationId`, `BarberId`, `CustomerId`, `UserId`, `ServiceId`,
   `AppointmentId`, …). **`CustomerId` (client record) and `UserId` (auth
   account) are strictly distinct** — never assignable to each other; links are
   explicit fields. Each primitive's companion owns a **smart constructor
   returning `Result`** — the only way foreign input becomes a brand — and the
   cast lives only in the primitive's own file.
5. **Flat Result, no error classes.** Expected failures return `Result<T, E>`.
   Errors are flat, zero-prototype, serialisable structs discriminated by
   **`errorCode`** (SCREAMING_SNAKE, domain-prefixed, from an `as const`
   dictionary: `BookingErrorCode.SlotUnavailable` → `'BOOKING_SLOT_UNAVAILABLE'`)
   with flat context fields; the UI translates them as `errors.<errorCode>`.
   Every error dictionary and struct union lives in
   `libs/domains/src/*/errors/<domain>.error.ts` (`@creativo/domains/<owner>/errors`), whose context
   fields are scalars and branded primitives (never component types);
   `primitives/primitive.error.ts` (`PrimitiveError`) is the one `*.error.ts`
   below it. No `Error` subclasses; `throw` is reserved for unrecoverable
   programmer defects.

### Law 8 — Layered subpath exports and strict dependency tiering

1. **Owner and tier entries only.** `libs/domains` is a single Nx project.
   Use `@creativo/domains/<owner>/<tier>`. There is no root barrel.
   The [domain policy](docs/architecture/domain-boundaries.md) lists the owners
   and the six focused entries. Each entry maps explicitly in `tsconfig.base.json`
   to one implementation, a local `index.ts` or a focused `*.api.ts`.
   Use testing entries only in tests and test support.

2. **One-way dependency hierarchy** — an import may only point to a tier on its
   left:

   ```
   primitives ← errors ← components ← entities ← systems ← pipelines
                                            ↑                  │
                                            └──── ports ←──────┘
   ```

   - **primitives** — brands, `Result`, `PrimitiveError` and base tag
     dictionaries; imports no other tier.
   - **errors** — error dictionaries and structs (`*.error.ts`); imports only
     primitives.
   - **components** — atomic flat slices and companions; imports only errors
     and primitives.
   - **entities** — flat archetypes composed by intersection; imports
     components, errors and primitives.
   - **ports** — pure I/O contracts (plain function types); imports entities,
     components, errors, primitives.
   - **systems** — pure stateless math; imports components, errors, primitives,
     entities — never ports or pipelines (Law 3).
   - **pipelines** — pure coordination (server and browser alike, SDK-free);
     imports systems, ports, entities, components, errors, primitives. Pipelines can
     coordinate other pipelines through acyclic imports.

3. **Imports.** Within an owner and tier, use `./sibling` and never the
   entry itself. Across owners or tiers, import the declared public entry.
   Cross-owner references within one tier must preserve an acyclic runtime
   graph, including re-exports. Mark erased dependencies with `import type`
   or `export type`. No `../` inside domains. No code import climbs three
   or more levels repo-wide. Node configs may use `#eslint-config`.
   Specs are graph leaves. Test support may import any production tier.
4. **Enforced, not trusted.** Per-tier lint in
   `libs/domains/eslint.config.mjs` (`no-restricted-imports` +
   `creativo/no-restricted-import-expressions`), the layering verifier
   (`pnpm nx run verify-tools:layering`), and Nx `allowCircularSelfDependency`.

### Law 9 — Bottom-up port composition (no god-catalogs, no `Pick`/`Omit` slicing)

1. **Focused bundles first.** Every port bundle in `libs/domains/src/*/ports/`
   is a concrete record of named function types declared directly, mapping 1:1
   to one web `InjectionToken` or one functions adapter factory (multi-bundle
   adapters return their `&` intersection).
2. **Aggregates by intersection only.** A context's suite (`SchedulingPorts`,
   `GovernancePorts`, `TxPorts`, …) is the `&` of its bundles.
3. **No floating string keys.** `Pick<SomePorts, '…'>` and
   `Omit<SomePorts, '…'>` are banned everywhere. Pipelines declare dependencies
   as `&` of named bundles; if a needed subset lacks a bundle, split it in its
   `*.port.ts` file. Inside the ports tier, no `Pick`/`Omit` appears at all,
   and no port function type is declared inside a pipeline or adapter.
4. **Enforced** by `creativo/no-sliced-ports` repo-wide (strict `anyType` mode
   in `*.port.ts` and `libs/domains/src/*/ports/**`).

### Law 10 — Presenters word what systems decided (`*.presenter.ts`, `*.vm.ts`)

1. **A presenter** (`*.presenter.ts`, in `libs/features/**`) is a module of
   pure functions: domain values + words table + locale → a display struct
   (`passVm(input): PassVm`). Formatting goes through shared helpers
   (`formatCents`, cached `Intl` formatters in `@creativo/infrastructure/i18n`
   and `@creativo/ui/foundations/formatting`).
2. **It decides nothing.** Every domain decision (state, eligibility, totals,
   ordering, grouping, thresholds) lives in a domain system (Law 3) and
   reaches the presenter as an input value or tag; the presenter only words it.
3. **A display model** (`*.vm.ts`) holds readonly display-struct types and
   tag-to-word tables — no function values, no class.
4. **Pure, and enforced.** Presenters, display models and wording helpers
   (`*.words.ts`, `*.format.ts`) hold no class, no Angular (`inject`, signals,
   `@angular/*`), no I/O or streams (`@creativo/domains/<owner>/ports`, `@creativo/domains/<owner>/pipelines`,
   `@creativo/infrastructure/*` except `i18n`, Firebase, `rxjs`), no `async`,
   no clock and no randomness. Enforced by `creativo/presenter-purity`; Law
   10.2 is a review rule.

## 2. File kinds at a glance

| Kind          | Suffix                                                                                     | Contains                                                                       | Never contains                                          |
| ------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------ | ------------------------------------------------------- |
| Primitive     | `*.primitive.ts`                                                                           | `Brand<T, B>` alias + JSDoc + companion with a `Result` smart constructor      | `class`, unchecked casts outside its own file           |
| Error         | `*.error.ts`                                                                               | `*ErrorCode`/`*RefusalCode` dictionary + flat struct union + factory companion | `class`, component types, `throw`                       |
| Component     | `*.data.ts`                                                                                | root type + `as const` companion + type-only namespace                         | `class`, `new`, I/O, imports of systems or pipelines    |
| Entity        | `*.entity.ts`                                                                              | branded id + id companion + flat slice intersection                            | logic, `assemble()`, `Object.freeze`                    |
| System        | `*.system.ts`                                                                              | pure functions over components and entities                                    | I/O, clock, randomness, mutation, SDK imports           |
| Port          | `*.port.ts`                                                                                | plain function types + focused bundle records, aggregates by `&` (Law 9)       | implementations, `Pick`/`Omit` slices                   |
| Pipeline      | `*.pipeline.ts` in `libs/domains/src/*/pipelines/` (`@creativo/domains/<owner>/pipelines`) | a factory taking ports, returning the use-case function                        | business math (call a system), SDK imports              |
| Adapter       | `*.adapter.ts`                                                                             | port implementations over one SDK                                              | business logic                                          |
| Presenter     | `*.presenter.ts`                                                                           | pure functions: domain values + words → a display struct (Law 10)              | decisions (call a system), class, Angular, I/O, clock   |
| Display model | `*.vm.ts`                                                                                  | display-struct types + tag-to-word tables                                      | function values, class                                  |
| Angular       | `*.ts` (`@Component` / `@Directive` / `@Pipe` / `*.store.ts`)                              | framework classes (`OnPush`), signals, templates                               | domain math (call a system), wording (call a presenter) |

`class` is legal **only** in the Angular row (`creativo/no-undecorated-class`).
Tests mirror their subject: `x.system.spec.ts`, `x.pipeline.spec.ts`.

## 3. Workspace map

- **Apps:** `apps/web` (Angular 22 zoneless SPA, Firebase Hosting),
  `apps/functions` (Firebase Cloud Functions gen 2, Node 22 — backend
  composition root), `apps/showcase` (design-system workbench).
- **Domains:** `libs/domains/src/<owner>/<tier>` (`scope:shared`, `type:domain`).
  See [ownership](docs/architecture/domain-boundaries.md) and [imports](docs/architecture/imports.md).
  Server and browser pipelines live with their domain.
- **User identities always include an avatar.** Whenever a screen identifies a
  person, pair their name with `ui-avatar` or the design system's avatar slot.
  Use `ui-avatar-group` for several people. This includes rows, pickers,
  selections, summaries and review steps. Use an authorized photo when
  available and the shared initials or anonymous fallback otherwise. Keep
  the name accessible once and hide redundant portraits from assistive tech.
  Give each person one identity per screen or task. When a roster already
  identifies people, use counts in headings and group summaries. Put related
  details under the person's row. Avoid repeating names and portraits in
  each setting, including hidden text. A separate picker, review or
  confirmation should identify its subjects once within that context.
- **Design system:** `libs/ui/*` (`ui-*` elements, `--sys-*` tokens), with
  [category entries](docs/architecture/ui-categories.md) and taste rules in `docs/styling-conventions.md`. **Look up existing elements in
  `docs/ui-elements.md` before writing one** (generated from docblock tags via
  `pnpm ui:index`; CI enforces `pnpm ui:index:check`).
- **Boundaries:** enforced by `@nx/enforce-module-boundaries` in
  `eslint.config.mjs` (documented in `docs/architecture/module-boundaries.md`).
  `ui` never sees `infrastructure`; only `libs/infrastructure/firebase/**`,
  `apps/functions/**` and `**/e2e/**/*.ts` may import `firebase*`;
  `libphonenumber-js` only inside `libs/domains/src/foundation/systems/phone.system.ts`;
  time uses native `Intl` inside `zoned-time.system.ts` (no Luxon); money uses
  integer `PriceCents` + `Currency` via the plain `Money` struct (no
  dinero.js).

## 4. Operational state and decisions

- **AI harness:** `docs/ai-harness.md` owns discovery, maintenance and evaluation.
  For meaningful interface design, implementation or review, use
  `.agents/skills/creativo-design/SKILL.md`; load its references only as needed.
  Pure domain/schema work and trivial copy fixes do not need that workflow.
- **Active gate & operating rules:** `docs/architecture/CURRENT-STATE.md`.
- **Active ADRs:** `docs/architecture/decisions/` — ruled questions are not
  reopened in code.
- **Deploy runbook:** `docs/production-deploy.md`.
- **Historical migration logs** (completed ECS migration, flips, old handoff)
  live under `docs/archive/` and are reference-only.

## 5. Verification (run through Nx, never the raw tool)

Existing `package.json` orchestration wrappers documented by the relevant
runbook (for example `design:check`) are supported entry points: they arrange
builds, emulators and locks around Nx. Do not bypass those prerequisites by
calling an inner target alone. New harness tasks are Nx targets (see
`docs/ai-harness.md`).

```bash
pnpm nx run-many -t typecheck
pnpm nx run web:typecheck-templates
pnpm nx run showcase:typecheck-templates
pnpm nx run-many -t test
pnpm nx run-many -t lint
pnpm nx run verify-tools:layering   # Law 8 — never cached, not part of run-many
pnpm nx build web
pnpm nx build functions
```

`typecheck` is plain `tsc` and does not see Angular templates — run
`pnpm nx run web:typecheck-templates` / `pnpm nx run showcase:typecheck-templates`
(fast cached `ngc --noEmit`) or `pnpm nx build web` / `pnpm nx build showcase`
for template checks. The emulator does
not enforce composite indexes; declare them in `firestore.indexes.json` in the
same change that adds the query.

## 6. Working with Nx

- For exploring the workspace, invoke the `nx-workspace` skill first.
- Always run tasks through `nx` (`pnpm nx run`, `run-many`, `affected`).
- Use the Nx MCP server when available; check `node_modules/@nx/<plugin>/PLUGIN.md`
  for plugin best practices.
- NEVER guess CLI flags — check `nx_docs` or `--help` first.
- Scaffolding (new app, lib, project structure): invoke `nx-generate` FIRST.
- Use `nx_docs` for advanced config, unfamiliar flags, migrations and plugin
  configuration.

## 7. Branches, commits, releases and deploys

The design is `docs/architecture/decisions/2026-11-18-releases-and-environments.md`;
the commit grammar is `CONTRIBUTING.md`.

- **A PR title is a Conventional Commit**: `type(scope)!: subject`, type one of
  `feat`, `fix`, `perf`, `refactor`, `docs`, `test`, `build`, `ci`, `chore`,
  `revert`, lower-case scope. Merging is squash-only, so the title IS the
  commit on `main` and drives `release-please`; `pr-title` checks it against
  `commitlint.config.mjs`. Never put a `BREAKING CHANGE:` footer in a PR
  description unless a breaking bump is intended.
- **Agents never merge a release PR** (`chore: release X.Y.Z`) and **never
  approve a production deployment**. Both are the owner's.
- **Agents never deploy. Only CI deploys**: staging after CI passes on `main`,
  production from a release tag after owner approval. Never run
  `firebase deploy`, and never run any `tools/ops/*` script with `--apply`.
- **The Firebase projects `creativo-prod` and `creativo-staging` run the
  owner's old, live React app.** Never deploy to, read from, configure, reuse
  or name them in config. This product's projects are new ones, and their ids
  are configuration, never code.
