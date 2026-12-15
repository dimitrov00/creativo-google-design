# ui-button

The button and the two pieces it draws (`@creativo/ui/button`): `uiButton`,
`uiBadge` and `ui-progress-view`. They sit below `@creativo/ui/patterns` so
a pattern (an alert, a toast) can draw the one button instead of its own
(`docs/architecture/decisions/2026-12-15-contextual-styling.md`, decision 3).
No other library re-exports them: import them from here.

Which element to use for a job is answered by
[`docs/ui-elements.md`](../../../docs/ui-elements.md). Run
`pnpm nx test ui-button` for the unit tests.
