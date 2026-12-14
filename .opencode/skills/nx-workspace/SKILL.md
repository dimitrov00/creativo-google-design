---
name: nx-workspace
description: Discover Creativo Nx project ownership, resolved targets, dependencies, and configuration before workspace exploration or a task-selection decision. Not for every source-file read after the owning project is known.
---

# Explore the Nx workspace

Use `pnpm nx` from the repository root. Start with the workspace map and scoped
rules in [AGENTS.md](../../../AGENTS.md). Prefer the installed Nx MCP tools when
they expose the required metadata; CLI fallback is supported.

## Find the smallest useful slice

1. Locate a file/feature with `rg` and the nearest project manifest. Use
   `pnpm nx show projects` if the project identity is unclear.
2. Read resolved metadata with `pnpm nx show project <project> --json`.
   Inferred targets and plugin defaults may not appear in `project.json`.
3. Inspect only relevant `targets`, `root`, `sourceRoot`, and tags. Read
   `nx.json`, plugin configuration, or the project graph when the question
   concerns inherited behavior or dependencies; do not dump the whole workspace
   for a local edit.
4. For import changes, check the owning project's tags against
   [module boundaries](../../../docs/architecture/module-boundaries.md),
   `eslint.config.mjs`, and the tier aliases in `tsconfig.base.json`.

Use [affected guidance](references/AFFECTED.md) when selecting changes relative
to a branch or commit. A project being unaffected does not replace a repository
gate that intentionally scans every source file.

## Hand off by intent

- Running known targets: [nx-run-tasks](../nx-run-tasks/SKILL.md).
- Creating project structure or selecting a generator/plugin:
  [nx-generate](../nx-generate/SKILL.md).
- Resolving local package/alias imports:
  [link-workspace-packages](../link-workspace-packages/SKILL.md).

Consult Nx MCP `nx_docs`, local CLI `--help`, and the installed plugin's
`PLUGIN.md` for unfamiliar options. Treat network/authentication or sandbox
errors as tool limitations, not evidence that a project/target is missing.
Report the owning project, relevant resolved targets/dependencies, and the
specific configuration evidence that answers the question.
