# Creativo UI categories

Start with the interaction you need. [The element index](../ui-elements.md) gives the selector, source and public entry. The category list follows the Apple HIG navigation where it fits Creativo. Loyalty is a product-specific visual extension. The support projects keep tokens, formatting and documentation independent of the Angular component tree.

## Layout and imports

The [category registry](../../tools/ui-index/category-map.mjs) maps project roots to import paths and example directories. The table gives paths under `libs/ui/` and suffixes after `@creativo/ui/`.

| Folder                               | Import suffix             | Responsibility                                                            |
| ------------------------------------ | ------------------------- | ------------------------------------------------------------------------- |
| `foundations`                        | `foundations`             | Environment, theme, icons, typography, accessibility and visual modifiers |
| `inputs`                             | `inputs`                  | Camera, scanner, gestures and interaction directives                      |
| `patterns`                           | `patterns`                | Empty states and feedback                                                 |
| `components/content`                 | `content`                 | Charts, maps, avatars and media                                           |
| `components/layout-and-organization` | `layout-and-organization` | Layout containers, lists, sections and cards                              |
| `components/menus-and-actions`       | `menus-and-actions`       | Buttons, menus and toolbars                                               |
| `components/navigation-and-search`   | `navigation-and-search`   | Search, tabs and navigation                                               |
| `components/presentation`            | `presentation`            | Sheets, alerts, scrolling and toasts                                      |
| `components/selection-and-input`     | `selection-and-input`     | Fields, pickers, toggles, forms and chips                                 |
| `components/status`                  | `status`                  | Progress, gauges and badges                                               |
| `extensions/loyalty`                 | `loyalty`                 | Passes, rewards, medals and occasion cards                                |
| `support/formatting`                 | `foundations/formatting`  | Pure time, date and money formatting                                      |
| `support/tokens`                     | `foundations/tokens`      | Theme variables, CSS layers and pre-paint behavior                        |
| `support/docs`                       | `docs`                    | Erased documentation types                                                |

The environment’s nine container modifiers remain part of the context contract. They are documented with their hosts and stay outside the standalone element index.

The two narrow entries are `foundations/testing` for test hosts and `selection-and-input/text-editor` for deferred editor code. Import named elements together from the category you use. Keep the editor behind its dynamic import. Features choose eligibility and supply display values from presenters. Loyalty visuals have no policy or SDK dependency.

```ts
import { UiButton, UiMenu, UiToolbar } from '@creativo/ui/menus-and-actions';
import { UiStack } from '@creativo/ui/layout-and-organization';
```

## Context and tests

The [contextual styling decision](decisions/2026-12-15-contextual-styling.md) still applies. Foundations owns environment vocabulary, the popover surface, scroll lookup and the media backdrop. `UI_MEDIA_SLOT_ENVIRONMENT` is an implementation contract between UI projects. Each element owns its context resolution and CSS. Only the composition tests that need both sides of a dependency run in Showcase.

| Original spec and assertion                                                          | New spec under `apps/showcase/src/app/integration/ui/` |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------ |
| `media-slot.spec.ts` checks the media backdrop on all three hosts                    | `media-slot-hosts.spec.ts`                             |
| `avatar.holders.spec.ts` checks face size, chip state and size propagation to groups | `avatar-with-chip.spec.ts`                             |
| `list-row.context.spec.ts` checks context through a wrapper and a menu trigger       | `list-row-with-menu.spec.ts`                           |
| `list-row.spec.ts` checks form column overrides and navigation rendering             | `list-row-with-form.spec.ts`                           |

Keep [docs beside their elements](decisions/2026-12-09-element-docs-beside-the-element.md), runnable examples in Showcase and [screen demos](decisions/2026-12-15-screens-in-the-showcase.md) in the app. A file's category can change without changing its preview route. Run `pnpm ui:gen` when the inputs change, then `pnpm ui:check`, `pnpm nx test showcase` and both Angular template checks.
