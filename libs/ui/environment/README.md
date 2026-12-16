# ui-environment

The design system's environment (`@creativo/ui/environment`), ≙ SwiftUI's
`EnvironmentValues`: where an element stands (`UiContext`), what is behind
it (`UiBackdrop`), and any style a caller set for the subtree. Design-system
containers provide it through Angular's hierarchical injector; elements read
the nearest one and resolve their `automatic` look from it, their own input
first.

- `injectUiEnvironment()` — what an element stands in (never null).
- `uiEnvironment(local)` and `provideUiEnvironment(Source)` — what a
  container gives its content, merged over its parent's (read with
  `skipSelf`). A menu, an alert and the tab bar reset the styles set above
  them (`UI_CONTEXT_RESETS_STYLES`).
- `provideUiOuterEnvironment()` — a trigger stands where its menu stands.
- `createUiEnvironmentInjector(environment, parent)` — for an
  `ngTemplateOutlet` that draws a caller's template in another context.
- `[uiControlSize]`, `[uiButtonStyle]`, `[uiLabelStyle]`, `[uiTint]`,
  `[uiBackdrop]`, `[uiBadgeProminence]`, `[uiHeaderProminence]`,
  `[uiImageScale]`, `[uiSymbolVariant]` — the environment modifiers.
- `UiBackdrop` — what stands behind: `surface`, `surfaceSecondary` (a muted
  card, a list group's segment), `surfaceElevated` (an elevated card),
  `material`, `media`.
- `uiControlBackdrop(environment)`, `UI_CONTROL_BACKDROP_FROSTED` — the CSS
  channel a container writes beside its environment: `--ui-control-backdrop`,
  the frost its translucent controls read in a bar content scrolls under
  (the contract is in `control-backdrop.ts`).
- `provideUiLooks(looks)`, `injectUiLooks()`, `uiLookAt(table, theme,
context)` — a theme's choice of look per element and context; an element's
  library adds its look type to `UiLooks` by module augmentation.

It imports nothing from `libs/ui`, so every library stands on it; it owns
the vocabulary the environment carries (`UiControlSize`, `UiButtonStyle`,
`UiButtonTint`, `UiLabelStyle`) for that reason. Specs render an element in
every context with `renderInEachContext` from
`@creativo/ui/environment/testing` (specs only).

The design is `docs/designs/contextual-styling.md` § 3; the decision is
`docs/architecture/decisions/2026-12-15-contextual-styling.md`. Run
`pnpm nx test ui-environment` for the unit tests.
