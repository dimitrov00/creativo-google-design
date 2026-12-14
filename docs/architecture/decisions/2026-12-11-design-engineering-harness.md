# A small, portable design engineering harness

Date: 2026-12-11. Status: accepted for implementation by the owner's request to
start the harness and proceed. Behavioral qualification remains pending.

## Context and evidence

Creativo already has Angular standalone components, ECS domain boundaries, custom
`--sys-*` CSS tokens, semantic modifiers, an icon registry and a Showcase. The
relevant contracts are `AGENTS.md`, `.claude/rules/angular-ui.md`,
`docs/styling-conventions.md`, `docs/ui-elements.md`, `libs/ui`, and
`apps/showcase/src/app`. A parallel design system would duplicate those contracts.

The previous harness had eleven canonical skills, four partial compatibility
copies, a stock Nx plugin for Claude, and CI commands/helper agents written for
Nx Cloud despite `.github/workflows/ci.yml` running GitHub Actions without an
Nx Cloud integration. Package-linking advice also conflicted with sanctioned
`tsconfig.base.json` source aliases. The old sync replaced mirror directories
and did not establish safe ownership of local changes.

The approved investigation also found useful engineering skills and enforced ECS
rules. These remain; "unrelated to design" is not grounds for removal.

## Decision

Keep one `creativo-design` skill with four on-demand references: composition,
motion/symbols, research and evidence. Use the existing name rather than the
historical `/design-skill` proposal. Apple is the primary design reference,
OpenAI/Codex second, Antigravity third. Product context, web semantics and
accessibility constrain the adaptation. No new framework, styling package,
animation dependency or proprietary asset is introduced.

Use `.agents/skills` as canonical source. Generate complete compatibility copies
from an ownership manifest; reject modified or unowned destinations. Keep the
constitution's byte-identical Claude adapter and existing scoped rules. Avoid a
path migration with no behavioral benefit. Keep other client mirrors until
actual discovery tests justify removing them.

Use project-local Nx MCP configuration for Claude in place of its stock plugin;
preserve permissions and unrelated launch settings. Other existing MCP entries
remain. Update Gemini's obsolete context setting to `context.fileName`.
The installed Nx launcher delegates to `nx-mcp@latest` through the package
manager; this preserves the previous external runtime dependency rather than
making MCP reproducible or offline. Local source inspection verified that
behavior after the help command's cache write was sandbox-blocked. No dependency
was installed. Direct Nx CLI use is the supported fallback; pinning an MCP runtime
is a separate dependency decision.
Retire the Nx Cloud helper and keep thin monitoring command adapters to the
GitHub Actions skill. No global capability, permission or credential is changed.

The existing design-check orchestration wrappers remain valid task entry points:
their build/emulator/lock setup cannot be replaced with a bare inner Nx target.
New harness tooling is exposed through Nx. CI verifies structure without an
expensive live-browser or external-model dependency.

The portable evaluation protocol replaces the old Claude-desktop-only runner and
Anthropic viewer requirement, not the owner's D6/D10 blind verdicts or acceptance
bar. Candidate installation is not qualification. Hidden outcomes and review
history live outside skill discovery and implementing-agent task views.

## Cleanup inventory

Paths below are relative to the repository unless marked external. Mirrored
versions have the same disposition as their canonical source.

| Asset                                                                | Classification                  | Evidence and migration                                                                                                                                                |
| -------------------------------------------------------------------- | ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AGENTS.md`, `CLAUDE.md`, `.claude/rules`                            | KEEP / REFINE                   | Enforced ECS laws and parity test remain; add brief design routing and wrapper clarification                                                                          |
| `creativo-design`                                                    | REFINE                          | Existing UI contracts are reusable; replace broad prose with one workflow and four bounded references                                                                 |
| `add-feature-screen`                                                 | REFINE                          | Screen routing/DI conventions valuable; delegate design to the canonical workflow                                                                                     |
| `add-ecs-vertical-slice`, `firestore-schema-change`                  | REFINE                          | Preserve non-UI engineering workflows and current source paths                                                                                                        |
| `nx-workspace`, `nx-run-tasks`                                       | REFINE                          | Match installed targets, scoped reads and repository wrappers                                                                                                         |
| `nx-generate`, `nx-plugins`                                          | MERGE                           | Plugin choice belongs to the generator workflow; remove second discovery entry                                                                                        |
| `link-workspace-packages`                                            | REPLACE guidance                | Distinguish aliases from actual named packages; no blanket alias ban                                                                                                  |
| `nx-import` and its six references                                   | REMOVE from discovery           | No import/migration task or internal callers found; generic Next/Vite/Gradle guidance irrelevant to routine work. Recover from Git if a future migration is requested |
| `monitor-ci`, old scripts/reference                                  | REPLACE / REMOVE                | No Nx Cloud CI integration; use GitHub Actions identity, state and logs                                                                                               |
| Four `/monitor-ci` command/prompt adapters                           | REFINE                          | Preserve user invocation paths; delegate rather than duplicate workflow                                                                                               |
| Codex/Cursor/OpenCode/Copilot CI helper definitions                  | REMOVE                          | Only old monitor workflow uses the one-call helper; remove Codex registration too                                                                                     |
| Claude Nx plugin declaration                                         | REPLACE                         | Cached plugin contributes overlapping six skills and MCP launcher; full canonical mirror plus local Nx MCP preserves relevant capability                              |
| Other client skill mirrors                                           | KEEP / REFINE                   | Same-path links preserved; ownership manifest/test covers all copies; defer removal until runtime discovery tested                                                    |
| `.gemini/settings.json`                                              | REFINE                          | Current official context schema; existing MCP retained                                                                                                                |
| `.claude/launch.json`, deny permissions, unrelated sandbox allowance | KEEP                            | Useful or outside demonstrated cleanup need; no speculative permission changes                                                                                        |
| `tools/ai/sync-harness.mjs`, parity tests                            | REPLACE / REFINE                | Bounded ownership-safe sync, metadata/link checks and failure fixtures                                                                                                |
| `docs/designs/creativo-design-skill.md`                              | KEEP historical / REFINE status | Preserve owner rulings and provenance; point current discovery/evaluation to maintained homes                                                                         |
| Existing Showcase, lint, design-check, generated indexes             | KEEP                            | Extend actual contracts rather than duplicate runners/catalogs                                                                                                        |
| Global skills/plugins/settings                                       | DEFER (external)                | Read-only inventory only; possible inherited duplicates require client observation and owner action                                                                   |

## Alternatives and costs

One enormous instruction file would reduce discovery work but load irrelevant
context on every task. Many specialized UI agents would add routing and review
cost without evidence of better outcomes. One skill plus references is smaller.

Symlinks avoid copies but complicate packaging, Windows and trust boundaries.
Native shared discovery alone is attractive once supported installed versions are
verified. Generated copies cost committed bytes and require sync, but are
explicit, testable and work with the existing clients. Ownership checks prevent
sync from destroying user-managed content; they are not a concurrent filesystem
transaction or a security boundary against a malicious local process.

Moving all scoped rules out of `.claude` would look neutral but require adapter
machinery. Keeping their location while documenting direct reads preserves one
source. Keeping Nx's plugin would allow upstream improvements but retain duplicate
and conflicting stock instructions; relevant upstream changes can be reviewed
deliberately instead.

## Verification and rollout

1. Consolidate canonical skills and explicit adapters; remove obsolete invocation
   paths in the same migration. Preserve unrelated dirty product work.
2. Verify metadata, local links, mirror parity, safe synchronization, constitution
   parity and CI wiring with Nx. No installation or application rewrite.
3. Qualify fresh client discovery and paired design outcomes using
   `tools/ai/evals/README.md`; record limitations until evidence exists.
4. Improve contextual Showcase examples and focused WebKit coverage only against
   concrete product needs and stable fixtures. Do not claim these delivered by
   a documentation/tooling migration.

Acceptance for the implemented foundation: nine coherent skills, no retired
discovery paths, unchanged ECS/stack constraints, complete generated mirrors,
working offline integrity/safety tests, preserved invocation/MCP capability and
documented portable evaluation. Acceptance for design effectiveness additionally
requires the owner-reviewed paired results. The [harness guide](../../ai-harness.md)
owns ongoing maintenance and client limitations.

## Primary references checked during investigation

- [Agent Skills specification](https://agentskills.io/specification): portable metadata and progressive disclosure.
- [Claude skills](https://code.claude.com/docs/en/skills), [Codex skills](https://learn.chatgpt.com/docs/build-skills), [Gemini skills](https://geminicli.com/docs/cli/skills/), [Gemini context](https://geminicli.com/docs/cli/gemini-md/): discovery differs by client/version.
- [Antigravity skills](https://antigravity.google/docs/skills/) and [customization discovery](https://antigravity.google/docs/customization-discovery/): compatibility must be smoke-tested; a later fetch of the skills page failed during implementation.
- [Apple HIG](https://developer.apple.com/design/human-interface-guidelines), [SwiftUI identity/composition](https://developer.apple.com/videos/play/wwdc2021/10022/): transfer reasoning, not native APIs/assets.
- [OpenAI UI guidance](https://developers.openai.com/plugins/concepts/ui-guidelines): useful restraint and hierarchy guidance for ChatGPT plugin surfaces, not a universal product specification or a reason to import its library.
- [Mobbin MCP](https://docs.mobbin.com/mcp/introduction): optional authenticated research; official capability documentation is distinct from live account verification.

Checked 2026-12-11. The browser inspection of OpenAI's current product surface
failed; no unobserved screenshots or authenticated interactions are claimed.
