---
name: link-workspace-packages
description: Diagnose a Creativo local import or workspace-package resolution failure. Distinguish sanctioned TypeScript tier/UI aliases from named pnpm packages before changing dependencies; not a blanket dependency-install or alias-rewrite workflow.
---

# Resolve the actual import mechanism

Start with the failing import, consumer project, execution environment, and exact
diagnostic. Use [nx-workspace](../nx-workspace/SKILL.md) for ownership and
boundaries. Read `tsconfig.base.json`, the nearest consumer tsconfig, and
`pnpm-workspace.yaml` before proposing a package-manager command.

## Classify the dependency

| Mechanism               | Evidence                                                                                | Correct place to investigate                                                                                                                                                                   |
| ----------------------- | --------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sanctioned source alias | Alias mapped in `tsconfig.base.json`, such as `@creativo/domains/*` or `@creativo/ui/*` | Correct tier/subpath, exported symbol, file existence, consumer tsconfig inheritance, Nx/ESLint boundaries, and test/build resolver configuration. These aliases are part of the architecture. |
| Named workspace package | A matching package `name` in a `package.json` included by `pnpm-workspace.yaml`         | Consumer dependency declaration, package `exports`/entry points, build outputs if required, and installed pnpm links/lockfile.                                                                 |
| External package        | No local alias or included package owns the import                                      | Existing approved dependency and consumer boundary; adding a new dependency requires task justification.                                                                                       |

Not every library is a package: a nested `package.json` with only `sideEffects`
does not make it a named workspace dependency. `apps/functions` has special
workspace/deployment treatment; inspect the current workspace file and its
package contract before changing that relationship.

## Make the smallest lawful repair

- For aliases, repair an incorrect path/export or missing intended mapping while
  preserving tier boundaries. Never manufacture a root ECS barrel or deep
  relative import to make resolution pass.
- For a real workspace package, use the existing pnpm workspace protocol and
  package conventions. Verify installed pnpm command syntax before mutating
  manifests or the lockfile. Do not install a registry package that merely has
  the same name as a local source alias.
- If a link is missing because dependencies have not been installed, report that
  evidence and follow the task's installation authorization. Avoid hand-editing
  `node_modules`, symlinks, or generated package artifacts.
- Do not rewrite the workspace's linking model or weaken module-boundary rules
  to resolve one import.

Use [nx-run-tasks](../nx-run-tasks/SKILL.md) to validate the consumer's relevant
typecheck/build/test resolution path. Report the mechanism, root cause, files
changed, and the consumer checks that now pass.
