# CI replays a typecheck `main` already passed — decision (2026-12-10)

> **Status: DECIDED (2026-12-10).** The owner asked for the Nx cache to be
> restored in CI, to bring a run towards five minutes. This record is the
> shape that took and the rule it replaces: until now every CI job ran cold,
> because "a stale cache once hid a typecheck error".

## The problem

A CI run is as long as its slowest job. After the browser suites were dealt
across machines, that was `typecheck`: five to seven minutes, against about
six for the slowest `e2e-web` machine. It was slow by design. Every project's
typecheck waits for the typechecks of what it imports, so a change to one
feature library re-ran some forty typechecks that nothing had touched, cold,
on every run.

Replaying those is what the Nx cache is for. Two things stood in the way.

1. **Nx will not read a cache folder another machine wrote.** Its local
   cache is indexed by a database keyed to the machine, so a `.nx/cache`
   restored by `actions/cache` holds "unrecognized artifacts" and yields no
   hit (Nx 23). What Nx does read from another machine is a remote cache.
2. **The cold rule was right.** The inputs the Nx TypeScript plugin infers
   for a typecheck leave out files the compiler reads. It builds them from
   each tsconfig's `include` and `exclude`, so what a spec config reaches
   through `files` or an import alone is missing: on 2026-12-10, 49 files in
   32 projects (`src/test-setup.ts` in 31, `src/testing/**`,
   `*.spec-support.ts`), and for `web` the root file
   `config/feature-flags.json`. A change to one of them does not move the
   task's hash. Tried on this tree: with a store filled at one commit, a type
   error written into `libs/features/admin/team/src/test-setup.ts` was
   replayed as 46 of 46 passes.

## Decisions

1. **A typecheck is hashed on its whole project and every project it depends
   on.** `nx.json` states the inputs itself — `["default", "^default"]` — in
   place of the plugin's list. A project may add a file that sits outside
   every project (`apps/web/project.json` adds `config/feature-flags.json`,
   with the `"..."` spread) and may take none away. This is no coarser than
   the affected run was: that also re-ran a project when any file of it or of
   a dependency changed.
2. **The compiler's own file list holds that.**
   `tools/verify/typecheck/check-task-inputs.mjs` asks the compiler which
   files each config of each typecheck reads (the list
   `tsc --listFilesOnly` prints, and the configs each one extends and
   references) and `nx show target inputs` what the task is hashed on, and
   fails when a read is not an input: a file of a project the task does not
   depend on, a root file or root config no input names, a build output, a
   declaration built from a file that is no input. It runs in the
   `typecheck` job on every run, after the typechecks (it reads their
   declarations).
3. **Only the `typecheck` job replays, and only what a push to `main`
   ran.** The job keeps a task store (`tools/verify/ci/task-store.mjs`): a
   folder of archives, served to Nx over its self-hosted remote-cache
   protocol on the loopback interface for the length of the one command,
   with a token made for that command. `actions/cache` carries the folder.
   A push to `main` writes it, after the input check passed; every other run
   reads it and is refused a write. So nothing a pull request ran is ever
   replayed, on that pull request or anywhere.
4. **The job typechecks every project, not the affected ones.** A project
   nothing touched is replayed in well under a second, so the range from
   `nrwl/nx-set-shas` is no longer needed there, and the job no longer
   depends on it being right. On `main` this also keeps the store exact:
   after a passing run of every typecheck it holds that commit's results and
   nothing else, and it is saved only when that differs from what was
   restored.
5. **Every other job stays cold.** No Nx cache folder is restored anywhere.
   Lint in particular must not be replayed as it stands: its inputs name the
   root ESLint config but not `tools/lint-rules/**`, so a tightened rule
   would replay every project's old pass.
6. **No service, no account, no new package.** Nx Cloud and the cache
   packages were not considered: CI names no secret but `GITHUB_TOKEN`.

## What a replay rests on

- The task hash covers every file the typecheck reads (decisions 1 and 2),
  the lockfile and `tsconfig.base.json`.
- The archive was written by a run on `main` whose typechecks and input
  check passed (decision 3). GitHub scopes a cache to the branch that saved
  it, and only `main`'s is readable from other branches.
- Nothing in the job reads a build output: the run also replays
  `functions:build`, which the typecheck target's `^build` pulls in, and the
  input check fails a typecheck that reads anything under `dist/` but
  another config's declarations. The functions build itself is proved cold
  in `static`.

With no store to restore — the first run, or a week in which no run read
it — the job typechecks every project cold, as it did before.

## Measured (locally, 2026-12-10, 18 cores, four tasks at a time)

| Run of all 46 tasks                                  | Time | Replayed |
| ---------------------------------------------------- | ---- | -------- |
| Cold, filling the store                              | 74 s | 0        |
| Fresh machine, nothing changed                       | 9 s  | 46       |
| Fresh machine, one feature library edited            | 28 s | 43       |
| Fresh machine, a type error in a `src/test-setup.ts` | red  | 44       |
| Fresh machine, a shared library drops an export      | red  | 25       |

The store is 36 MB. The input check takes 15 s over 92,982 file reads, in
one process (as one compiler command for each config it cost twelve times
the processor time; the lists are the same, compared file for file).

## Costs accepted

- The first run after this lands, and any run that restores no store,
  typechecks every project cold — the worst case of before.
- A pull request opened while `main`'s run is still saving replays the store
  before it, and re-runs what that last merge changed.
- A local typecheck now re-runs when any file of the project changes, a
  README included.
- The input check adds its time to the `typecheck` job on every run: by
  its processor time, about half a minute on a CI machine (not yet measured
  there).

## Not done here

- `build`, `static` and the test bins are not on the critical path and stay
  cold. Replaying lint needs its inputs fixed first (decision 5).
- The `e2e-web` machines are now the slowest jobs. What they wait for is not
  a task Nx caches: the plan (about 45 s), the browser's system packages
  (about 40 s) and the dev server's first build (about a minute).
