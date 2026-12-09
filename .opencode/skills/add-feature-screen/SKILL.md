---
name: add-feature-screen
description: Step-by-step recipe for building a new Angular 22 screen, route, or sheet in Creativo under libs/features/<surface>/<feature>/. Use whenever adding a UI view, store, presenter, or display model.
---

# Adding an Angular 22 Feature Screen in Creativo

Use this recipe whenever adding a screen, page, or sheet under `libs/features/<surface>/<feature>/`. Follow `AGENTS.md` (Laws 7 and 10) and read `.claude/rules/angular-ui.md`, `.claude/rules/presenters.md`, and `docs/styling-conventions.md` first.

## 1. Colocated Screen Structure

Create a cohesive folder `libs/features/<surface>/<feature>/src/lib/<screen>/` holding every piece of that screen:

- `<screen>.ts` — Angular standalone component (`ChangeDetectionStrategy.OnPush` required). No `*.component.ts` suffix on new files.
- `<screen>.html` & `<screen>.css` — External template and stylesheet using `ui-*` elements and `--sys-*` tokens.
- `<screen>.spec.ts` — Vitest component + store + presenter coverage.
- `<screen>.store.ts` — `@Injectable` signal-first store holding raw `@core/entities` / `@core/components` signals and read ports (`@core/ports`). Never perform domain math in stores or mutate entities in place.
- `<screen>.presenter.ts` — Pure wording functions (`@core/systems` + words table + locale → VM). Follow Law 10 (`creativo/presenter-purity`: no `class`, no `@angular/*`, no I/O, no `async`, no `Date`/randomness).
- `<screen>.vm.ts` & `<screen>.words.ts` — Readonly display struct types (`Vm`), tag-to-word tables, and localization keys (no functions or classes).

## 2. Design System & CSS Discipline

1. **Reuse `libs/ui/*` first:** Look up existing elements in `docs/ui-elements.md` before inventing markup. Import directly from the narrow package (`@creativo/ui/controls`, `@creativo/ui/patterns`, `@creativo/ui/layout`, `@creativo/ui/icons`, `@creativo/ui/modifiers`). Never summon Material Symbols or `mat-icon`.
2. **Tokens enforced:** `.stylelintrc.json` enforces `--sys-*` typography, tracking, z-index, and motion tokens on all new DS and feature stylesheets. Never add paths to the shrink-only allowlist.
3. **Encapsulation:** Prefer default `ViewEncapsulation.Emulated`; style DS elements through documented custom properties and `libs/ui/modifiers`.

## 3. Angular 22 & Bundle Hygiene

- Always set `changeDetection: ChangeDetectionStrategy.OnPush`.
- Use signal `input()`, `output()`, `computed()`, and `takeUntilDestroyed(inject(DestroyRef))` for manual subscriptions (no `@Input`/`@Output` decorators).
- Keep Firestore/Storage out of initial bundles: consume read/write `InjectionToken`s wired via `provideLazyPort(...)` under `apps/web/src/app/providers/`.
- Lazy-load secondary views, editors, and sheets with `@defer` (`on interaction` / `on viewport`).
- Format dates/money with `@creativo/ui/wall-clock` (`formatCents`, `formatWallClock`, `formatInstant`, `formatMinute`) anchored to the location's IANA `TimeZone` — never construct `Date` for domain math.

## 4. Verification

```bash
pnpm nx run web:typecheck-templates --skip-nx-cache
pnpm nx run-many -t typecheck,lint,test --projects=<feature-project>,web
pnpm run lint:styles
pnpm run verify:bundle
```
