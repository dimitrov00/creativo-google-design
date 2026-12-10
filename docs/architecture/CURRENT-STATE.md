# Creativo — Current Operational State & Full Gate

Active operating guide for developers and agents. For the repository constitution (Laws 1–10), read `AGENTS.md` (mirrored byte-for-byte by `CLAUDE.md`). For production deploys, read `docs/production-deploy.md`. For completed migration logs and historical baselines, see `docs/archive/architecture/HANDOFF.md`.

## 1. Full Verification Gate

Run all workspace tasks through Nx (`pnpm nx …`), never the raw tool:

```bash
pnpm nx sync:check
pnpm nx run verify-tools:layering --skip-nx-cache
node tools/verify/typecheck/check-out-dirs.mjs
shellcheck --severity=warning --external-sources --source-path=SCRIPTDIR tools/ops/*.sh
pnpm nx run-many -t typecheck --skip-nx-cache
node tools/verify/typecheck/check-task-inputs.mjs   # after the typechecks: it reads their declarations
pnpm nx run web:typecheck-templates
pnpm nx run showcase:typecheck-templates
pnpm nx run-many -t lint
pnpm nx run-many -t test --parallel=3
pnpm nx test ecs-core --coverage
pnpm nx typecheck seed-tools
pnpm run lint:styles
pnpm ui:index:check
pnpm ui:docs:check
pnpm showcase:code:check
pnpm showcase:tokens:check
pnpm ai:sync:check
pnpm icons:check
pnpm nx build web
pnpm run verify:bundle
pnpm nx build functions && node tools/verify/p0/check-functions-deps.mjs

# Runbook grep gates — run ALONE (never beside typecheck/lint/test: §4.9 writes a transient canary).
# Pass --allow-dirty on an uncommitted tree:
pnpm nx run verify-tools:runbook-gates

# Emulator journeys share ports — run ONE AT A TIME:
pnpm run verify:p0
pnpm run test:emulator
pnpm run e2e:web
pnpm nx e2e showcase      # macOS visual baselines (uses :4200, run alone)
pnpm run verify:csp       # static hash gate + Hosting emulator smoke
pnpm run verify:appcheck  # App Check ENFORCE & MONITOR emulator probes

# Pre-deploy read-only gate against a target Firebase project:
pnpm run preflight --project "$PROJECT_ID"
```

### Gate Notes

- `typecheck` is plain `tsc` and does not inspect Angular templates — run `pnpm nx run web:typecheck-templates` / `pnpm nx run showcase:typecheck-templates` (fast cached `ngc --noEmit`, ~5–8s) or `pnpm nx build web` / `pnpm nx build showcase` to catch template errors.
- `rm -rf dist/out-tsc` before `typecheck` if a type moved across files and stale `.tsbuildinfo` hides an error.
- A typecheck is hashed on its whole project and every project it depends on (`nx.json`), and `check-task-inputs.mjs` fails when the compiler reads a file that is not among them: CI replays a typecheck `main` already passed while that hash stands (`docs/architecture/decisions/2026-12-10-ci-replays-typechecks.md`). A project adds a file from outside every project in its `project.json` (`"typecheck": { "inputs": ["...", "{workspaceRoot}/<file>"] }`), and never takes one away.
- Under `run-many -t test --parallel=3`, heavy feature suites (`staff-dashboard`, `staff-client-card`, `marketing-landing`, `client-booking`) can occasionally time out under CPU contention; re-run the project solo before treating a timeout as a regression.
- Zero pre-existing reds: any failing typecheck, unit, emulator, or E2E test is a regression.

## 2. Operating Rules

- **Branch & PR policy:** `main` accepts changes only via squash-merged pull requests with Conventional Commit titles (`CONTRIBUTING.md`). Required CI jobs on `main`: `main`, `static`, `runbook-gates`, `coverage`, `emulators`, `e2e`, `csp-smoke`. Renaming or adding a required job requires updating the GitHub ruleset in the same change. `main` and `e2e` are gates: `main` stands for `plan`, `build`, `typecheck` and `test`, and `e2e` for `plan`, `e2e-web` and `e2e-showcase`, so those can be split further without touching the ruleset (`tools/verify/ci/ci-workflow.spec.mjs` holds every job to a required name). `e2e-web` waits for no plan and runs on every run, a prose-only pull request included (owner decision 2026-12-10: the plan's wait was on every run's critical path).
- **Git hooks:** Never bypass `.husky/pre-commit` (Prettier + stylelint + gitleaks) or `.husky/commit-msg` (commitlint). Never force-push `main`.
- **Safe editing:** Never `git checkout`/`stash`/`reset` a dirty path to undo your own edit; apply the inverse edit.
- **Greenfield stance:** No dual shapes, no fallback readers — wipe and reseed the emulator (`pnpm run seed:dev`; `e2e:web` seeds itself).
- **Releases & deploys:** Agents never merge release PRs, never run `firebase deploy`, never run `tools/ops/* --apply`, and never touch the legacy `creativo-prod`/`creativo-staging` projects. Only CI deploys.
- **Active ADRs:** Architectural decisions live under `docs/architecture/decisions/`. A ruled decision is not reopened in code.
