---
name: add-feature-screen
description: Add or substantially restructure a Creativo Angular feature screen, route, or sheet. Coordinates feature wiring and screen boundaries; not for isolated CSS edits, pure presenter fixes, or backend-only work.
---

# Add a feature screen

Start with the requested journey, existing route/feature, and acceptance states. Read
the relevant scoped rules from [AGENTS.md](../../../AGENTS.md), then inspect the
nearest working screen. Use [nx-workspace](../nx-workspace/SKILL.md) to identify its
project and targets. Reuse an existing project unless a new boundary is justified;
use [nx-generate](../nx-generate/SKILL.md) before creating project structure.

## Decide the screen before its files

- For a new layout, interaction, visual hierarchy, or component choice, invoke
  [creativo-design](../creativo-design/SKILL.md). Its workflow owns design research,
  component discovery, responsive states, and visual evidence. A wiring-only
  change that preserves an established screen does not need external research.
- Find existing elements in [the UI index](../../../docs/ui-elements.md) before
  introducing controls or patterns. Follow
  [styling conventions](../../../docs/styling-conventions.md).
- Identify loading, empty, error, success, and permission states that actually
  apply. Describe focus entry/return, keyboard/touch actions, and small-screen
  behavior where the journey changes them.

## Keep responsibilities local

Colocate the screen under its existing `libs/features/<surface>/<feature>/src/lib/`
folder. Create only the pieces it needs:

- Suffixless `<screen>.ts`, external `.html` and `.css`: standalone Angular,
  `OnPush`, signal inputs/outputs, documented `ui-*` elements and `--sys-*` tokens.
- A store when state or I/O needs coordination; retain raw entities/slices and
  call pure systems for domain decisions. Do not copy domain state into another
  hand-maintained model.
- A presenter for wording/formatting decisions already made by systems; readonly
  `.vm.ts` display types/tables and pure `.words.ts` helpers when needed. A simple
  static view does not justify all these files.
- Focused specs for meaningful behavior and boundaries, not files that merely
  mirror each implementation detail.

For new data access, use focused `@creativo/domains/<owner>/ports` bundles and existing Angular
`InjectionToken` wiring. Browser lazy providers live in
`apps/web/src/app/providers/`; keep Firestore/Storage out of initial bundles.
Delegate a new domain workflow to
[add-ecs-vertical-slice](../add-ecs-vertical-slice/SKILL.md), and document/schema
changes to [firestore-schema-change](../firestore-schema-change/SKILL.md).

Use the existing shared money/time formatters. Subscribe with Angular lifecycle
cleanup. Defer costly secondary views when the journey benefits; avoid deferring
essential content or focus targets just to apply a pattern.

## Finish with evidence

A new or moved page route needs its row in
`apps/showcase/src/app/screens/screens.ts` (the address it opens, who it is for,
the data states that apply); `showcase:test` fails until it has one. If the
screen reads a port the showcase's in-memory shop does not answer yet, bind it
in `apps/showcase/src/app/screens/frame/frame-ports.ts`; if it calls a new
callable, decide its entry in `screens/world/shop-server.ts` (`SHOP_SERVER`).
Check the screen at `/screens/<slug>` for each person and data state it lists,
and a save it makes on the next screen that reads it. A flow worth judging
whole gets a journey in `apps/showcase/src/app/screens/journeys.ts`.

Use [nx-run-tasks](../nx-run-tasks/SKILL.md) for affected typecheck, lint, and
behavior tests. Angular templates also need the host's `typecheck-templates`
target or build; plain TypeScript typecheck cannot validate them. For visible
changes, complete the design skill's browser/keyboard/responsive checks and
update Showcase when shared behavior changes. For lazy loading or new SDK
wiring, include the repository's bundle gate.

Report the journey implemented, reused components, meaningful states verified,
commands/results, and any unverified browser or data boundary.
