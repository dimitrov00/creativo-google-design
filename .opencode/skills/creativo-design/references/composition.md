# Composition and context

Use this reference when deciding how a task becomes a screen, flow or reusable
control. The [element index](../../../../docs/ui-elements.md),
[styling conventions](../../../../docs/styling-conventions.md) and relevant
[owner decisions](../../../../docs/design-research/decisions.md) own concrete
contracts and values.

## Make the information structure explain the task

Identify what the person needs to understand, decide and do. Place related
information together through alignment, whitespace and separators before adding
surfaces. Use type roles, order and proportion to express hierarchy; color and
decoration must earn their place. Keep useful content visible and move secondary
detail into disclosure only when its reduced visibility is acceptable.

Treat navigation as destinations and toolbars as actions on the current context.
A route link is not an ARIA tab because a native reference calls it a tab bar.
Retain browser history, deep links and the product's
[role-aware homes](../../../../docs/architecture/decisions/2026-11-25-role-aware-homes.md).
Use an existing sheet for a bounded contextual task; choose a fuller destination
when duration, complexity or navigation demands it. A photograph of a native
screen cannot settle the product's information architecture.

## Choose semantics, then compose presentation

| Decision                                           | Owner                                              |
| -------------------------------------------------- | -------------------------------------------------- |
| Navigate, act, toggle, select, disclose or destroy | Native element and explicit control API            |
| Eligibility and domain state                       | ECS system result                                  |
| Importance and destructive meaning                 | Caller-supplied semantic inputs                    |
| Placement, grouping and available space            | Existing container, slots and CSS layout           |
| Surface-dependent ink, material or density         | Documented scoped CSS custom properties/attributes |
| Busy, selected, expanded and invalid state         | Control behavior and actual ARIA semantics         |
| Input modality and accessibility preferences       | CSS preferences and behavior where needed          |

Existing mechanisms already cover much of this:
[button](../../../../libs/ui/controls/src/lib/button/button.ts) has independent
style/role/size axes;
[sheet-header](../../../../libs/ui/patterns/src/lib/sheet-header/sheet-header.css)
and [modifiers](../../../../libs/ui/modifiers/modifiers.css) provide control
backdrop context;
[media-card](../../../../libs/ui/controls/src/lib/media-card/media-card.css)
owns its caption presentation; the
[page action bar](../../../../libs/ui/patterns/src/lib/page-action-bar/page-action-bar.ts)
provides placement slots.

For example, saving from a sheet header and from a content action area can use
the same button and busy behavior. Its container supplies placement/backdrop;
its caller supplies meaning/prominence. A separate component per context would
duplicate responsibility. Do not infer semantic meaning from ancestor selectors
or add a global design-environment service to solve local presentation. The one
exception is ruled: a hierarchical environment that only design-system
containers provide and design-system elements read, so an element takes its
look from where it stands while its caller keeps meaning (role, primary,
selection) ([contextual styling](../../../../docs/architecture/decisions/2026-12-15-contextual-styling.md)).
It is built in phases; until an element's phase lands, follow its current
contract.

In cards and rows, make the main action and any secondary control unambiguous;
avoid nested interactive elements. In forms, bind labels and errors to fields.
For dialogs/sheets, specify initial focus, cancellation, Escape and focus return.
For menus, verify keyboard operation and a discoverable route to essential
actions. Hover is an enhancement, not the only way to find an action.

An anchor has no native `disabled` behavior. Follow the actual chosen control's
contract and verify pointer/keyboard activation; do not infer disabled semantics
from its appearance or a general documentation statement.

## Adapt without losing context

Use the established breakpoint/container policy for the job. Check narrow,
intermediate and wide space, long Bulgarian/English labels, enlarged text,
keyboard visibility and appropriate light/dark/preference states. Let content
reflow before reducing legibility or hiding essential controls. Preserve stable
DOM identity and focus as presentation changes.

Show the changed control in the contexts that expose its contract: content/bar,
media/opaque surface, or a nested popover that resets inherited context. Avoid
testing every possible combination when a few representative pairs resolve the
risk.

## Extend only for a demonstrated need

- A variant expresses a distinct semantic or behavioral need, not a feature name.
- A token expresses a reusable role, with theme/preference behavior; inspect
  existing tokens before adding one.
- A pattern extracts repeated composition or substantial interaction complexity.
- A new DS element follows the owner's decision boundary in the
  [Angular rule](../../../../.claude/rules/angular-ui.md).

Update the current contract and a runnable Showcase example together. The
[element-docs ADR](../../../../docs/architecture/decisions/2026-12-09-element-docs-beside-the-element.md)
remains a three-page pilot until its owner review permits expansion. Do not turn
routine product work into an unrequested documentation migration.
