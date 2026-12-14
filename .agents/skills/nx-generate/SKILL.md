---
name: nx-generate
description: Select and run an installed Nx generator when creating Creativo apps, libraries, or project structure; discover a plugin only when a required capability is missing. Not for ordinary file edits within an existing project.
---

# Generate only a justified boundary

Use [nx-workspace](../nx-workspace/SKILL.md) to identify the owning surface,
existing projects, and tags. A new component or screen can usually live in an
existing project. Explain why a new project is needed before scaffolding one.
Read the applicable rules in [AGENTS.md](../../../AGENTS.md) and the nearest
working project; generators do not know every repository convention.

## Discover before choosing flags

1. Inspect installed plugins with `pnpm nx list` and
   `pnpm nx list <plugin>`. Prefer existing Angular/TypeScript tooling.
2. Read `node_modules/<plugin>/PLUGIN.md` when present. Use
   `pnpm nx generate <plugin>:<generator> --help`, its `generators.json`, and
   referenced schema/source for the actual installed version's options.
3. For Angular libraries, inspect `@nx/angular:library`: its directory argument
   is the full repository-relative destination. Do not assume an old
   `--projectNameAndRootFormat` flag, React defaults, or buildable/publishable
   output. Match the repository's current test runner and styling conventions.
4. Use Nx MCP `nx_docs` for unfamiliar generator/plugin configuration. If no
   installed capability fits, compare a small manual addition inside an existing
   project with adding a plugin. A plugin adds dependency and maintenance cost;
   obtain any authorization needed by the task before installation. Discovery
   alone does not authorize `nx add` or a package-manager mutation.

## Preview, then apply

Read `pnpm nx generate --help` for global flags. Preview the selected invocation
with `--dryRun --interactive=false`. Inspect the planned files, dependencies,
tags, aliases, and configuration changes before repeating without `--dryRun`.
If preview is unsupported, inspect the generator source and planned mutations;
do not silently run an unknown generator to discover what it changes.

Review the resulting diff, keeping prior user changes. Correct output to the
repository's Angular, CSS, import-boundary, and naming rules. Register only the
necessary exports and routes. Use [nx-run-tasks](../nx-run-tasks/SKILL.md) for
the new project's resolved checks and affected consumers.

Report the boundary chosen, generator/version and options, noteworthy generated
changes, and validation. Do not introduce React, JSX, Tailwind, or a component
library as a side effect of a convenient generator.
