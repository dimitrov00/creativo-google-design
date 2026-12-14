---
name: creativo-design
description: Design, implement or review Creativo UI hierarchy, journeys, component behavior, responsive layouts and motion. Use for meaningful interface changes, not pure domain/schema work, test infrastructure or trivial copy fixes.
---

# Creativo design engineering

Make the person's task clear, the interaction understandable and the composition
precise using the existing Angular/CSS design system. Scope the work to the user's
request; a small improvement needs a small decision and evidence trail.

## Authority and reference order

Follow the user's task, [repository constitution](../../../AGENTS.md), accepted
owner rulings and current component contracts. Web semantics and accessibility
requirements constrain visual choices. Design inspiration follows this order:

1. Apple HIG and SwiftUI's composition principles.
2. OpenAI and Codex interfaces: the owner's preference for clarity and restrained,
   aesthetic presentation.
3. Google Antigravity and other relevant references when they resolve a specific
   question.

Translate useful principles into Creativo. This order does not authorize copying
assets, changing the stack, weakening accessibility or overruling product
decisions. Code shows current behavior; a historical proposal is not proof that
its implementation or evaluation is complete.

## Work from the task to the evidence

1. **Frame the job.** Identify the person/role, goal, current context, important
   action and recovery path. Distinguish a visual adjustment from a changed
   interaction. Preserve existing work and the requested scope.
2. **Discover locally.** Find relevant entries in
   [the element index](../../../docs/ui-elements.md), then read the selected
   component's API, current Showcase example and closest product use. Before
   editing, read the matching [Angular rule](../../../.claude/rules/angular-ui.md)
   and, for display wording/models, the
   [presenter rule](../../../.claude/rules/presenters.md). Read only relevant
   sections of [styling](../../../docs/styling-conventions.md) and
   [accessibility](../../../docs/accessibility-conventions.md).
3. **Resolve the actual decision.** Reuse the existing pattern when it fits.
   Compare alternatives when navigation, behavior, reuse or accessibility is
   consequential. Use the reading map below instead of loading every reference.
4. **Compose and implement.** Cover the relevant loading, empty, error, busy,
   disabled and success states; labels, focus, cancellation and retry; available
   space and input methods. Keep domain decisions in ECS systems and wording in
   presenters. Use existing controls, semantic tokens and documented CSS hooks.
5. **Observe the result.** Run appropriate Nx/static checks and exercise changed
   behavior in the browser. Inspect actual narrow/wide and theme states when
   affected. If a capability is unavailable, state which claim remains unverified.
6. **Close the loop.** Report the change, consequential rationale, reused pieces,
   checks actually run, evidence and remaining limits. Update the owning contract
   or example when its behavior changed; do not copy product knowledge into this
   skill.

## Read only what the decision needs

| Need                                                                        | Reference                                          |
| --------------------------------------------------------------------------- | -------------------------------------------------- |
| A journey, hierarchy, control choice, contextual appearance or reusable API | [Composition](references/composition.md)           |
| Motion, gestures, asynchronous feedback or symbol effects                   | [Motion and symbols](references/motion-symbols.md) |
| An unresolved external pattern, current product reference or Mobbin request | [Research](references/research.md)                 |
| Selecting checks, reviewing evidence or stating what is complete            | [Evidence](references/evidence.md)                 |

Pure ECS math, schema-only edits, a presenter-spec repair, flaky E2E infrastructure
or a spelling correction do not need this design workflow merely because a file
is under a UI path. Explicit invocation still uses the smallest relevant part.

If native skill discovery is unavailable, read this file directly from
`.agents/skills/creativo-design/SKILL.md` and follow the same reading map. No
particular model, reviewer agent, browser provider or research integration is
required. Without browser evidence, do not claim visual or interaction acceptance.
