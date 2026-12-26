# Creativo import policy

The workspace uses one prefix for TypeScript aliases, `@creativo/`. The next segment identifies the area. A public entry names an owner, a task or a design category. Implementations stay private. Use a short relative path for a sibling inside the same boundary. Keep framework imports, third-party packages, Node built-ins, `#eslint-config` and CSS resolution intact.

| Consumer needs                 | Canonical example                         |
| ------------------------------ | ----------------------------------------- |
| Booking decisions              | `@creativo/domains/booking/systems`       |
| Branded coordinates and IDs    | `@creativo/domains/foundation/primitives` |
| Session and profile state      | `@creativo/features/session`              |
| Contract for the weekly editor | `@creativo/features/working-hours/desk`   |
| Buttons, menus and toolbars    | `@creativo/ui/menus-and-actions`          |
| Locale and wording             | `@creativo/infrastructure/i18n`           |
| Shared view state              | `@creativo/shared/view-state`             |
| Build flags                    | `@creativo/config/feature-flags`          |
| App-private navigation         | `@creativo/showcase/catalog/navigation`   |

## Public surface

- Declare each workspace entry in `tsconfig.base.json`. Keep the three app-private Showcase patterns scoped to Showcase. A library may expose a small contract separately from a deferred implementation. Do not add a catch-all barrel.
- Import the names a file uses in one declaration per category. Mark erased dependencies with `import type`, inline `type` or `export type`. Resolve both sides of any renamed binding before moving it.
- A UI consumer can import `UiButton`, `UiMenu` and `UiToolbar` together. A visual category cannot depend on a feature, an SDK adapter or business policy. The rich editor stays on a separate lazy entry. Place pure clock and number formatting on its own entry so that presenters can use it without loading Angular.
- Keep host-specific permissions, saves and state at the host. A shared feature defines what its host supplies. Route, editor and storefront entry points must preserve their lazy loading behavior.
- When moving files, include code, templates, style URLs, path-based tests, Nx inputs, TypeScript outputs, fixtures and generated docs. The compiler cannot find every string used at runtime.

## Checking a move

Use the [UI category registry](ui-categories.md) for shared elements and `@creativo/showcase/*` inside Showcase. Remove the former entry when its consumers move. Run `pnpm nx run verify-tools:layering` and the affected projects' type, template, lint and test checks. The [checkpoints](restructure-checkpoints.md) record the migration and verification history.
