# Cards and list rows: light mode, hover and press — review

Date: 2026-12-01. Status: findings for the owner to rule on. Nothing has been
changed in code.

## Scope

- `ui-card`, `a[uiCard]`, `button[uiCard]` —
  `libs/ui/patterns/src/lib/card/card.css`
- `uiInteractive` (the shared hover and press layer) —
  `libs/ui/modifiers/src/lib/interactive.directive.ts`,
  `libs/ui/modifiers/modifiers.css` lines 233–315
- `ui-list-row` — `libs/ui/patterns/src/lib/list-row/list-row.css`
- `ui-list-group` — `libs/ui/patterns/src/lib/list-group/list-group.css`
- Tokens — `libs/ui/tokens/tokens.css` lines 214–300,
  `libs/ui/tokens/theme-light.css`

Light mode only. Dark mode, `ui-media-card`, `ui-pass-card` and
`uiCouponCard` are out of scope.

## Method

1. Read the CSS and the tokens.
2. Measured the live elements in the showcase (`/controls/card`,
   `/controls/list-row`) with the colour scheme forced to light, on a
   1024 px desktop viewport with a mouse. Values below are computed styles.
3. Compared with iOS screens on Mobbin. Mobbin holds still images, so it
   shows the resting look and layout but not hover or press.
4. Checked Apple's Human Interface Guidelines (sources at the end).

Limits: the Browser pane reports a mouse, so touch behaviour (iOS `:active`,
the tap-highlight reset) was not tested. Anything about touch below comes from
reading code.

## What the components do today (measured, light mode)

| Thing                            | Value                                                      |
| -------------------------------- | ---------------------------------------------------------- |
| Page background                  | `#ffffff`                                                  |
| `plain` / `elevated` card        | `#ffffff`, shadow `0 1px 2px 6%`, `0 2px 8px 4%`           |
| `muted` card, list-group segment | `#f7f7f7`, no shadow                                       |
| `accent` card                    | 8% orange over white, 1 px inset ring at 30% orange        |
| Hover layer                      | `currentColor` (`#121212`) at 6.5%, fades in over 200 ms   |
| Press layer                      | `currentColor` at 9%, fades in over 150 ms                 |
| Press scale                      | 0.99 on every `[data-interactive]` surface                 |
| Card hover / press extra         | shadow grows to `0 8px 30px 12%` (plain and elevated only) |
| Grouped row press extra          | corners morph from 5.1 px to 17.85 px over 200 ms          |
| Focus ring                       | 2 px `#121212`, 2 px offset                                |

Rough contrast of the states against what is behind them:

| Surface                    | Rest      | Hover      | Press      | Rest → hover | Rest → press |
| -------------------------- | --------- | ---------- | ---------- | ------------ | ------------ |
| White card                 | `#ffffff` | ≈`#f0f0f0` | ≈`#eaeaea` | 1.14 : 1     | 1.20 : 1     |
| Grey segment               | `#f7f7f7` | ≈`#e8e8e8` | ≈`#e2e2e2` | 1.14 : 1     | 1.21 : 1     |
| Grey segment vs white page |           |            |            | 1.07 : 1     |              |

These are not WCAG failures. A hover or press tint is feedback, not content,
and every row and card has a text label that identifies it.

## What works

- **One grammar, enforced in one place.** Every card, row and tile gets the
  same layer from `[data-interactive]`. Disabled surfaces are excluded from
  every state (`modifiers.css` 254–294). This matches the HIG's advice to
  behave the same way for similar elements.
- **Touch has its own press state.** `:active` is not gated behind
  `(hover: hover)`, so a tap shows the press even on a phone. Hover stays
  gated, so it does not stick after a tap. On iOS Safari the press shows only
  once the document has a `touchstart` listener (F3's correction).
- **Reduced Motion is respected.** Under `prefers-reduced-motion` the press
  scale is turned off and the grouped corner morph is turned off. The colour
  fades remain, which is what the HIG asks for: replace movement with fades.
- **Motion is short.** 150 ms in and 200 ms out, inside the owner's 300 ms
  ceiling for controls and the HIG's "brief and precise".
- **Real elements carry the semantics.** `a[uiCard]`, `button[uiCard]`,
  `a[uiListRow]` and `button[uiListRow]` are natively focusable and announce
  as links or buttons. The phone field's options use `role="option"` with
  `aria-selected` and `aria-activedescendant`.
- **The focused row is drawn above its neighbour.** `list-group.css` 143–150
  stops the next segment from covering the ring's lower edge.
- **The muted card matches the market.** Uber, Urban Company and Careem use
  flat grey tiles on white with no shadow for their service grids. That is
  the `muted` tone, and it does not lift on hover.
- **Row heights meet the target.** Measured heights are 44 to 76 px, all at or
  above the HIG's 44 pt default.

## Findings

Ordered by how much a user would notice. Each one says what decision it needs.

### F1. A hovered card sends two opposite signals

**Decided 2026-12-02: option B, built.** `card.css` drops the hover wash on
lifting cards (`plain`, `elevated`) with `:hover:not(:active)::after`, so the
press still greys and scales. Muted and accent cards keep the wash, since
they never lift.

**Dark, decided 2026-12-11.** This review looked at light mode only, and
option B reached dark unchanged: there the lift is a black shadow on a dark
ground, and with the wash dropped a hovered card's fill did not change. The
owner ruled that in dark an interactive card carries no shadow and says hover
and press with the state layer's two alphas. Option B is the light theme's
answer; the theme files decide between the two
([decisions.md](./decisions.md), «In dark an interactive card has no
shadow»).

![Card hover before and after option B](assets/2026-12-02-hover-review/f1-card-hover-before-after.jpg)

**Evidence.** Hovering a `plain` interactive card (showcase «Всички
контроли») turns its white surface grey (6.5% wash) and, at the same moment,
grows its shadow to `0 8px 30px 12%`. The shadow reads as "coming towards
you". The grey wash reads as "dimmed or pressed". At rest the card is the
brightest thing on the page; on hover it becomes darker than the page.

**HIG.** Apple's pointer guidance offers one effect per element. _Lift_
scales the element up and adds a shadow. _Highlight_ puts a tint behind it.
It also says not to use a shadow without scale, because an element that does
not grow does not look closer. This card does tint plus shadow, with no scale.

**Owner context.** On 2026-11-09 the owner rejected a DS-wide "lift instead of
wash" change and asked for the cards' hover to stay as it was. So this is a
question for the owner, not a fix to apply.

**Options.**

- A. Keep it as it is.
- B. On `plain` and `elevated` cards only, drop the hover wash and keep the
  lift. Keep the wash on press. Rows and muted cards stay unchanged. This is
  one rule in `card.css`, not a change to the shared grammar.
- C. Keep the wash and add a small scale-up (about 1.01) to the lift, so the
  shadow has a reason.

**Recommendation.** Try B on one screen first and show it to the owner before
applying it in `card.css`, as the 2026-11-09 ruling asks.

### F2. A row's press scale jumps; a card's press scale eases

**Fixed 2026-12-02.** `modifiers.css` gives every `[data-interactive]` a zero-specificity `transform` transition on the fast tier (150 ms), so an element's own `transition` still wins; the list-group segment rule lists `transform` beside its radius morph. Measured: standalone and grouped rows both ease now.

**Evidence.** The 0.99 press scale comes from the shared `[data-interactive]`
rule, which declares no `transform` transition. Computed transitions:

- `ui-card[data-interactive]`: `box-shadow 0.2s, transform 0.15s`. The
  scale eases.
- A standalone `a[uiListRow]` or `button[uiListRow]`: `all 0s`. The scale
  jumps in one frame.
- A row in `ui-list-group`: `border-radius 0.2s` only. The corners ease, but
  the scale jumps in the same frame.

So the same press looks smooth on a card and abrupt on a row. In a group the
corners and the size move on different clocks.

**HIG.** Apple says scaling does not suit table rows, because a row cannot
grow without overlapping its neighbours. Shrinking by 1% does not overlap
anything, but it still moves the whole list line.

**Options.**

- A. Add `transform var(--sys-motion-duration-instant)` to the shared
  `[data-interactive]` transition, and to the group's row transition beside
  `border-radius`. Every surface then eases the same way.
- B. Remove the press scale from rows only. Rows keep the tint and, in a
  group, the corner morph. Cards keep the scale.

**Recommendation.** A. It changes timing only, not the look the owner
approved. It still touches the shared grammar, so show it before merging.

### F3. Light-mode press feedback is faint

**Decided 2026-12-02: option A, keep 9%.**

**On purpose or drift (2026-12-02).** Neither, exactly. Light 9% and dark 16%
were copied unchanged from the old React app's "v2 alpha foundations" in the
migration blueprint (`docs/migration-blueprint.md`, 2026-07-21), and no
commit has tuned them since. Nobody measured them against iOS. Two things
show in the comparison: press (9%) is barely different from hover (6.5%),
and both are lighter than an iOS cell's pressed grey (`systemGray4`,
`#D1D1D6`, about 19% ink on white).

![Press ladder: rest, hover, press, 12%, 15%, iOS](assets/2026-12-02-hover-review/f3-press-ladder.jpg)

**Evidence.** Press is 9% of `#121212`. That is about 1.2 : 1 against both
white and `#f7f7f7`. Hover is 1.14 : 1. On a phone you only see the press, and
only for as long as the finger is down. The memory record for mobile press
parity shows the owner already reported taps that felt as if nothing
happened (2026-07-24). The cause then was a WebKit quirk that has since been
fixed, but a faint press makes the same complaint easier to trigger.

**Correction (2026-12-03):** the WebKit quirk was not fixed. iOS Safari
applies `:active` reliably only when the document has a `touchstart` listener,
and neither app registers one today (`apps/web/src/app/app.ts`,
`apps/showcase/src/app/app.ts`).

**Comparison.** UIKit's default selected-row grey in light mode is darker
than 9% black. This needs confirming against a real iPhone Settings row
before deciding a number.

**Options.**

- A. Leave it.
- B. Raise light mode's `--sys-alpha-press` only (for example from 9% to
  about 12%) and leave hover at 6.5%. That is one token in
  `theme-light.css`, but it changes every pressed surface in the app.

**Recommendation.** Check a pressed row on the owner's iPhone next to an iOS
Settings row first. If ours looks lighter, take B.

### F4. The showcase teaches an interactive card that the keyboard cannot reach

**Fixed 2026-12-02.** The demo is `button[uiCard]` now, and the demo's note says to put `uiInteractive` on an element that takes focus.

**Evidence.** `apps/showcase/src/app/pages/controls/card/card.page.html:118`
renders `<ui-card [uiInteractive]="true">`. That element is a custom
element: measured `tabIndex` is −1 and it has no role. It still shows the
pointer cursor, the hover wash and the press scale. Feedback promises an
action that a keyboard or screen-reader user cannot reach. The card's own
docblock says to use `a[uiCard]` or `button[uiCard]` for this.

**Real app.** A scan of `libs/**` and `apps/**` templates found no feature
doing this on `ui-card`. The risk is copy-paste from the showcase.

**Options.** Make the showcase demo a `button[uiCard]`. Optionally, have
`UiCard` log a development-mode warning when `uiInteractive` is set on the
bare `ui-card` element.

**Recommendation.** Fix the demo. The warning is optional.

### F5. The visit editor's client row has feedback where a tap does nothing (to verify)

**Evidence.** `staff-visit-editor.html:1822` puts `[uiInteractive]="true"` on
a `ui-list-row`. The only clickable element inside it is
`.staff-visit__row-press`, which starts after the leading avatar
(`staff-visit-editor.visit.css:71`). Hovering or pressing the avatar lights
up the whole row, but the click lands on nothing. The landing's location row
avoids this with a stretched `::after` on its button
(`locations.component.css:76–89`).

That row also draws its own focus ring in accent orange
(`staff-visit-editor.visit.css:89–92`). Every other interactive surface uses
the shared `--sys-color-ring`.

**Needs.** A real tap on the avatar to confirm. The row sits inside
`libSwipeToDelete`, which may change what a press does.

**Recommendation.** If confirmed, use the location row's stretched-button
pattern and drop the custom ring.

### F6. Grouped segments are barely separate from a white page (observation)

![Grouped rows on the white showcase page](assets/2026-12-02-hover-review/f6-grouped-rows-on-white.jpg)

**Evidence.** Segments are `#f7f7f7` on `#ffffff`, 1.07 : 1. Groups are told
apart by their spacing and the corner shape, not by their fill.

**Comparison (Mobbin, iOS).** Most grouped settings lists put white rows on a
grey page: [Klook][klook], [Shopee][shopee], [Venmo][venmo]. [NGL][ngl] uses
the same grey-segments-on-white layout as ours, with a slightly darker grey.
[Meetup][meetup] uses white cards with a hairline border.

**Owner context.** The chromeless segmented group is an owner decision
(2026-09-17). This is not a defect, and it is not a WCAG failure, because
every row has a label.

**Recommendation.** No change unless the owner finds groups hard to see on a
bright screen. If so, darkening `surface-secondary` slightly in light mode
would be the smallest change.

## Not a finding

- **The hover wash inside a rounded card.** A row's wash has square corners
  (`border-radius: 0`) and the card computes `overflow: visible`, so it looked
  as if the wash would poke past the card's 17.85 px corners. A magnified
  render showed the corner following the card's curve. `list-row.css` says a
  card clip does this, but the clip could not be found in computed styles.
  Worth a minute to find where it comes from, so it is not removed by
  accident.

## Decisions for the owner

1. F1: keep the card's wash plus lift, or try lift-only on hover (B)?
2. F2: add the missing transition (A), or drop the press scale on rows (B)?
3. F3: compare a pressed row with iOS on a real phone, then decide the press
   alpha.
4. F4 and F5: these are fixes, not taste. They need a go-ahead.

## Sources

- Apple HIG, Pointing devices:
  https://developer.apple.com/design/human-interface-guidelines/pointing-devices
- Apple HIG, Lists and tables:
  https://developer.apple.com/design/human-interface-guidelines/lists-and-tables
- Apple HIG, Accessibility:
  https://developer.apple.com/design/human-interface-guidelines/accessibility
- Apple HIG, Motion:
  https://developer.apple.com/design/human-interface-guidelines/motion
- SwiftUI `HoverEffect`:
  https://developer.apple.com/documentation/swiftui/hovereffect
- Mobbin service-tile references: [Uber][uber], [Urban Company][uc],
  [Careem][careem], [CVS Health][cvs]

[klook]: https://mobbin.com/screens/721d00b1-ede2-471c-ae47-bebdca4b23e5
[shopee]: https://mobbin.com/screens/4fec48e7-ac09-49b3-a08a-23378345e7d1
[venmo]: https://mobbin.com/screens/8dec1f43-2f9a-4654-a2b5-39092d366e55
[ngl]: https://mobbin.com/screens/2ead27ba-ec0e-4818-b14f-037748c06cef
[meetup]: https://mobbin.com/screens/3acc9970-f3ca-43f3-959e-c72d76090d76
[uber]: https://mobbin.com/screens/9369729e-7726-4eb7-9ae5-38dc453890ac
[uc]: https://mobbin.com/screens/e214ad8d-8998-46a2-9b4a-2b473d3788a9
[careem]: https://mobbin.com/screens/ff4258d2-8b0e-430c-9bf7-c7b011542b24
[cvs]: https://mobbin.com/screens/24514895-13ae-4cb1-8e3a-e66e1b1a5482
