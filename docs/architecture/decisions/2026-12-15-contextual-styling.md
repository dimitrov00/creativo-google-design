# An element takes its look from where it stands (2026-12-15)

> **Status: RULED by the owner on 2026-12-15**, who took every
> recommendation of the [contextual styling plan](../../designs/contextual-styling.md)
> (its § 8). The plan holds the research, the table for each element, the
> containers, the showcase and the order of work. This record holds what was
> decided.

## The problem

A design-system element's look is written out at every use. The same back
button carries `uiButtonStyle="bordered" uiTint="neutral"
uiControlSize="regular" [uiIconOnly]="true"` and an `aria-label` in each of
its 17 bars, and the action bars, notices, list rows and section headers
each have a recipe copied by hand. Three notice actions break the notice's
own rule. A container that should restyle what stands in it either cannot
(`ui-media-card` promises an on-media look it does not give) or reaches into
it with ancestor selectors. A theme cannot speak of «toolbar buttons» at
all.

SwiftUI solves this with the environment: a container says where its
content stands, and an element's `.automatic` style resolves from it.

## Decisions

| #   | Question                          | Ruling                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| --- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | The mechanism                     | A hierarchical environment through Angular DI. Design-system containers provide a `UiEnvironment` (where the content stands, what is behind it, prominence, and any style a caller set for the subtree); elements resolve their look in TypeScript and stamp it on the `data-*` attributes their CSS already reads. CSS inheritance keeps carrying font, ink, glyph size and the bars' backdrop. Container style queries wait (see «Not decided here»). |
| 2   | The default style                 | `uiButtonStyle` and the other style inputs default to `automatic`. Plain content keeps `borderedProminent`.                                                                                                                                                                                                                                                                                                                                             |
| 3   | Where the button lives            | A new library, `libs/ui/button` (`@creativo/ui/button`), below `patterns`, holding `uiButton`, `uiBadge` and `ui-progress-view`. `ui-alert` and `ui-toast` then draw the one button instead of their own.                                                                                                                                                                                                                                               |
| 4   | Forms                             | A form is a context: `form[uiForm]`, a directive on the native `<form>`, not a wrapper. Its new looks are seen on the showcase's Contexts page before a screen adopts them.                                                                                                                                                                                                                                                                             |
| 5   | Labels                            | A new element, `ui-label` (≙ `Label`): in a bar it shows its glyph and keeps its title as the accessible name.                                                                                                                                                                                                                                                                                                                                          |
| 6   | The avatar's sizes                | `tile` (64) and `extraLarge` (112) move off `uiControlSize` to their own input, `uiDisplaySize`, which wins over the context's size. `uiControlSize` takes the shared scale only, everywhere.                                                                                                                                                                                                                                                           |
| 7   | Element pages                     | The element-docs record gains a named field, `contexts`, generated from the element's context table, with one example per page.                                                                                                                                                                                                                                                                                                                         |
| 8   | iOS 26 looks                      | Deferred. Whether the bars and the alert move toward iOS 26 (glass groups, capsule answers) is a separate call after the zero-pixel migration.                                                                                                                                                                                                                                                                                                          |
| 9   | Roles                             | `uiButton` gains `confirm`, `cancel` and `close`, iOS 26's `ButtonRole`s.                                                                                                                                                                                                                                                                                                                                                                               |
| 10  | A theme choosing a context's look | Yes: `provideUiLooks` in `@creativo/ui/environment`, typed from each element's looks, built with the environment in Phase 1 and exercised by a sample theme in the showcase.                                                                                                                                                                                                                                                                            |
| 11  | A theme's values per context      | One sheet, `libs/ui/tokens/theme-contexts.css`: each element's `--ui-*` knobs, set on the element by its own `data-ui-context`, pointing at `--sys-*` tokens.                                                                                                                                                                                                                                                                                           |

## Rules that follow

- **Precedence.** The element's own input, then what a caller set on an
  ancestor (a menu, an alert and the tab bar reset it), then the theme's
  looks, then the element's context table, then its default. The values a
  look paints with follow the same order: a knob set on the element, the
  theme's block for its context, the element's fallback token.
- **Meaning never comes from a context.** Role, `uiPrimaryAction`, selection and
  ARIA stay on the element, written by the caller.
- **Only design-system containers provide a context**, and each element's
  context table is total over `UiContext`, so a new context does not
  compile until every element has decided.
- **Two attributes.** An element stamps `data-ui-context` (where it
  stands); a provider stamps `data-ui-provides` (what it gives its
  content). Stylesheets and the theme key on `data-ui-context`, on the
  element itself, never through an ancestor.
- **No pixel moves by accident.** Each phase resolves every context to what
  the product writes there today, and the Screens chapter is captured
  before and after. A phase that changes a look names it, and the owner
  sees it first.

## What this changes

- The composition reference (`.agents/skills/creativo-design/references/composition.md`)
  forbade any «global design-environment service». The hierarchical
  environment that only design-system containers provide is now the ruled
  exception; inferring meaning from ancestor selectors stays forbidden.
- `docs/styling-conventions.md` § Breakpoints said container style queries
  were a silent no-op in the embedded Chromium. That probe flipped the
  property inline, most likely on the element it styled, and a style query
  never reads that element, only its container. Re-probed on 2026-12-15
  with the property on the parent, they matched in embedded Chromium 156. They stay unused because
  of the browser floor, not a browser bug.

## How it is built

Eight pull requests in order, each leaving `main` green and adding its
rows to the showcase's Contexts page (the plan's § 6):

1. `feat(ui): an environment that containers provide and elements read`
2. `feat(ui): every container says where its content stands`
3. `feat(ui): a button takes its look from where it stands`
4. `feat(ui): a label shows its icon, its title or both by where it stands`
5. `feat(ui): badges, avatars, progress and section headers take their context`
6. `feat(ui): fields, toggles, pickers and menus take their context, and forms are a context`
7. `refactor(ui): rows and cards read their context instead of ancestor selectors`
8. `chore(ui): the environment's guards are on and the old inputs are gone`

## Not decided here

- The iOS 26 looks of decision 8.
- Container style queries: revisit when they are Baseline widely available
  (about November 2028) or the browser targets narrow, for a switch that
  only paints.
- A second brand. The theming hooks exist; a brand is its own call.
