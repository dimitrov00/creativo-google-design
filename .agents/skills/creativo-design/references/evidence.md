# Evidence and completion

Use this reference to select validation and report what is actually known.
The [operational gate](../../../../docs/architecture/CURRENT-STATE.md) and
[accessibility contract](../../../../docs/accessibility-conventions.md) own
commands, thresholds, waivers and runner behavior. Resolve project targets through
Nx; do not guess flags or treat source inspection as runtime verification.

## Match evidence to the change

| Change                                 | Evidence to obtain                                                                                                       |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Angular/template behavior              | Relevant project type/template checks and focused behavior tests; `typecheck` alone does not inspect templates           |
| Element API/docs/example/token changes | Existing generated-file and icon checks, relevant project tests, template/build checks                                   |
| Layout/hierarchy/context               | Actual relevant narrow/intermediate/wide and light/dark states; inspect long/localized text and enlargement              |
| Forms, menus, sheets and navigation    | Keyboard path, accessible names, initial/returned focus, Escape/cancel/retry, and browser history where relevant         |
| Touch/gestures                         | Coarse-pointer access, no hover-only critical action, alternative control, scrolling and interruption                    |
| Motion                                 | Forward/reverse/rapid changes, reduced motion, stable final state and measured representative interaction                |
| Heavy surfaces                         | Existing bundle/lazy-route budgets and interaction evidence; inspect pending feedback, DOM identity and layout stability |
| Harness itself                         | Harness integrity and paired behavioral evaluation; generated parity does not establish design quality                   |

Useful existing template checks are `pnpm nx run web:typecheck-templates` and
`pnpm nx run showcase:typecheck-templates`; project build/test/lint targets are
selected from resolved configuration. Run the required checks for the changed
contract, then broaden only for new failures or unresolved concerns. Do not add a
test that only repeats a CSS declaration or a documentation sentence.

## Use the existing design check correctly

For a substantive UI change/review, use the existing `design:check` or
`design:check:showcase` orchestration documented in the accessibility guide. Its
wrapper arranges builds, emulators and locking; replacing it with the bare
`web:design-check` target loses that setup. Follow the repository's approved
wrapper/Nx policy rather than inventing another runner.

Provide explicit replayable interaction steps and the correct route/role/data.
Steps leave stored data as found. `steps=none` is only for a genuinely static
case and omits frame measures. Preserve the machine-wide lock and port discipline.
At most three runs that actually check something are allowed per task; exit 75
means nothing was checked. Follow the documented handling for other setup failures.

Report failures your change causes and fix them. A false alarm or established
baseline defect needs evidence, not a silent workaround. New decided waivers need
the existing owner ruling process. Preserve warnings and their meaning: a warning
is not a pass on the corresponding qualitative requirement.

Inspect the emitted `report.md`/`report.json`, screenshots and interaction video
under `dist/design-check`. Record the actual artifact paths, roles, steps, warnings
and waivers. Do not report a command as passed merely because it was launched.

## Know what remains unverified

The current design-check is Chromium-based. Phone emulation does not establish
Safari/iPhone behavior. Accessibility-tree names are not actual screen-reader
testing; composite arrow-key behavior, non-text contrast and several spatial
estimates need targeted review. The full browser runner is not established as a
CI gate merely because its unit tests run there.

Use existing/approved WebKit coverage when available and actual Safari/iPhone
review for affected keyboard viewport, gesture or platform APIs. Playwright's
WebKit is distinct from branded Safari.
[Browser limits](https://playwright.dev/docs/browsers#webkit)

Evaluate applicable [WCAG 2.2](https://www.w3.org/TR/WCAG22/) criteria with the
repository's stricter rules where present. Axe is partial evidence; an accepted
waiver is not a claim of full conformance. Bundle size and long frames are useful
proxies, not field INP or end-user task success. Without a browser or profiler,
state the specific unverified claims and complete the checks that are available.

## Review and report

An evidence report can be a short paragraph for a small change. For consequential
work, record the task/role, reused pattern, meaningful alternative and rationale,
changed states/contexts, checks and artifacts, remaining defects and limits. Judge
whether the person can complete and recover from the task; inspect hierarchy,
optical alignment and consistency at actual size. Avoid a single self-assigned
“Apple-like” quality score.

Update relevant Showcase examples and current contracts. Do not treat the
historical design plan's completed stages as proof of this candidate's performance.
Harness evaluation protocol and records belong to the maintainer's
[harness guide](../../../../docs/ai-harness.md); owner blind grading is separate
from automated integrity, and implementing agents must not read hidden outcomes
or evaluation history during an evaluation run.
