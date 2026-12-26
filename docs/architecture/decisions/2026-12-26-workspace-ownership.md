# Workspace ownership and public imports (2026-12-26)

The owner requested implementation of restructure v2 in phases, starting on current main. Each path decision takes effect alongside its code, checks and documentation. See the [checkpoints](../restructure-checkpoints.md) for what has switched.

## Decision

- Separate **domains** (the rules and data that stay the same across screens) from **features** (tasks with a route, state or host). Keep flat ECS data and pure systems. Leave I/O in adapters and orchestration in pipelines. Keep the web, Functions and Showcase composition roots.
- In P04, replace Law 8’s fixed tier aliases with the [domain entry policy](../domain-boundaries.md). Continue checking the direction of tier imports, production isolation from test support and runtime cycles through public entries. Keep a single Nx domain project while shared type contracts cross owners.
- In P02 and P05, name feature projects after tasks. Use one listener for session. Keep the reusable weekly editor separate from the hosts that authorize and persist changes.
- In P07, group UI elements by design category and access them through [category imports](../imports.md). Move the design environment under foundations. This updates the location specified by the [contextual styling decision](2026-12-15-contextual-styling.md). Its inheritance, container ownership, purity and leaf dependency constraints still apply. Law 10’s wall-clock formatter path becomes `@creativo/ui/foundations/formatting`. Presenters stay free of Angular and business decisions.
- In P08, group endpoint registrations by business owner. Preserve deployed names, options, callable contracts and trigger paths. No schema, release or deployment change is part of this decision.

## Consequences

One prefix identifies public workspace code. An owner may have several entries when a lazy load or an acyclic dependency requires it. Each switch removes the replaced aliases in the same change as the consumers. Keep test fixtures, CI inputs, runbooks, the two repository constitutions and generated references in sync. Revert a failed switch as one local checkpoint.
