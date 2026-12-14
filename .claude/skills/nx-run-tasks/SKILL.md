---
name: nx-run-tasks
description: Select and run Creativo Nx build, test, lint, typecheck, serve, or verification targets and interpret their results. Not for CI monitoring or changing project structure.
---

# Run repository tasks

Use `pnpm nx`, not raw underlying tools. If ownership or target availability is
unclear, use [nx-workspace](../nx-workspace/SKILL.md) and inspect
`pnpm nx show project <project> --json` first. Do not infer the full task set from
`package.json` or a partial `project.json` alone.

```bash
pnpm nx run <project>:<target>
pnpm nx run-many -t typecheck lint test -p <project-a> <project-b>
```

Choose targets that verify the changed contract, then broaden when shared
changes, failures, or repository rules require it. See
[affected selection](../nx-workspace/references/AFFECTED.md) for branch/commit
comparisons. Verify unfamiliar flags with local `--help` or Nx docs.

## Repository-specific traps

- Plain `typecheck` does not check Angular templates. Use
  `web:typecheck-templates` or `showcase:typecheck-templates` for the relevant
  host, or its build target.
- `verify-tools:layering` deliberately scans all sources without caching. Run it
  explicitly for cross-tier changes; ordinary `run-many` targets do not imply it.
- Browser/emulator, bundle, P0, and runbook gates may have build, emulator, or
  isolation prerequisites. Read the resolved target and existing wrapper before
  invoking them. Preserve those prerequisites rather than running an inner
  checker directly.
- `verify-tools:runbook-gates` runs alone and writes transient canaries; follow
  [its runbook](../../../docs/architecture/firestore-runbook.md) for dirty trees.
  Do not clean or stash another person's work to satisfy it.
- Respect cache inputs. Use `--skipNxCache` only for a justified fresh run or
  cache diagnosis; it does not repair incomplete inputs.

A long-running serve/watch task needs a managed session and bounded status
checks. Distinguish tool startup/network/sandbox failures from test failures.
Do not install packages or alter Nx/global settings as an automatic workaround.

Report exact targets, pass/fail/blocked status, relevant failures, and whether a
result was cached. A command starting successfully is not a completed check.
