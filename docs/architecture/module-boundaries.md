# Module boundaries

Every Nx project in this workspace carries two independent tags, a `scope:*`
and a `type:*`, enforced by `@nx/enforce-module-boundaries` in the root
`eslint.config.mjs` (its `depConstraints` are the only ones: `nx.json` carries
none). Run `pnpm nx run <project>:lint` to see violations; there is no way
around the rule short of editing the config. Inside `libs/domains` the tags
stop and `CLAUDE.md` Law 8's tier hierarchy takes over (below).

Rewritten 2026-10-23 from the post-Phase-4b graph. `libs/application/*` and
`libs/domain/*` (the kernel and `libs/domain/models` included) were deleted in
Phase 4b, and the `type:application` tag went with them; `libs/domains` is
the whole domain layer. `CLAUDE.md` Laws 1–9 govern the shape of the code;
this doc covers only who may import whom.

## `scope:*` — which part of the product a project belongs to

| Tag              | Meaning                                                                                                                                            |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scope:shared`   | The ECS core, the design system and the adapters: `libs/domains`, `libs/ui/*`, `libs/shared/*`, `libs/infrastructure/*`, `shop-time` and `wording` |
| `scope:app`      | Routed and shell features — marketing, client, staff, admin, the shared shell, catalogue and visits (`libs/features/*`)                            |
| `scope:web`      | The single consolidated SPA (`apps/web`)                                                                                                           |
| `scope:showcase` | The design-system workbench and the app's screens (`apps/showcase`)                                                                                |
| `scope:backend`  | Cloud Functions (`apps/functions`) — see [`scope:backend`](#scopebackend)                                                                          |
| `scope:tooling`  | Workspace tooling projects under `tools/` (lint rules, icons, flags, seed, verify, the root scripts)                                               |

**Rules** (the root `depConstraints`, scope half):

```
scope:shared    ──▶ shared
scope:app       ──▶ app, shared
scope:web       ──▶ web, app, shared
scope:showcase  ──▶ showcase, app, shared
scope:backend   ──▶ backend, shared
```

A feature may import any other feature (`scope:app` → `scope:app`), but no
`scope:shared` project — the ECS core, the design system, the adapters — can
ever import a feature, the SPA or the functions. `scope:web` additionally
depends on `scope:app`: `apps/web` composes every surface (marketing at `/`,
client at `/auth` `/onboarding` `/book` `/account`, staff at `/staff`, admin
at `/admin`).

`scope:showcase` depends on `scope:app` for one reason: its «Screens» chapter
runs the app's own route table (`@creativo/features/routes`) in a phone,
so every routed page is drawn there by the real guards and pages
([decision](./decisions/2026-12-15-screens-in-the-showcase.md)). The showcase
is never deployed. The cost is that a change to any feature makes the
showcase affected, so its tests and scans run on more pull requests.

**No `depConstraints` row names `scope:tooling`.** A tooling project's scope
is therefore unconstrained (its `type:*` row still applies), and because every
other scope's row omits it, no product project may depend on a tooling
project. `tools/lint-rules` (the local ESLint plugin) is imported by the root
`eslint.config.mjs` by relative path, outside any project; a nested project's
`eslint.config.mjs` names the root config `#eslint-config` (the root
`package.json` `imports` entry) and never imports `tools/lint-rules` itself — a
direct import would give that project a graph edge to `lint-rules` (for
`apps/functions`, eslint's parsers in its generated `package.json`, caught by
`tools/verify/p0/functions-deps.mjs`).

## scope:backend

`apps/functions` (Firebase Cloud Functions gen 2, Node 22) is the backend
composition root: it binds the `@creativo/domains/<owner>/ports` bundles to its Firebase Admin
adapters (`apps/functions/src/adapters/*.adapter.ts`), wires the
`@creativo/domains/<owner>/pipelines` use cases in `src/main.ts`, and answers the callables
through `src/edge.ts` and `src/wire/*`. It gets a scope of its own rather than
`scope:shared` or `scope:app` because:

- **Nothing may depend on it.** It is a deployable app, not a library; its
  row's absence from every other scope's list makes an import of it a lint
  error.
- **It may depend only on `scope:shared`** — in practice `libs/domains`
  through the explicit `@creativo/domains/<owner>/*` aliases. A `scope:backend` → `scope:app` edge
  (an Angular feature slice) is a lint error, which keeps `@angular/*` out of
  the functions bundle; the build-time half of that guarantee is the
  forbidden-key check of `tools/verify/p0/functions-deps.mjs` (no
  `@angular/*`, `luxon` or `dinero.js` in `dist/apps/functions/package.json`),
  run by `node tools/verify/p0/check-functions-deps.mjs` against
  `functions-deps.baseline.json`.
- **Its import cage differs from the browser's.** It is one of the exempt
  zones for `firebase-admin` (below), and its own `eslint.config.mjs` installs
  `ecsProjectBlocks()` — the `InjectionToken` guard on every file (the backend
  composes ports as closure parameters, never through a container) and the
  eight ECS suffix blocks.

## `type:*` — architectural layer

| Tag                   | Meaning                                                                                                                                                                                                         |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `type:app`            | A deployable application (`apps/web`, `apps/showcase`, `apps/functions`)                                                                                                                                        |
| `type:feature`        | A routed presentation slice: Angular components, stores and their templates, reading `@creativo/domains/<owner>/*` data and calling `@creativo/domains/<owner>/systems` directly (`libs/features/*`)            |
| `type:ui`             | The design system: presentational components and modifiers, no business logic or data access (`libs/ui/*`)                                                                                                      |
| `type:infrastructure` | Adapters implementing `@creativo/domains/<owner>/ports` bundles over one SDK each, the web's `InjectionToken` wiring and the SDK providers (`libs/infrastructure/*`)                                            |
| `type:domain`         | `libs/domains` **only** (D10(a)): primitives, components, entities, ports, systems and pipelines — pure TypeScript, zero Angular, zero Firebase                                                                 |
| `type:util`           | Pure helpers with no framework opinions (`libs/shared/view-state`), and the `scope:tooling` projects `tools/lint-rules`, `tools/icons`, `tools/flags` (Node scripts, `.mjs` — outside the `.ts` rules, below)   |
| `type:tokens`         | Design tokens — a true dependency-free leaf (`libs/ui/support/tokens`: the `--sys-*` CSS, the baseline reset and reduced-motion sheets, the theme vocabulary)                                                   |
| `type:tooling`        | Workspace tooling whose inputs are typed against the ECS core (`tools/seed`, the `seed-tools` project; `tools/verify`, whose production preflight runs the domain through `tools/seed/load-domain.mjs` — OR-35) |

**Rule** (the root `depConstraints`, layer half):

```
type:app             ──▶ feature, ui, infrastructure, domain, util, tokens
type:feature         ──▶ feature, ui, infrastructure, domain, util
type:ui              ──▶ ui, tokens, util, domain           (never infrastructure or feature)
type:infrastructure  ──▶ infrastructure, domain, util       (never ui or feature)
type:domain          ──▶ domain                             (libs/domains depends on nothing else)
type:util            ──▶ util, tokens
type:tokens          ──▶ tokens                             (never depends on anything else)
type:tooling         ──▶ tooling, util, domain              (never infrastructure)
```

Why each arrow:

- **`ui` never sees `infrastructure`** — the arrow that keeps the design
  system reusable without dragging in ports, adapters or Firebase. `type:ui`
  may depend on `type:domain` (added 2026-07-25 for `UiPhoneField`): the ECS
  core is pure TypeScript, so a DS composite may read its plain data and call
  its pure systems — the month picker's `CalendarGridSystem`, the phone
  field's `PhoneSystem` (imported lazily from `@creativo/domains/<owner>/systems`, owner ruling
  F6, `.claude/rules/ecs-layering.md`) — without any app wiring.
- **`feature` → `domain`**: a feature reads the plain ECS data and calls the
  pure systems of `libs/domains` straight from its stores and `computed()`s,
  handing decisions to pure presenters (`*.presenter.ts`, Law 10) to produce
  display structs (`*.vm.ts`) for templates (`.claude/rules/angular-ui.md`,
  `.claude/rules/presenters.md`). A feature reaches I/O only through an
  `InjectionToken` typed against an `@creativo/domains/<owner>/ports` bundle (Law 9.1,
  `libs/infrastructure/ports/src/tokens/*.tokens.ts`).
- **`feature` → `infrastructure`**. Import tokens from `@creativo/infrastructure/ports`.
  Pure presenters can import formatters from `@creativo/infrastructure/i18n`,
  shared wording from `@creativo/features/wording` and feature-local words.
  Angular code gets the loader and translation helpers from `@creativo/infrastructure/i18n/angular`.
- **`infrastructure` → `infrastructure`**. Firebase services share app configuration.
  Firestore uses data-access helpers. Storage uses browser image preparation.
  Each service owns its provider and SDK imports. The web composition root
  binds adapters to ports and joins the two photo adapters through the
  customer deletion pipeline. See [the infrastructure guide](../../libs/infrastructure/README.md).
- **`domain` → `domain` only**: `libs/domains` imports no other project.
- **`tooling` → `domain`** (2026-10-10, ECS Phase 3a): `seed-tools`' fixture
  bodies (`tools/seed/fixtures/*.ts`) import their archetype from
  `@creativo/domains/<owner>/entities` to `satisfies Body<X>` it, which the `type:util`
  row forbids. Never infrastructure: a fixture is a document body, not an
  adapter's input.

## Inside `type:domain` — the Law 8 tiers

`libs/domains` has no root barrel and no `@creativo/domains` alias. It is
imported through the [owner entries](domain-boundaries.md) declared in
`tsconfig.base.json`. Single-file entries map to an implementation directly.
Other entries use an `index.ts` or a focused `*.api.ts` in the same tier.
Cross-owner calls within one tier must preserve an acyclic runtime graph.

| Tier       | Earlier tiers available                                     |
| ---------- | ----------------------------------------------------------- |
| primitives | None                                                        |
| errors     | primitives                                                  |
| components | errors and primitives                                       |
| entities   | components, errors and primitives                           |
| ports      | entities, components, errors and primitives                 |
| systems    | entities, components, errors and primitives                 |
| pipelines  | systems, ports, entities, components, errors and primitives |
| testing    | All production tiers                                        |

`@creativo/domains/<owner>/errors` (owner ruling 2026-10-23) holds every error dictionary and
struct union as `errors/<domain>.error.ts` — the Error file kind; only
`PrimitiveError` stays below it, in `primitives/primitive.error.ts`.
`creativo/error-dictionary-home` keeps an `*ErrorCode` / `*RefusalCode`
dictionary out of every other file, repo-wide.

Because the library imports its own tier aliases across tiers, the root
`@nx/enforce-module-boundaries` options set `allowCircularSelfDependency:
true`. The one-way tier table is enforced twice: by
`libs/domains/eslint.config.mjs` (`no-restricted-imports` per tier and file
kind, plus `creativo/no-restricted-import-expressions` for `import()` and
`import('…')` type queries) and by the layering verifier
`tools/verify/layering/check-layering.mjs`
(`pnpm nx run verify-tools:layering --skip-nx-cache`: the hierarchy, runtime
import cycles, barrel contents, one home entry per exported name, and no deep
relative import of code — three or more `../` — anywhere in the monorepo).

## Import cages (`no-restricted-imports`)

Read off the root `eslint.config.mjs` and the project configs that restate it.
The root declares the rule **unconditionally** on every `**/*.ts`, `**/*.tsx`,
`**/*.js`, `**/*.jsx` file, because ESLint's basePath depends on how it is
invoked: the `@nx/eslint:lint` executor (each project's `lint` target)
`chdir`s to the workspace root and passes the project's config as
`overrideConfigFile` (basePath = the workspace root), while directory lookup
(an IDE, `eslint` run inside a project) loads the same config with the
project dir as basePath — so a repo-root path pattern
(`libs/infrastructure/**`) matches under the executor and never under lookup,
and a project-relative one the reverse. So an exempt project turns the relevant
half off in its OWN `eslint.config.mjs`, restating the rest (a later block's
options replace, never merge), and the root exports
`LAYER_IMPORT_RESTRICTIONS` and `TESTING_ENTRY_POINT_RESTRICTION` for exactly
that.

| Cage                                                           | Allowed only in                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `firebase`, `firebase/*`, `firebase-admin`, `firebase-admin/*` | `libs/infrastructure/firebase/**` owns the five browser SDK projects. Backend and end-to-end exceptions are described below.                                                                                                                                                                                                                                                                                                                               |
| `libphonenumber-js`, `libphonenumber-js/*`                     | `libs/domains/src/foundation/systems/phone.system.ts` (the domain config exempts that one file); everything else goes through `PhoneSystem` and the `PhoneNumber` component                                                                                                                                                                                                                                                                                |
| `luxon`, `dinero.js`                                           | nowhere — retired (D5, D4). Neither is a dependency since Phase 4b; the bans stay as guards (root `LAYER_IMPORT_RESTRICTIONS`, restated by `apps/functions`). Time is native `Intl` inside `zoned-time.system.ts`, money the plain integer `Money` struct                                                                                                                                                                                                  |
| `@creativo/**/testing`, `@creativo/domains/<owner>/testing`    | specs (`*.spec.ts`, `*.type-spec.ts` — the root's spec block restates the layer half without the testing one) the e2e tooling, and the showcase's «Screens» chapter (`apps/showcase/src/app/screens/**`, which binds the app's ports to the in-memory doubles; the showcase is never deployed); never production code (`TESTING_ENTRY_POINT_RESTRICTION`, e.g. `libs/features/public-home/src/testing.ts` behind `@creativo/features/public-home/testing`) |

**The Playwright exemption.** `apps/web/e2e/**` is Node-side test support
that seeds the emulators and mints custom tokens with `firebase-admin`, and
takes its fixtures from the testing entry points; it never ships in a bundle,
so neither half applies. It is not a project of its own and is linted under
both basePaths (the workspace root for the Nx executor and a direct
`eslint apps/web/e2e` from the root; the app dir for `eslint e2e` run inside
apps/web), so its
exemption lives in the root config as the basePath-independent
`files: ['**/e2e/**/*.ts']` block turning the rule off — never as an
`apps/web/e2e/**` pattern in `apps/web/eslint.config.mjs`.

**Node scripts under `tools/`** (`*.mjs`) sit outside both `.ts`-scoped
rules: `@nx/enforce-module-boundaries` and `no-restricted-imports` are
declared for `ts`/`tsx`/`js`/`jsx` files. The seed loader, the verify scripts
and the lint-rule specs therefore name `@creativo/domains/<owner>/*` aliases freely (the deep
relative-import half of Law 8 still covers them through the layering
verifier).

## Today's projects (63)

| Project                      | Root                                         | Tags                                  |
| ---------------------------- | -------------------------------------------- | ------------------------------------- |
| `functions`                  | `apps/functions`                             | `scope:backend`, `type:app`           |
| `showcase`                   | `apps/showcase`                              | `scope:showcase`, `type:app`          |
| `web`                        | `apps/web`                                   | `scope:web`, `type:app`               |
| `domains`                    | `libs/domains`                               | `scope:shared`, `type:domain`         |
| `careers`                    | `libs/features/careers`                      | `scope:app`, `type:feature`           |
| `catalog-browser`            | `libs/features/catalog-browser`              | `scope:app`, `type:feature`           |
| `courses`                    | `libs/features/courses`                      | `scope:app`, `type:feature`           |
| `customer-booking`           | `libs/features/customer-booking`             | `scope:app`, `type:feature`           |
| `customer-directory`         | `libs/features/customer-directory`           | `scope:app`, `type:feature`           |
| `customer-home`              | `libs/features/customer-home`                | `scope:app`, `type:feature`           |
| `customer-record`            | `libs/features/customer-record`              | `scope:app`, `type:feature`           |
| `events`                     | `libs/features/events`                       | `scope:app`, `type:feature`           |
| `inbox`                      | `libs/features/inbox`                        | `scope:app`, `type:feature`           |
| `legal`                      | `libs/features/legal`                        | `scope:app`, `type:feature`           |
| `loyalty-management`         | `libs/features/loyalty-management`           | `scope:app`, `type:feature`           |
| `my-appointments`            | `libs/features/my-appointments`              | `scope:app`, `type:feature`           |
| `onboarding`                 | `libs/features/onboarding`                   | `scope:app`, `type:feature`           |
| `profile`                    | `libs/features/profile`                      | `scope:app`, `type:feature`           |
| `program-management`         | `libs/features/program-management`           | `scope:app`, `type:feature`           |
| `public-home`                | `libs/features/public-home`                  | `scope:app`, `type:feature`           |
| `reports`                    | `libs/features/reports`                      | `scope:app`, `type:feature`           |
| `routes`                     | `libs/features/routes`                       | `scope:app`, `type:feature`           |
| `service-management`         | `libs/features/service-management`           | `scope:app`, `type:feature`           |
| `session`                    | `libs/features/session`                      | `scope:app`, `type:feature`           |
| `shell`                      | `libs/features/shell`                        | `scope:app`, `type:feature`           |
| `sign-in`                    | `libs/features/sign-in`                      | `scope:app`, `type:feature`           |
| `staff-calendar`             | `libs/features/staff-calendar`               | `scope:app`, `type:feature`           |
| `team-management`            | `libs/features/team-management`              | `scope:app`, `type:feature`           |
| `visit-browser`              | `libs/features/visit-browser`                | `scope:app`, `type:feature`           |
| `working-hours`              | `libs/features/working-hours`                | `scope:app`, `type:feature`           |
| `shop-time`                  | `libs/features/shop-time`                    | `scope:shared`, `type:feature`        |
| `wording`                    | `libs/features/wording`                      | `scope:shared`, `type:feature`        |
| `browser`                    | `libs/infrastructure/browser`                | `scope:shared`, `type:infrastructure` |
| `callables`                  | `libs/infrastructure/callables`              | `scope:shared`, `type:infrastructure` |
| `data-access`                | `libs/infrastructure/data-access`            | `scope:shared`, `type:infrastructure` |
| `diagnostics`                | `libs/infrastructure/diagnostics`            | `scope:shared`, `type:infrastructure` |
| `firebase-app`               | `libs/infrastructure/firebase/app`           | `scope:shared`, `type:infrastructure` |
| `firebase-auth`              | `libs/infrastructure/firebase/auth`          | `scope:shared`, `type:infrastructure` |
| `firestore`                  | `libs/infrastructure/firebase/firestore`     | `scope:shared`, `type:infrastructure` |
| `firebase-functions`         | `libs/infrastructure/firebase/functions`     | `scope:shared`, `type:infrastructure` |
| `storage`                    | `libs/infrastructure/firebase/storage`       | `scope:shared`, `type:infrastructure` |
| `i18n`                       | `libs/infrastructure/i18n`                   | `scope:shared`, `type:infrastructure` |
| `ports`                      | `libs/infrastructure/ports`                  | `scope:shared`, `type:infrastructure` |
| `axe-scan`                   | `libs/shared/axe-scan`                       | `scope:shared`, `type:util`           |
| `view-state`                 | `libs/shared/view-state`                     | `scope:shared`, `type:util`           |
| `ui-content`                 | `libs/ui/components/content`                 | `scope:shared`, `type:ui`             |
| `ui-layout-and-organization` | `libs/ui/components/layout-and-organization` | `scope:shared`, `type:ui`             |
| `ui-menus-and-actions`       | `libs/ui/components/menus-and-actions`       | `scope:shared`, `type:ui`             |
| `ui-navigation-and-search`   | `libs/ui/components/navigation-and-search`   | `scope:shared`, `type:ui`             |
| `ui-presentation`            | `libs/ui/components/presentation`            | `scope:shared`, `type:ui`             |
| `ui-selection-and-input`     | `libs/ui/components/selection-and-input`     | `scope:shared`, `type:ui`             |
| `ui-status`                  | `libs/ui/components/status`                  | `scope:shared`, `type:ui`             |
| `ui-loyalty`                 | `libs/ui/extensions/loyalty`                 | `scope:shared`, `type:ui`             |
| `ui-foundations`             | `libs/ui/foundations`                        | `scope:shared`, `type:ui`             |
| `ui-inputs`                  | `libs/ui/inputs`                             | `scope:shared`, `type:ui`             |
| `ui-patterns`                | `libs/ui/patterns`                           | `scope:shared`, `type:ui`             |
| `ui-docs`                    | `libs/ui/support/docs`                       | `scope:shared`, `type:util`           |
| `ui-formatting`              | `libs/ui/support/formatting`                 | `scope:shared`, `type:ui`             |
| `ui-tokens`                  | `libs/ui/support/tokens`                     | `scope:shared`, `type:tokens`         |
| `flag-tools`                 | `tools/flags`                                | `scope:tooling`, `type:util`          |
| `icon-tools`                 | `tools/icons`                                | `scope:tooling`, `type:util`          |
| `lint-rules`                 | `tools/lint-rules`                           | `scope:tooling`, `type:util`          |
| `script-tools`               | `tools`                                      | `scope:tooling`, `type:util`          |
| `release-tools`              | `tools/release`                              | `scope:tooling`, `type:util`          |
| `seed-tools`                 | `tools/seed`                                 | `scope:tooling`, `type:tooling`       |
| `ui-index-tools`             | `tools/ui-index`                             | `scope:tooling`, `type:util`          |
| `verify-tools`               | `tools/verify`                               | `scope:tooling`, `type:tooling`       |

Read off every `project.json` (`git ls-files '**/project.json'`); check it at
any time with `pnpm nx show projects` (52) and `pnpm nx graph`.

## Shared presentation dependencies

Keep these dependencies narrow. [UI categories](ui-categories.md) lists the entry points and the [import policy](imports.md) gives examples.

| Project or folder                 | Dependencies                                  | Used by                                                             |
| --------------------------------- | --------------------------------------------- | ------------------------------------------------------------------- |
| `view-state`                      | No other workspace library                    | UI and features that read `LoadState`, `LoadSlice` or `PagingState` |
| `ui-formatting`                   | `@creativo/domains/foundation/primitives`     | Presenters, UI and Showcase use the same cached `Intl` formatters   |
| `libs/ui/foundations/environment` | Local environment modules only                | Components and their context tests                                  |
| `ui-menus-and-actions`            | Foundations, status, layout and documentation | Controls, sheets and screens that compose actions                   |

`@creativo/shared/view-state` owns the read-state vocabulary. It carries no domain types.
`@creativo/ui/foundations/formatting` owns pure date, time and money formatting. UI cannot depend on infrastructure to obtain these helpers. The formatting project has no Angular dependency.

## Worked example

`apps/web` depends on every feature lib (`scope:app`) plus any `scope:shared`
lib it needs directly (`libs/infrastructure/firebase/app` and
`libs/infrastructure/i18n` for its composition root, `@creativo/domains/<owner>/*` for the
pipelines its providers bind) — all legal because `apps/web` is tagged
`scope:web`. `libs/features/shell` importing
`libs/features/session` is likewise legal (`scope:app` →
`scope:app`): the app-wide header and menu read the same session model the
account screens do.

The edges still rejected are the ones that matter: any `scope:shared` project
— `libs/domains`, `libs/ui/patterns`, `libs/infrastructure/firebase/firestore` —
importing a feature, the SPA or the functions; `libs/ui/*` importing an
adapter; `libs/domains` importing anything at all. The ECS core and the
design system never learn what screens exist; features depend on them, never
the reverse.

## Amendments (history)

**2026-07-28 — `scope:app` replaced `scope:marketing|client|staff|admin`.**
Owner ruling: this is one app, and the four product surfaces were legacy
structure inherited from the pre-migration multi-app layout. In practice the
split never prevented a bad edge; it only blocked legitimate ones — the shared
shell's account chrome could not read the client session model, which would
have forced either a duplicate profile fetch or a lib move to work around a
boundary that was not protecting anything. Cross-surface isolation is not the
constraint that matters in a single deployed SPA. The constraint that does —
**layering** — was untouched: `type:*` still keeps the core and the design
system from ever seeing a feature.

**2026-09-24 — `libs/ui/icons` and `scope:tooling`.** The icon registry moved
out of `libs/ui/controls` into its own `type:ui` project, `libs/ui/icons`,
because `ui/patterns` (the rating star) must compose `ui-icon` and
`ui/controls` re-exports `ui/patterns` — the registry has to sit below both.
It is also the ALLOW-LIST of the workspace icon guards (`no-restricted-syntax`
icon selectors and `creativo/icon-registry-only`, both declared in the root
`eslint.config.mjs` and turned off only in `libs/ui/icons/eslint.config.mjs`).
`tools/lint-rules` (the local ESLint plugin) and `tools/icons` (the glyph
generator and usage checker) became Nx projects tagged `scope:tooling`,
`type:util` so their tests run under `nx affected -t test`.

**2026-10-23 — Phase 4b.** `libs/application/*` (`type:application`: ports
keyed by `InjectionToken`, `@Injectable` use cases) and `libs/domain/*`
(`type:domain`: the class-based kernel, `models` and the bounded-context
libs) were deleted; their ports live in `@creativo/domains/<owner>/ports`, their rules in
`@creativo/domains/<owner>/systems` and `@creativo/domains/<owner>/pipelines`. The `type:application` row and its
mentions in the `type:app`, `type:feature` and `type:infrastructure` rows went
with the tag; `type:domain` now names `libs/domains` alone. The phase plan is
`docs/architecture/flips/phase-4b-delete.md`; the migration record is
`docs/architecture/HANDOFF.md`.

**2026-10-23 — UI residue cleanup, wave 0.** Two `scope:shared` libraries
joined the graph (44 → 46 projects): `libs/shared/view-state` (`type:util`,
no dependencies — the shared read-state dictionaries) and
`libs/ui/wall-clock` (`type:ui`, `@creativo/domains/foundation/primitives` only — `wall-clock.ts`
moved verbatim out of `libs/features/visit-browser`, which no longer
re-exports it). No `depConstraints` row changed. The plan is
`docs/architecture/flips/ui-residue-cleanup.md`.

**2026-10-24 — the `cr` design system's libraries deleted.** `libs/shared/ui`
(`ui`, `type:ui`: the `cr-*` Button, Input, Card, Badge, ThemeToggle and the
`crText`/`crMaterial`/`crShape` directives), `libs/shared/cursor` (`cursor`,
`type:util`: an Angular cursor-dot component, directive and service, reachable
only from `libs/shared/ui`) and `libs/shared/design-tokens` (`design-tokens`,
`type:tokens`: the retired `--cr-*` token CSS and its TS motion mirror) had no
importer left outside their own family once the web app and the showcase
moved onto `libs/ui` (46 → 43 projects). The two sheets still live —
`reset.css` and `reduced-motion.css` — moved into `libs/ui/tokens` at the
same `@import` position, so the web's built global stylesheet is
byte-identical; the showcase loses only the two retired layers
(`cr-tokens`, `cr-components`). No `depConstraints` row changed:
`type:util` and `type:tokens` keep their other members.

**2026-12-15 — contextual styling, Phase 1.** Two `type:ui` libraries
joined the graph. `libs/ui/environment` (`ui-environment`,
`@creativo/ui/environment`) is a leaf that imports nothing: the environment
design-system containers provide and elements read, its modifiers, a
theme's looks, and the vocabulary they carry (`UiControlSize`,
`UiButtonStyle`, `UiButtonTint`, `UiLabelStyle`); its test support is the
`@creativo/ui/environment/testing` entry, specs only. `libs/ui/button`
(`ui-button`, `@creativo/ui/button`) holds `uiButton`, `uiBadge` and
`ui-progress-view`, moved out of `libs/ui/controls` so that
`libs/ui/patterns` can draw the one button; no library re-exports it. No
`depConstraints` row changed. The design is
`docs/designs/contextual-styling.md`.

**2026-12-15 — contextual styling, Phase 2.** The containers became the
environment's providers, so two more design-system libraries import
`ui-environment`: `layout` (`ui-toolbar`) and `patterns` (the bars, the
section header, the card, the list, the menu, the notice, the alert);
`controls` already did. Each lists `libs/ui/environment/tsconfig.lib.json`
among its TypeScript project references by hand (the workspace has no sync
generator for them). No project joined and no `depConstraints` row
changed.
