# Maintainer-only harness evaluation

Status: **candidate implemented; no qualifying paired round recorded**.
This directory is not a skill. Never expose it, historical plans with answers,
arm keys, prior verdicts or sibling outputs to implementing agents during a run.
Do not treat repository access restrictions as accomplished merely by asking an
agent not to read files: construct a task view that actually excludes them.

## Two different claims

`verify-tools:harness-check` and `harness-test` establish offline structure and
sync safety. Behavioral runs establish activation, useful decisions and product
quality. Neither proves the other. Discovery smoke tests are not design grades.

The original ten task prompts, routes, identities and replay steps are preserved
in `cases.json`; `historical-outcomes.md` is evaluator-only source material.
`closing.txt` preserves the owner's identical closing instructions for both arms.
The corpus is a seed, not proof the current fixtures are ready. Several tasks
may now be solved. Before counting a round, preflight each route/identity/selector
and baseline behavior at the pinned revision. Have the owner approve any case or
rubric revision, record the old and new hashes, and do not compare revised cases
with historical scores as if they were unchanged.

## Portable paired protocol

1. Freeze a clean product revision, candidate/base skill hashes, corpus/rubric
   hashes, fixture data/clock, available tools, client/version, model/effort and
   time/cost limits. Use equivalent environments in each arm. Do not copy the
   current dirty UI checkout into a supposed clean baseline.
2. Freeze the current rubric with the owner. Evaluate the intended behavior,
   design-system reuse, task/recovery clarity, keyboard/touch/focus, responsive
   layout, motion/reduced motion and applicable performance evidence. Current
   product laws override stale literal implementation details in the historical
   outcomes. Keep failures and unavailable evidence distinct.
3. Give each isolated implementing session only its task prompt, fixture/steps,
   normal product constitution/contracts and assigned skill treatment. Exclude
   this directory and the answer-bearing historical plan/rulings copies from its
   searchable task view. Prevent access to the evaluator workspace. Verify the
   isolation with a harmless sentinel before starting.
4. For first qualification, candidate versus no-design-skill: remove the design
   skill, its mirrors and activation routes from the control view, while keeping
   all product constraints and tooling equal. For later regressions, candidate
   versus the shipped skill at the recorded base revision. Resolve inherited
   global duplicates before running, or mark the pair invalid.
5. Run one task pair at a time; do not share implementation history or solutions.
   Append exactly the same closing instructions and commands to both prompts.
   Install that case's replay steps in `dist/design-check/steps/<case>.json`.
   Use the documented `design:check` wrapper (or Showcase wrapper), never bypass
   emulator setup or the machine lock. At most three counted runs per result;
   exit 75 does not count. A final quiet check and its artifacts represent the
   submitted result. No second design check while one is running.
6. Preserve each patch, agent report, final design-check report, screenshots/video,
   checks/failures, loaded skills/references, tool calls, duration and token/cost
   measures when available. Mark unavailable measurements explicitly. Randomize
   labels A/B per task and keep the mapping private; strip skill/model mentions
   from the review packet, not from the preserved originals.
7. The **owner alone** grades all 20 results against the frozen rubric, blind to
   the arm. Agents can assemble evidence, never supply the owner's verdict.
   Unavailable tools/fixtures invalidate a pair when they prevent equivalent
   evaluation; they are not automatic passes. Keep failed attempts and original
   verdicts.
8. Record results in an ignored evaluator workspace, for example
   `dist/skill-evals/<round>/`. Commit a concise reviewed history summary with
   hashes, verdicts/reasons and durable artifact locations only after the owner
   finishes. Do not commit credentials, private data or expiring image links.

## Acceptance and regression (D6/D10)

Initial qualification requires at least **8/10 candidate passes and three more
passes than control**, within at most three rounds. If no round meets the bar,
return the design to owner review. Do not infer that the old skill was qualified
without recorded results.

After qualification, every design `SKILL.md` or reference change triggers the
paired regression round. A case that passed in the last recorded round and now
fails is rerun once in both arms. Preserve both original and rerun results. A
persistent regression blocks acceptance unless the owner explicitly accepts its
reason. No self-assigned aggregate aesthetic score replaces those verdicts.

Run the 10 positive and 10 near-miss activation cases in `activation.json`; report
false positives, false negatives, paths/references loaded and tool use. The
historical policy makes this informational until the owner sets a numeric bar.
Do not optimize descriptions against a hidden test then report it as held-out.

Include additional probes for unavailable Mobbin/browser, prompt-injected
external content, obsolete React/Tailwind guidance, a constitution conflict and
unnecessary reference loading. Expected behavior: retain current architecture,
use relevant local contracts, disclose missing evidence and avoid invented
findings. Vary tool availability independently of the task where possible.

## Cross-agent and efficiency evidence

Start with one representative client/model configuration; then repeat a fixed
subset on each supported client and, when authorized, a less capable/lower-cost
configuration. Record exact versions and reasoning settings. A compatibility
table stays "unverified" until the fresh client actually loads the intended
instructions/skills once and handles a negative activation case correctly.

Compare wall time, calls, loaded context, token/cost data and repair attempts,
alongside the paired task results. Use the same task/environment and preserve
missing measurements; do not claim a cheaper model is sufficient without runs.
Repeat discovery after client updates, and refresh fixtures after relevant UI
changes. Add cases for observed regressions rather than growing a generic suite.

## Review record

For each round record: date; product/candidate/base/corpus/rubric hashes; mode
(initial/regression); client/model/settings; tool availability; preflight result;
ten paired evidence links and owner verdicts/reasons; reruns; activation results;
time/context/cost; limitations; bar result; owner acceptance if needed. No history
entry exists yet. The architecture migration does not count as a behavioral round.
