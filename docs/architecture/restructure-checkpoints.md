# Creativo restructure checkpoints

The implementation follows architecture proposal v2. Each checkpoint records the scope, the evidence available at that revision and anything still open. A passing source scan alone does not establish application behavior.

| Phase | Deliverable                                            | Status                                         |
| ----- | ------------------------------------------------------ | ---------------------------------------------- |
| P00   | Establish the baseline on current main                 | Recorded with 26 existing screenshot failures  |
| P01   | Define ownership rules and rehearse the import rewrite | Passed                                         |
| P02   | Share session and working hours                        | Passed                                         |
| P03   | Remove cross-domain coupling                           | Passed                                         |
| P04   | Switch domain entries and their consumers              | Passed                                         |
| P05   | Organize feature projects by user task                 | Passed                                         |
| P06   | Prepare category tooling and cross-category tests      | Passed                                         |
| P07   | Switch the UI library, Showcase and consumers          | Functional checks passed, design findings open |
| P08   | Regroup backend endpoint registrations                 | Passed                                         |
| P09   | Verify the integrated tree                             | Local checks passed, design findings open      |

## P00 · Baseline

- Fetched `origin/main` and started `codex/creativo-restructure` at `3591ae1e`. This includes the changes for walk-in clients, staff navigation and multi-day waitlist offers since `48e2e680`.
- Started from 4,959 tracked files and 60 Nx projects. The frozen dependency install completed using Node 24.24.0 and pnpm 9.15.9.
- Updated the planning inventory. The customer directory is a separate task from the customer record, giving 26 target feature projects. Preserve its catalog entry, the new waitlist systems and `sweepWaitlistOffers`. The backend now has 83 exports.
- The new catalog listing uses location scope, while team uses offering prices. Place the existing shared location predicate in the domain foundation to avoid a runtime cycle between the two systems entries. The projected runtime graph then has no cycles. The three type-only groups still need checking in P04.
- Passed Nx sync, layering, all 53 project typechecks and one prerequisite uncached, both Angular template checks, unit suites, lint, styles, coverage, UI and icon inventories, AI sync and harness tests. Some tasks used Nx cache. The exact-output verification test passed uncached after removing the conflicting terminal color setting.
- Passed emulator integration, web end-to-end, CSP, App Check, bundle budgets (729,960 initial bytes), Functions and Showcase builds and the Firestore runbook. The P0 emulator suite passed in isolation. Keep build and test commands that write Functions outputs separate from emulator runs so they cannot remove the test secrets.
- **Known baseline failure.** On macOS, Showcase passed 235 tests and failed 26 light and dark screenshot comparisons on avatar, badge, button, charts, chip, list row, menu, modal sheet, modifiers, segmented control, sheet, text field and toolbar. Saved the 26 actual captures outside the worktree for comparison. No snapshots were updated. Standalone ShellCheck was unavailable locally.

## P01 · Ownership and rehearsal

- Added the [decision](decisions/2026-12-26-workspace-ownership.md), [import conventions](imports.md) and [ownership rules](domain-boundaries.md). The live tier rules remain in force until P04.
- Rehearsed the TypeScript rewrite against an isolated copy of `3591ae1e`. Of 3,443 source and support files scanned, 2,545 changed, zero on a second pass. No unresolved named imports or colliding destination files were reported. This covers the schedule step, both hours hosts, category sheet, UI elements, lazy routes and seed code. Keep the temporary transform and generated target map outside the live compiler configuration.
- Review 38 strings separately. P04 owns the Functions mock, barrel smoke test, ESLint paths and seed alias loader. P07 owns UI context metadata and generated Showcase catalog entries. Each switch must cover Nx inputs, TypeScript outputs and references, CI, lint and runbook gates, generators and path-based tests.
- Passed 565 verification tests including positive and negative domain fixtures, lint for verification tools, the existing layering check, lint-rule tests and harness checks. Runtime graph and name ownership checks remain active on the current tree. Wire them to the new entries with P04.

## P02 · Session and the weekly editor

- Moved the existing session listener and extracted `working-hours` with `desk`, `sheet` and `words` entry points. Both hosts keep their own roster access and save operation. Team has no dashboard import. The three shared editor styles live alongside the weekly editor. The generator preview included unrelated root edits and an empty component, so the new project follows the existing Angular feature configuration.
- Verified token refresh, account change and sign-out listener behavior, permissions, both hosts, successful saves, rejection and cancellation through unit and integration specs. Added a shared editor test that asserts refusal keeps the changes and cancellation does not write again.
- Passed Nx sync, layering, focused typechecks, tests and lint, both template checks, styles, harness checks, Firestore runbook, bundle guard and the full web end-to-end suite. An index-based verification test initially looked up a deleted path. Reran all 565 verification tests uncached with the moves staged and they passed.
- The initial bundle changed from 729,960 to 729,796 bytes (−164). Build metadata confirms `working-hours/src/sheet.ts` has a separate lazy chunk.
- The pilot required manual changes for CSS and test paths. The dry run handled the named TypeScript imports. Continue with the single domain switch after the helper changes. Recheck timing after the first complete domain build and coverage run.

## P03 · Shared operations and dependency graph

- Transferred the inclusive month range to `LocalDate`, the customer document key to the customer record pipeline, contact parsing to `PhoneSystem` and the staged upload path to `MediaSystem`. The callers include the storage adapter and Showcase. Added tests for boundaries, refusal, key identity and upload paths. Documented [booking replay, refusal and success](flows/booking.md).
- Passed the layering check and 60 Nx tasks for the core, booking, storage, verification tools, Showcase and their dependencies. Both Angular template checks, the web bundle guard (729,917 initial bytes) and Functions build passed. Coverage passed with 9,653 core tests and 97.9% statement coverage.
- Checked the proposed production entries after helper extraction in isolation. All static edges resolved, including re-exports. The 2,345 runtime edges are acyclic. Adding erased edges yields three groups at entry level. Errors connect booking, contracts, identity, scheduling and waitlist. Components connect booking, catalog, customers, governance, identity, loyalty, team and waitlist. Systems connect booking, catalog, customer records, governance audit, scheduling and team. Keep type-only annotations and rerun the live verifier at P04.

## P04 · Domain entries and consumers

- Switched the whole workspace to `libs/domains`. Its 12 business owners, foundation and contracts share one Nx project. The 102 explicit domain entries now have 81 export files and 21 direct targets. The loyalty catalog fixture stays with its loyalty specs. Updated coverage, seed loading, CI, port checks, layering, the constitution and generated instructions together.
- The first build exposed a 1,373,760-byte initial bundle. Re-exporting the source files within their assigned entries restored lazy phone metadata. The final initial size is 729,877 bytes, 83 below P00. No budgets or test thresholds changed.
- Passed 54 project typechecks, both template checks, the 58-project test run, 565 verification tests, lint, layering, UI, icons, styles, harness checks, the runbook, production builds, the bundle guard, P0 and 97.89% domain statement coverage. The first web run timed out waiting for an open front-desk menu to reflect revoked hours permission. The emulator confirmed the stored change. The full rerun passed with the same assertions and timeout.

## P05 · Features by task

- Moved the remaining 24 libraries under `libs/features/<task>`. All 43 public paths resolve to their task and all 74 cross-feature edges, including tests and type imports, admit a topological ordering. The profile menu reads `inbox/store` without loading the inbox page. The customer directory opens the customer record. Calendar and team management compose the shared editor.
- Checked the working routes against `3591ae1e`. All 121 relevant route properties, 36 paths and 34 dynamic imports match after applying the alias map. Updated the workspace lint glob, TS references, documentation, icon keys for lint suggestions and path-based fixtures. Corrected locale paths in the moved test helpers and the verification fixtures for the shallower folders.
- The P04 timeout recurred when the front desk reloaded immediately after the sign-in hook. Added a positive check for its signed-in schedule link before the direct navigation. No changes to application permissions, writes, browser retries or the timeout. The final web run passed all 265 tests. Keep monitoring the open-menu assertion in subsequent checks.
- Passed Nx sync, layering, all typechecks, both template checks, the workspace test and lint runs, UI and icon checks, styles, harness sync, runbook, web and Showcase builds and bundle guard. Initial web bytes remain 729,877.

## P06 · UI registry and integration hosts

- Added the [category registry and migration guide](ui-categories.md). Switched the generator code to registered paths while keeping the existing element list and generated outputs unchanged. The proposed graph is acyclic across 14 UI projects with 44 project dependencies including test support.
- Split cross-category behavior from local CSS and context specs. Ran Showcase with `--include='**/integration/ui/*.spec.ts' --reporters=verbose --skip-nx-cache` and verified six passing tests across four files. The full suites passed for Showcase (599), controls (650), patterns (883) and UI generators (95).
- Passed affected typechecks, lint, Showcase template checks, layering, `pnpm ui:check` and `pnpm icons:check`. The physical UI move follows in P07.

## P07 · UI categories, Showcase and consumers

- Moved the UI library and Showcase together. The 14 UI projects have 16 public paths and an acyclic graph. All 601 original names keep one owner. Only UI implementation code can use the added `UI_MEDIA_SLOT_ENVIRONMENT` contract. Kept the editor lazy. The regenerated index covers 136 elements and 413 demos. Transferred the changelog to the new paths so the move preserves the history of the old folders.
- Checked source declarations for all 2,741 domain exports from P00. Kept analytics helpers private by removing a redundant type re-export. Five shared fake helpers are available to tests. `PhoneSystem.parseContactPhone` replaces one standalone function.
- Loading the entire status category for a deferred gauge broke six route budgets. The deferred component now uses a private, single-component entry. Startup is 729,935 bytes, 25 below P00. Every budget and the lazy dependency guard passed.
- A clean rendering with the old catalog and changelog in an isolated copy reproduced the same 26 failed snapshots as P00. The remaining 12 differences came from the visible import and source paths. Reviewed the 19 light and dark pairs and refreshed exactly 38 Showcase snapshots with owner approval. Left web snapshots, test tolerances and timeouts unchanged.
- The P05 sign-in wait alone did not prevent the open-menu timeout. The test now follows the authenticated staff link, retaining the original session. It still checks the stored denial and the removal and return of the action. All 265 web tests passed. Direct schedule URLs remain covered by separate journeys.
- The first schedule design run found that removing the active control broke Escape. Focus now follows the working switch into the weekday editor and returns to the selected day after Back or Done. Both tests reproduced the failure first, then passed and confirmed no write on cancellation. The date and actions can wrap at enlarged text.
- The menu design run opened the translated example but waited for the English label. A language-independent browser test now verifies Enter, focus, Arrow Down and Escape in reduced motion. Gave the focusable code sample an accessible name and let the toolbar wrap. A second browser test verified the 390 px page at 200% text, down from a scroll width of 625 px. The original automated design reports retain their failures.
- Passed all 263 Showcase browser tests, the workspace unit and lint runs, 56 project typechecks, both template checks, targeted follow-up tests, styling, generated files, harness sync, runbook, layering and production builds.
- The third and final design run cleared all 202 keyboard findings and the covered-control finding. The phone video and the final captures show cancellation. It still reported 556 px of content at 390 px and 200% text before and after the steps. Eight frames measured 61–85 ms on a 4× slowed CPU. There were 24 warnings including truncated text, target size, contrast and frame timing. No waiver or timing limit changed.
- A focused mobile test with the full fixture set isolated the width to agenda cards. The name, phone and time competed for the same row. The same browser measured 556 px with the original layout and 390 px with narrow cards stacked. Retained a regression test with a seeded visit. The three design runs are exhausted. The frame findings remain open.

## P08 · Functions composition

- Regrouped six mixed factories into 12 business owners plus projections. Kept `apps/functions/src/main.ts` as the composition root. The newest waitlist sweep is included. Updated the Firestore runbook and catalog references.
- Compared all 83 registrations before and after the move using the TypeScript compiler. Handler expressions, helper bodies and the imports each handler resolves all matched after formatting. The region test now discovers and checks all 13 factory calls against the factory files and verifies that the global options come first.
- Passed 2,147 Functions tests and 567 verification tests, including the registration metadata and replay checks. Typecheck, lint, layering, build, the five-dependency server manifest, P0 and emulator integration passed. No change to collection layouts, trigger targets, callable names, indexes, permissions or runtime dependencies.

## P09a · Clean checkout findings

- Installed the frozen lockfile in a separate checkout at `6364a793`. All 56 project typechecks, 60 project test suites (25,434 tests), 63 lint targets, both Angular template checks, builds, coverage, layering, runbook, P0 and emulator integration passed. The formatting check caught one wrapped assertion in the import rule tests. Corrected it, rechecked the rule and cleaned up old wording and paths.
- The first coverage comparison varied with the inputs chosen by the property tests. Added fixed cases for separate grid overlaps, ranking usual services, equally long search tokens and an invalid sign-in transition while awaiting a code. Kept the property tests. All 9,657 domain tests now pass. Statement, branch, function and line coverage measured 97.90%, 94.64%, 98.92% and 98.82% respectively, against 97.90%, 94.61%, 98.92% and 98.82% on main.
- The follow-up typecheck, lint, formatting of the changed specs, layering and verification tests passed. Browser checks and the final handoff follow in P09.

## P09 · Integrated verification and handoff

- The clean sequence at `6364a793` took 15 minutes 49 seconds across 29 checks, excluding installation. Web passed 266 browser tests and Showcase passed 263, with zero skips, flaky tests or failures. P0, emulator integration, the Firestore runbook, CSP and App Check passed. The checkout remained clean.
- After P09a at `d8a5bebc`, reran formatting, typechecks, both template checks, tests (25,438 total), lint, layering, harness checks, all three production builds and bundle guards. All passed. The only differences among 1,439 browser files were the timestamps in the two service worker manifests. The Functions bundle, package manifest and lockfile matched byte for byte.
- Reconciled all 4,959 original paths against the 5,095 tracked files and 63 projects. The worklist records 3,467 moves, 1,451 paths retained, 27 consolidated configs, eight tier entries replaced and six endpoint files regrouped. It also accounts for 177 additions. No case collisions. No old imports remain in active code. Historical references, deliberate negative fixtures and the checks that reject retired names remain.
- The [public import policy](imports.md) covers 175 exact paths (102 domain, 43 feature, 16 UI, 11 infrastructure, two shared and one configuration). Showcase has three app-private patterns. Rechecked the [domain boundaries](domain-boundaries.md), [UI categories](ui-categories.md), 2,741 original domain exports, 601 original public UI names, 121 route properties and 83 registrations. No runtime cycles. All 56 previous feature loading points map to 55 outputs. The two editor references share one lazy sheet. Initial web bytes fell from 729,960 to 729,935.
- ShellCheck, secret scanning and hook checks passed. The audit found two low and nine moderate dependency advisories. No high or critical findings. No dependency update or schema change was needed.
- **Open evidence.** The three P07 design reports retain their original failures and warnings, including eight frames over 50 ms under 4× CPU slowdown. The follow-up keyboard and phone layout tests passed. Hosted CI and PR checks are pending. Nothing was pushed, deployed or released.

### Local checkpoints

| Phase | Revision        | Scope                             |
| ----- | --------------- | --------------------------------- |
| P00   | `a0c9293b`      | Baseline from `3591ae1e`          |
| P01   | `efc0558c`      | Decision and boundary checks      |
| P02   | `5144d772`      | Session and working hours         |
| P03   | `171435f1`      | Shared operations                 |
| P04   | `b812882d`      | Domain entries                    |
| P05   | `71b273b0`      | Feature ownership                 |
| P06   | `564ac411`      | UI tooling and test hosts         |
| P07   | `621ec179`      | UI and Showcase categories        |
| P08   | `6364a793`      | Functions registration groups     |
| P09a  | `d8a5bebc`      | Clean checkout findings and tests |
| P09   | This checkpoint | Final evidence                    |

## F01 · Dependency audit follow-up

- At `c10b1d05` the full audit reported two low and nine moderate findings across UUID, OpenTelemetry Core, glob, minimatch and Hono. Scoped the fixes to the affected parents, removed the obsolete foreground-child override and retired both historical audit exclusions. All new versions passed the one-week age check. No top-level version changed.
- Installed the frozen lockfile. Both `pnpm audit` and `pnpm audit --prod` reported zero findings without exclusions (1,876 full dependencies, 402 production). The CSP smoke run through the Hosting, Firestore, Auth, Functions and Storage emulators passed. Nx sync and the five-dependency Functions manifest passed. The optional Angular WebAssembly parser still reports its existing peer version warnings during lockfile resolution.

## F02 · Design and accessibility follow-up

- In Showcase the sample preferences follow the filter in the layout and the Tab order. The sidebar, examples and page navigation reserve room for each target. The in-context menu example reflows at 200% text. The replay now waits for the first item in its own menu in either sample language.
- Reviewed the shared navigation and spacing changes on all 21 pages in light and dark. Replaced the 42 baseline images with the reviewed Chromium captures. The full Showcase suite passed all 264 tests, including all 42 screenshots, with no failures, flaky cases or skips. Screenshot tolerances and web baselines are unchanged.
- The Showcase menu check went from 15 failures and 152 warnings to zero failures and two timing summaries (16.7 ms at the 95th percentile on each viewport). No hit target, reading order or clipped text warnings remain there. The run is `showcase-controls-menu-20261226T142626Z`.
- Schedule view options now reserve separate 44 px targets. On narrow stacked agenda cards, long contact details and notes wrap, with the original single-line default elsewhere. The weekly hours editor prepares the controls in stages and retains the weekday, its switch and the day buttons while navigating. Turning a day off saves no shifts or breaks. The visit, block and hours editors share `SHEET_STAGED` and `climbStages` through `@creativo/ui/layout-and-organization`.
- The first schedule run (`web-staff-schedule-20261226T142246Z`) eliminated the eight slow frames but exposed missing names on offscreen days. Dropped the layout optimization that hid them. The next run (`web-staff-schedule-20261226T143752Z`) cleared the keyboard, target and enlarged-text checks. It reported one 51 ms phone frame and eight axe results for the same date-label mismatch. The four existing dark-theme warnings concern the separate sliding marker. The selected date uses dark ink on the orange marker (6.16:1, verified by `accent-label.spec.ts`). No waiver changed.
- Restored the original visually hidden date names and separated closing the menu from mounting the weekly sheet. In a subsequent temporary browser profile through the CSP smoke wrapper, Chromium exposed all 91 spoken dates on both viewports. Selecting the farthest date by keyboard worked. Three open, edit, return and dismiss cycles per viewport restored focus and recorded no frames over 50 ms at 4× CPU slowdown. The probe used the local demo catalog. The design report still describes the earlier revision because the Creativo design skill limits a task to three design runs.

## F03 · Regression checks across callers

- At `9f2c8fc5` the full unit run found three team-member tests pressing weekdays while the sheet was still opening. Their shared helper now waits for Monday in the real staged editor. All 309 team-management tests and the project typecheck passed. The save, activation and refusal assertions are unchanged.
- The web keyboard test now asserts the initially offscreen date becomes current after Enter using Playwright's retrying attribute checks. The web typecheck and uncached lint run across all 63 projects passed.
- The production web, Functions and Showcase builds and bundle guard passed. The initial web bundle is 729,935 bytes. Domain coverage passed across 9,657 tests.

## F04 · Shared view switch in appointments

- The full web run also covers the customer appointments switch. It uses the same icon-only segmented control as the staff schedule. The regular option's width grew from 42 to 44 px.
- Reviewed the calendar and list in both themes. Every changed pixel in the four 1280 × 720 images fell within the switch and its shadow (x 591–688, y 4–50). Updated only these four web baselines from the captured images, with no change to screenshot thresholds or fixtures.

## F05 · Local verification after the fixes

- Rechecked the branch at `4c0b539c`. The uncached workspace test run passed all 25,440 tests across 60 projects. Web passed 267 browser tests, including all 131 accessibility cases, the two staff reflow tests, all 11 team-member tests and the four appointments captures. Showcase passed 264. Both suites finished with zero failures, flaky cases or skips.
- Across F01–F04, Nx sync, formatting, output directories, 56 typechecks and their inputs, both template checks, lint, styles, layering, UI, icons, harness, domain coverage, the Firestore runbook, all three production builds and the bundle guard passed. P0, emulator integration, all 12 CSP smoke tests and App Check passed with the updated dependency tree. Full and production audits were clear without exclusions.
- **Verification limit.** The most recent formal staff audit still records eight date-label findings and a 51 ms frame from before the final fixes in F02. The subsequent accessibility tests and six targeted browser cycles passed. The three-run limit in the Creativo design skill precluded a further formal audit. Browser checks used Chromium. No hosted CI, push, release or deployment was performed.
