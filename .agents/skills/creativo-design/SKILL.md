---
name: creativo-design
description: Creativo's Apple-first UI design & engineering method for screens, sheets, components, and design-system elements. Use whenever designing, building, or reviewing UI in libs/ui, libs/features, apps/web, or apps/showcase.
---

# Creativo Design Method

Applies to all UI work across `libs/ui/*`, `libs/features/*`, `apps/web`, and `apps/showcase`. Read `.claude/rules/angular-ui.md` and `.claude/rules/presenters.md` alongside this skill.

## Authority Order

1. **Owner rulings & Creativo design system** (`libs/ui/*`, `--sys-*` tokens, `docs/styling-conventions.md`, `docs/accessibility-conventions.md`) always win.
2. **Apple Human Interface Guidelines (HIG)** for layout, hierarchy, interaction, and copy wherever the DS does not already settle a question.
3. **Material 3 / web.dev** only for web-specific mechanics (loading, performance, browser APIs).

## Method

1. **Clarify the screen's job:** identify the user, the one primary action, and what can wait in secondary disclosure or a sheet.
2. **Compose from existing DS elements first:**
   - Look up elements in `docs/ui-elements.md` before writing anything new.
   - Import directly from `@creativo/ui/controls`, `@creativo/ui/icons`, `@creativo/ui/layout`, `@creativo/ui/patterns`, `@creativo/ui/modifiers`, or `@creativo/ui/charts`.
   - Never use native `<select>`, hand-built tab roles, or bare `<input>`/`<textarea>` without `uiTextField` (enforced by `creativo/ds-controls-only`).
   - Never use Material Symbols/Icons fonts or raw `<svg>` glyphs — all icons go through `libs/ui/icons` (`creativo/icon-registry-only`).
3. **Respect the House Laws:**
   - **The Accent Law:** words are ink (`--sys-color-foreground` / `--sys-color-secondary-label`), never accent-colored small text. Color belongs to shapes, washes, and prose underlines.
   - **Tabular numbers:** every numeric readout lines up via `tabular-nums` (`Sys Figures` + `@layer sys-overrides`); if an unlayered feature stylesheet writes a `font:` shorthand, re-declare `font-variant-numeric: tabular-nums;` after it.
   - **Continuous & concentric corners:** use `--control-radius-{subtle,regular,prominent,hero,capsule}` with `corner-shape: var(--sys-corner-shape)` (squircle), and concentric inner radii `max(var(--control-radius-subtle), calc(<outer> - <inset>))`.
   - **Spring & token motion:** transitions use `--sys-motion-*` tokens and spring easings; never hardcode raw `ms` durations or ad-hoc `cubic-bezier(...)`. Always respect `prefers-reduced-motion`.
   - **Cascade layers:** `libs/ui/tokens/layers.css` pins `cr-reset < cr-base < sys-reset < sys-tokens < sys-base < sys-components < sys-overrides`. DS component styles stay in `@layer sys-components`; avoid `ViewEncapsulation.None` in `libs/features/**`.
4. **Angular & Law 10 Discipline:**
   - Every production `@Component` uses `ChangeDetectionStrategy.OnPush` (enforced by ESLint), signal `input()`/`output()`/`model()`, `computed()`, and `host: {}` metadata.
   - Domain decisions live in `@core/systems`; formatting and wording live in pure `*.presenter.ts` + `*.vm.ts` + `*.words.ts` (enforced by `creativo/presenter-purity`).
   - Use `@defer` for heavy sheets, editors, and maps to protect the web initial bundle budget (`pnpm run verify:bundle`).
5. **Verification:**
   - If you add or change a DS element's docblock/demos/tokens, regenerate and verify:
     `pnpm ui:index`, `pnpm showcase:code`, `pnpm showcase:tokens`.
   - Run `pnpm run lint:styles`, `pnpm icons:check`, `pnpm ui:index:check`, `pnpm showcase:code:check`, `pnpm showcase:tokens:check`, `pnpm nx build web`, `pnpm nx build showcase`, and (for UI reviews) `pnpm run design:check` / `pnpm run e2e:showcase:a11y`.

For deep design rationale and rulings history, consult `docs/styling-conventions.md`, `docs/accessibility-conventions.md`, and `docs/designs/creativo-design-skill.md`.
