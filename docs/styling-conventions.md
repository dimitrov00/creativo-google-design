# Styling conventions

House rules for every app and lib in this workspace. The design system is
`libs/ui/*` — `ui-*` elements and `ui*` modifier directives — over the
`--sys-*` tokens of `libs/ui/support/tokens`. The rules were first derived from the
[styling & typography case study](./design-research/styling-typography-case-study.md)
(2026-07-20, written against the retired `cr` system — its rules carry over,
its file names do not) and extended by the owner's later rulings in
`docs/design-research/*` (the accent law, the interaction grammar, the
SwiftUI-parity rulings). Exceptions belong in
[decisions.md](./design-research/decisions.md), not in code comments.

## The grammar: class for identity, data-attr for variant and state

- **Class = identity.** A class names _what an element is_: the design
  system's host class (`ui-button`, `ui-card`, `ui-list-row` — global, the
  system's styling contract, [migration blueprint](./archive/migration-blueprint.md)
  §3.1) or a BEM-ish structural class inside a component
  (`ui-button__progress`, `admin-rhythm__readout`, `cr-footer__legal`). Classes
  never encode variants or runtime state.
- **`data-*` = variant AND state.** Mutually-exclusive variants use a valued
  attribute (`data-button-style="bordered"`, `data-control-size="large"`,
  `data-font="title"`). Exclusive state machines use `data-state`
  (`data-state="loading"` on a busy `ui-button`); independent booleans use
  presence attributes (`data-icon-only`, `data-selected`, bound as
  `'cond ? "" : null'`). `is-*` state classes are banned — one grammar,
  greppable everywhere, shared by templates, host bindings, and CSS alike.
- **ARIA carries semantics, and only real semantics.** Never mirror state
  into `aria-*` just to style it, and never style a hand-authored `aria-*`
  attribute — pair it with a `data-*` hook driven by the same signal
  (`data-invalid` + `aria-invalid`; `ui-text-field` is the canonical
  template). **Refinement:** when a component _owns_ an ARIA attribute as the
  single source of truth — the `aria-expanded` a disclosure trigger sets,
  the `aria-disabled` of a surface that only claims disabled — styling that
  attribute directly is correct (the expand chevron in `icon.css`, the
  disabled gate in `modifiers.css`); a parallel `data-*` there would
  duplicate state. See [accessibility-conventions.md](./accessibility-conventions.md).
- **A component's knobs are `--ui-<component>-*` custom properties** it reads
  with a fallback (`var(--ui-avatar-ink, currentColor)`,
  `--ui-quick-action-fill`). Its docblock names them; a consumer may set
  them. Nothing else inside a component is consumer surface — never reach
  into its structural classes from outside.

## Naming

- Design-system classes, selectors and knobs are `ui`-prefixed
  (`ui-button`, `button[uiButton]`, `[uiText]`, `--ui-avatar-ink`); tokens are
  `--sys-*`, with the `--control-*` family (sizes, radii, insets) beside them
  in `tokens.css`. Feature components are `lib-*`, except three folders that
  keep the apps' own `cr-` prefix: the older marketing pages
  (`libs/features/marketing/*`), the site shell
  (`libs/features/shell`: `cr-site-header`, `cr-tab-bar`, …) and
  the shared catalogue (`libs/features/catalog-browser`: `cr-service-card`,
  …). `cr-root` and the showcase pages keep it too; the showcase scaffold is
  `sc-`. Feature and app section classes are unprefixed BEM blocks (`hero`,
  `location-card`): emulated encapsulation scopes them. A shared feature
  part (such as `lib-visit-row` in `libs/features/visit-browser`) is imported by
  other features, which is the reuse «Design system first» asks for. Do not
  abbreviate block names (`work-gallery__card`, not `wg-card`).
- Token names follow SwiftUI-style semantic scales
  (`none/tight/compact/regular/comfortable/loose/spacious`,
  `caption/…/largeTitle`, `small/regular/large`, `thin/regular/thick`), never
  `sm/md/lg` or bare numbers. Numbered names exist only where SwiftUI has
  them (`title2`/`title3`), and for the five identity slots
  `--sys-identity-0..4`, which are the number a chair is given, not a scale.
- A token name must encode its usage contract:
  `--sys-color-secondary-label-on-fill` is the quiet word _on a fill_ and
  never text on a bare surface; `--sys-elevation-raised-drop` is only ever
  inside `drop-shadow()`.

## Tokens are the only source of design values

- **Typography:** text gets a role and at most a modifier —
  `uiText uiFont="title"` (≙ `.font(.title)`, writes `data-font`), then
  `uiWeight` (≙ `.fontWeight`) and `uiForegroundStyle`
  (≙ `.foregroundStyle`) only when the role's own weight or ink is not the
  answer. Role metrics live only in the `--sys-font-*` shorthand tokens of
  `libs/ui/support/tokens/tokens.css` (family, weight, size and line-height in one
  value) with tracking in `--sys-tracking-*`; fluid sizing (`clamp()`) lives
  inside role tokens, never at call sites. A DS sheet writes
  `font: var(--sys-font-<role>)` and at most a literal weight from 400–700.
  Modifier inputs follow SwiftUI's names **verbatim**; a new modifier needs a
  SwiftUI counterpart or a documented deviation
  ([swiftui-text-modifiers-research.md](./design-research/swiftui-text-modifiers-research.md) §3).
- **Every number lines up.** Tabular figures are the default: the DS digits
  come from Onest (`Sys Figures`, by unicode-range, in each app's
  `styles.css`) and `sys-base` re-asserts `font-variant-numeric:
tabular-nums` on every element because the `font` shorthand resets it. An
  unlayered feature sheet that writes its own `font:` shorthand says
  `font-variant-numeric: tabular-nums` after it.
- **Cyrillic falls back to Onest.** DM Sans ships Latin only, so
  `--sys-font-family-text` lists Onest after it: a Bulgarian word's letters
  come from Onest, never from whatever face the device calls `system-ui`
  (`tokens.css`, found in review on 2026-12-01).
- **Color:** only `--sys-color-*` semantic tokens and, for a chair's colour,
  the five `--sys-identity-0..4` tones (see «The accent law» below), plus
  `currentColor` / `transparent` / `inherit`. No hex, `rgb()`, or ad-hoc
  `color-mix()` emphasis blends in feature CSS — quiet words are
  `secondary-label` (on a fill: `secondary-label-on-fill`);
  `tertiary-label` is the ink of marks (a glyph, a ring, a dash) and of the
  words of a disabled or inert control, such as a day with nothing free
  (owner, 2026-12-03); a tone wash is the tone at `--sys-alpha-tint`,
  a field is `--sys-color-fill`, hover and press are `--sys-state-layer-*`,
  scrims are `--sys-color-scrim` / `--sys-color-media-scrim`. App-level and
  component custom properties are fine, but must resolve to a `--sys-*` token
  whenever one exists.
- **The accent law** ([client card revision 3](./design-research/client-card-revision-3.md)
  §1; guarded by `libs/ui/support/tokens/accent-rule.spec.ts` and
  `accent-label.spec.ts`): _one orange; colour is a shape, words are ink._
  1. Apart from a chair's identity tone (below), everything seen as colour —
     a fill, a wash, a ring, a track, a dot, a disc, a glyph — is
     `--sys-color-accent` (#f26b22), the same value in both themes; there is
     no darker or lighter cut of the accent.
     - The identity tones `--sys-identity-0..4` (Apple Calendar's blue,
       green, purple, teal and pink, each with a light and a dark value) are
       the chairs' colours (owner, 2026-11-09). They show whose chair it is
       (the schedule's marks, a person's chart series), never a state and
       never "look here". They are shapes, never words (rule 2 still holds),
       and identity blue is not the retired brand blue.
  2. Use primary or secondary ink for text. For an action inside a sentence,
     `uiLink uiTint="accent"` keeps the underline and uses `--sys-color-link`.
     This role is reserved for inline links. Its contrast is tested at body
     size in both themes, including on grouped rows. Elsewhere, use a glyph,
     dot or wash to carry the orange.
  3. A **display figure** (≥ 24 px, or ≥ 18.66 px at weight ≥ 700) may itself
     be the accent: on a white or elevated surface in light, on any opaque
     surface in dark — never on a grey segment, a fill or a wash.
  4. On the solid accent: white marks and white display figures only. A date
     picker (`ui-date-badge`) draws the chosen day as a solid orange disc
     with a white 20/700 number. The one small figure on the solid accent is
     the staff week strip's shown today: the strip copies the Calendar app's
     week header, a different control, so it keeps a dark foreground disc
     for the shown day and turns it orange only when that day is today,
     whose 13 px numeral takes the near-black `--sys-color-on-accent-ink`
     (6.16:1; `accent-label.spec.ts` holds its one reader).
  5. At most one solid-orange object taller than 52 per page; marks of 52
     or smaller as often as the page needs.
- **Fills and materials:** a field, a chip, a segmented control's track and
  the search field's frame paint the translucent `--sys-color-fill`
  (≙ `.systemFill`), never an opaque surface colour, so they read one step
  lifted on any ground; a bordered button's fill, its accent wash, is
  translucent too. In a bar that content scrolls under, these fill controls
  frost over the bar's backdrop (`--ui-control-backdrop`, its contract in
  `control-backdrop.ts` of `@creativo/ui/foundations`; each control reads it
  in its own sheet, the button in `button.placement.css`). In a floating bar
  the search field stands on glass instead, the glass button's surface
  (`data-glass`, `search-field.css`; ≙ iOS 26's search in the bottom
  toolbar, a Liquid Glass capsule). `uiMaterial` is chrome:
  sheets, floating panels and the controls that ride over content, never a
  field, and never a card in the page's own flow. A bar carries none; its
  controls carry their own. `thin` and `regular` are translucent glass;
  `thick` is near-solid (92%) and is the material of a sheet or a panel over
  photos and maps, and a card that floats over a photo or a map is a panel.
  An icon button in a floating bar is glass by its place (≙ iOS 26
  `.buttonStyle(.glass)`); in a top or bottom bar it is the gray chip
  (`bordered`, neutral; `button.context.ts`), frosted where content scrolls
  under the bar. A glass button's hover and press tint mixes into its material,
  never replaces it. A small icon button over media keeps the on-media glass
  film (`button.css`, «ON MEDIA»), as the photo viewer's close button and the
  site header over the hero do (owner, 2026-12-03). It takes the film from
  where it stands: a `ui-media-card`, or `uiBackdrop="media"` on a wrapper,
  says a photograph is behind it (docs/designs/contextual-styling.md § 4).
  A button that stands on a cover rather than in it says so itself: the
  service card's info button (`service-card.html`, `.cr-service-card__info`)
  is glass with `[uiBackdrop]` set to `media` over a photo, and takes the
  themed glass over the no-photo fallback. Owed (2026-12-07): the /book
  seat chip being renamed (`.booking-seat-pill--editing`,
  `booking-services-step.css`) paints the opaque
  `--sys-color-surface-secondary`; it takes `--sys-color-fill`, as the
  `uiChip` it stands in for does.
- **Marked text:** what was typed is marked in a result with `ui-marked-text`
  over the runs `TextMatchSystem` decides — a wash of `--sys-color-mark`, the
  word on it stays ink. Never an ad-hoc `<mark>`, never ink-only marking
  ([decisions.md](./design-research/decisions.md), 2026-11-03).
- **Motion:** durations and easings come from `--sys-motion-*`. `instant`
  (150 ms), `regular` (200) and `deliberate` (300), with the ease curves,
  time what changes in place without moving or resizing — a colour, an
  opacity, a shadow (a card's lift, a field's focus glow), a corner's radius
  (a segment's press morph, the reorder corners), a stroke drawn — and a
  fold's row height; `slow`, `slowest` and `cinematic` are for
  marketing-scale reveals only. In TS (WAAPI) they come from the same custom
  properties read with `getComputedStyle`, a literal fallback beside them
  (`reveal.directive.ts`, `alert.ts`). Inline `cubic-bezier(...)` or raw
  `ms` literals are banned outside the token files. A script that needs a
  motion token's value reads it once per animation, as the animation
  starts, from the element it animates, never on every frame, because
  `getComputedStyle` forces style work.
- **Springs (2026-12-02):** `--sys-motion-spring-smooth` and
  `--sys-motion-spring-snappy` are SwiftUI's `.smooth` and `.snappy` as a
  duration and a `linear()` curve in one value
  (`transition: translate var(--sys-motion-spring-snappy)`). Whatever moves
  or resizes uses `--sys-motion-spring-snappy` or
  `--sys-motion-spring-smooth`; what changes in place (a colour, an opacity,
  a shadow, a corner's radius, a stroke drawn) keeps the
  `--sys-motion-duration-*` and `--sys-motion-ease-*` tokens (owner,
  2026-12-02). A spring moves a part by `translate`, `scale`, `rotate` or
  `transform`, never by a layout property. «Motion by job» below gives each
  job its token, names the three exceptions and lists what is still owed.
  The numbers are hand-written in `tokens.css` and recomputed by
  `libs/ui/support/tokens/spring.spec.ts`.
- **Reduced motion** is handled globally: `libs/ui/support/tokens/reduced-motion.css`
  (`@layer cr-base`) cuts every transition and animation to 1 ms. Do not add
  per-component `prefers-reduced-motion` blocks to null durations; a block
  exists only to _add back_ motion that carries meaning
  (`data-motion-essential`) or to drop a transform the kill-switch cannot
  reach (the press scale, which is a state and not an animation).
- **Stacking:** page-level tiers (shell, header, banner, overlay, alert,
  popover) only via `--sys-layer-*`. Single-digit z-index is allowed _inside
  a component's own stacking context_ (pair with `isolation: isolate`) —
  collapsing deliberate sibling orderings (1 vs 2) into one token would
  reorder paint; local micro-stacking is not what the scale is for.
- **Space, size, radius, stroke:** `--sys-space-*` (density-aware),
  `--control-size-small/regular/large` (36 / 44 / 52), `--control-radius-*`
  (`--control-radius-capsule` for pills and circles — never a raw `9999px`
  or `50%` on square-locked elements), `--sys-stroke-mark` /
  `--sys-stroke-emphasis` for drawn marks. A divider is `ui-divider` on
  `--sys-color-separator`, never a border hairline.
- **Corners:** every rounded rectangle is a squircle, and capsules and
  circles stay round (owner, 2026-12-02; widened to the features and the
  showcase on 2026-12-03). A ladder radius (`--control-radius-subtle`,
  `-regular`, `-prominent` or `-hero`) always carries
  `corner-shape: var(--sys-corner-shape)`, in `libs/ui`, `libs/features`,
  `apps/web` and `apps/showcase` alike. A capsule or a circle never does,
  and declares `corner-shape: round` in a file that also has a ladder
  radius. `border-radius: inherit`, shorthand or longhand, pairs with
  `corner-shape: inherit`. Nested radii are concentric where `libs/ui` fixes
  the nesting (an element's own parts, or a design-system template that
  places another design-system element): the inner radius is
  `max(var(--control-radius-subtle), calc(<parent radius> - <inset>))`, the
  inset being the parent's padding plus its border. A percentage inset, or
  one a screen chooses, makes no pair. The popover group in
  `list-group.css` is the one place where the parent grows instead, and the
  phone field's popover keeps its search field and country list on their own
  radii, not concentric with it (owner, 2026-12-06). Browsers
  without `corner-shape` (Safari, Firefox) draw the same radii round.
  `libs/ui/support/tokens/corner-shape.spec.ts` holds the corner token, the
  `inherit` pairing and `round` on capsules and circles in those four trees;
  a rule the owner sends back to `round` goes on its allow-list with a dated
  reason. Concentric nesting is checked in review, because a stylesheet test
  cannot see the layout.

**Motion by job (2026-12-02).** Each job of motion has its token:

| Job                                                                                                                                                   | Token                                                                                                                                                                                                                                                                                                                                                                                                   | Animates                                                                                                   |
| ----------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| A small part moves or resizes: a thumb, a knob, a chip, a row, a toast, a glyph that turns, or a pressed surface returning                            | `--sys-motion-spring-snappy`                                                                                                                                                                                                                                                                                                                                                                            | `translate`, `scale`, `rotate`, `transform`                                                                |
| A large surface moves: a sheet, a panel, a menu, an alert, or a page-level shared element                                                             | `--sys-motion-spring-smooth`                                                                                                                                                                                                                                                                                                                                                                            | `translate`, `scale`, `transform`                                                                          |
| Something changes in place on hover, press, focus or a change of state: a colour, an opacity, a lift or focus glow, a corner's radius, a stroke drawn | `--sys-motion-duration-instant` or `-regular` (`-deliberate` for a reset), with `--sys-motion-ease-standard` (`-emphasized` for a stroke drawn)                                                                                                                                                                                                                                                         | `color`, `background-color`, `border-color`, `opacity`, `box-shadow`, `border-radius`, `stroke-dashoffset` |
| Something appears or leaves                                                                                                                           | Opacity on `--sys-motion-duration-deliberate` as it appears (a toast, an alert, a page's cross-fade) and on `-regular` as it leaves, with an ease token. A menu fades on `-instant` both ways, because it opens under the finger. A sheet's fade and any scrim ride `-regular` both ways, because the slide or the surface carries the entrance. Any movement rides the matching spring (rows 1 and 2). | `opacity`, plus `translate` or `scale`                                                                     |
| A fold opens or closes and pushes what follows (a resize in layout)                                                                                   | `grid-template-rows` from `0fr` to `1fr` on at most `--sys-motion-duration-deliberate`, with `--sys-motion-ease-standard`; its content fades on the same timing; anything that moves inside it rides its spring; reduced motion removes it                                                                                                                                                              | `grid-template-rows`, with a margin that folds with it, and `opacity` on its content                       |
| A marketing-scale reveal: a landing section or a set-piece moment (a hero, a welcome screen, a booking's success), never a control                    | `uiReveal`, which reads `--sys-motion-duration-slowest` with `--sys-motion-ease-emphasized`; hand-written CSS only where `uiReveal` cannot serve: `-slow`, `-slowest` or `-cinematic` with `--sys-motion-ease-emphasized`                                                                                                                                                                               | `opacity`, plus `translate`                                                                                |

A loop with no end state (a spinner, `ui-avatar-orbit`'s turn) keeps its
linear period and is outside the table.

Three exceptions to "whatever moves or resizes uses a spring" are named and
held. `ui-swipe-actions` gives up room through its edges' `inline-size`, as
its 2026-11-27 design describes, and solves its own spring in script, so a
released row leaves at the finger's speed; its actions' `flex-grow`, which
re-shares an edge when a full pull hands it to the first action, rides
`-regular` with the emphasized ease. `uiReveal`'s rise rides `-slowest` with
the emphasized ease: it is the marketing-reveal job, which the springs do
not govern (owner, 2026-12-03). A fold animates `grid-template-rows` on at
most `-deliberate` (row 5), because `transform` cannot push what follows, and
a spring would lay the page out again on every frame of its 700 ms (owner,
2026-12-03). A fold that must follow a finger is built with FLIP (measure,
then animate transforms) instead.

**Owed (2026-12-07).** These parts still move or resize on a duration token
or a literal, and each owes the job named beside it. They come from
`rg -n -e '--sys-motion-duration-' libs/ui libs/features apps/web/src apps/showcase/src --glob '!*.spec.ts' --glob '!*.generated.ts'`
(250 hits on 2026-12-07), each hit read in its rule. A hit is kept when it
times `transform`, `translate`, `scale` or `rotate`; when it times a size,
layout or geometry property (`inline-size`, `block-size`, `flex-grow`,
`grid-template-rows`, `padding`, `margin-*`, `clip-path`, or a registered
length that draws SVG geometry); when it is an animation whose `@keyframes`
change one of those; or when it is anything on `-slow`, `-slowest` or
`-cinematic` outside a marketing-scale reveal. Script motion and presses
with no transition at all, which the search cannot see, were read by hand.
A part leaves this list in the change that next edits its motion: the rule
that declares its transition, animation or keyframes, or the script that
animates it. That change moves it to its job's token and deletes its line
here. An edit elsewhere in the file does not, and neither does an edit to a
comment.

- **Design-system parts (`libs/ui`), each owing its spring:**
  - `ui-menu`'s grow (`menu.css`, a `transform` scale on `-instant`):
    smooth. `menu.ts`'s exit timer keeps following the fade.
  - `ui-sheet-action-bar`'s rise (`sheet-action-bar.css`, `transform` on
    `-slow`, and on `-deliberate` under a stacked sheet): smooth.
  - `ui-alert`'s entrance (`alert.css`, `ui-alert-in`, a `transform` scale
    on `-deliberate`) and exit (`alert.ts`, `element.animate`, a `transform`
    scale on `-regular`): smooth.
  - `ui-search-field`'s suggestion card dropping in (`search-field.css`,
    `ui-search-field-drop`, a `transform` scale on `-instant`): smooth.
  - `ui-toast`'s entrance (`toast.css`, `ui-toast-in`, a `transform` rise
    and scale on `-deliberate`; `toast.spec.ts` pins the token) and exit
    (`toast.ts`, `element.animate`, `-regular`): snappy.
  - `ui-sheet-header`'s compact title rising (`sheet-header.css`,
    `transform` on `-slow`): snappy.
  - `ui-icon`'s `field.expand` chevron turning (`icon.css`, `rotate` on
    `-regular`), a `ui-disclosure-group`'s mark included: snappy.
  - `ui-count-stepper`'s `+` and ✓ turning (`transform` on `-regular`) and
    its halves sliding out (`translate` on `-deliberate`): snappy.
  - `ui-page-control`'s edge dots shrinking (`page-control.css`, `transform`
    on `-regular`): snappy.
  - `ui-metric`'s delta rising (`metric.css`, `ui-metric-delta-rise`,
    `translate` on `-regular`): snappy.
  - `ui-streak-track`'s connector extending (`streak-track.css`,
    `ui-streak-extend`, `scale` on `-regular`): snappy.
  - `ui-gauge`'s stamp landing (`gauge.css`, `ui-gauge-punch`, `scale` on
    `-regular`): snappy.
  - `ui-progress-disc`'s entrance (`ui-progress-disc-enter`, a `transform`
    scale on `-slow`), glyph (`transform` on `-deliberate`) and badge
    (`transform` on `-regular` and `-deliberate`): snappy.
  - `ui-async-image`'s hover zoom (`async-image.css`, `scale` on
    `-slowest`), which the landing's work gallery sets through
    `--ui-async-image-zoom` (`work-gallery.css`) and its services tile
    through `ui-media-card`'s `--ui-media-card-zoom` (`service-tile.css`):
    snappy.
- **Design-system parts that resize through a layout or paint property.**
  None of them is a fold, so each owes a rewrite onto `scale` or `translate`
  on its spring:
  - `ui-gauge`'s bar (`clip-path`) and step links (`inline-size`), on
    `-deliberate`. The bar can grow by `scale`, as `ui-streak-track`'s
    connector does.
  - `ui-count-stepper`'s unfold (`clip-path` on `-deliberate`).
  - `ui-stepper`'s current segment (`flex-grow` on `-deliberate`).
  - `ui-bar-chart`'s bars (`--ui-bar-size` and `--ui-bar-offset`, registered
    lengths that draw the SVG geometry, on `-deliberate`).
- **The design system's fold, owing row 5:** `ui-sheet-headline`
  (`sheet-headline.css`). Its `grid-template-rows` and the
  `margin-block-end` that folds with it move from `-slow` with the
  emphasized ease to at most `-deliberate` with the standard ease. Its
  body's fade already rides `-deliberate` with the standard ease.
- **In-place changes on a marketing tier,** each owing row 3's timing for a
  stroke drawn:
  - `ui-progress-ring`'s draw on mount (`ui-progress-ring-in`, `-slowest`)
    and its glide to a new value (`stroke-dashoffset`, `-slow`);
  - `ui-progress-disc`'s check (`ui-progress-disc-draw`, `-slow`, after a
    `-regular` wait). `ui-reward-moment`'s confetti delay
    (`reward-moment.ts`, a literal 650 ms that lands the burst as the check
    finishes) follows it.
- **Parts in the features and apps (`libs/features`, `apps/web`,
  `apps/showcase`), each owing its row:**
  - **The site shell (`libs/features/shell`):**
    - The header's float-to-solid change (`site-header.css`, on
      `-deliberate`). Its `padding` (`.cr-header` and `.cr-header__inner`)
      is a layout property and owes a rewrite onto `transform`; its
      `transform` owes the smooth spring for the jump to solid. While the
      header floats, script sets that `transform` from the scroll, and it
      takes no transition then, as the frame's drag handles take none while
      they follow the finger.
    - The footer's external-link arrow (`site-footer.css`, `transform` on
      `-regular`) and the menu icon's bars (`icons.css`, `transform` on
      `-deliberate`): snappy.
    - The header's signed-in face presses as the `ui-button` it is the face
      of, which draws none of its chrome and keeps its press scale («Left out
      entirely» below holds it): it writes
      `uiSharedBackgroundVisibility="hidden"` (`site-header.html`).
  - **The staff dashboard (`libs/features/staff-calendar`):**
    - The week strip's disc carriage (`staff-dashboard.chrome.css`,
      `transform` on `-instant`): snappy.
    - The time grid's scales with no transition at all, each snapping: an
      event's press (`staff-time-grid.state.css`, `.staff-grid__event:active`)
      and its drag lift (`.staff-grid__event[data-moving]`), and an all-day
      chip's press (`staff-time-grid.css`,
      `button.staff-grid__allday-chip:active`): snappy. The frame's drag
      handles (`.staff-frame__handle:active`) take no transform transition,
      because their transform follows the finger.
    - The visit and block frames' morph (`staff-visit-editor.css`,
      `::view-transition-group` on `-deliberate`): the smooth spring's
      duration and easing parts.
    - In the visit editor, each snappy:
      - a folded row's value stepping aside as its fold opens
        (`staff-visit-editor.rows.css`, `.staff-visit__fold-value`,
        `translate` on `-regular`);
      - the dock's ＋ and a new bill line rising in
        (`staff-visit-editor.sections.css`, `translate` on `-regular`).

      Its folds are `ui-disclosure-group`s, which fold on row 5's timing
      and turn their mark by `ui-icon`'s rule above, and its swipe rows are
      `ui-swipe-actions`, one of the three exceptions; neither is owed here.
  - **The shop sheet's content rising in** (`sheet-content-in`, a
    `transform` rise on `-slowest`, its keyframes in `landing-shared.css`,
    played by the landing's `locations.css`): snappy.
  - **The landing's hover motion (`libs/features/public-home`):** the
    media morph's turn (`landing-shared.css`, a `transform` rotation on
    `-slow`; its corner morph, `border-radius` and `corner-shape` on
    `-slow`, owes row 3's timing): snappy. The work gallery's and the
    services tile's zooms are `ui-async-image`'s, listed with the design
    system's parts above.
  - **`apps/web`:** the schedule search capsule's morph (`styles.css`,
    `::view-transition-group(staff-search-field)` on `-deliberate`): smooth.
  - **`apps/showcase`:**
    - The drawer (`app.css`, `translate` on `-regular`): smooth. Its
      `visibility` flip, which waits `-regular`, follows the spring, as
      `sheet.ts`'s timer follows the sheet.
    - Each snappy: the sidebar's chevron (`sidebar.css`) and the contents
      mark (`page.css`), both `rotate` on `-regular`, and the anatomy pin's
      hover `scale` (`.sc-anatomy__pin`, `anatomy.ts`), which is not a press.
    - The sidebar's chapter fold (`sidebar.css`) already folds on `-regular`
      with the standard ease. Its rows owe row 5's fade.
- **Script motion with literal timings,** which also breaks the «Motion»
  bullet's ban on literals. Each reads its tokens once per animation, as it
  starts, from the element it animates, under the bullet's read-once rule;
  Web Animations accept a `linear()` easing as a string:
  - the catalogue gallery's morph
    (`libs/features/catalog-browser/src/lib/gallery/showcase-gallery.ts`,
    `MORPH_DURATION = 900`, `MORPH_EASE` and a 55 ms stagger per figure, a
    `figure.animate` of `translate` and `scale`, used by the service sheet,
    the landing and the staff visit editor): a large surface moving, so the
    smooth spring (`--sys-motion-spring-smooth-duration` and
    `--sys-motion-spring-smooth-easing`);
  - the work gallery's card reveal
    (`libs/features/public-home/src/lib/sections/work-gallery/work-gallery.ts`,
    a `card.animate` of `opacity` and `translateY` with `duration: 650` and
    the `EASE` literal): a marketing-scale reveal, row 6, so it keeps its
    values but reads them as `--sys-motion-duration-slowest` and
    `--sys-motion-ease-emphasized`;
  - the map camera's moves, on MapLibre's own curve: `ui-map`'s
    (`libs/ui/components/content/maps/map.ts`, `fitBounds` and `flyTo` on a
    literal 700 ms, `CAMERA_FLIGHT_MS`), which every map in the app is, the
    landing's two included: the smooth spring. MapLibre takes its easing as a
    function, which `springProgress` in `libs/ui/support/tokens/spring.ts`
    gives;
  - `uiReorderList`'s settle timer (`reorder.directive.ts`,
    `GLIDE_REST_MS = 800`, which waits for the snappy spring to come to
    rest): the glide already rides the spring, and the timer reads
    `--sys-motion-spring-snappy-duration`.
- **Two faults carried from `docs/designs/ui-library-parity.md` Part 5,
  «Existing faults»**, which this list now holds:
  - The client card's rhythm chevron (`rhythm-card.css`): closed in PR
    #230 (2026-12-16). Its own `transform: rotate(180deg)` added to
    `ui-icon`'s `field.expand` turn, so the open chevron turned 360°, on a
    transition naming two tokens no token file defines. The card's rule
    went; the icon's own turn stays.
  - The staff FAB's literal `180ms` and `160ms`
    (`staff-dashboard.chrome.css`, `.staff-fab__trigger` and
    `.staff-fab__action`): closed by deletion (2026-12-17). No template
    drew the FAB (`staff-dashboard.spec.ts` asserts that it is absent), so
    its rules were deleted with the other dead feature CSS; a FAB that
    returns is written on the motion tokens.
- **Named as not owed, each with its reason:**
  - The three exceptions above.
  - The loops: `ui-progress-view`'s spin, `ui-progress-disc`'s turning ring
    and `ui-avatar-orbit`'s turn.
  - The set pieces of the marketing-reveal row, held as built:
    `ui-avatar-orbit`'s entrance and pulse (the staff welcome's picture) and
    `ui-ambient-video`'s fade, with their `scale` and their `-entrance` or
    `-standard` ease; the work gallery's caption and the hiring section's
    words, which already rise with a blur on `-emphasized`, as row 6 asks.
  - `ui-confetti`'s burst (`confetti.ts`), a set piece of physics: each
    piece falls on a random timing of its own.
  - The showcase token table's demo dot (`token-table.ts`), which plays each
    motion token as it is.
- **Left out entirely,** because one change moves them all onto the snappy
  spring (the press-scale pull request of
  `docs/designs/creativo-design-skill.md`, PR 7, item 46): every press
  scale that a `transition` carries or drops, including the map pin
  heads', the visit pills', the schedule toolbar's and the showcase index
  and chapter tiles' (the chapter tile's hover grow rides the same
  transition), and the switch's track and knob.

**Rows that move (2026-11-27).** A list arranged with `uiReorderList` glides on
every move, however it was made: each row travels to its place on the snappy
spring and its corners morph to the place it takes, the row in the hand a card
of its own until it lands. Quick actions behind a row are `ui-swipe-actions`:
the row gives up room rather than sliding out of the list, and each action is
a segment of the group growing out of the edge.

## Large titles

**Ruled 2026-12-21, measured on iOS 26** (Apple Fitness's and TIDE's native
sheets): the large title's capitals stand about 22 pt under the bar's 44 pt
buttons. Our `largeTitle` line box carries its capitals 3.8 below its top, so
the line box stands 18 under the buttons, on a page and in a sheet, under
either bar. (The 2026-12-20 rule put the capitals about 12 under the buttons,
13 on Visits; that read as cramped against iOS.)

**Choose a sheet height by task.** Use `ui-modal-sheet` and let the shared
shell size it. Keep that height through loading, validation, selection and
subsequent steps. See the [product inventory](design-research/2026-12-28-sheet-audit.md)
and [Apple’s sheet guidance](https://developer.apple.com/design/human-interface-guidelines/sheets).

- **Large** is the default for editing, searching, long lists and reading.
  Keep the default `automatic` width for forms. Reserve `uiPresentationSizing="page"`
  for galleries and wide media.
- **Medium to large** suits a contextual preview or a quick choice. Project
  `<ui-sheet-grabber [uiLabel]="t('shell.ui.resizeSheet')" />`. The user can
  tap, drag, scroll or use the keyboard. The shell switches to large when
  space or text size requires it and on wide screens. Only resizable sheets
  show a grabber.
- **Fitted** is for short, stable messages with all content known on open.
  A simple confirmation uses `ui-alert`.
- Always provide a visible way to close. Keep full-screen tasks, photo viewers
  and the nonmodal `ui-detent-sheet` over a map distinct. Avoid feature-specific
  height calculations and overrides.

**The head places itself, as `.navigationTitle` does in SwiftUI.** A screen
declares its title, and the design system stands it there:

- The head is `ui-sheet-headline` holding an `[uiSheetLargeTitle]` (and any
  lines under it). Never a bare `h1`/`h2` with `uiSheetLargeTitle`, never a
  feature wrapper that restacks title and lede.
- Two tokens own the distance (`libs/ui/support/tokens/tokens.css`):
  `--sys-large-title-gap` (18, buttons to the line box) and
  `--sys-bar-edge-room` (`compact` + 1, the room a navigation bar leaves under
  its buttons: its padding and hairline). The standard headline adds
  `margin-block-start: calc(gap − edge-room)`. A hero head rises instead
  (`--ui-sheet-headline-rise`), and a folded head gives the margin back.
- **Under `ui-sheet-header`** (a sheet's bar, or `uiPage` on a pushed page),
  the container pads nothing above the head: no `padding-block-start` on the
  body that holds it and no `margin-block-end` on the bar.
- **A pushed page with a back button and a title** stands its bar as
  `ui-sheet-header uiPage`, never a `ui-toolbar` with a hand-placed title, so
  its large title folds into the bar as on iOS. The element that holds the bar
  and the head declares `timeline-scope: --ui-sheet-headline`.
- **Under a one-row sticky `ui-toolbar`** (a tab root whose bar holds a
  principal control, as Visits does), the bar floats and reserves no room, so
  the page starts at `--ui-toolbar-large-title-inset`: where a navigation
  bar's edge would stand under the toolbar's button row
  (`(52 + 44) / 2 + edge-room`). The head then places itself as under any
  bar. The bar sets `uiBackgroundVisibility="automatic"` (≙
  `.toolbarBackgroundVisibility(.automatic)`): its fade stays clear at rest,
  so it never washes the title, and lands when the large title passes under
  it.
- **Under the site header on a phone** (Home's tab title), the page starts
  at `compact` (the header's band) plus the toolbar inset.
- **A page without a large title** (the visit editor's root, wallet and
  photo; a bar that names its page from rest) keeps `regular` above its first
  thing.
- **Below the head** comes the container's own gap: `comfortable` on a page,
  the body's `regular` in a sheet.

Composed heads that are not a title with lines read the two tokens directly
(the Analytics card's name over its figure, `.analytics-card__head`). Not on
this rule: the cover-photo sheets (the landing's locations, the catalogue's
contact sheet), whose title sits on the photo, and the Analytics tab root,
which has no bar.

## Interaction grammar

- **One hover/press grammar.** A pressable card, row or tile carries
  `uiInteractive` (`data-interactive`, `modifiers.css`): a state-layer overlay
  of `currentColor` at the theme's alpha ladder (`--sys-state-layer-hover`,
  `--sys-state-layer-press`) and the surface press scale
  (`--sys-press-scale-surface`, 0.99); controls press at
  `--sys-press-scale-control` (0.97). `ui-button` and `ui-chip` carry their
  own per-variant tiers. In light a lifting `ui-card` (`plain`, `elevated`)
  hovers by its lift alone and keeps the wash for press (owner, 2026-12-02).
  In dark an interactive card carries no shadow, at rest, hovered or
  pressed: hover and press are the state layer's two alphas, as on a row
  (owner, 2026-12-11). The theme files decide through
  `--sys-elevation-interactive`, `--sys-elevation-interactive-lifted` and
  `--sys-state-layer-hover-lifted`, and `card.css` names no theme
  (`libs/ui/support/tokens/interactive-card.spec.ts` holds both halves).
  While the layer is on a surface (a card, a row, a tile) its quiet inks
  read `--sys-color-secondary-label-highlighted`,
  `--sys-color-tertiary-label-highlighted` and
  `--sys-color-secondary-label-on-fill-highlighted`: each a rung up in
  dark and itself in light, so its words keep their contrast under the
  layer. A status capsule inside it steps too: the share of its tone its
  word keeps, `--sys-tone-ink-strength`, reads
  `--sys-tone-ink-strength-highlighted` (35% in dark, itself in light).
  So does a word drawn in a tone's own ink (a destructive row, a status
  word): `--sys-color-destructive-label`, `--sys-color-success-label`
  and `--sys-color-warning-label` read their `-highlighted` twins (the
  label at 70% in the foreground in dark, itself in light).
  A solid green, amber or red capsule (`uiProminence="increased"`) has
  no ink left to step, so it stands one level above the layer instead
  (`z-index: 1`, inside a surface the grammar makes its own stacking
  context) and reads as it does at rest, in both themes.
  The grammar re-points the inks and sets that level in `modifiers.css`,
  and no card, row, tile, capsule or indicator restates the rule (owner,
  2026-12-11;
  `docs/accessibility-conventions.md` § Contrast).
  A tone word on a fill reads its tone's ink for a fill,
  `--sys-color-destructive-label-on-fill`,
  `--sys-color-success-label-on-fill` or
  `--sys-color-warning-label-on-fill` (the label at 70% in the
  foreground in dark, 95% in light), and under the layer that ink's
  `-highlighted` twin (30% and 90%). Nothing names them but a chosen row:
  the rule that paints its wash re-points the three inks and their
  highlighted twins to them (`list-row.css`), so a status word or a
  destructive row keeps writing the ink it always wrote. A feature that
  paints its own fill under a tone word re-points the same six tokens on
  the element that paints it.
  A row of a list on a popover is a fill as well: its quiet line (the
  secondary stamp, a status line's detail) reads
  `--sys-color-secondary-label-on-fill` through the quiet-ink channel
  (`--ui-quiet-ink`) the glass row writes on itself in `list-row.css`, on
  the rows the fill is painted on and never on a disabled one, so a
  consumer writes the ordinary `uiForegroundStyle="secondary"` (owner,
  2026-12-11).
  A menu's command (`[uiMenuItem]` with no list row, which stamps
  `data-menu-item-style="command"` on itself) is no surface of the
  grammar's: it paints its layer as its own background, behind its
  words. So the three rules in `menu.css` that paint it (hovered, the
  option the field holds, pressed) re-point the three quiet inks to
  their `-highlighted` twins, as the grammar does, and no tone ink: a
  quiet word on a command (the «/» menu's shortcuts) writes the plain
  `--sys-color-secondary-label` and steps with the layer (owner,
  2026-12-11: «Yes, fix the hints»).
  A surface family may add one signature extra, built from design-system
  parts — the landing's explore pill, the work gallery's zoom — which
  follows «Mobile press parity»; nothing else invents a hover treatment.
- **Mobile press parity.** Hover rules sit inside `@media (hover: hover)`. An
  effect with a tap analogue (a fill, a lift, a zoom, a morph) has an
  ungated `:active` mirror, so a tap on a phone shows it. An extra that only
  makes sense with a mouse (an explore label, an arrow) is hidden under
  `@media (hover: none), (max-width: 760px)`, because the whole card is the
  tap target. Neither is ever left bare. The mirror rests on the
  tap-highlight reset in `libs/ui/support/tokens/reset.css` (`cr-reset`) and on a
  passive no-op `touchstart` listener on `document` in each app root,
  registered with `document.addEventListener`, never `@HostListener`;
  without it iOS Safari skips `:active`.
- **Feedback is a promise.** Every hover and press state is gated on not
  being disabled (`:disabled`, `[aria-disabled='true']`, `[data-disabled]`);
  the shared disabled-cursor recipe is the
  `:disabled, [aria-disabled='true'], [data-disabled]` block of
  `modifiers.css`, written once for every control: the plain arrow, never
  `not-allowed` (ruled 2026-12-16 by macOS parity: macOS keeps the arrow
  over a disabled control).
- **Buttons** keep the exact 36 / 44 / 52 scale (`uiControlSize`), are
  capsules unless a panel is asked for, render white over media (where a
  `ui-media-card` or `uiBackdrop="media"` says a photograph is behind them),
  and every async button binds `uiLoading` — the button draws
  its own ring; never compose a spinner into a label. A bar button prints a
  short verb («Запази час»), never a venue or a person: the sheet's title
  already says where or with whom.
- **Focus:** one ring recipe — `outline: var(--sys-focus-ring-width) solid
var(--sys-color-ring)` at `--sys-focus-ring-offset`, ink and not a hue —
  and one field glow (`--sys-focus-glow-*`). Always `:focus-visible`, never
  a bare `:focus`.
- **A control is named by the words it prints** (WCAG 2.5.3, «label in
  name»; axe's `label-content-name-mismatch` holds it in e2e). A pressable
  card, row, ticket or tile that prints words carries no `aria-label` or
  `aria-labelledby` over them: its words, in reading order, are its name,
  and a decorative pill inside it (`span[uiButton]`) stays readable, since
  its word is the one a speech user says. Only drawings are hidden (a face,
  a date tile, a medal's figure); what a drawing alone says follows the
  words as a short `uiVisuallyHidden` phrase the presenter words (the
  visit row's `drawnName`, the medal's `uiFigureLabel`). A one-sentence
  name stays for what is not a control (an image, a group, an article) and
  for an icon-only button — whose avatar is an identity, not a label.
  Owed (2026-12-07), three controls named by more or other words than they
  print: the /book service sheet's primary button prints its verb and the
  price («Добави 15,00 €») and is named «Добави {{service}} за {{person}}»
  or its save and replace siblings (`booking-services-step.ts`,
  `primaryAria`); the /book time pick prints the chosen time and is named
  «Избери час» (`booking-schedule-step.html`); and the visit sheet's medal
  page prints «Добави фейд» on its dock button and names it «Добави Фейд
  към посещението» (`medal-detail.presenter.ts`, `accessibleName`, pinned
  by its spec).
- **Copy names the real options**, in the order people reach for them, in
  plain words: no officialese, and no gendered pronouns in Bulgarian (owner,
  2026-11-16; `docs/design-research/decisions.md`). A refusal's own rules
  are OR-55 of `docs/architecture/decisions/2026-10-26-owner-rulings.md`,
  and the sign-in code mail's are S9 of
  `docs/architecture/decisions/2026-11-17-sign-in-email-sender.md`.
- **Links:** a prose link is the ink around it on an accent underline (each
  app's `sys-base` rule); an inline link inside running copy is `uiLink`
  (secondary ink at rest, primary on hover and press). A DS-control anchor
  (`a[uiButton]`, `a[uiCard]`, `a[uiListRow]`) never takes link colour.
- **Ways out.** Every route has a way out (owner, 2026-11-24). A public
  page carries the site header: the visitor's ☰ menu, or a signed-in
  person's face, which leads to their home. A tab page carries the tab bar.
  Any other page carries an icon-only back (`nav.back`) in the bar's
  leading slot: a real `routerLink` to a fixed parent, never
  `history.back()`, because an installed app has no browser back (sign-in
  and onboarding already say so for their own bar:
  `docs/design-research/auth-flow-design.md` § 7). The shop's pages go
  back to Profile. `apps/web/e2e/no-dead-ends.spec.ts` holds every route to
  it.
- **Signed in, the tabs are the navigation** (owner, 2026-12-14 and
  2026-12-21,
  [the tab bar](./architecture/decisions/2026-12-14-tab-bar.md),
  [signed-in navigation](./architecture/decisions/2026-12-21-signed-in-navigation.md)).
  Every signed-in page drops the site header for a floating bar, at every
  width: Home, Visits, Profile for a client (the content editor too);
  Schedule, Analytics, Profile for whoever works the book. Each page leads
  with its own large title. Profile lists «Моите», «Салонът» (only the
  shop's pages the person's rights open) and «Сайтът», from `MENU_ROWS`,
  with sign-out last, and never a row that opens one of the person's tabs.
  A page hides its back only where it is the person's own tab
  (`AppTabs.holds`). Navigation only: an action is a button on the page. A
  route joins with `data.tab`. Its page keeps clear of the bar with
  `var(--cr-tab-bar-inset, 0px)`, and a page's bottom bar stands on
  `var(--cr-bar-floor)`.
- **A new page opens at its top** (owner, 2026-12-15). Back and forward
  return to where the person was. A navigation that keeps the path (the
  schedule's day and filter, the analytics period, a booking step) leaves
  the scroll to the page. The rule is `landingScroll`
  (`apps/web/src/app/shell/page-scroll.ts`); the router's own
  `scrollPositionRestoration` stays off, because it would lift the
  schedule on every `?day=` change.

## Design system first — reuse, never hand-roll

Features compose `ui-*` elements and never hand-roll a control, a sheet, a
menu, a search band or a confirmation; features never style `input`. A typed
figure is `ui-unit-field`, a code `ui-code-field`, a sum that is the screen
`ui-amount-field`, a bounded value `ui-slider`; a yes/no question is
`ui-alert`, a form `ui-modal-sheet`; a sheet page's title and search are
`ui-sheet-headline` + `ui-search-field`. When the element is missing a
capability, extend the original in `libs/ui` — never copy it beside itself.
Icons are `ui-icon` over the registry in `libs/ui/foundations/icons` (inline SVG); no
stylesheet may summon an icon font.

**One domain vocabulary (owner, 2026-11-15 and 2026-11-16).** Each domain
thing has one name and one look, drawn with the app's own part and linked to
where it is handled: a visit is `lib-visit-row`, a date is `ui-date-row` or
`ui-date-pill`, a warning is `ui-notice`; its words follow the one voice and
the one word for a barber of the owner's rulings of 2026-10-26
(`docs/architecture/decisions/2026-10-26-owner-rulings.md`, OR-51). A number
about domain things is not enough; show the things. One kind of input looks
the same on every screen: the elements above.
When a pattern built on one screen is needed on another, it moves into the
design system, and the old screen moves onto it in the same change. A notice
about many things gets one action, into the screen that already handles
them, rather than a list of its own. A list that is all one person's never
repeats that person on every row.

## Theming by context

An element takes its look from where it stands, as a SwiftUI view reads its
environment ([the decision](./architecture/decisions/2026-12-15-contextual-styling.md),
[the design](./designs/contextual-styling.md)). Nobody styles an element by
the place it is in: not a template, not a feature sheet, not another
element's sheet.

- **Containers provide, elements resolve.** A container gives its content a
  context through Angular DI (`provideUiEnvironment`,
  `@creativo/ui/foundations`) and stamps it on itself as `data-ui-provides`:
  a top or bottom toolbar, the page and sheet action bars (`floatingBar`),
  a section header, a card, a list group and the row inside it, a form, a
  menu, an alert, a tab bar. A look depends on where an element stands only
  where SwiftUI itself changes that view by its place; anywhere else it is
  an explicit input or an environment value a container writes (a notice
  writes bordered, neutral, regular buttons inside itself, as a SwiftUI
  view would with `.buttonStyle`, `.tint` and `.controlSize`). An element
  that reads the environment resolves each look in this order: its own
  explicit input, the nearest environment that sets that value (a
  container's modifier: `uiControlSize`, `uiButtonStyle`, `uiLabelStyle`,
  `uiTint`, `uiBackdrop`, `uiBadgeProminence`, `uiHeaderProminence`,
  `uiImageScale`, `uiSymbolVariant`, ≙ `.controlSize(.large)` on a stack), the app's theme (`provideUiLooks` at its root), the element's own
  table (its `*.context.ts`), its default. It stamps where it stands as
  `data-ui-context` and what it resolved as its own look attributes
  (`data-button-style`, `data-control-size`, …), and its own sheet draws
  those.
- **Say what you mean; the place decides the look.** A template writes
  meaning: `uiPrimaryAction` or `uiRole`, `uiSelected`, a bar's `uiFill`, a
  sheet bar's `uiTotal`. An input that restates the look the place already
  resolves is an error (`creativo/contextual-defaults`, which also fixes
  it), and so is an element where the place does not draw one: a switch or
  a picker in a menu (a menu item, `ui-choice-menu`), a `uiButton` standing
  as a row of a list or a form (`button[uiListRow]`). An input that differs
  from the place's look is a deliberate choice and stays.
- **What a look is in a place lives in one sheet**,
  `libs/ui/support/tokens/theme-contexts.css` (layer `sys-tokens`), held by
  `theme-contexts.spec.ts` to four rules:
  1. a block sets knobs on the element that reads them, never on an
     ancestor: one element's class with `[data-ui-context]`, optionally
     narrowed by its own look attributes, and no combinator (a knob set on
     a toolbar would reach the buttons of a menu opened from it);
  2. knobs only: the `--ui-*` custom properties the element documents, no
     property, no re-pointed `--sys-*` token;
  3. tokens only: a `--sys-*` or `--control-*` token, a `color-mix()` of
     them, or `0`, so the schemes, density and contrast follow by
     themselves;
  4. in `sys-tokens`, after the scheme files: the element's own sheet only
     reads the knobs, and a feature's unlayered one-off still wins.
- **Structure stays with the element.** What holds an element together in a
  place (a 44-pixel target round a 36-pixel paint, a stacking order) is in
  the element's own sheet, keyed on its own `data-ui-context`, never in a
  theme and never in the container's sheet. The button keeps it in a second
  sheet of its own, `button.placement.css`, after `button.css` in
  `styleUrls` (Angular holds each component sheet to the size budget by
  itself).
- **No sheet reaches into another element.** A design-system sheet names
  only its own element and its parts; another element is reached through an
  inherited custom property (what stands behind it, as
  `--ui-control-backdrop`) or the context sheet. A feature sheet names no
  design-system element: no `.ui-*` class (nor a `[class…]` selector that
  matches one, as `[class~='ui-button']` or `[class*='ui-list-row__']`) or
  `ui-*` tag, no `[ui…]` directive attribute, no look an element stamps
  (`data-button-style`, `data-ui-context`, …) and no state only
  design-system elements stamp (`data-collapsed`, `data-presented`, a
  glyph's `data-name`, …), so a feature's own markup gives its own state a
  name of its own. A feature's one-off value is a knob the element
  documents, set on the feature's own element (`--ui-list-row-fill` on its
  own group). What its own host carries (`:host([data-…])`, its inputs) is
  its own; what the host holds (`:host(:has([data-…]))`) and what stands
  around it (`:host-context()`) are not.
- **A feature's styles live in its sheets.** A feature or web component
  names its sheet with `styleUrl` (a `.css` file under `libs/features` or
  `apps/web`), and writes its metadata as an object literal; it writes no
  inline `styles`, and its template holds no `<style>` (an inline `<svg>`'s
  included, which would apply to the whole document) and no stylesheet
  `<link>`. A feature sheet imports only another feature sheet, by a
  relative path. Stylelint reads `.css` files only, so a style anywhere
  else would pass the sheet rules unread. The web app's global stylesheet
  (`apps/web/src/styles.css`) is the one sheet that imports the design
  system's global sheets: it composes them.
- **A brand is three files and one provider**: its two scheme files, its
  own context sheet holding the blocks that differ, imported after the
  default one, and `provideUiLooks` for the looks it chooses differently.
  Meaning, the accent law and the contrast floors are not a theme's to
  change.
- **See it whole** on the showcase's Contexts page
  (`/foundations/contexts`): every element in every context, with a theme
  switch.

## Breakpoints

One set, viewport queries: **640 / 760 / 1024 px.** 640 is the app column
(`--sys-container-content`, 40rem), 760/761 is where a sheet stops being a
phone's bottom sheet (`max-width: 760px` pairs with `min-width: 761px`),
1024 (64rem) opens the admin's wide grid. CSS custom properties can't drive
`@media`, so these are documented constants; anything else is drift —
normalize on touch. Prefer size container queries when a component responds
to its container rather than the viewport; the staff schedule's named
containers are the reference (`@container staff-column (width < 5.5rem)`).
Container _style_ queries were tried and reverted as a silent no-op in
embedded Chromium (case study, Phase 4). That probe flipped the property
inline, most likely on the element it styled, and a style query never
reads that element, only its container; re-probed on 2026-12-15 with the
property on the parent, they match in embedded Chromium 156. They stay
unused because Angular 22's default browser targets (Safari 17.0,
Firefox 119) lack them: context reaches an element through the
design-system environment instead
([contextual styling](./architecture/decisions/2026-12-15-contextual-styling.md)).

A date in a row's second line, or beside space a row reserves, uses the short
weekday («чт, 17 септември», not «четвъртък, 17 септември»), and the longest
Bulgarian date, a Thursday in September, is tested at 330 px before a longer
form is chosen (2026-09-17, when the long form wrapped on the site menu's
«График» row and the owner saw it). Owed (2026-12-07): the /book review
step's day row prints the long weekday beside its time window
(`booking-review-step.html`, `dayLabel`; `booking-wall-clock.ts`, `LONG_DAY`).

## Angular mechanics

- Variants and state bind via `host: {}` metadata
  (`'[attr.data-control-size]': 'uiControlSize()'`); decorators
  (`@HostBinding`/`@HostListener`) are banned.
- Native elements are upgraded in place: `selector: 'button[uiButton],
a[uiButton]'`, `input[uiTextField]`, `a[uiCard]` — never wrapper elements
  for things the platform already has. Typography is a directive (`uiText`,
  composing `uiFont`/`uiWeight`/`uiForegroundStyle` through
  `hostDirectives`) writing `data-*` attributes, never a wrapper element.
- DS components are `ViewEncapsulation.None` with their CSS inside
  `@layer sys-components`: bare `.ui-*`/`[data-*]` selectors never match a
  component's own host under emulated encapsulation. (`ui-alert`, `ui-toast`
  and `ui-modal-sheet` keep their sheets unlayered on purpose; `alert.css`
  says why at its head.) Modifier directives have
  no view, so their CSS is the one global sheet `libs/ui/foundations/styles/modifiers.css`,
  imported once per app `styles.css`. DOM a library builds imperatively
  (MapLibre's pins) is styled from a global sheet the same way (`map.css`).
- Feature components keep the default encapsulation; `::ng-deep` is banned.
  (One showcase demo page still pierces its own `sc-demo` scaffold —
  `phone-field.page.css` — it is the one to fix, not the one to copy.)
- Popups, menus, choices and dialogs come from the DS — `ui-menu`,
  `ui-alert` (a native `<dialog>`), `ui-sheet` (stacking into the top layer),
  `ui-segmented-control` (a `radiogroup`), `button[uiSwitch]`
  (`role="switch"`). Features never hand-roll focus management or key
  handling; a missing primitive is built in `libs/ui`.
- OnPush is the v22 default; an explicit `ChangeDetectionStrategy.OnPush` is
  harmless, `Eager` needs a reason.
- A heavy surface — a sheet, an editor or a page that a tap opens (owner,
  2026-11-07; `docs/design-research/decisions.md`) — loads with
  `@defer (when <open>; prefetch on idle)` placed outside the `@if` that
  opens it. Inside the `@if`, `prefetch` never runs (NG8021), and the first
  tap waits on a fetch. Pure helpers go in a sibling file, because a value
  import from a component's file keeps that component eager.
- Nothing reads layout in the render that inserts a sheet: each forced style
  or layout there cost about 40 ms per open with the CPU slowed 4×. The scroll
  lock knows the scrollbar's width beforehand (`UiScrollbarWidth`, a
  `ResizeObserver` from boot), and `ui-sheet-header` looks for its scroller
  one frame later. Owed (2026-12-07): `ui-modal-sheet` measures its chrome
  with `getBoundingClientRect()` in `afterNextRender`, in the render that
  inserts it, to publish `--modal-sheet-chrome-height` (`modal-sheet.ts`);
  the `ResizeObserver` it starts there reports the same height without
  forcing layout.
- Anything that navigates after an animated state change first waits for the
  running view transition: the router starts one on every navigation, and
  the platform runs one at a time, so a navigation cuts the cross-fade short.
  The helpers are `runViewTransition()` and `settledViewTransition()` in
  `libs/features/staff-calendar/src/lib/shared/view-transition.ts`. No entry
  point exports them, so only the staff dashboard uses them today, and
  `settledViewTransition()` waits only for a transition started through
  `runViewTransition()`: not for the theme's cross-fade (`ThemeService`,
  `libs/ui/foundations/dark-mode`) and not for the router's own. Owed (2026-12-03): the
  helpers move to a `libs/ui` library the first time a second feature
  navigates after an animated change, and they then also track the
  transitions `ThemeService` starts.

## Layers

Every `@import` sits in one leading block of each app's `styles.css`. The
first one, `libs/ui/support/tokens/layers.css`, declares the cascade-layer order
for both apps, whatever order the rest are imported in — later layers win
regardless of specificity:

| Apps                        | Layer order (lowest first)                                                                      |
| --------------------------- | ----------------------------------------------------------------------------------------------- |
| `apps/web`, `apps/showcase` | `cr-reset`, `cr-base`, `sys-reset`, `sys-tokens`, `sys-base`, `sys-components`, `sys-overrides` |

- `cr-reset` and `cr-base` are `libs/ui/support/tokens/reset.css` and
  `reduced-motion.css`; the names predate the `--sys-*` system (see
  `reset.css`).
- `sys-reset` is each app's box-sizing and body margin; `sys-tokens` is
  `tokens.css`, the two theme files and `theme-contexts.css`.
- `sys-base` is each app's body, link and fallback `:focus-visible` ring
  rules (the landing's shared sheet adds its own), kept below
  `sys-components` so a field's own `outline: none` and glow win.
- `sys-components` holds the DS sheets and `modifiers.css`;
  `sys-overrides` holds the invariants that must survive them (tabular
  figures on every element, which the `font` shorthand would reset; a
  button with `uiSharedBackgroundVisibility="hidden"`, which draws no chrome
  in any of the states `button.css` paints; the rule stands in
  `button.placement.css`).
- Feature component CSS stays **unlayered** — encapsulation-scoped, and it
  deliberately beats every layer. It never restates type or ink that a
  `uiText`/`uiForegroundStyle` stamp on the same element already says. A
  feature sheet opts into `sys-components` only where it must lose to a DS
  rule. Never `!important` against a DS style. `!important` is sanctioned
  only where an operating-system accessibility setting must win over every
  style, and only in these places. Reduced motion: the kill-switch in
  `libs/ui/support/tokens/reduced-motion.css`, and the view-transition block of each
  app's `styles.css`. Forced colours: the focus outline in
  `libs/ui/foundations/styles/modifiers.css`.

## Enforcement

- `.stylelintrc.json` (`pnpm lint:styles`): the typography, tracking,
  stacking and motion value lists above, on `--sys-*`, govern the two app
  stylesheets and the showcase; `libs/ui/**` and `libs/features/**` are
  exempt from the value lists until their remaining literal metrics move onto
  tokens, and every stylesheet keeps the icon-font ban.
- The same run holds «Theming by context»: `creativo/ds-sheet-scope` on
  `libs/ui/**` and `creativo/feature-sheet-scope` on `libs/features/**` and
  `apps/web/**` (`tools/lint-rules/stylesheet-scope.mjs`). Neither rule
  waives anything: every selector that reaches out is an error, and so is a
  disable comment that would hide one (`reportDisables` on both rules,
  `reportUnscopedDisables` for a comment naming no rule). (The waiver list
  the rules started with shrank to empty and was retired, 2026-12-16; there
  is no list to add to.) The feature rule refuses a design-system class
  however a selector matches it (by name or by a `[class…]` selector), a
  key on a look a design-system element stamps (`LOOK_STAMPS`) or on a
  state only design-system elements stamp (`STAMPED_BY`) anywhere but on
  the feature's own host itself (`:host([data-…])`, not `:host(:has(…))`
  or `:host-context()`), and an `@import` of a sheet outside its scope (the
  web app's global stylesheet aside). Both rules read `data-name` as
  `ui-icon`'s stamp, a glyph's registry key (`nav.disclosure`), and refuse
  a key on it in every form (bare, a whole value, any part of one, any
  case) outside `ui-icon`'s own sheet and, in a feature sheet, anywhere but
  on the feature's own host (2026-12-17; the staff time grid's column
  names, which wrote a `data-name` of their own, say `data-length`).
- `creativo/feature-sheets-only` (the root `eslint.config.mjs`, an error on
  `libs/features/**` and `apps/web/**` components and templates, inline ones
  included; `tools/lint-rules/feature-sheets-only.mjs`) keeps every style a
  feature or web component declares where stylelint reads it: no inline
  `styles` (however the decorator or its key is spelled, and no metadata it
  cannot read: a name, a spread, a computed key), no `styleUrl` outside the
  feature rule's scope, no `<style>` (an inline `<svg>`'s or `<math>`'s
  included) or stylesheet `<link>` in a template (2026-12-17).
- What the lint judges is what a selector names, wherever a sheet matches
  elements by one: a rule's selector (native nesting resolved) and an
  `@scope` prelude's root and limit, which Angular's emulated encapsulation
  leaves unscoped (2026-12-17; `@scope (.ui-icon) { :scope { … } }` would
  style every glyph of the feature's template). Review still holds a
  selector that names no element (`*`, `:nth-child()`, `:not(.own)`), which
  matches whatever stands there, design-system elements included; a style
  set on one element itself (a `style` attribute or binding, a script); and
  a template that stamps a design-system state's name on its own markup
  (no feature sheet may key on it, but nothing lints the stamp).
- `creativo/contextual-defaults` (the root `eslint.config.mjs`, an error on
  `libs/features/**` and `apps/web/**` templates): no input restating what
  the place resolves, no element where the place does not draw one.
- `libs/ui/support/tokens` specs: the accent law (`accent-rule.spec.ts`,
  `accent-label.spec.ts`), corners (`corner-shape.spec.ts`), contrast
  (`contrast.spec.ts`) and the pre-paint theme script (`pre-paint.spec.ts`).
- **Frames:** smoothness is judged by frames, not only bytes (owner,
  2026-11-07; `docs/design-research/decisions.md`). What the design check
  measures, and what fails, is
  [accessibility-conventions.md](./accessibility-conventions.md) § Checking a
  screen. Whoever builds or changes a screen runs the design check on it; CI
  does not run it (owner, 2026-12-03).
- `creativo/icon-registry-only` and the icon guards of the root
  `eslint.config.mjs`: icons come from `libs/ui/foundations/icons` only.
