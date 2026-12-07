# Standing design-system decisions

Explicit rejections from the [design system modernization proposal](./design-system-proposal.md), codified here so they don't get re-litigated by a future tutorial or dependency suggestion that predates them.

## No `@angular/animations`

`@angular/animations` has been deprecated since Angular v20.2 in favor of native `animate.enter`/`animate.leave` template syntax and CSS-driven transitions. Do not add it as a dependency, even if a tutorial or Stack Overflow answer suggests it — use `animate.enter`/`animate.leave` or plain CSS `transition`/`@keyframes` instead.

## No CSS-in-JS (vanilla-extract, StyleX, etc.)

Neither vanilla-extract nor StyleX has a supported esbuild-plugin path into `@angular/build:application`, the executor `apps/showcase` actually uses — and this repo doesn't want CSS-rule-authoring-in-TypeScript in the first place. Styling stays in per-component `.css` files. Do not add a CSS-in-JS dependency to chase typed-token ergonomics; the token source of truth is plain CSS (see the next decision), and the few TypeScript call sites that need token _values_ (WAAPI durations/easings) read the `--sys-motion-*` custom properties at run time with `getComputedStyle` (the reveal directive in `libs/ui/modifiers` is the pattern), not a codegen dependency.

## Tokens are plain hand-edited CSS — no build pipeline

The original Style Dictionary pipeline (`build.mjs`, `tokens/core/*.json`, `tokens/semantic/*.json`, `generated/{css,ts}/*`) was removed in July 2026. The token source of truth is now the three hand-edited files in `libs/ui/tokens/` (`tokens.css`, `theme-light.css`, `theme-dark.css`), with their invariants (contrast, the accent law, the pre-paint theme) enforced by the specs in `libs/ui/tokens/src/lib/` instead of build-time generation. (The first hand-edited set, the `--cr-*` files in `libs/shared/design-tokens`, was deleted in pass B, 2026-10-24.) Do not reintroduce a token build step, JSON token sources, or generated TS exports — edit the CSS directly and extend the spec when a new invariant appears. References to `build.mjs`/`generated/*` in older sections below are historical.

## Light-mode elevation is shadow-only; dark-mode keeps the tint stack

Supersedes part of §5.4 of the [design system modernization proposal](./design-system-proposal.md),
which had `--cr-color-surface-1..5` tint toward `surface-tint` identically in both themes. A
[case study](./elevation-surface-case-study.md) (2026-07-15) found this symmetric approach isn't
what the industry actually does: Material 2's own spec makes shadow the unqualified default for
light-mode elevation and flags background-tint-only as "Caution" (it shows separation, not degree);
dark mode's tint-based approach is real (Material 2, Atlassian) but specifically because shadows
barely register against a dark base — an asymmetry, not a single formula applied twice.

Dark theme keeps the `color-mix()` tint stack for `--cr-color-surface-1..5`; light theme aliases
them flatly to `--cr-color-surface-plain` — elevation there reads via `--cr-shadow-N` alone (see
`css/dark.css` / `css/light.css`; originally implemented via `build.mjs`'s
`appendDerivedSurfaceTokens(tinted)` flag before the pipeline's removal).
The shadow tiers 1-2 were strengthened alongside this change, because an
earlier attempt at flat light-mode surfaces had reverted
for looking like "a static grey box sinking into the white page" — that was a real regression, but
it was the old, weaker shadow values failing to carry the elevation signal alone, not evidence that
shadow-only can't work. If light-mode elevation ever looks flat again, re-tune the shadow scale
before reintroducing a tint.

Base surface colors (`background`: `#12110c` dark / `#ffffff` light) were checked against the same
case study and left unchanged — off-black-not-pure-black for dark and literal white for light both
already match the cross-system consensus.

**Follow-up correction (same day):** the first pass above only stopped card.css from mixing tint
into the elevation _tiers_ — it left Card's resting/tier-0 background wired to `--cr-color-surface`
(`#efeeeb`, a warm grey used deliberately by badge/button for chip-like chrome), so cards still
looked grey against the white page even with tint removed. Added a new `surface-plain` semantic
token — equal to `background` in light theme (a card is flush with the page; only shadow shows
elevation) and equal to `surface` in dark theme (keeps the validated lifted-off-the-page look).
`--cr-color-surface-1..5` and Card/Material's resting background now derive from `surface-plain`,
not `surface`. Card's `1px solid border` was also dropped entirely — it was a second competing edge
signal alongside the (previously too-subtle) shadow.

## Retired with the legacy design system (pass B, 2026-10-24)

Three earlier decisions governed code that no longer exists — `libs/shared/ui`, `libs/shared/cursor` and `libs/shared/design-tokens` were deleted in pass B: the cursor-target composition's refusal of `hostDirectives`, the SSR feature-detect fix in the old `ThemeService`/`CursorService`, and the bare `[text]` typography selector (the design system's typography modifier is `[uiText]`, prefixed like every other directive). The lesson that still applies: a service that touches `window`/`document` APIs feature-detects the method (`typeof window?.matchMedia === 'function'`) and wraps `localStorage` in try/catch, rather than only null-checking the global.

## Icons are inline SVG path data from a pinned Material Symbols revision — the ligature font is gone (2026-09-24)

`material-symbols` (a 5.1 MB variable ligature font, imported once in `styles.css`) is removed. Every icon is resolved by the registry in `libs/ui/icons` to inert path data — Material Symbols Rounded at the house cut (FILL 1 · wght 400 · GRAD 0 · opsz 24), fetched by `pnpm icons:glyphs` from `google/material-design-icons` at a pinned commit into a committed, generated table — and drawn as a 1em inline `<svg>` by `ui-icon`. Reasons, in order: the font rendered an unknown ligature as its own NAME in capitals and nothing at build time caught it (`media.gallery → collections` shipped that way); the house never varied the axes, so the variable font's one advantage was unused while its 5 MB and its flash-of-text-before-font were paid on every visit; and a manifest that can arrive from the backend needs an asset shape that is data, not markup — path data needs no sanitizer. Do not reintroduce an icon font, `@angular/material/icon`, or the `@material-symbols/svg-*` packages (they ship only the 48 px optical size). Adding a glyph = editing `UI_ICON_REGISTRY` and regenerating; the generator refuses names the pinned revision lacks. Full record: [icon-registry-design.md](./icon-registry-design.md).

## Backend-driven icon remapping: the seam ships, the backend does not

Owner ruling, 2026-09-24: "change icons without an app update" is a native-app concern (store review, slow adoption); on Firebase Hosting a redeploy takes a minute and reaches every user on the next load, so a live override layer would only add a document, rules, a cache, a listener and an admin surface to maintain. `libs/ui/icons` therefore exposes `UiIconManifestSource` / `provideUiIconManifest` and validates whatever arrives through it, and `apps/web` provides nothing. If it is ever wired, it is one Firestore document (`settings/branding`, public-read, admin-write like `settings/bookingPolicy`), read live with the SDK's persistent cache and kept as a last-known-good in `localStorage`, treated as a PATCH over the bundled manifest: an unsupported `schemaVersion` rejects the whole document, a bad entry drops only itself, an unknown key is skipped. Assets are `{ kind: 'material', glyph }`, `{ kind: 'vector', viewBox, paths }` (path data plus a closed set of presentation attributes) or, for the logo only, `{ kind: 'image', href, width, height }` through `<img>` from same-origin paths or allow-listed https origins. Remote Config was rejected: no emulator, no admin UI in this repo, and a second SDK for what a settings document already does. Accepting SVG markup was rejected: DOMPurify would be correct but unnecessary when the asset language cannot express anything executable.

## A match is marked with the accent wash, in every search (2026-11-03)

Owner requirement, 2026-11-03: one highlighter in all searches ("highlight the matches … as a background"). `ui-marked-text` (`libs/ui/patterns`) prints the runs `TextMatchSystem` decides, as a `<mark>` washed with `--sys-color-mark` — the accent at twice `--sys-alpha-segment-selected` (28% in light, 40% in dark) — and the word on it stays ink (the accent law: colour is a shape, words are ink). This replaces the ink-only grammar of the schedule search (2026-09-24) and of the event head's marked runs (2026-09-22): the matched run no longer holds the foreground while the rest recedes; the run is washed and the line keeps its own ink.

It deviates from the rule in [styling-conventions.md](../styling-conventions.md) that a tone wash is the tone at `--sys-alpha-tint`, on purpose: a picked row is already washed at one selection rung, and a mark at one rung would vanish on it. The wash is registered in the `WASHES` list of `libs/ui/tokens/src/lib/accent-rule.spec.ts`. Its worst ink contrast is 13.05:1 in light and 6.93:1 in dark (over every ground), above the 4.6:1 floor; the "room to spare" assertion, which held the previous worst pairings at 14.5 and 9.7, is lowered to 13 and 6.9 for exactly this wash. Do not hand-roll a `<mark>` in a feature, and do not mark with ink again.

## No third-party taste skills (2026-12-02)

Owner ruling, 2026-12-02 (design-skill D3; the full record is [creativo-design-skill.md](../designs/creativo-design-skill.md)): the thirteen design skills installed into `.claude/skills/` from `Leonxlnx/taste-skill` are deleted. They were written for React, Tailwind and GSAP (the set's default front-end skill mentions React 39 times and GSAP 26 times, and another requires GSAP scroll pinning), while this app is Angular with plain-CSS tokens and loads GSAP on demand for `ui-confetti` alone. Their rules conflict with the design system's: an agent that loads one may take its fonts, shadows or animation library instead of the `ui-*` elements and `--sys-*` tokens. And none was limited to loading when typed, so any of them could load on its own whenever a request looked like design work. Do not reinstall them. To read one, or to restore one if this ruling is ever reversed, check its folder out of commit `b771bb76`, which added all thirteen: `git checkout b771bb76 -- .claude/skills/<name>`.

## Squircle corners on every rounded rectangle (2026-12-02)

Owner ruling, 2026-12-02, widened on 2026-12-03 (design-skill D4; the full record is [creativo-design-skill.md](../designs/creativo-design-skill.md)): every rounded rectangle is a squircle, Apple's continuous corner, and capsules and circles stay round. One token, `--sys-corner-shape: squircle` in `libs/ui/tokens/tokens.css`, sits beside every ladder radius (`--control-radius-subtle`, `-regular`, `-prominent` or `-hero`) as `corner-shape: var(--sys-corner-shape)`: first in `libs/ui`, and from 2026-12-03 in `libs/features` and `apps/showcase` as well (`apps/web` has no radius of its own). A capsule or a circle never takes the token, and declares `corner-shape: round` wherever a ladder rule could reach the same element; a radius that is inherited inherits its shape too. Setting the token to `round` turns every squircle off at once.

The plan first kept corners as a written rule only, with squircles on the landing page alone. The owner reversed that on 2026-12-02, once it was clear that a browser which ignores squircles still draws the same radii, round and concentric, so nothing breaks there. The look splits by browser: Chrome and Edge 139 and later draw squircles; Safari and Firefox, and so every iPhone, draw the same radii round.

Nested radii are concentric, with a floor at the subtle radius (`max(var(--control-radius-subtle), calc(<parent radius> - <inset>))`), only where `libs/ui` fixes the nesting: an element's own parts, or a design-system element that a design-system template places (owner, 2026-12-03). The phone field's popover is the exception: on 2026-12-06 the owner kept its search field and country list at their own radii (10.2 px and 17.85 px) rather than inset them to the 5.1 px floor. Literal radii (the few `px` values, the `999px` pills, the showcase's own plates and keys) keep their round corners. `libs/ui/tokens/src/lib/corner-shape.spec.ts` holds the token, the `inherit` pairing and `round` on capsules and circles across `libs/ui`, `libs/features`, `apps/web` and `apps/showcase`. A surface the owner sends back to `round` goes on that spec's allow-list, `CORNER_ROUND_ALLOWED`, with the owner and the date in its reason.

## Springs for whatever moves or resizes (2026-12-02)

Whatever moves or resizes uses `--sys-motion-spring-snappy` or `--sys-motion-spring-smooth`; what changes in place (a colour, an opacity, a shadow, a corner's radius, a stroke drawn) keeps the `--sys-motion-duration-*` and `--sys-motion-ease-*` tokens (owner, 2026-12-02). This is design-skill D5; the full record is [creativo-design-skill.md](../designs/creativo-design-skill.md). It replaces the spring trial (owner, 2026-11-25), which gave a spring to the segmented control's thumb alone until the owner had judged it on a phone, and the 300 ms limit for moving parts (owner, 2026-11-09).

Three exceptions are named and held. `ui-swipe-actions` gives up room through its edges' width and solves its own spring in script, so a released row leaves at the finger's speed, as its 2026-11-27 design describes. `uiReveal`'s rise rides `slowest` with the emphasized ease, because it is the marketing-reveal job, which the springs do not govern (owner, 2026-12-03). A fold animates its row height (`grid-template-rows`) on at most `deliberate`, because `transform` cannot push what follows and a spring would lay the page out again on every frame (owner, 2026-12-03). Each job's token, the exceptions and the parts still owed are in [styling-conventions.md](../styling-conventions.md) § Tokens are the only source of design values, «Motion by job».

## Contrast choices held pending the owner's review (2026-12-01)

On 2026-12-01 an agent's review of the design system against Apple's Human Interface Guidelines fixed the defects it found and left six low-contrast choices as they were, as presumed owner taste. The owner has not reviewed them, so they are held here, not ruled: a field's 2.8:1 orange focus border, the 1.9:1 amber warning glyph on its wash, titles set on a line-height under 1, compact density's 40 px controls, line-chart series told apart by hue only, and the elevation shadows of the dark theme. Do not change one without asking. Tertiary ink is not among them: the owner ruled it on 2026-12-03 (`docs/accessibility-conventions.md` § Contrast).

## No lag, judged by frames (2026-11-07)

Owner, 2026-11-07: load what a screen needs when it needs it, and let a route's size ceiling rise when that is the price (`tools/verify/bundle/budgets.json`, with the reason recorded beside the raise), but never lag: "lagging is unacceptable it has to be like game buttery smooth". The bar is lag never; ceilings may rise. So a change is judged by its frames, not only by its bytes: a heavy surface loads on demand ([styling-conventions.md](../styling-conventions.md) § Angular mechanics), and the design check measures a screen's frames with the CPU slowed 4× ([styling-conventions.md](../styling-conventions.md) § Enforcement, «Frames»).

## Copy names the real options (2026-11-16)

Owner, 2026-11-16, on the team's work-period sheet: copy about something a person can act on names the real options, in the order they would reach for them («give it to another barber, move it before the last day, cancel»), never a terse «move or cancel». It is plain Bulgarian over officialese («Работен период», «Първи ден», «Последен ден» rather than «Начална дата», «Последен работен ден»), and copy about a person uses no gendered pronouns. The house rule is [styling-conventions.md](../styling-conventions.md) § Interaction grammar, «Copy names the real options».
