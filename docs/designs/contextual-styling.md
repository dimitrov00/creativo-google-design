# Contextual styling: elements take their look from where they stand

- **Author:** Dimitar Dimitrov (drafted with Claude Code)
- **Status:** Ruled by the owner on 2026-12-15, who took every
  recommendation in § 8. The decision record is
  [2026-12-15-contextual-styling](../architecture/decisions/2026-12-15-contextual-styling.md).
  Phase 0 (§ 6) is this document and that record. Phase 1 (the
  environment and the one button) landed in #219; Phase 2 (the containers
  provide) is built as § 4 says, with the departures listed under its
  table. Phase 3 (the button) is built as § 5.1 says, with the departures
  listed under its table. Phase 4 (the label) is built as § 5.2 says, with
  the departures listed under its table. Phase 5 (the badge, the avatar,
  the progress view and the section header) is built as §§ 5.3 and 5.9–5.11
  say, with the departures listed after § 5.11's table. Phase 6 (fields,
  toggles, pickers, menus and the form) is built as §§ 5.4–5.7 say, with the
  departures listed under § 5.7. Phase 7 (rows and cards) is built as § 5.8
  says, with the departures listed under its table. Phase 8 (the guards)
  is built as § 6.2 says, with the departures listed under it: every phase
  of § 6 is done. The completion pass builds what the phases left (the
  roles' own labels, the form's header and the list row's field, the media
  slots, the size a control hands what it holds, the secondary surface read
  by the badge and the date tile, and the showcase of § 7), with its
  departures listed after § 7.3.
- **Amended on 2026-12-16** (the owner's rule: a look depends on where an
  element stands only where SwiftUI changes that view by its place; anywhere
  else it is an explicit input, or a value a container writes as SwiftUI
  writes a modifier). Where the text below says otherwise, this wins:
  - **`notice` is no context.** SwiftUI has no notice, so `ui-notice`
    provides no `context`: it writes `buttonStyle: 'bordered'`,
    `tint: 'neutral'` and `controlSize: 'regular'` inside itself as
    environment values (≙ `.buttonStyle(.bordered)`, `.tint(.neutral)`,
    `.controlSize(.regular)` in a custom view), and it and its content stand
    in the place's context. Read § 3.3's `'notice'` member, the `notice`
    rows of §§ 4, 5.1 and 5.2, and every table's `notice` entry as gone. Its
    actions are the gray chip; the seven retry actions that were the accent
    chip before (a named style kept the accent) write `uiTint="accent"`.
  - **`uiScale` is `uiImageScale`** (≙ `.imageScale(_:)`), and
    `uiSymbolVariant` (≙ `.symbolVariant(_:)`) joins it. Both are
    environment values with modifier directives as well as `ui-icon`
    inputs, so §§ 1.2, 5.2, 5.12 and the Phase 4 row of § 6 read
    `uiImageScale` for `uiScale`.
  - **The progress view keeps its size where it stands** (≙ `ProgressView`,
    which changes size only with `.controlSize`): § 5.11's `topBar` and
    `listRow` rows are `regular`, and a spinner that should be small says
    `uiControlSize="small"`.
- **Date:** 2026-12-15

## Summary

A SwiftUI `Button` is written once and looks right in a navigation bar, a
bottom bar, a list row, a menu and an alert, because each of those
containers sets the **environment** and the button's `.automatic` style
reads it. Creativo's elements are written with their look spelled out at
every use: the same back button is `uiButtonStyle="bordered"
uiTint="neutral" uiControlSize="regular" [uiIconOnly]="true"` wherever it
stands in a bar, and a count is hand-placed as `uiBadge uiTone="accent"
uiProminence="increased"` inside both `uiButton` and `uiTab`.

The decision:

1. **One environment, declared by containers through Angular DI.** Each DS
   container (`ui-toolbar`, `ui-sheet-header`, `ui-page-action-bar`,
   `ui-sheet-action-bar`, `ui-section-header`, `ui-card`,
   `ui-list-group`/`ui-list-row`, `ui-notice`, `ui-menu`, `ui-alert`,
   `nav[uiTabBar]`, `ui-media-card`, and a new form context) provides a
   `UiEnvironment` record: where this is (`context`), what is behind it
   (`backdrop`), and
   any style a caller set for the subtree. This is SwiftUI's
   `EnvironmentValues` with the same rule: the nearest value wins.
2. **Elements resolve `automatic` from it, and an explicit input always
   wins.** `resolved = explicit input ?? nearest environment value ??
the theme's looks ?? the element's own context table ?? the element's
default`. The element
   stamps the resolved value on the `data-*` attributes it stamps today, so
   every existing rule keeps working and the resolved look is visible in
   the DOM, in unit specs and in end-to-end tests.
3. **CSS inheritance keeps carrying what CSS already inherits** (font, ink,
   glyph size, the bar's backdrop, the highlighted inks), set by the same
   container from the same signal. No container style queries yet (§ 3.2
   says why, and when to revisit).
4. **Callers still declare meaning.** Role (`destructive`, and the new
   `confirm`/`cancel`/`close`), what is primary, and selection stay on the
   element. A container never makes a button destructive or prominent; it
   decides how prominent _looks_ where it stands, as SwiftUI's toolbar does
   with `.confirmationAction`.
5. **A theme says how each context looks, in two halves** (§ 3.6). Which
   look a context takes is the elements' tables, whose entries an app can
   override at its root (`provideUiLooks`). What that look measures and
   paints there is a set of `--ui-*` knobs that one context sheet
   (`theme-contexts.css`) sets on each element by its own
   `data-ui-context`, pointing at `--sys-*` tokens, so light, dark,
   density and increased contrast follow. A brand changes those two and
   its palette; nothing in `libs/ui` changes.
6. **The showcase gets a «Contexts» page** under Foundations: one matrix of
   the same markup dropped into every container, with each cell's resolved
   values printed under it and a switch to a sample theme, and every
   element page gains a generated «In context» table read from the
   element's own context table.

The work is eight pull requests after the ruling (§ 6), the
button first because it is the owner's example and carries the most hand
styling. The migration is built to change no pixel at first: each
context resolves to what the product already writes there, and a look
that should change is the owner's separate call.

## 1. What exists today

### 1.1 Contextual looks already in the system, each built its own way

| Mechanism                                                         | Where                                                                                                                                       | What it does                                                                                                                                                                                                                                                                                |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| An inherited custom property set by a container, reset by another | `--ui-control-backdrop`, contract in `control-backdrop.ts` (`@creativo/ui/foundations`; until 2026-12-16 `modifiers.css` «Floating chrome») | Page and sheet action bars, a page's sheet header and a sticky scrim toolbar frost the translucent controls inside them; `ui-menu` writes `none` on its surface from the `menu` context it provides (`uiControlBackdrop`), and the search field's suggestions set `none` on their own part. |
| Token re-pointing for a subtree                                   | `modifiers.css` «The inks under the layer»                                                                                                  | A hovered or pressed `[data-interactive]` surface steps the quiet and tone inks of everything inside it (≙ the highlighted-label environment of a cell).                                                                                                                                    |
| Ancestor selectors                                                | `list-row.css` (`.ui-card .ui-list-row[…]`), `list-group.css` (`[data-popover-surface] …`)                                                  | A row looks different inside a card, a list group or a popover.                                                                                                                                                                                                                             |
| DI context                                                        | `menu.ts`: `UiMenuItem` injects `UiMenu` (optional)                                                                                         | An item is an `option` in a listbox menu and a `menuitem` elsewhere.                                                                                                                                                                                                                        |
| DI override                                                       | `icon.ts`: `UI_ICON_OVERRIDES` (optional)                                                                                                   | A subtree can swap glyphs.                                                                                                                                                                                                                                                                  |
| Parent reads children                                             | `page-action-bar`, `sheet-action-bar`; `nav[uiTabBar]` `contentChildren(UiTab)`                                                             | The bar finds its primary by the child's _look_ (`data-spread`, prominent style); the tab bar counts tabs for its thumb.                                                                                                                                                                    |
| A flag passed by hand                                             | `uiOnMedia` on `uiButton`, `uiBadge`, `ui-section-header`                                                                                   | The caller says «this is over a photo», element by element.                                                                                                                                                                                                                                 |
| A copy                                                            | `uiButton` and `uiTab` each place `uiBadge uiTone="accent" uiProminence="increased"`; `ui-alert` draws its own `.ui-alert__action` buttons  | The same look written twice; the alert keeps a second button implementation.                                                                                                                                                                                                                |
| A size mapped by hand                                             | `button.ts`: the busy ring's size from the button's size                                                                                    | `.controlSize` flowing into a child, said in a template expression.                                                                                                                                                                                                                         |

Each works. Together they are nine ways of saying one thing, and none of
them answers «what does a button look like in a top bar» — the bar does not
say, so every use does.

### 1.2 Styling by hand at each use

Counted on 2026-12-15 by parsing all 120 templates in `apps/web/src` and
`libs/features` with `@angular/compiler` and recording each element's
innermost DS container. 213 `uiButton` uses; 148 of them stand in a
container. The same recipe repeats per container:

| Container                                                     | Uses | The recipe written at each use                                                                                                                                        | Examples                                                                                 |
| ------------------------------------------------------------- | ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `ui-toolbar`, `ui-sheet-header`, a modal sheet's leading slot | 26   | **17×** `bordered` + `neutral` + `regular` + `[uiIconOnly]` + `aria-label` (the bar button); the DS copies it 3 more times (`modal-sheet.html`, `amount-field.ts` ×2) | `client-appointments.html:17`, `admin-permission-level.html:9`, `client-booking.html:50` |
| `ui-sheet-action-bar`                                         | 51   | Primary: 14× `borderedProminent` + `[uiSpread]`, 10× `borderedProminent` + `large`. Secondary: 10× `bordered` + `large` (+ `neutral`)                                 | `booking-bag-sheet.html:285`, `staff-visit-editor.html:2624`                             |
| `ui-page-action-bar`                                          | 18   | Primary: 8× `borderedProminent` + `large`. Secondary: `bordered` + `large` + `neutral`; 3× `plain` + `small`                                                          | `admin-rhythm.html:924`, `booking-confirmed-step.html:81`                                |
| `ui-notice`                                                   | 21   | 18× `bordered` + `neutral` + `regular`, the contract `notice.ts` states in prose («never small»); **3 break it** with `small`                                         | `admin-team.html:113`, `analytics-card.page.html:130`                                    |
| `ui-list-row` trailing, `ui-list-group`                       | 16   | 12× `bordered` + `small` + `neutral` (8 of them icon-only)                                                                                                            | `staff-hours-sheet.html:207`, `staff-visit-editor.html:1392`                             |
| `ui-section-header`                                           | 6    | 6/6 `plain` + `small` + `uiSectionAction`, the contract the header's docblock states and a development warning checks                                                 | `achievement-detail.html:398`                                                            |

Beyond buttons:

- **Icons.** Inside buttons 16 icons repeat a size the button already
  gives them (`uiScale="medium"` ×10, `small` ×6); inside list rows 19
  leading icons repeat `uiScale="medium"` and about 13 set their ink by
  hand.
- **Badges.** A count in a list row's trailing slot is `increased` +
  `accent` in two places and `decreased` in a third. A badge on a media
  card's overlay gets no on-media treatment, and one beside it sets
  `[uiOnMedia]="true"` by hand.
- **Controls in bars.** The segmented control defaults to `small` and is
  set to `regular` by hand in a toolbar, a sheet header and a modal sheet
  (since 2026-12-17 a bar gives it the bar's rung, R4).
  All five search fields in action bars pass `uiControlSize="large"
uiFill`. A chip has no tint input, so three uses in action bars write a
  raw `data-tint="accent"`.
- **`uiOnMedia`** is set by hand 14 times; **`uiMaterial`** 7 times.
- **Feature CSS** restyles DS elements in about 105 lines across 104
  files, with 50 `--ui-*` overrides. Some of it is an environment by
  another name: `staff-dashboard.chrome.css:301-360` shows the toolbar
  button's title only when the bar is 600 px wide or more (a label style by
  size); `booking-bag-sheet.css:262` and two others copy the action bars'
  docking rule; `staff-visit-editor.rows.css:55-70` rebuilds the list
  group's seams for rows inside a menu.
- **A broken promise.** `media-card.ts:96-97` says accessories over the
  picture flip to their on-media look «for free». They do not: the
  on-media rules for button and badge are compound selectors on the
  element itself (`button.css:55`, `badge.css:80`), so a button inside a
  media card never matches them.

One structural fact constrains the fix: **`controls` imports `patterns`,
and `patterns` cannot import `controls`.** So `ui-alert` and `ui-toast`
draw their own `<button uiInteractive>` instead of `uiButton`
(`toast.ts:172-175` says so). One button for every context needs
`uiButton`, `uiBadge` and `ui-progress-view` in a library `patterns` can
import (§ 6, Phase 1; § 8, Q3).

## 2. How SwiftUI does it

Checked against Apple's documentation and the WWDC25 sessions on
2026-12-15. Links are in § Sources; the live documentation already lists
iOS 27 symbols, which this plan does not rely on.

### 2.1 Three ideas

1. **The environment flows down, and the nearest setting wins.** A value
   set on a view applies to it and its descendants «only up to the point
   where you apply a different environment modifier» (`EnvironmentValues`).
   A modifier on a child beats the same modifier on its parent
   (Configuring views). The appearance values that matter here:
   `controlSize`, `font`, `imageScale`, `symbolVariants`,
   `backgroundProminence` (content on a selected row resolves `.primary`
   and `.secondary` to higher-contrast styles), `headerProminence`,
   `badgeProminence`, `labelsVisibility`, `isEnabled`, `colorScheme`, and
   in iOS 26 `buttonSizing`. Two exceptions: `symbolVariant` accumulates
   rather than replaces, and toolbar background and colour-scheme
   preferences flow _up_ to the nearest bar.
2. **Styles are set for a subtree, and `.automatic` resolves by context.**
   `.buttonStyle(_:)` sets the style «for all button instances within a
   view». `PrimitiveButtonStyle.automatic` is «the default button style,
   based on the button's context»: borderless on a blank iOS canvas, and in
   a container such as a `List` «the recommended style for buttons inside
   that container». `LabelStyle`, `PickerStyle`, `MenuStyle`,
   `TextFieldStyle`, `ToggleStyle`, `LabeledContentStyle` and
   `ControlGroupStyle` say the same of their `.automatic`. There is **no
   public environment key for «I am in a toolbar»**: the container's
   placement is read by the built-in styles, not by app code.
3. **The caller declares intent; the container decides the look.**
   `ToolbarItemPlacement` has semantic placements (`primaryAction`,
   `confirmationAction`, `cancellationAction`, `destructiveAction`,
   `principal`, `status`, `navigation`) that «denote the intent», and
   SwiftUI places and draws them «based on this intent and its surrounding
   context». `ButtonRole` carries meaning (`destructive`, `cancel`, and in
   iOS 26 `confirm` and `close`), and «the system uses the button's role to
   style the button appropriately in every context».

### 2.2 What the system does in each container (iOS 26)

| Container                  | What happens to what is inside, without any styling at the use                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Toolbar / navigation bar   | Items sit on Liquid Glass, grouped into shared capsules (`ToolbarSpacer` splits groups; `sharedBackgroundVisibility(.hidden)` gives one its own). A `Label` shows **only its icon** («on iOS, buttons only display their icons by default when placed in toolbars»). Symbols take the **outline** variant and monochrome rendering. The primary action (Done) «stays separate and appears tinted»; HIG asks for the prominent style on one key action only. `.badge` works on toolbar items. Items that do not fit go to an overflow menu. |
| Bottom bar                 | The same glass groups at the bottom edge; `status` sits in its centre. On iPhone a toolbar search field moves here.                                                                                                                                                                                                                                                                                                                                                                                                                        |
| List row, Form             | A button becomes an action row. A `Toggle` is a leading label and a trailing switch; a `Picker` is a row with its label, the chosen value and a chevron; a `TextField` uses its label or prompt as the placeholder; `LabeledContent` adapts. `badge(_:)` is supplementary text in the row; `badgeProminence` sets its emphasis. A selected row raises `backgroundProminence`. Forms are grouped lists on iOS, labels leading and controls trailing.                                                                                        |
| Section header             | Styled by the list; `headerProminence(.increased)` makes it a larger heading.                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Menu, context menu         | A `Button` becomes an item with its title and icon (sources disagree on the icon's edge: the Button page says trailing, the WWDC25 session «consistently on the leading edge»); `destructive` is red. A `Toggle` becomes a checkmark item; a `Picker`'s options appear inline with a checkmark; a nested `Menu` is a submenu; a `ControlGroup` is a compact row of up to four; `Section` and `Divider` group.                                                                                                                              |
| Alert, confirmation dialog | The buttons become the alert's actions. «The default button is shown with greater prominence», the system may reorder by role, and `cancel` is the dismissal.                                                                                                                                                                                                                                                                                                                                                                              |
| Swipe actions              | Each button is a tinted segment; `destructive` is red; symbols take the **fill** variant.                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Tab bar                    | Floats on Liquid Glass; icons over titles in compact width; symbols take the **fill** variant; a badge is a red oval with white text whose styling cannot be changed; the bar may minimise on scroll.                                                                                                                                                                                                                                                                                                                                      |
| Sheet                      | A partial-height sheet is inset with a Liquid Glass background and turns opaque at full height; its navigation bar behaves as a toolbar.                                                                                                                                                                                                                                                                                                                                                                                                   |
| Over media                 | Liquid Glass adapts to what is beneath it; HIG keeps glass to the control layer («Don't use Liquid Glass in the content layer») and allows `clear` glass only over rich media, dimmed when the media is bright.                                                                                                                                                                                                                                                                                                                            |

Two rules carried over as they are: **avoid glass on glass** (glass cannot
sample other glass), and **keep prominence to one key action per view**
(«Use style — not size — to visually distinguish the preferred choice»,
HIG Buttons).

### 2.3 What carries over, and what does not

- **Carries over:** the nearest-wins environment, `.automatic` styles that
  read it, caller-declared roles and placements, and containers that reset
  styles (a menu and an alert ignore an outer `.buttonStyle`).
- **Does not:** SwiftUI's private placement plumbing. A web element cannot
  ask «am I in a toolbar» of the platform, so Creativo's environment
  carries `context` explicitly; that is the one field SwiftUI keeps
  private.
- **House defaults that differ on purpose:** a button in plain content is
  `borderedProminent` here, where iOS draws borderless; shapes are
  capsules (owner, 2026-07-30), which iOS 26 has also made the default for
  bordered buttons; and Creativo's bars use the house glass recipe
  (`--sys-material-*`), not Liquid Glass refraction.

## 3. The mechanism

### 3.1 The options

The environment needs five properties: it follows the composition
(nesting), the nearest declaration wins, an explicit setting on the
element beats it, it can change more than paint (which glyph, whether the
title shows, the size of a nested ring), and a spec can hold it.

| Option                                                                                                         | Nearest wins                                                                   | Explicit wins                              | More than paint | Unit-testable (specs run in jsdom) | Support against Angular 22's floor (Chrome 119, Safari 17.0, Firefox 119)                                                                                               | How it fails                                                                   |
| -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------ | --------------- | ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| **A. Custom properties carrying values** (`--ui-control-backdrop` today)                                       | Yes: inheritance                                                               | Yes, with a fallback the element owns      | No              | No                                 | Everywhere                                                                                                                                                              | Loud enough: a missing value falls back to the element's own                   |
| **B. Container style queries** (`@container style(--ui-context: toolbar)`)                                     | Yes: the query reads the nearest container, which inherits the innermost value | Yes, gated with `:not([data-…])`           | No              | No                                 | Chrome 111, Safari 18, Firefox 151 (2026-05-19). Baseline newly available since 2026-05-19; widely available about November 2028. Not in Safari 17.x or Firefox 119–150 | **Silent**: an engine without them draws the default look in every bar         |
| **C. Ancestor selectors / `@scope`** (`.ui-card .ui-list-row`, `@scope (.ui-toolbar) to ([data-ui-provides])`) | Selectors: no (a menu in a bar matches both); `@scope` donut: yes              | Yes, with specificity care                 | No              | No                                 | Selectors everywhere; `@scope` Chrome 118, Firefox 146, Safari 26.4 (2026-03-24)                                                                                        | Selectors: wrong look in nested contexts. `@scope`: silent where unsupported   |
| **D. Angular DI environment** (containers provide, elements inject)                                            | Yes: hierarchical injectors resolve the nearest provider                       | Yes: the element reads its own input first | **Yes**         | **Yes**                            | Everywhere (no CSS feature involved)                                                                                                                                    | Loud: a missing provider resolves to the content default, which a spec catches |

A probe in the app's embedded Chromium 156 on 2026-12-15 confirmed B
works there: a style query matched a button two levels inside the
declaring container, an explicit attribute excluded by `:not()` kept its
own look, and a menu inside a bar took the menu's value. It also showed
why the 2026-07-20 attempt «silently did nothing» (styling-typography case
study, Phase 4): **a style query never reads the custom property of the
element it styles, only of its container (the parent).** That probe flipped
the property inline, most likely on the element it measured. The engine
was not at fault, and the note in `styling-conventions.md` § Breakpoints
now says so.

### 3.2 Recommendation: D for resolution, A for what CSS already inherits

**Containers declare the environment once, through DI. Elements resolve
their discrete looks in TypeScript and stamp them as today's `data-*`
attributes. CSS inheritance carries the continuous values it already
carries.** The reasons:

- **It is SwiftUI's model.** `EnvironmentValues` is a hierarchical value
  store that flows down the view tree, nearest wins, read with
  `@Environment`. Angular's hierarchical injector is the same structure:
  `providers` on a container is `.environment(…)`, `inject()` is
  `@Environment`, and a directive that provides is a view modifier.
- **It changes more than paint.** In a bar a `Label` drops its title but
  keeps it as the name; a tab's glyph takes its filled variant; a busy
  button's ring takes the button's size; a badge in a list row is a
  trailing number, not a capsule. CSS can hide and recolour; it cannot pick
  a glyph or a template branch.
- **It is held by unit specs.** The element specs in `libs/ui` run in
  jsdom (the tokens' specs in Node), which evaluates no cascade. A resolution matrix (element × context →
  stamped attributes) is a plain spec. A CSS-only environment could be held
  only by Playwright.
- **It cannot fail silently.** Nothing in it depends on a CSS feature that
  Angular 22's default targets (Baseline widely available on 2026-05-07:
  Chrome/Edge 119, Safari 17.0, Firefox 119) may lack. Style queries are
  not Baseline widely available until about 30 months after Firefox ships
  them.
- **The existing CSS stays the contract.** The resolved look lands on the
  attributes the stylesheets already read (`data-button-style`,
  `data-control-size`, `data-icon-only`, `data-on-media` …). No rule is
  rewritten to adopt the environment; rules are only _deleted_ where an
  ancestor selector did the environment's job.

What stays in CSS, unchanged in kind: `font` and `color` (≙ SwiftUI's
`font` and `foregroundStyle` environment), glyph size following the font
(≙ `imageScale`), `--ui-control-backdrop`, and the highlighted inks. The
container writes these from the same signal it provides, so the two
channels cannot disagree (a spec per container holds that).

**Revisit B** when style queries are Baseline widely available (or the
owner narrows the browser targets): a pure-paint switch could then move
from a stamped attribute to a query. Nothing in this plan blocks that.

### 3.3 The API

A new leaf library, **`@creativo/ui/foundations`** (`libs/ui/foundations/environment`,
imports nothing): today's leaves are `tokens`, `icons`, `modifiers`,
`layout` and `wall-clock`, and the environment must sit under `icons`
(symbol variant), `layout` (the toolbar provides it), `controls` and
`patterns`.

```ts
/** Where an element stands. Only DS containers set it. */
export type UiContext =
  | 'content' // a page or a sheet's scrolling body (the default)
  | 'topBar' // ui-toolbar (top), ui-sheet-header
  | 'bottomBar' // ui-toolbar uiPlacement="bottom"
  | 'floatingBar' // ui-page-action-bar, ui-sheet-action-bar
  | 'sectionHeader' // ui-section-header's action and detail
  | 'card' // ui-card
  | 'list' // ui-list-group: the rows themselves
  | 'listRow' // ui-list-row: its leading and trailing accessories
  | 'form' // form[uiForm] (new, § 4): rows that hold fields
  | 'notice' // ui-notice's action
  | 'menu' // ui-menu, ui-choice-menu's surface
  | 'alert' // ui-alert
  | 'tabBar'; // nav[uiTabBar]

/** What is behind the element (≙ backgroundStyle, Liquid Glass adapting).
 *  `surfaceSecondary` (Phase 7): a muted card's and a list's segment grey.
 *  `surfaceElevated` (2026-12-16): the elevated surface an elevated card
 *  paints. */
export type UiBackdrop =
  'surface' | 'surfaceSecondary' | 'surfaceElevated' | 'material' | 'media';

export type UiEnvironment = {
  readonly context: UiContext;
  readonly backdrop: UiBackdrop;
  /** ≙ \.backgroundProminence: .increased on a chosen row or an accent card. */
  readonly backgroundProminence: 'standard' | 'increased';
  /** ≙ \.headerProminence: how section headers in the subtree speak.
   *  A sheet's body sets 'standard'; a landing leaves it unset (the trio). */
  readonly headerProminence?: 'standard' | 'increased';
  /** Styles a caller set for the subtree (≙ .controlSize, .buttonStyle,
   *  .labelStyle, .tint on a container). Undefined = not set. */
  readonly controlSize?: UiControlSize;
  readonly buttonStyle?: UiButtonStyle;
  readonly labelStyle?: UiLabelStyle; // 'titleAndIcon' | 'iconOnly' | 'titleOnly'
  readonly tint?: UiButtonTint;
};

/** The nearest environment, or the content default. Never null. */
export function injectUiEnvironment(): Signal<UiEnvironment>;

/** For a container's own class: merge `local` over the parent's environment.
 *  Reads the parent with `skipSelf`, so a container never sees itself. */
export function uiEnvironment(
  local: () => Partial<UiEnvironment>,
): Signal<UiEnvironment>;

/** The provider a container lists: `providers: [provideUiEnvironment(UiToolbar)]`. */
export function provideUiEnvironment(
  source: Type<UiEnvironmentSource>,
): Provider;
```

A container, the toolbar for example:

```ts
@Component({
  selector: 'ui-toolbar',
  providers: [provideUiEnvironment(UiToolbar)],
  host: {
    // What it gives its content: for its own CSS and the inherited values
    // (§ 3.2). An element's sheet and the theme key on the element's own
    // data-ui-context instead (§ 3.6).
    '[attr.data-ui-provides]': 'environment().context',
  },
})
export class UiToolbar implements UiEnvironmentSource {
  readonly uiPlacement = input<UiToolbarPlacement>('top');
  readonly uiToolbarBackground = input<UiToolbarBackground>('automatic');
  readonly environment = uiEnvironment(() => ({
    context: this.uiPlacement() === 'bottom' ? 'bottomBar' : 'topBar',
    // A transparent bar adds nothing: what is behind it is what is behind
    // the page (undefined inherits, as every unset key does).
    backdrop: this.uiToolbarBackground() === 'hidden' ? undefined : 'surface',
  }));
}
```

An element, the button:

```ts
export type UiButtonStyle =
  'automatic' | 'borderedProminent' | 'bordered' | 'strokedBorder' | 'plain' | 'glass';

readonly uiButtonStyle = input<UiButtonStyle>('automatic');
// Unset means «ask the environment»; today it defaults to 'regular'.
readonly uiControlSize = input<UiControlSize | undefined>(undefined);
private readonly environment = injectUiEnvironment();
protected readonly look = computed(() =>
  resolveButtonLook(
    { buttonStyle: this.uiButtonStyle(), controlSize: this.uiControlSize() },
    this.environment(),
  ),
);
// host: '[attr.data-button-style]': 'look().buttonStyle', and so on, plus
// '[attr.data-ui-context]': 'environment().context' — where it stands (§ 3.6).
```

`resolveButtonLook` is a pure function in `button.context.ts` beside the
element, over a **total** table, `Record<UiContext, ButtonLook>`: adding a
context does not compile until every element has decided how it looks
there (the same guard `SHOP_SERVER` gives callables in the screens ADR).
The table is also what the showcase prints (§ 7).

**Environment modifiers.** SwiftUI sets a style on a container
(`.controlSize(.small)` on a `VStack`). Creativo gets the same with
provider directives in `@creativo/ui/foundations`, under the names the
elements already use: `[uiControlSize]`, `[uiButtonStyle]`,
`[uiLabelStyle]`, `[uiTint]` on any element. On a control they sit beside
the control's own input of the same name (Angular gives both directives
the binding), so on a button `uiControlSize="large"` sizes the button _and_
everything inside it, as in SwiftUI. One clash, settled by § 8, Q6:
`ui-avatar`'s `uiControlSize` also takes its two display tiers, `tile`
(64) and `extraLarge` (112, the portrait), which no control has. They move
to their own input, `uiDisplaySize`, so `uiControlSize` takes the shared
scale only, everywhere.

### 3.4 Precedence, spelled out

For each property an element resolves, the first of these that is set:

1. **The element's own input** (`uiButtonStyle="bordered"`): an explicit
   modifier on the view, innermost of all.
2. **The nearest environment value** a caller set on an ancestor
   (`uiButtonStyle` on a `ui-stack`, or on the toolbar itself). A context
   that SwiftUI resets (a menu, an alert, the tab bar) clears these for
   its subtree, as `ui-menu` sets `--ui-control-backdrop` back to `none`
   on its surface from the same `menu` context (`uiControlBackdrop`,
   `control-backdrop.ts`).
3. **The theme's looks** (`provideUiLooks`, § 3.6) at that context, where
   the app's theme names one.
4. **The element's context table** at the nearest container's `context`.
5. **The element's default** (`content`).

The values a look paints with follow the same order (§ 3.6): a knob a
caller sets on the element itself, then the theme's block for the
element's context, then the element's fallback (today's token).

Feature CSS stays unlayered and still beats every layer, so a one-off is
still possible. It is the thing the new stylesheet lint (§ 6.2) reports.

### 3.5 What DI follows, and where it differs from the DOM

DI follows the **declaration** tree: projected content injects from the
component whose template wrote it, then up through that component's host.
So `<ui-sheet-header><button uiButton uiTrailing>` reads the sheet
header's environment, not that of a toolbar the header might draw inside
its own template. That is SwiftUI's rule too (the environment follows the
view hierarchy as written). Three consequences, each with a spec:

- A DS container that wraps projected content in an internal container
  provides the environment itself.
- `ngTemplateOutlet` and `@defer` keep the injector of the place the
  template was declared; a DS element that renders a consumer's template
  (`ui-choice-menu`'s `uiChoiceLeading`) passes `ngTemplateOutletInjector`
  where the context must change.
- A popover is in the top layer but keeps its DOM parent, so it inherits
  the trigger's CSS values and the trigger's injector. `ui-menu` therefore
  provides `context: 'menu'` and resets the inherited values: the looks a
  caller set above it (`UI_CONTEXT_RESETS_STYLES`) and, from the same
  signal, `--ui-control-backdrop`, which it writes back to `none` on its
  surface (`uiControlBackdrop`, `control-backdrop.ts`).

### 3.6 Theming: a theme says how each context looks

A theme today is token values. `theme-light.css` and `theme-dark.css` set
the `--sys-*` palette on `:root` (layer `sys-tokens`), `[data-density]`
scales the spacing unit, and `prefers-contrast: more` lifts the inks; the
light file's header promises that a future brand is «one override block».
What a theme cannot say today is «toolbar buttons». A bar button's look is
chosen at each of its 17 uses, and `button.css` reads only global tokens
(`--control-size-*`, `--control-radius-regular`, `--sys-font-callout`, the
accent wash), so a value changed for the bar changes every button in the
product. The environment gives «a button in a top bar» a name, and a theme
speaks to it in two halves, each in the channel § 3.2 already gives it:

| Half                        | What it says                                                                                                    | Where it lives                                                                                                                                             | Schemes, density, contrast                                                                     |
| --------------------------- | --------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| **Which look**              | The style, size, label style and tint an element takes in each context: its context table (§ 5)                 | TypeScript. The element's `*.context.ts` is the default; an app overrides entries with `provideUiLooks` at its root                                        | One answer in every scheme, as in SwiftUI: a toolbar button does not change style in dark mode |
| **What that look is there** | The radius, padding, font, fill and ink of the look in that context, and the surface of the container around it | CSS. One context sheet, `libs/ui/support/tokens/theme-contexts.css`, sets each element's `--ui-*` knobs on the element, keyed on its own `data-ui-context` | They follow by themselves: every knob points at a `--sys-*` token, which each scheme re-points |

**Which look.** The tables of § 5 are the default theme. An app changes
only the entries that differ:

```ts
// apps/web/src/app/app.config.ts — a brand that wants glass bars
providers: [
  provideUiLooks({
    button: {
      topBar: { buttonStyle: 'glass' },
      bottomBar: { buttonStyle: 'glass' },
    },
  }),
],
```

`provideUiLooks` lives in `@creativo/ui/foundations`. Its argument is typed
from each element's look type (`Partial<Record<UiContext,
Partial<ButtonLook>>>` for the button, and so on), so a theme can name only
contexts and looks that exist. It merges over the looks provided above it,
so the nearest wins, as with every provider, and it may be a function read
in an injection context, so a switch (the showcase's, § 7.1) can change it
while the page runs. An app sets it once at its root. It stands between
what a caller set and the element's own table (§ 3.4). The choice stays in
TypeScript for the reason the environment does (§ 3.2): a look changes
markup and names (a bar's label keeps its title only as the name, a picker
in a bar becomes a menu), and CSS cannot hand a choice back to a template.

**What that look is there.** Each element reads a knob for each value a
context varies, with today's token as the fallback, so adding a knob
changes no pixel:

```css
/* button.css — the element paints, reading its knobs */
.ui-button {
  border-radius: var(--ui-button-radius, var(--control-radius-regular));
  font: var(--ui-button-font, var(--sys-font-callout));
}
```

The context sheet is the one place that sets them. The default sheet holds
the values the product has today, taken out of the ancestor rules and the
containers' own copies of a control that hold them now:

```css
/* libs/ui/support/tokens/theme-contexts.css — how each context looks, in one file */
@layer sys-tokens {
  .ui-button {
    &[data-ui-context='alert'] {
      /* today's .ui-alert__action cell, once ui-alert draws uiButton */
      --ui-button-radius: 0;
      --ui-button-font: var(--sys-font-body);
    }
  }
}
```

The knob names here are illustrative: each element's phase (§ 6) settles
its own and lists them in its docblock, as `styling-conventions.md` asks of
every knob. A container's own surface is themed the same way, by a block on
the container's class (the bar's scrim is `--ui-toolbar-scrim` today).

Four rules keep the sheet honest:

1. **A block sets knobs on the element that reads them**, never on an
   ancestor. Its selector is one DS element's class with
   `[data-ui-context]`, optionally narrowed by that element's own look
   attributes (`[data-button-style='plain']`), with no combinator. Custom
   properties inherit, and a popover keeps its DOM parent (§ 3.5), so a
   knob set on a toolbar would reach the buttons of a menu opened from it.
   Set on the element itself, nothing inherits it but the element's own
   parts. (`@property` with `inherits: false` would stop the leak as well,
   but Firefox has it only from 128, above Angular's 119 floor.)
2. **Knobs only.** A block declares the `--ui-*` knobs its element
   documents. It writes no property (`border-radius:`) and re-points no
   `--sys-*` token: the element's own stylesheet stays the only thing that
   paints it, and a token keeps one meaning across the product.
3. **Tokens only.** A value is a `--sys-*` or `--control-*` token, a
   `color-mix()` of them, or `0`. Light, dark, density and increased
   contrast then follow with no block per scheme; a value that must differ
   by scheme becomes a new `--sys-*` token in both scheme files.
4. **In `sys-tokens`, after the scheme files.** The element's sheet
   (`sys-components`) only reads the knobs, so the two layers never
   compete, and feature CSS, unlayered, still wins for a one-off knob set on
   its own element.

**Structure stays with the element.** What holds an element together in a
context, as opposed to how it looks, is not a theme's to change. The
section header's action keeps a 44-pixel target around its 36-pixel paint
and stands above the card below it (`section-header.css:128-157`). Rules
like those move from the container's sheet into the element's own, keyed
on the element's `data-ui-context` (§ 6.2's stylesheet lint), and the
context sheet holds only knobs. The button's stand in a second sheet of its
own, `button.placement.css`, listed after `button.css` in `styleUrls` so the
cascade is the one sheet's (_2026-12-17_: Angular holds each component sheet
to the 10 kB budget by itself, and one `button.css` passed it); the lint
reads `<element>.<part>.css` as that element's own.

**Two attributes.** Rule 1 needs an element to say where it stands, and a
list row is both an element and a provider, so the two get different
names:

- `data-ui-context` on every element that reads the environment: the
  context it stands in (a row: `list`).
- `data-ui-provides` on every provider: the context it gives its content (a
  row: `listRow`).

The element's sheet and the context sheets key only on `data-ui-context`.

**A brand is three files and one provider**, and nothing in `libs/ui`
changes: its two scheme files (the `--sys-*` palette), its own context
sheet holding only the blocks that differ (imported after the default
sheet, same selectors, so it wins by order), and `provideUiLooks` in its
app config:

```css
/* a brand's context sheet: capsule bar buttons, nothing else */
@layer sys-tokens {
  .ui-button {
    &[data-ui-context='topBar'],
    &[data-ui-context='bottomBar'] {
      --ui-button-radius: var(--control-radius-capsule);
    }
  }
}
```

**What a theme cannot change.** Meaning stays with the callers (role,
`uiPrimaryAction`, selection, ARIA), and the floors the token specs hold stay
floors. The accent and contrast specs in `libs/ui/support/tokens` read `button.css`
and `modifiers.css` by path today; they read the context sheets the same
way, so no theme makes a word orange or drops a context's ink below 4.5:1
on its fill (§ 6.2).

## 4. Containers that become providers

Each provider sets `context` and `backdrop`, stamps it as
`data-ui-provides` (§ 3.6), may reset what a caller set above it, and
writes the CSS-inherited values from the same signal. «Caller
declares» is what stays on the element because it is meaning, not look.

| Container                                                     | `context`       | `backdrop`                                                                  | Resets for its subtree                             | CSS it writes for the subtree                              | Caller declares                                                                                       | SwiftUI                                                                  |
| ------------------------------------------------------------- | --------------- | --------------------------------------------------------------------------- | -------------------------------------------------- | ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `ui-toolbar` (top)                                            | `topBar`        | `surface` (`automatic`, `scrim`); inherited (`hidden`, a bar over media)    | —                                                  | `--ui-control-backdrop` when sticky over scrolling content | Placement of each item: leading, principal (title), trailing; `uiRole="confirm"`/`"cancel"`/`"close"` | `.toolbar` with `ToolbarItem(placement:)`, navigation bar                |
| `ui-toolbar uiPlacement="bottom"`                             | `bottomBar`     | as above                                                                    | —                                                  | as above                                                   | as above; spacing between groups                                                                      | `ToolbarItem(placement: .bottomBar)`, `ToolbarSpacer`                    |
| `ui-sheet-header`                                             | `topBar`        | `surface` at rest, `material` once landed                                   | —                                                  | `--ui-control-backdrop` (page form, today)                 | `[uiLeading]` / `[uiTrailing]` slot; role `close`/`confirm`                                           | A sheet's navigation bar                                                 |
| `ui-page-action-bar`, `ui-sheet-action-bar`                   | `floatingBar`   | inherited (they are chromeless)                                             | —                                                  | `--ui-control-backdrop` (today)                            | **`uiPrimaryAction`** on the one primary (today the bar guesses it from the look)                     | `.safeAreaInset(edge: .bottom)` with glass controls, `.bottomBar`        |
| `ui-section-header`                                           | `sectionHeader` | inherited                                                                   | —                                                  | —                                                          | `uiSectionAction`, `uiSectionDetail` slots                                                            | `Section` header, `.headerProminence`                                    |
| `ui-card`, `a[uiCard]`, `button[uiCard]`                      | `card`          | `surface`; `backgroundProminence: increased` for `uiTone="accent"`          | —                                                  | —                                                          | Whether the card is one press (`a`/`button` form)                                                     | `GroupBox`, a `NavigationLink` label                                     |
| `ui-list-group`                                               | `list`          | `surface`                                                                   | —                                                  | —                                                          | —                                                                                                     | `List` with `.listStyle(.insetGrouped)`                                  |
| `ui-list-row`                                                 | `listRow`       | inherited; `backgroundProminence: increased` when `uiSelected` or prominent | —                                                  | the row's inks (today)                                     | `uiLeading` / `uiTrailing` slots; `uiRole="destructive"`                                              | A `List` row, `LabeledContent`, `.listRowBackground`                     |
| `form[uiForm]` (**new directive**, on the native `form`)      | `form`          | inherited                                                                   | —                                                  | —                                                          | Labels and errors bound to fields (unchanged)                                                         | `Form` with `.formStyle(.grouped)`                                       |
| `ui-menu`, the surface of `ui-choice-menu` and `ui-date-pill` | `menu`          | `material`                                                                  | `buttonStyle`, `controlSize`, `labelStyle`, `tint` | `--ui-control-backdrop: none` (written on its surface)     | `uiMenuItem` and its role (unchanged: an ARIA role is meaning)                                        | `Menu`; `.contextMenu`                                                   |
| `ui-alert`                                                    | `alert`         | `material`                                                                  | `buttonStyle`, `controlSize`, `labelStyle`, `tint` | —                                                          | Each action's `role` and `defaultAction` (`UiAlertAction`)                                            | `.alert` with `Button(role:)`                                            |
| `nav[uiTabBar]`                                               | `tabBar`        | `material`                                                                  | `buttonStyle`, `controlSize`, `labelStyle`, `tint` | —                                                          | Which tab is current (`aria-current`)                                                                 | `TabView` tab bar                                                        |
| `ui-notice`                                                   | `notice`        | inherited                                                                   | —                                                  | —                                                          | The one action                                                                                        | — (an app pattern)                                                       |
| `ui-media-card`, and `[uiBackdrop="media"]` on any element    | — (unchanged)   | **`media`**                                                                 | —                                                  | the on-media inks                                          | That the ground is a photograph or video                                                              | Liquid Glass adapting to what is under it; `.environment(\.colorScheme)` |
| `ui-modal-sheet`, `ui-detail-sheet` (their body)              | `content`       | `surface`                                                                   | —                                                  | —                                                          | —                                                                                                     | A sheet sets `headerProminence` for its sections                         |

As built in Phase 2, where it departs from the table:

- **A container that paints its own fill resets the prominence** to
  `backgroundProminence: standard` (the toolbar unless hidden, the sheet
  header, the list, the sheets' bodies, the menu, the alert, the tab bar),
  so a sheet or a menu declared inside a chosen row does not stand its
  content on the row's raised fill.
- **A sticky scrim toolbar writes the frosted `--ui-control-backdrop`**
  (`UI_CONTROL_BACKDROP_FROSTED` from `@creativo/ui/foundations`): content
  scrolls under it. Every other toolbar writes none. Phase 2 left it
  unwritten, since it changed pixels; it landed on 2026-12-16.
- **The sheet header is `material` once landed in a sheet only.** On a page
  the landed chrome is the page's own ground (the fade), so it stays
  `surface`; the page form writes the frosted `--ui-control-backdrop`
  instead, as `sheet-header.css` did.
- **A list in a menu keeps the menu's `material`.** Its rows are
  translucent segments over the menu, not a surface of their own.
- **`ui-choice-menu` provides `menu` on its own host,** because the
  consumer's trigger and extra content are projected through it;
  `ui-date-pill` does not, because its trigger sits in its own template,
  under its internal `ui-menu`, which provides.
- **Two slot markers carry § 3.5's projection case:** `UiSheetLeading`
  (`[sheet-leading]`, the header's `topBar`) and `UiDetailSheetActions`
  (`[sheet-actions]`, the docked bar's `floatingBar`). A consumer imports
  the marker beside the sheet. `[sheet-title]` and `[sheet-accessory]` are
  not re-contexted yet.
- **Each popover writes its own `--ui-control-backdrop: none`.**
  `ui-menu` writes it on its surface from the `menu` context it provides
  (`uiControlBackdrop`), and `ui-search-field` sets it on its dropdown
  part, for the suggestions, which are not a `ui-menu`. No shared
  `[data-popover-surface]` rule does; the contract lives in
  `control-backdrop.ts` in `@creativo/ui/foundations`.

Notes:

- **`uiBackdrop="media"` replaces `uiOnMedia`.** Fourteen product uses
  pass `uiOnMedia` element by element today; the hero, the film card and
  the map overlay say it once, and every element inside resolves its
  on-media look. Greenfield: the per-element input is deleted, not kept.
- **`uiPrimaryAction` replaces the action bars' guess.** The bars find their
  primary by the child's look (`data-spread`, the prominent style). With
  an environment the dependency turns round: the caller marks the primary
  (≙ `.primaryAction`/`.confirmationAction`), and the bar's context gives
  it the prominent, large look.
- **The form directive is new.** There is no form element today; native
  `<form>` already carries the semantics, so the provider is a directive on
  it (`form[uiForm]`), not a wrapper. Ruled yes (§ 8, Q4).
- **`ui-sheet` and `ui-detent-sheet`** need no context of their own: what
  is in them is content, and their headers and bars are the providers
  above.
- **Not providers:** `ui-swipe-actions` (its actions are their own
  element, `button[uiSwipeAction]`, already drawn the way SwiftUI resolves
  a swipe action, so a context would only restate it) and `ui-empty-state`
  (it leaves its action's style to the caller on purpose,
  `empty-state.ts:28-30`).
- **A trigger is not inside its menu.** `ui-menu`, `ui-choice-menu` and
  `ui-date-pill` project their trigger and their items through the same
  host, so DI would hand the trigger the menu's context. `uiMenuTrigger`
  therefore re-provides the environment from _above_ the menu on its own
  element, and the trigger keeps the look of the bar or row it stands in.
  A spec per menu-like element holds it.

## 5. Element by element

**The first rule of every table: phase one resolves each context to what
the product already writes there.** Deleting the hand-written inputs must
change no pixel; a look that should change (glass groups in the top bar,
say) is a separate owner call, made once in the element's table, after the
migration. Rows marked **«new»** are contexts where the product has no
settled recipe yet, and the plan proposes one.

Tokens named are the ones the look reads; none is new unless marked.

### 5.1 Button (`uiButton`): `uiButtonStyle` gains `automatic`, the new default

| Context                                    | SwiftUI there                                                                                           | Creativo look when `automatic`                                                                                                                                                                                                                                                    | Size · hit target          | Tokens                                                                                                   |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- | -------------------------------------------------------------------------------------------------------- |
| `content`                                  | Borderless (iOS)                                                                                        | `borderedProminent`, capsule: today's default, kept                                                                                                                                                                                                                               | `regular` 44 · 44          | `--sys-color-primary`, `--sys-color-on-primary`, `--control-size-regular`, `--control-radius-capsule`    |
| `topBar` (toolbar, sheet header)           | Glass group, icon only, outline glyph; the primary action tinted and apart                              | `bordered` + `neutral`, a circle when its label resolves icon-only (any label with a glyph does), the title kept as its name; a text-only label (Done, Edit) stays a capsule with its word. `uiRole="confirm"` → `borderedProminent`                                              | `regular` 44 · 44          | `--sys-alpha-interactive`, `--control-size-regular`, `--ui-control-backdrop` (thin material when sticky) |
| `bottomBar`                                | As the top bar, at the bottom edge                                                                      | As `topBar`                                                                                                                                                                                                                                                                       | `regular` 44 · 44          | as `topBar`                                                                                              |
| `floatingBar` (page and sheet action bars) | Glass controls (`.buttonStyle(.glass)`) on a bar that floats over content; the one key action prominent | `uiPrimaryAction` → `borderedProminent`, trailing. Others → `glass` + `accent` (≙ iOS 26 `.buttonStyle(.glass)`; ruled 2026-12-16)                                                                                                                                                | `large` 52 · 52            | `--control-size-large`, `--control-radius-capsule`, `--ui-icon-large`, `--ui-control-backdrop`           |
| `sectionHeader`                            | A borderless text button in the header                                                                  | `plain`, trailing (today's contract, now resolved instead of warned)                                                                                                                                                                                                              | `small` 36 · 44 (the slop) | `--control-size-small`, `--sys-font-subheadline`, `--sys-color-secondary-label`                          |
| `listRow` (an accessory)                   | An accessory needs an explicit bordered/borderless style, or the whole row becomes the button           | `bordered` + `neutral`, a circle when icon-only                                                                                                                                                                                                                                   | `small` 36 · 44            | `--control-size-small`, `--sys-alpha-interactive`                                                        |
| `list`, `form` (the button _is_ a row)     | An action row: the whole row, the title tinted                                                          | Not a `uiButton`: the row form `button[uiListRow]`. Lint reports a `uiButton` that is a direct row                                                                                                                                                                                | the row's                  | —                                                                                                        |
| `notice`                                   | —                                                                                                       | `bordered` + `accent` (the notice's contract, «never small», now resolved; one accent retry everywhere, ruled 2026-12-16)                                                                                                                                                         | `regular` 44 · 44          | `--sys-color-accent` at 12%                                                                              |
| `card`                                     | No resolved style                                                                                       | As `content` (no product recipe to keep)                                                                                                                                                                                                                                          | `regular`                  | as `content`                                                                                             |
| `menu`                                     | Becomes a menu item: title and icon, `destructive` red                                                  | Not a `uiButton`: `uiMenuItem`. A trigger keeps its outer context (§ 4)                                                                                                                                                                                                           | the item's                 | —                                                                                                        |
| `alert`                                    | The alert's action; the default one more prominent; reordered by role                                   | Today's `.ui-alert__action` look, moved into the button's alert context so `ui-alert` draws `uiButton`: a full-width text cell between hairlines, body type, `defaultAction` semibold, `destructive` in the role's ink. (iOS 26's capsule answers would be a later call, § 8, Q8) | `large` 52 min · the cell  | `--sys-font-body`, `--sys-color-separator`, `--sys-color-destructive-label`, `--control-size-large`      |
| any, `backdrop: media`                     | Glass adapts to the media under it                                                                      | `glass` resolves to its on-media film; `borderedProminent` to the white pill (today's `uiOnMedia` looks, now from the backdrop)                                                                                                                                                   | unchanged                  | `--sys-color-on-media`, `--sys-material-regular-blur`                                                    |

Roles (`destructive`, and the new `confirm`, `cancel`, `close`) stay
caller-declared and recolour any resolved style, as today. A `close` or
`confirm` button with no label of its own draws the standard glyph
(`xmark`, `checkmark`) and the localised name, as iOS 26 does. `uiSpread`
stays explicit: it is geometry the caller asks for. The busy ring takes the
resolved size (today `button.ts` maps it by hand). The count badge
(`uiBadgeCount`) is the corner badge of § 5.3.

As built in Phase 3, where it departs from the plan:

- **`uiPrimary` is `uiPrimaryAction`** (owner, 2026-12-15: name it as
  SwiftUI does — the `.primaryAction` placement), everywhere; the button
  stamps `data-primary-action`, and the bars dock that mark or
  `uiRole="confirm"` alone. The roles already were SwiftUI's
  (`ButtonRole.destructive`, `.cancel`, and iOS 26's `.confirm`, `.close`).
- **`uiSpread` is deleted** (owner, 2026-12-15). SwiftUI has no such
  modifier, and it set no width: in a bar the spread primary hugged its
  label as a 52-tall capsule with insets of its own, and only
  `uiFrame uiFrameMaxWidth="infinity"` (≙ `.frame(maxWidth: .infinity)`)
  made it fill. A sheet's call to action now takes the floating bar's
  `large` size, so the `regular` pins on those buttons went with it; a
  full-width row stays `uiFrameMaxWidth="infinity"`, its label centred.
  The `--control-spread-inset-*` tokens went too.
- **The alert's `preferred` is `defaultAction`,** after
  `.keyboardShortcut(.defaultAction)`: the answer Return gives, drawn
  bold. Its `role: 'default'` is gone: an answer with no role is SwiftUI's
  `nil` role.
- **Seven notice actions, not three, were `small`** and become `regular`:
  the plan's census was older. They are the one visible change.
- **The look is one flat record** (`ButtonLook`: `buttonStyle`, `tint`,
  `controlSize`, `primaryActionButtonStyle`, `primaryActionTint`), so a
  theme overrides one field and keeps the rest. `UiButtonTint` gains
  `accent`, and the environment and the table hold `UiDrawnButtonStyle`
  (the style without `automatic`).
- **The tint goes with the style.** A style the caller names keeps the
  accent unless a tint is named too, so a `bordered` written alone in a
  bar is still the accent chip it was, not the bar's neutral one.
- **Two weight tokens,** `--sys-font-weight-regular` and
  `--sys-font-weight-semibold`, so the context sheet sets a weight with a
  token (rule 3 of § 3.6).
- **What holds an action in its place is the button's own CSS,** keyed on
  `data-ui-context`: the section header's slop and anchor (moved out of
  `section-header.css`) and the alert cell's grid, focus ring and still
  press, in its placement sheet, `button.placement.css`, since 2026-12-17
  (§ 3.6). The context sheet holds only the face (radius, type, ink,
  padding). The alert's answers keep `uiInteractive` for their state
  layer.
- **The bordered glyph keeps the accent for every role but
  `destructive`,** so `confirm`, `cancel` and `close` read as before.
- **Deferred:** the standard `close` and `confirm` glyphs and the top
  bar's icon-only circle wait for `ui-label` (Phase 4); `uiIconOnly`
  stays. The corner badge has no part that follows the size, so it is
  unchanged until it is shared with `uiTab` (Phase 5).
- **The census and the lint share one model,** `tools/lint-rules/ui-contexts.mjs`,
  which reads `button.context.ts` itself. The lint judges only a button its
  own template places (a component's host may stand anywhere); the census
  follows hosts across templates, and the inputs it found redundant at
  template roots were deleted by hand from its list. A style modifier set
  around a button on another element counts as unknown, so the button keeps
  what it wrote.
- **«In context» (§ 7.2) on the button's page** is a figure strip example
  and a table `pnpm ui:docs` writes into the page record from
  `button.context.ts` and the context sheet; the shared `sc-context-strip`
  and the Contexts page's picker, override and sample theme (§ 7.1) wait
  for the next element that needs them.

### 5.2 Label and icon: a new `ui-label` (≙ `Label`), and `ui-icon`

There is no `Label` today: a button's content is a `ui-icon` and a word,
and an icon-only button is `[uiIconOnly]="true"` plus an `aria-label` (90
and 83 uses). A label element is what lets a context hide the title and
keep it as the name. **New element, ruled yes (§ 8, Q5).**

| Context                     | SwiftUI there                                       | `ui-label` look when `uiLabelStyle` is `automatic`                                      | `ui-icon` there                                                                             | Tokens                                            |
| --------------------------- | --------------------------------------------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| `content`, `card`, `notice` | Title and icon                                      | `titleAndIcon`, glyph leading                                                           | Sized by the font it sits in (today)                                                        | `--ui-icon-medium`                                |
| `topBar`, `bottomBar`       | Icon only; outline variant; monochrome              | `iconOnly`: the title is visually hidden and names the control (no `aria-label` needed) | Outline glyph, the bar's ink                                                                | `--ui-icon-medium`, `--sys-color-foreground`      |
| `floatingBar`               | (not specified)                                     | `titleAndIcon`; an explicit `iconOnly` for the secondary glyph buttons                  | The large step                                                                              | `--ui-icon-large`                                 |
| `listRow`                   | (not specified in the docs)                         | `titleAndIcon`, glyph leading in the row's glyph column                                 | Medium, the row's glyph ink (today `list-row.css:255`)                                      | `--ui-icon-medium`, `--sys-color-secondary-label` |
| `menu`                      | Title and icon; sources disagree on the icon's edge | `titleAndIcon`, glyph leading (the WWDC25 reading, and today's `uiMenuItem` layout)     | Small, secondary ink                                                                        | `--ui-icon-small`, `--sys-color-secondary-label`  |
| `tabBar`                    | Icon over title (compact); **fill** variant         | Icon over title                                                                         | **Filled variant** when the registry has one; accent when current (today `tab-bar.css:105`) | `--ui-icon-large`, `--sys-color-accent`           |
| `sectionHeader`             | Header styling                                      | `titleAndIcon` (the header's glyph is `increased`'s alone, unchanged)                   | Medium                                                                                      | `--ui-icon-medium`                                |

`ui-icon` keeps `uiScale` as its explicit override; the 35 redundant
`uiScale` uses inside buttons and rows (§ 1.2) go. The filled variant needs
a registry convention (`tab.home` / `tab.home.fill`, or a `fill` key per
entry) — part of Phase 4.

As built in Phase 4, where it departs from the plan:

- **`UiLabelStyle` gains `automatic`, the default,** as the button's style
  did: it asks the place. The environment and the table hold
  `UiDrawnLabelStyle` (the style without `automatic`), and a menu, an alert
  and the tab bar forget a style set above them, as they forget the
  button's.
- **The table (`LABEL_LOOKS`, `label.context.ts`):** the top and bottom
  bars show the glyph alone; **an alert shows the title alone,** as
  SwiftUI draws an alert button's title and never its image; every other
  place shows both. The floating bar's secondary glyph buttons write
  `iconOnly`, as the table above says. The tab draws its own glyph and word
  and holds no `ui-label`.
- **`ui-label` lives in `@creativo/ui/foundations`,** beside `ui-icon`, not in a
  library of its own. Its glyph is a key (`uiIcon`) or, for an avatar or a
  drawn mark, anything projected with `uiLabelIcon` (≙
  `Label { } icon: { }`): the site header's monogram and menu mark, the
  account menu's face, the staff filter's avatar, the toast's small ✕.
  The title is always in the tree: `iconOnly` hides it visually
  (`data-visually-hidden`) and it names the control; `titleOnly` hides the
  glyph.
- **`uiIconOnly` is deleted.** The button reads its label
  (`contentChild(UiLabel)`) and stamps `data-icon-only` where the label
  shows the glyph alone, so the square box follows the place.
- **The census was older:** 91 `[uiIconOnly]="true"` and 87 `aria-label`s
  in the features (90 and 83 planned), 140 and 121 with the design system
  and the showcase. Every one is gone; no `aria-label` names a button with
  a label.
- **Most icon-only buttons are not in a bar.** 61 in the features stand in
  content, a row, a card or a sheet's body, where SwiftUI shows the title
  too; they keep the glyph alone by writing `uiLabelStyle="iconOnly"`, the
  one hand-set look the migration leaves. The lint reports a written style
  only where the place already gives it (none today), and the census lists
  every written one.
- **The redundant `uiScale` were in rows, not buttons:** 36, every one a
  `medium` on a row's leading or trailing glyph, which `list-row.css`
  already draws at the medium step. None inside a button was redundant: an
  icon-only button's glyph was `medium` in a `large` button or `small`, both
  of which differ from the button's tier. The tab's `uiScale="large"` went
  to the icon table. Ten of those `medium` glyphs stood in floating-bar
  glass buttons (the booking steps' add-guest, bag and today, the watch
  bell, the visits' today, the schedule's today and ＋, its fields reset,
  the programs' arrange and ＋) and drew 20 where the visit sheet's and the
  landing sheet's identical glass buttons draw the bar's 24; they were
  dropped on 2026-12-17 (the owner: an element takes its place's size), so
  every floating-bar glyph is the large step. A search field's magnifier
  keeps its 20, as in every search field.
- **The icon table (`ICON_LOOKS`, `icon.context.ts`) moves only the tab
  bar** (the filled variant and the large step). The bar's ink, the menu's
  small secondary glyph, the row's medium and the button's tier stay where
  they are drawn today, in each element's CSS, and the bars draw no outline
  variant: the house cut is Material Symbols Rounded FILL 1 for every glyph.
- **The filled variant is a `.fill` key in the registry's aliases**
  (`tab.home.fill` → `tab.home`, one per tab), and `filledVariantOf` finds
  it. With the FILL 1 cut every alias draws the same artwork, so the tab
  bar moves no pixel; a theme or a later outline cut registers different
  artwork under the `.fill` key.
- **The staff analytics button still shows its word from 600 px,** by its
  feature CSS over `data-icon-only`: a label style that follows the width
  waits for the size classes. The visible word is `aria-hidden`, and the
  label's title carries the pending count, so the name says it once.
- **The census JSON is `{ buttons, labels }`,** and the lint
  (`contextual-defaults`) reports a placed label's redundant `uiLabelStyle`
  with a fix, reading `label.context.ts` through the shared model.
- **The Contexts page gains «A label, every place»,** its probe reads
  `data-label-style`, and the matrix's one markup is now the button with a
  label. The label's page (`/controls/label`) has its «In context» section.

### 5.3 Badge (`uiBadge`, and `uiBadgeCount` on a control)

SwiftUI's `.badge` renders by where it is: supplementary text in a list
row (with `badgeProminence`), a red oval on a tab, a count on a toolbar
item. Creativo's badge today is one capsule, styled per use.

| Context                                                       | SwiftUI there                         | Creativo look                                                                                                                                   | Tokens                                                                    |
| ------------------------------------------------------------- | ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| On a control's corner (`uiBadgeCount` on `uiButton`, `uiTab`) | Toolbar item count; tab bar red oval  | `accent` + `increased`, on the top-trailing corner, ringed in the ground: today's look, now drawn by one shared part instead of two copies      | `--sys-color-primary`, `--sys-color-on-primary`, `--sys-color-background` |
| `listRow` trailing                                            | Supplementary text; `badgeProminence` | **new**: a count is `standard` + `accent`; `badgeProminence` (`decreased`/`increased`) settable on the list group. Ends today's three-way split | `--sys-color-accent`, `--sys-tone-ink-strength`                           |
| `card`, `content`                                             | —                                     | `standard`, the caller's tone (a status is meaning: tone stays caller-declared)                                                                 | the tone's wash and ink                                                   |
| `backdrop: media` (media card overlay, hero)                  | —                                     | The on-media capsule, without `uiOnMedia` (fixes the media card's broken promise)                                                               | `--sys-color-on-media`                                                    |
| `menu` item trailing                                          | Badges appear in menus                | `decreased` (a quiet count beside a row's word)                                                                                                 | `--sys-color-secondary-label`                                             |

### 5.4 Text fields (`uiTextField`, `ui-search-field`, the typed fields)

| Context                            | SwiftUI there                                                                                     | Creativo look                                                                                                                                            | Size       | Tokens                                                                                                  |
| ---------------------------------- | ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------- |
| `content`, sheet body              | `.automatic`: plain on iOS unless a container styles it                                           | The bordered field, today's default                                                                                                                      | `regular`  | `--sys-color-fill`, `--control-size-regular`                                                            |
| `form` row                         | Grouped form: label leading, the field plain in the row; the label or prompt as placeholder       | **new**: plain (no frame) inside the row, trailing-aligned value fields (`ui-unit-field`, `ui-time-field`); the row draws the segment                    | the row's  | `--sys-color-secondary-label` (placeholder)                                                             |
| `listRow`                          | A `TextField` in a `List` row is plain; the row is the frame                                      | plain, as in a form row: the row draws the segment                                                                                                       | `regular`  | `--sys-color-secondary-label` (placeholder)                                                             |
| `floatingBar`                      | Search in the bottom toolbar on iPhone (iOS 26), a Liquid Glass capsule, may minimise to a button | `ui-search-field` `large`, fills the room between (`uiFill` resolved), on glass (`data-glass`: the glass button's material and film; its ✕ a glass disc) | `large` 52 | `--control-size-large`, `--sys-material-fill`, `--sys-material-regular-blur`, `--sys-alpha-interactive` |
| `topBar`                           | Search top-trailing on iPad and Mac                                                               | `ui-search-field` `regular`, material frame (`uiPinned`'s look)                                                                                          | `regular`  | `--sys-material-regular-blur`                                                                           |
| `menu` (a search inside a popover) | —                                                                                                 | No backdrop (reset)                                                                                                                                      | `regular`  | —                                                                                                       |

`uiInvalid`, labels and errors stay bound by the caller (meaning, and
WCAG's job).

### 5.5 Toggles (`uiSwitch`, `uiChip`)

| Context               | SwiftUI there                             | Creativo look                                                                                                                                                           | Tokens                                            |
| --------------------- | ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| `listRow`, `form`     | `.switch`: leading label, trailing switch | `uiSwitch` trailing in the row's trailing slot, the row's label naming it (today's composition, now the default)                                                        | `--sys-color-accent` (on), `--sys-color-fill`     |
| `menu`                | A toggle becomes a checkmark item         | `uiMenuItem [uiChecked]` (exists); a `uiSwitch` inside a menu is a lint error                                                                                           | —                                                 |
| `topBar`, `bottomBar` | (a toggle in a toolbar: not documented)   | `uiChip` → the bar's rung, `regular` (was `small` until 2026-12-17, with R4's revision), frosted; `uiButton [uiSelected]` for an icon toggle                            | `--control-size-regular`, `--ui-control-backdrop` |
| `floatingBar`         | —                                         | `uiChip` → the bar's rung, `large` (was `regular` until 2026-12-17), frosted, `accent` tint when on (**new input `uiTint`** on the chip, replacing the raw `data-tint`) | `--sys-color-accent`, `--ui-control-backdrop`     |
| `content`             | `.switch` default                         | Today's defaults                                                                                                                                                        | —                                                 |

### 5.6 Pickers (`ui-segmented-control`, `ui-choice-menu`, `ui-date-pill`, `ui-date-row`)

| Context                          | SwiftUI there                                                                 | Creativo look                                                                                                                                                                        | Tokens                                                       |
| -------------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------ |
| `content`                        | `.automatic` is a wheel on iOS; segmented is asked for                        | Segmented `small` (today's default)                                                                                                                                                  | `--control-size-small`, `--sys-alpha-segment-selected`       |
| `topBar` (toolbar, sheet header) | A segmented picker in the principal placement adopts the bar's glass          | Segmented at the bar's rung, as tall as its buttons: `regular` in a top or bottom bar, `large` in a floating bar (R4 revised 2026-12-17; was `small` from 2026-12-16), frosted track | `--control-size-regular` / `-large`, `--ui-control-backdrop` |
| `form`, `listRow`                | A row with the label, the chosen value and a chevron (`.menu`)                | `ui-choice-menu` and `ui-date-pill` as the row's trailing value (the `ui-date-row` composition, generalised)                                                                         | `--sys-color-secondary-label`                                |
| `menu`                           | Options inline with a checkmark; `.menu` style → a submenu; `palette` → a row | A picker inside a menu is its items (`uiMenuItem [uiSelected]`), not a nested picker                                                                                                 | —                                                            |
| `tabBar`                         | —                                                                             | Not allowed (a tab bar holds destinations only)                                                                                                                                      | —                                                            |

### 5.7 Menu (`ui-menu` and `uiMenuItem`)

The menu is both an element (its trigger and surface) and a provider (§ 4).

| Context               | SwiftUI there                           | Creativo look                                                                                                    | Tokens                                               |
| --------------------- | --------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| `topBar`, `bottomBar` | A menu in a toolbar is an icon button   | Its trigger resolves as a bar button (§ 5.1); the surface opens below (top bar) or above (bottom bar) by default | as § 5.1                                             |
| `listRow`             | A picker-like row value                 | Its trigger is the row's trailing value                                                                          | `--sys-color-secondary-label`                        |
| `menu` (nested)       | A submenu                               | A submenu row (`uiKeepsOpen` + chevron) instead of a second popover                                              | —                                                    |
| any                   | Items take the menu's size; `menuOrder` | Items read the menu's `controlSize` (today `menu.css:310`), the surface is `material`                            | `--sys-material-fill`, `--sys-material-regular-blur` |

As built in Phase 6, where it departs from §§ 5.4–5.7:

- **Each element's table is its own file**: `text-field.context.ts`,
  `search-field.context.ts`, `unit-field.context.ts`, `chip.context.ts`,
  `segmented-control.context.ts`, `choice-menu.context.ts`,
  `date-pill.context.ts`, `menu.context.ts`; the switch and the date row
  hold only where they are not drawn (`SWITCH_INSTEAD`,
  `DATE_ROW_INSTEAD`), as do the segmented control, the choice menu and the
  date pill beside their looks. Each stamps `data-ui-context`.
- **No knobs, and nothing in `theme-contexts.css`.** Every difference these
  tables make is a value the element already draws by an attribute (its
  style, size, tint, alignment, placement or fill); no context varies a
  value a knob would carry. The form's plain text field is drawn in
  `text-field.css` (`[data-text-field-style='plain']`).
- **The text field's style is `uiTextFieldStyle`** (`automatic`,
  `roundedBorder`, `plain`), after SwiftUI's `.textFieldStyle`. The phone
  field's own search box pins `roundedBorder`, so a phone field in a form
  keeps its country search bordered.
- **`uiFill` is a search-field input**, stamped `data-fill`; the action
  bars match `:is([uifill], [data-fill])`, so the floating bar's search
  fills the room between with nothing written. The **top bar's material
  frame is not built**: no top bar holds a search field. The field's
  frost comes from `--ui-control-backdrop`, which of the top bars only a
  sticky scrim toolbar writes, so a field in one would frost; it draws
  `regular` there. A pinned band (`uiPinned`) in such a bar frosts once
  (_2026-12-17_): the band is a material of its own and the backdrop root
  of what it holds, so it sets `--ui-control-backdrop` back to `none`, as
  its dropdown and a menu's surface do; before, the frame and the text
  laid the band's film again (the field a step lighter than the band in
  light, darker in dark). In a menu it draws `regular`, with no backdrop
  to reset.
- **The floating bar's search stands on glass** (_2026-12-17_; ≙ iOS 26's
  `.searchable` field in the bottom toolbar, a Liquid Glass capsule beside
  the bar's glass buttons). The table's `glass` has no input, as SwiftUI
  has no modifier for it; stamped `data-glass`, it lays the glass button's
  material and film on the capsule's frame (`search-field.css`, read
  against `button.css` by the spec), and the text inside it takes off both
  its fill and the bar's frost: the frame's blur makes it the text's
  backdrop root, so that frost laid the frame's film a second time (the
  field a step darker than the disc in light, lighter in dark). So the
  visit editor's client dock and its «Нов клиент» disc are one surface in
  both themes. Before, the capsule kept the text field's fill under the
  bar's thin frost. Its prompt on glass reads the secondary ink for a
  fill (the plain ink was 3.9:1 there in dark; `accent-label.spec.ts`).
  The ✕ beside it (`uiDismissLabel`) is a glass disc there.
- **The value fields share one table**, `VALUE_FIELD_LOOKS` in
  `unit-field.context.ts`, read by `ui-unit-field` and `ui-time-field`:
  `small` in a row and a form, `regular` elsewhere, the environment's
  `large` read as `regular` (they have two sizes). Their CSS draws no size
  yet, so the row fields that now say `small` change no pixel. Their
  capsule (`bordered`, R18) is no place's, so `creativo/contextual-defaults`
  refuses a written `uiValueFieldStyle="bordered"` wherever the field
  stands, in a template that does not say where included (`placeless` in
  `ui-contexts.mjs`); `plain` stays everywhere. The other
  typed fields (date, phone, code, amount, one-time code) take no table of
  their own: their inner `uiTextField` reads where it stands.
- **The chip's `uiTint`** is a `UiButtonTint`; the chip stamps `data-tint`
  only for `accent`, which it draws when on. Its frost in a bar is the
  bar's `--ui-control-backdrop`, as before.
- **The segmented control in a bar takes the bar's rung** (_R4, revised
  2026-12-17_; ≙ iOS 26, where a segmented `Picker` in a `ToolbarItem`
  stands as tall as the bar's buttons on its glass): `regular` (44) in a
  top or bottom bar, `large` (52, a rung it gained for this) in a floating
  bar, `small` everywhere else. As first built a bar's was `regular`, and
  the client's appointments pinned `small` by hand; on 2026-12-16 R4 made
  every bar's `small`, and the owner, seeing the visits' 36 switch beside
  the bar's 44 buttons, reversed it. The table's bar rows are pinned to the
  button's (`segmented-control.context.spec.ts`). An environment's size is
  its rung, one for one.
- **The choice menu and the date pill** draw `trailing` (the pill also
  `small`) in a row and a form, `leading` elsewhere; the choice menu hands
  its menu the placement its own place gives. The date row's pill no
  longer pins `small` and `trailing`: it reads the row.
- **The menu opens above in a floating bar too**, which stands at the foot
  as a bottom bar does; below in a top bar; `automatic` elsewhere. It does
  not read the environment's `controlSize`: its `small` is the
  fine-pointer density, written by hand. `uiMenuItem` has no table: it
  stamps its context and takes its size from its menu (`menu.css`). In a
  row the trigger is the caller's own control, which reads the row
  (§ 5.1). **Nested menus are not built**: no product menu nests one, and
  no lint asks for a submenu yet.
- **The lint** (`creativo/contextual-defaults`, warning until Phase 8)
  reports a `uiSwitch` or a picker in a menu, and a picker in a tab bar,
  by the `*_INSTEAD` tables, with no fix; and an input that says what the
  place already gives, with a fix. `contexts-census.mjs` counts the same
  for every element, with each one's uses by context.
- **`form[uiForm]` has a page of its own** (`/controls/form`), as every
  new element must. The other elements' pages are written by hand, so they
  show their contexts on the Contexts page's second matrix (§ 7.2); the
  menu's generated page gains «In context».

### 5.8 List row (`ui-list-row`)

The row reads the `list` context of its group (or `card`, or `menu`) for
its own look, and provides `listRow` to its accessories.

| Context (of the row)        | SwiftUI there                                          | Creativo look                                                                                                                                         | Tokens                                                          |
| --------------------------- | ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `list` (in `ui-list-group`) | `.insetGrouped`: a segment with seams                  | Today's segment, seams and corners, now from `data-ui-context="list"` on the row instead of `.ui-list-group > .ui-list-row` ancestor rules            | `--sys-color-surface-secondary`, `--sys-color-separator`        |
| `card`                      | —                                                      | Today's squared rows with the card's edge corners (`list-row.css:77-140`), from the row's own attribute                                               | `--sys-color-surface`                                           |
| `menu` (a popover)          | Menu items                                             | Today's translucent segments (`list-group.css:199-335`), from the row's own attribute; fixes the rebuild in `staff-visit-editor.rows.css:55-70`       | `--sys-material-fill`                                           |
| `form`                      | Grouped form row: label leading, control trailing      | **new**: the label column and the trailing control column at the form's widths                                                                        | `--sys-space-regular`                                           |
| selected or `prominent`     | `backgroundProminence = .increased`: foregrounds adapt | Provides `backgroundProminence: increased`, so accessories (a badge, a chevron, a trailing word) take their on-fill inks without a rule per accessory | `--sys-color-secondary-label-on-fill`, `--sys-color-on-primary` |

As built in Phase 7, where it departs from § 5.8:

- **The table is `LIST_ROW_LOOKS`** in `list-row.context.ts`, two fields:
  `background` (`none` or `segment`) and `layout` (`inline` or `columns`).
  A segment in `list` and in `form` (the form's with its two columns), no
  fill of its own everywhere else. The row stamps `data-ui-context`,
  `data-row-background` and `data-row-layout`. **A menu is not a row
  context**: a menu's rows stand in the menu's group, in `list`, and over
  the menu's material (`backdrop: 'material'`) `resolveListRowLook` draws
  the segment as `glass`. A row standing in a menu with no group draws
  nothing of its own, as before.
- **A new backdrop, `surfaceSecondary`** (≙ `secondarySystemGroupedBackground`):
  a list group gives it to its rows outside a menu, and a muted card to
  what it holds. The medal reads it for its contrast warning instead of
  walking `closest('.ui-card')` and `closest('.ui-list-group')`. The badge
  and the date tile stamp it (`data-backdrop`) and key their grey-ground
  rules on that stamp: the neutral capsule takes the control fill, a past
  tile the surface chip (both were `.ui-card[data-tone='muted'] …` rules,
  so a list group's rows now get them too). The button and the avatar ask
  only whether it is `media`.
- **Two knobs, two context blocks.** `--ui-list-row-fill` is the segment's
  fill (`var(--sys-color-fill)` for a glass segment, the list's block
  narrowed by `[data-row-background='glass']`), and the chosen segment's
  wash is mixed over it; `--ui-list-row-radius` is a `neutral` or
  `prominent` row's radius (`0` in a card). The segment grey, the subtle
  rung and the selection wash stay in `list-row.css` as the defaults.
- **What a container says about itself is an inherited property, not a
  knob.** The group writes the run's outer corners
  (`--ui-list-row-start-radius`, `--ui-list-row-end-radius`) on its first
  and last child, reset on every group, so they reach a row through any
  wrapper; the card writes its edge (`--ui-card-edge-radius`) where its
  content bleeds to it (`uiPadding="none"`). They describe the container,
  not a theme's choice, so they are not in the context sheet (§ 6.2's
  «through an inherited custom property»).
- **The quiet ink is a CSS channel, not `backgroundProminence`.** A row
  that paints a fill under a quiet line (chosen, or a glass segment that
  is not disabled) writes `--ui-quiet-ink` and its twin
  `--ui-quiet-ink-highlighted`; the secondary stamp (`modifiers.css`) and a
  status line's detail read `var(--ui-quiet-ink, var(--sys-color-secondary-label))`,
  and the grammar steps the channel to its twin under the layer. DI could
  not carry it: the stamp is any element in the row, including one a
  component draws in its own template (the choice menu's second line); the
  glass ink skips a disabled row, a DOM state; and a glass segment is not
  «increased». The row still provides `increased` when chosen or
  prominent, for the accessories' own tables.
- **The glass extras key on the row or the group's own context**: the
  trailing column on `[data-row-background='glass']` or
  `[data-ui-context='menu']`, the section gap on two groups that stand in
  `menu`, the focus step on a row in `list`. The avatar rail
  (`.ui-list-group:has(.ui-avatar) .ui-list-row[data-row-background='glass'] > [uileading]`)
  and the material under a popover that holds a group
  (`[data-popover-surface]:has(> .ui-list-group)`) remain container
  rules: the first depends on the run's composition, the second paints the
  popover, not a row. Both go on § 6.2's ratchet list.
- **`uiSearchDropdown` is a directive** (`@uiPartOf ui-search-field`): it
  stands the dropdown in `menu` on `material`, so a group projected as the
  dropdown draws glass. Before, only `[data-popover-surface]` matched it.
- **A menu hands an outlet its injector** (`UiMenu.contentInjector`). The
  staff schedule's ＋ renders its acts from one `ng-template` declared
  outside its three menus; DI follows the declaration, so the acts' rows
  stood on the page and drew the page's segment, where the old
  `[data-popover-surface]` rule had drawn glass. Each outlet now passes
  `[ngTemplateOutletInjector]="menu.contentInjector"`. It is the only
  product template rendered in a menu it was not declared in.
- **A list group hands an outlet its injector too**
  (`UiListGroup.contentInjector`, 2026-12-17; a bare `#group` names the
  group, on `ul[uiListGroup]` too). A row stamped from a template declared
  outside its group stood on the page and drew the `content` look, no
  segment and no chevron (the showcase's team composition, inlined since).
  Passing `[ngTemplateOutletInjector]="group.contentInjector"` stands it in
  the group (≙ a `@ViewBuilder`'s view taking the environment of where it
  is placed). No product row is stamped that way today: the two product
  outlets in a group (the visit editor's `clientLines`, the bag sheet's
  `pulldown`) stamp a row's content, not a row.
- **`uiPageActions`** (`@uiPartOf ui-page-action-bar`, ≙ `ToolbarItemGroup`)
  retires two of the three docking copies. A caller's own group of the
  bar's controls stands them in `floatingBar`, and the bar's dock reaches
  one level into it (`.ui-page-actions > [uiprimaryaction]`). The booking
  review's and schedule's buttons gain `uiPrimaryAction`, so they resolve
  to the bar's primary look: still `borderedProminent`, accent, large. **The
  bag's re-dock stays** (`booking-bag-sheet.css`, re-keyed on the mark):
  it cancels the sheet bar's centring at regular width on purpose, so a
  total stays the bag's bottom line. Retiring it needs a sheet-bar option
  for a bar that holds a total, which is the owner's call.
- **A row in a card that does not stand in it now press-scales.** The old
  `.ui-card .ui-list-row[data-interactive]:active` reached every row in a
  card's DOM: a group's segments (the account's completion card) and a
  menu opened from a card. They stand in their group's list now and scale
  as every segment does, which is what the rule's own comment said a
  segment keeps. Press states only: no captured pixel changes. **For the
  owner to confirm.**
- **Wrapped rows are segments at any depth.** The outer corners, the
  reorder marks and the press morph reach a row through any wrapper; the
  old recipe reached one. The visit editor's menu-trigger rows
  (`li › ui-choice-menu › ui-menu › row`) take the press morph and its
  transition, which their restated segment lacked.
- **The form row** lays its label in a 40% column and the control in the
  rest, trailing; a form holds its rows directly, so the row says the half
  unit seam and the run's outer corners itself. No screen holds one: it is
  on the Contexts page and the list-row page only.
- **The lint and census** model the group's backdrop as `surfaceSecondary`,
  a muted card's too, `uiPageActions` as `floatingBar` and
  `uiSearchDropdown` as `menu` on `material`. The row has no
  `ELEMENT_CONTEXTS` entry: it has no look input a lint could find
  redundant.
- **Retired** (§ 6.2's ratchet list does not exist yet, so this is the
  list): in `list-row.css` the five `.ui-card .ui-list-row` and
  `.ui-card[data-padding='none'] > .ui-list-row` rules and the two
  `.ui-list-row[data-selected] …` quiet-ink rules; in `list-group.css` the
  twelve `.ui-list-group > .ui-list-row` and
  `.ui-list-group > :not(.ui-list-row) > .ui-list-row` segment, chosen,
  corner, reorder, press, focus and reduced-motion rules, and the six
  `[data-popover-surface] …` row rules (fill, chosen fill, the two quiet
  inks, the trailing column, the section gap); the feature rebuild in
  `staff-visit-editor.rows.css` (segment fill and corners), and the
  docking copies in `booking-review-step.css` and
  `booking-schedule-step.css`. Still on the list: the avatar rail and the
  popover's material above, the bag's re-dock, and the phone field's
  `.ui-phone-field__options .ui-list-group > .ui-list-row[data-selected]`.

### 5.9 Section header (`ui-section-header`)

| Context                                        | SwiftUI there                       | Creativo look                                                              | Tokens                                   |
| ---------------------------------------------- | ----------------------------------- | -------------------------------------------------------------------------- | ---------------------------------------- |
| `content` with no `headerProminence` (landing) | —                                   | The eyebrow, title and lede trio (today's default)                         | `--sys-font-title`, `--sys-color-accent` |
| A sheet body (`headerProminence: standard`)    | `Section` header styled by the list | The list label (today `uiHeaderProminence="standard"`, now from the sheet) | `--sys-font-footnote`                    |
| `form`                                         | `Section` header in a grouped form  | The list label, from the table                                             | `--sys-font-footnote`                    |
| `increased` set on a container                 | `headerProminence(.increased)`      | The module heading (today `uiHeaderProminence="increased"`)                | `--sys-font-title3`                      |
| `backdrop: media`                              | —                                   | The on-media words (today `uiOnMedia` by hand, 3 product uses)             | `--sys-color-on-media`                   |

### 5.10 Images (`ui-avatar`, `ui-async-image`)

| Context               | SwiftUI there                           | Creativo look                                                                                 | Tokens                   |
| --------------------- | --------------------------------------- | --------------------------------------------------------------------------------------------- | ------------------------ |
| `topBar`, `bottomBar` | An image in a toolbar sizes to the bar  | `ui-avatar` `regular`, filling a bar button's box (the account face in `site-header.html:65`) | `--control-size-regular` |
| `listRow` leading     | Leading image in a row                  | `regular`                                                                                     | `--control-size-regular` |
| `menu`                | —                                       | **new**: `small`, the menu's leading column (`uiChoiceLeading`)                               | `--control-size-small`   |
| `backdrop: media`     | —                                       | The ring in the on-media ink                                                                  | `--sys-color-on-media`   |
| Held by a control     | `.controlSize` reaches a button's label | The holder's size: a `uiButton`'s own, a `uiChip`'s one rung under its own, a group's own     | `--ui-avatar-fit`        |

The avatar's display tiers, `tile` and `extraLarge`, stay explicit, on
their own input `uiDisplaySize`, which wins over the context's size (§ 8,
Q6).
`ui-async-image` has no contextual look: a cover is content.

### 5.11 Progress (`ui-progress-view`)

| Context                  | SwiftUI there                      | Creativo look                                                                                     | Tokens                                  |
| ------------------------ | ---------------------------------- | ------------------------------------------------------------------------------------------------- | --------------------------------------- |
| Inside a busy `uiButton` | `controlSize` from the environment | The button's resolved size, one step down for `large` (today's mapping, now from the environment) | `--ui-progress-view-tint: currentColor` |
| `topBar`, `listRow`      | —                                  | **new**: `small`                                                                                  | `--control-size-small`                  |
| `content`                | —                                  | `regular`                                                                                         | —                                       |

As built in Phase 5 (§§ 5.3, 5.9–5.11), where it departs from the plan:

- **`badgeProminence` is an environment value with its own modifier,**
  `[uiBadgeProminence]` (≙ `.badgeProminence(_:)`), settable on any
  container, not an input of the list group. A menu, an alert and a tab bar
  start over. The badge's own input stays `uiProminence`.
- **`[uiHeaderProminence]` is a new environment modifier** (≙
  `.headerProminence(_:)`): it is how «`increased` set on a container»
  (§ 5.9) is written. The sheets keep providing `standard`. A menu keeps
  what is set around it, because a heading's prominence is a voice, not a
  style.
- **The corner count is `span[uiBadge uiCorner]`.** The button and the tab
  bar draw that one part. Its look is two fields of the badge's table,
  `cornerProminence` and `cornerTone` (`increased`, `accent` in every
  context), and it ignores a `badgeProminence` set around it. Where it
  hangs stays in `badge.css`, keyed on `data-corner` and, for the tab
  bar's wider offset, on `data-ui-context`.
- **The section header's table is the trio in every context.** No place
  asks for a voice: the list label comes from a sheet's body or
  `[uiHeaderProminence]`, through the environment. A `list` row was tried
  and dropped: a list group lays out rows only, so a heading inside one is
  not drawn.
- **The avatar reads `controlSize` from the environment,** so
  `[uiControlSize]` set around it sizes it as it sizes a button.
  `UiAvatarSize` and `UiAvatarDisplaySize` live in `avatar.context.ts`.
- **The avatar's on-media look is its `data-on-media` stamp alone.** It
  draws no ring of its own, so over media only the shared focus ring
  (`--sys-color-ring`) re-inks; nothing changes at rest.
- **A busy button's ring keeps the button's own size,** bound as before
  (one step down from `large`), rather than reading it from the
  environment: the button knows its resolved size, and the environment
  around the ring is the button's, not the button's look.
- **No context-sheet blocks and no knobs.** None of the four varies a
  painted value by context: each place picks a prominence, a tone or a
  size, which the element's own CSS already draws (§ 3.6). The tab bar's
  corner offset is structure, so it stays in `badge.css`.
- **The media card provides `backdrop: media`** to what it holds; its
  static `data-on-media` stays for the shared ring grammar.
- **Type homes moved.** `UiSectionHeaderProminence` is gone for
  `UiHeaderProminence`, and `UiBadgeProminence` moved, both to
  `@creativo/ui/foundations`; `UiBadgeTone` lives in `badge.context.ts`.
- **`ui-async-image` gets no table,** as § 5.10 says: a cover is content.
- **«In context» on the four hand-written pages (badge, avatar, progress
  view, section header):** a live strip and a table read at run time from
  the element's own table (`sc-context-table`), until each page converts
  and `pnpm ui:docs` prints the table from the same source (§ 7.2 deferred
  hand-written pages to their conversion). The table has no sheet column,
  having no blocks to show.
- **The Contexts page gains one matrix,** «Badges, avatars, progress and
  headings», with a labelled probe per element in each cell. It stands in
  for § 7.1's element picker, which is not built yet.
- **The lint and the census cover the four elements**
  (`ELEMENT_CONTEXTS` in `tools/lint-rules/ui-contexts.mjs`). The lint's
  autofix and a hand pass deleted the inputs that equalled their place:
  4 badge tones, 18 avatar sizes, 1 progress size and 4 sheet-heading
  prominences. Three avatar sizes stay in `choice-menu.ts`: the lint does
  not judge `libs/ui`, which writes its inputs out.
- **The visible change is the three list-row counts.** The site menu's
  bookings (`decreased`) and notifications (`increased` `accent`) counts
  and the profile menu's notifications count are now `standard` `accent`.
  The section headers over media, the media cards' overlays and the
  account face in the site header lose their hand styling with no pixel
  changed.

### 5.12 Tab bar and tab (`nav[uiTabBar]`, `uiTab`)

The tab bar is the clearest case of a context SwiftUI applies by itself,
and the newest element; it already copies the button's badge and the
segmented control's spring. With the environment:

| Piece         | SwiftUI there                                               | Creativo look                                                                                               | Tokens                                               |
| ------------- | ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| The bar       | Floating Liquid Glass; may minimise on scroll               | Unchanged: the house glass, regular thickness; provides `tabBar`, `material`                                | `--sys-material-fill`, `--sys-material-regular-blur` |
| A tab's glyph | **Fill** variant; accent when selected                      | `ui-icon` resolves the filled variant from the context (no `uiScale="large"` written in the tab's template) | `--ui-icon-large`, `--sys-color-accent`              |
| A tab's count | Red oval, white text, unstyleable                           | The shared corner badge of § 5.3 (one part, not a copy)                                                     | `--sys-color-primary`, `--sys-color-on-primary`      |
| A tab's word  | Under the icon in compact width, beside it in regular width | Under the icon (phones only, by ruling)                                                                     | `--sys-font-caption`                                 |

### 5.13 Elements with no contextual look

`ui-divider`, `ui-spacer`, `ui-stack` and the layout elements, the charts,
`ui-rich-text`, `ui-map`, the cameras and the loyalty art draw the same
everywhere. Each says so in its docs (§ 7) so «no context» is a decision,
not an omission.

## 6. Migration, in order

Each phase is one pull request that leaves `main` green, adds its rows to
the showcase's Contexts page (§ 7) in the same change, and is judged
against the Screens chapter: all 27 screens, lived-in and empty, light and
dark, captured before and after (`/frame`, Playwright), with **no pixel
changed** unless the phase says which and the owner has seen it.

From Phase 3 on, each phase that teaches an element its contexts also
stamps the element's `data-ui-context`, gives it a knob for each value its
contexts vary (today's token as the fallback) and moves those values out
of the ancestor rules that hold them into the context sheet (§ 3.6).

| Phase | Pull request (Conventional Commit title)                                                   | What changes                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Product uses that lose hand styling                                                                                                                                                                                                                                                                                                                                                              |
| ----- | ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 0     | `docs(architecture): contextual styling is ruled` (owner)                                  | The ADR from § 8's rulings, written on 2026-12-15 with this plan, and the two corrections below; it lands as one docs pull request. The composition reference's line against «a global design-environment service» gains its exception (a hierarchical environment provided only by DS containers and environment modifiers). The style-query note in `styling-conventions.md` § Breakpoints is corrected (§ 3.1).                                                     | —                                                                                                                                                                                                                                                                                                                                                                                                |
| 1     | `feat(ui): an environment that containers provide and elements read`                       | `libs/ui/foundations/environment` (made with `nx-generate`): the types, `injectUiEnvironment`, `uiEnvironment`, `provideUiEnvironment`, the four environment modifiers, `provideUiLooks`, a spec harness that renders an element in each context. An empty `libs/ui/support/tokens/theme-contexts.css`, imported by both apps after the scheme files. `uiButton`, `uiBadge` and `ui-progress-view` move below `patterns` (§ 8, Q3). Nothing reads the environment yet. | —                                                                                                                                                                                                                                                                                                                                                                                                |
| 2     | `feat(ui): every container says where its content stands`                                  | The providers of § 4, each with `data-ui-provides` and its CSS values; `uiMenuTrigger` re-provides the outer context; `uiPrimaryAction` on the action bars, which now dock by it (and keep the old detection until Phase 3 marks every primary). The Contexts page ships with its columns and the button row as it is today.                                                                                                                                           | —                                                                                                                                                                                                                                                                                                                                                                                                |
| 3     | `feat(ui): a button takes its look from where it stands`                                   | `automatic` and `button.context.ts`; the busy ring and the corner badge read the environment; `uiBackdrop="media"` replaces the button's `uiOnMedia`; `ui-alert` and `ui-toast` draw `uiButton`. The button's knobs, and its first context blocks (the alert's cell, the section header's action); `theme-contexts.spec.ts`. A codemod (the lint's autofix) deletes every explicit input equal to the resolved look.                                                   | The 17 bar buttons (four inputs each); at least 42 of the 69 action-bar buttons that follow their bar's recipe (style and size; each primary gains `uiPrimaryAction`); 18 notice actions, 12 row accessories, 6 section-header actions; the button's share of the 14 `uiOnMedia`. **Visible, for the owner:** the 3 notice actions that were `small` become `regular` (the contract they broke). |
| 4     | `feat(ui): a label shows its icon, its title or both by where it stands`                   | `ui-label` and `[uiLabelStyle]` (Q5); `ui-icon`'s filled variant in the tab bar and a registry convention for it.                                                                                                                                                                                                                                                                                                                                                      | 90 `[uiIconOnly]="true"` and their 83 `aria-label`s become a `ui-label` whose title is the name; 35 redundant `uiScale`; the tab's `uiScale="large"`.                                                                                                                                                                                                                                            |
| 5     | `feat(ui): badges, avatars, progress and section headers take their context`               | The tables of §§ 5.3, 5.9–5.11; `uiOnMedia` deleted from badge and section header; the media card's on-media promise kept.                                                                                                                                                                                                                                                                                                                                             | 3 list-row counts (one look instead of three), 2 media-card overlays, 3 section headers over media, the account face in the site header (`uiControlSize="regular"`).                                                                                                                                                                                                                             |
| 6     | `feat(ui): fields, toggles, pickers and menus take their context, and forms are a context` | §§ 5.4–5.7; `form[uiForm]` (Q4); `uiTint` on the chip. The **new** looks (a form row's plain field, a chip in a bar) are shown on the Contexts page for the owner before any screen adopts them.                                                                                                                                                                                                                                                                       | 3 segmented controls set to `regular` by hand, 5 search fields (`uiControlSize`, `uiFill`), 3 raw `data-tint="accent"` attributes; the 7 `uiMaterial` uses reviewed one by one.                                                                                                                                                                                                                  |
| 7     | `refactor(ui): rows and cards read their context instead of ancestor selectors`            | `list-row.css` and `list-group.css` read the row's own `data-ui-context` instead of `.ui-card .ui-list-row`, `.ui-list-group > .ui-list-row` and `[data-popover-surface] …`; the medal's `closest()` walk goes.                                                                                                                                                                                                                                                        | Feature CSS that rebuilt a context: `staff-visit-editor.rows.css:55-70` (seams inside a menu), the docking copies in `booking-bag-sheet.css:262`, `booking-review-step.css:151`, `booking-schedule-step.css:138`.                                                                                                                                                                                |
| 8     | `chore(ui): the environment's guards are on and the old inputs are gone`                   | The lint rules below leave warning for error; the ratchet lists start; `docs/ui-elements.md`, the composition reference and `styling-conventions.md` describe the environment, and `styling-conventions.md` gains «Theming by context» (§ 3.6's rules).                                                                                                                                                                                                                | Whatever explicit input the codemods left that still equals the resolved look.                                                                                                                                                                                                                                                                                                                   |

### 6.1 Risks

| Risk                                                                                                                                | Mitigation                                                                                                                                                                                                                                                |
| ----------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **DI and the DOM disagree** (projection through a container's internal template, `ngTemplateOutlet`, `@defer`, a popover's trigger) | § 3.5's rules; a spec per container for each case; the Contexts page's nested section renders them with real projection.                                                                                                                                  |
| **Changing the default from `borderedProminent` to `automatic` restyles a button nobody touched**                                   | Before Phase 3 flips it, the template census (the parser behind § 1.2, kept as `tools/ui-index/contexts-census.mjs`) lists every unstyled button inside a container. Each is either covered by the table or pinned with an explicit style in the same PR. |
| **The look becomes implicit** («why is this one grey?»)                                                                             | The resolved values are attributes in the DOM; the context table is one file per element; the showcase prints both (§ 7).                                                                                                                                 |
| **A stale explicit input pins an old look** after a table changes                                                                   | The `contextual-defaults` lint reports explicit inputs equal to the resolved look, and the census reports those that differ, for review.                                                                                                                  |
| **The two channels disagree** (a stamped attribute says one context, an inherited CSS value another)                                | Both come from one signal on the container; the container spec asserts both.                                                                                                                                                                              |
| **Moving `uiButton` below `patterns`** changes import paths across the product                                                      | One mechanical PR (Phase 1) with `nx` affected checks; no behaviour change.                                                                                                                                                                               |
| **Cost per element** (one `inject` and one `computed`)                                                                              | Negligible next to the host bindings each element already has; the design check measures frames on the staff schedule (the screen with the most controls) with the CPU slowed 4×, before and after Phase 3.                                               |
| **jsdom cannot see the CSS channel**                                                                                                | The showcase's Playwright scan reads computed styles of a few cells on the Contexts page (the backdrop filter in a bar, none in a menu).                                                                                                                  |
| **Knobs multiply** until an element is a bag of variables                                                                           | A knob exists only for a value some context varies today, or one the owner names; each is in the element's docblock and printed on the Contexts page.                                                                                                     |
| **A knob leaks into a nested context** (a top bar's value reaching the buttons of a menu opened from it)                            | Rule 1 of § 3.6: a block sits on the element, never on an ancestor; `theme-contexts.spec.ts` refuses a combinator.                                                                                                                                        |
| **A theme makes a context unreadable**                                                                                              | The accent and contrast specs read the context sheets; the showcase's accessibility scan reads the sample theme's cells.                                                                                                                                  |
| **Semantics creep into context** (a container deciding a button is destructive or primary)                                          | Roles, `uiPrimaryAction`, selection and ARIA stay inputs; the context table's type has no field for them.                                                                                                                                                 |

### 6.2 What will guard it

- **Specs.** `environment.spec.ts` (nearest wins, merge, reset, `skipSelf`,
  the trigger, an outlet's injector). A `*.context.spec.ts` beside each
  element: every context × explicit and unset → the stamped attributes. A
  spec per provider: the environment it provides and the CSS values it
  writes. In the showcase, `contexts.spec.ts`: every element with a
  context table is on the Contexts page, every `UiContext` is a column, and
  each cell's attributes equal its table entry, so the page cannot drift
  from the code.
- **Specs, the theme.** `theme-contexts.spec.ts` in `libs/ui/support/tokens` (Node,
  as the token specs are) reads every context sheet: each selector is one
  DS element's class with a `[data-ui-context]` that names a real
  `UiContext` and no combinator; each declaration is a knob that element's
  docblock lists; each value is a token, a `color-mix()` of tokens, or `0`.
  `accent-rule.spec.ts` and the contrast specs add the context sheets to
  the files they read. `environment.spec.ts` holds `provideUiLooks` (merge,
  nearest wins), and the showcase's `contexts.spec.ts` renders the sample
  theme's cells against the merged table.
- **Types.** Each context table is `satisfies Record<UiContext, …>`: a new
  context does not compile until every element has decided. A theme's
  looks are typed from the same look types, so it can name nothing that
  does not exist.
- **Lint, templates** (`creativo/contextual-defaults`, features and
  `apps/web`): an explicit input equal to what the nearest DS container
  resolves (autofix deletes it); a `uiButton` that is a direct row of a
  list group; a `uiSwitch` or a picker inside a menu.
- **Lint, stylesheets** (stylelint, `libs/ui/**`): a DS sheet's selectors
  name its own element and parts only; another DS element is reached
  through an inherited custom property (what stands behind it) or the
  context sheet (how it looks there, § 3.6). The ancestor rules of § 1.1 go on a
  ratchet list that only shrinks, as `legacy-pages.json` does.
- **Lint, feature stylesheets** (stylelint, `libs/features/**`,
  `apps/web`): no selector targets a `.ui-*` class. The 105 lines of § 1.2
  start on a ratchet list.

As built in Phase 8, where it departs from § 6.2:

- **The template lint is an error, and runs everywhere.** Its blocks in the
  root `eslint.config.mjs` (and `creativo/ds-controls-only`'s) now carry the
  workspace root as an absolute `basePath`: under directory lookup (an
  editor, a bare `eslint` inside a project) their repo-root globs matched
  nothing, so both rules ran only under the Nx executor.
  `template-guards-base-paths.spec.mjs` lints one template from either base
  path. The codemod's last pass deleted four `uiControlSize="large"` in the
  booking steps' action bars and, in a design-system template, the modal
  sheet's close button's `uiButtonStyle="bordered" uiTint="neutral"` (the
  `topBar` look); the inputs the census marks as differing from the place
  (the amount field's and the phone field's pins, the choice menu's avatar
  sizes) stay.
- **A button where it is not drawn** is read from a `BUTTON_INSTEAD` table
  beside `BUTTON_LOOKS`: a `uiButton` (or `a[uiButton]`) whose place is
  `list` or `form`, at any depth inside the group, is reported with
  `button[uiListRow]` as what to write. A menu's buttons and a tab bar's
  are not: the product holds none, and a popover may hold a control of its
  own (a calendar's month arrows).
- **One stylelint plugin, two rules, scoped by path**
  (`tools/lint-rules/stylesheet-scope.mjs`): `creativo/ds-sheet-scope` on
  `libs/ui/**` and `creativo/feature-sheet-scope` on `libs/features/**` and
  `apps/web/**`; the context sheet is left to its own spec and the
  showcase to neither. Both are broader than § 6.2 says. A design-system
  sheet may name no other element at all (its class or its tag), not only
  through an ancestor; the popover's `[data-popover-surface]` outside the
  two elements that stamp it; nor a subject that is what stands around its
  element (`li:has(> .ui-own)`). A sheet owns the element it is named
  after and any element with no sheet of its own that it alone names
  (`ui-page-actions` in `page-action-bar.css`). A feature sheet may name no
  `ui-*` tag, `[ui…]` attribute or stamped look (`data-button-style`,
  `data-ui-context`, …) either; its own host's inputs (`:host([data-…])`)
  are its own.
- **One ratchet for both**, `tools/lint-rules/stylesheet-ratchet.json`: 118
  design-system selectors in 33 sheets and 137 feature selectors in 46
  sheets (selectors, not § 1.2's lines, and every kind of reach, not only
  `.ui-*` classes). Stylelint fails a listed selector its sheet no longer
  has; `stylesheet-ratchet.mjs --check`, in CI's build job, fails a listed
  sheet that is gone, a reach left off the list, and any entry the base
  branch's list did not have.
- **The ratchet is retired (2026-12-16).** The six feature packets and the
  design-system packets emptied it: 0 design-system and 0 feature
  selectors. The list, `stylesheet-ratchet.mjs` and its spec, and the CI
  step are gone, and the two rules read no list: every selector that
  reaches out is a lint error, with nothing to waive it. The ratchet's
  check read sheets past every disable comment; `reportDisables` on both
  rules and `reportUnscopedDisables` in `.stylelintrc.json` take that job,
  so a comment that would hide a reach is an error too. The two reaches
  that still passed then are refused since 2026-12-17.
  `creativo/feature-sheets-only` (ESLint, on `libs/features/**` and
  `apps/web/**`) refuses a component's inline `styles:`, which stylelint
  never reads (and metadata it cannot read: a name, a spread, a computed
  key), a `<style>` (an inline `<svg>`'s included) or stylesheet `<link>`
  in a template, and a `styleUrl` outside the feature scope. The feature
  rule refuses a key on a state only a design-system element stamps
  (`STAMPED_BY`, as `[data-collapsed]`) as it refuses a key on a look,
  anywhere but on the feature's own host itself (not `:host(:has(…))`, not
  `:host-context()`); it also reads a `[class…]` selector as the classes it
  matches, and refuses an `@import` of a sheet outside its scope (the web
  app's global stylesheet, which composes the design system's global
  sheets, aside). The rules judge what a selector names: a selector that
  names no element (`*`, `:nth-child()`) and a style set on one element
  itself stay review's. They read a selector wherever a sheet matches
  elements by one: a rule's, native nesting resolved, and since 2026-12-17
  an `@scope` prelude's root and limit, which Angular's emulated
  encapsulation leaves unscoped. Since 2026-12-17 both rules read
  `data-name` as `ui-icon`'s stamp, a glyph's registry key, and refuse a
  key on it in every form (bare, a whole value, any part of one, any case)
  outside `ui-icon`'s own sheet and anywhere in a feature sheet but on the
  feature's own host; the staff time grid's column names, the one feature
  markup that wrote a `data-name` of its own, say `data-length`.
- **A control in a bar stands on the bar's rung (R34, 2026-12-17).**
  `creativo/contextual-defaults` reports `offRung`, with no fix: a
  `uiControlSize` on a button, chip, segmented control, search field, text
  field or date pill whose place is a top, bottom or floating bar, when it
  differs from the size the place resolves with the input left out. The
  model (`ui-contexts.mjs`) carries a page or sheet action bar's
  `uiStacked` into the environment it gives, and a stacked bar is left out:
  its quiet way out under the primary is small on purpose (owner ruling
  2026-07-27). A size bound to an expression is not judged. The rule now
  also reads the showcase's own frame (`apps/showcase/src/app/*.html`,
  `shell/**`, `shared/**`), whose top bar had drawn small 36 buttons beside
  44 switches in a bar of 48; its demo pages and examples, which show sizes
  on purpose, are left out.
- **The list shrank before it started**, by four rules that restated a look
  the design system resolves, with no pixel changed:
  - the booking bag's re-dock at regular width
    (`.bag__actions > [uiprimaryaction]`). `ui-sheet-action-bar` gains a
    `uiTotal` slot: a bar holding a total keeps its docked geometry at
    regular width, where a bar of buttons centres its cluster. The bag's
    total is marked with it, and its `justify-content` goes too;
  - the booking steps' rule that let their action group fill the page bar
    (`.booking-actions-block`): the two `uiPageActions` groups are the
    bar's `uiFill`, whose slot declares the same two values;
  - the profile's empty-value ink, the row's own trailing ink restated;
  - the visit editor's shop list, two rules painting each row's fill and
    its chosen wash: the list sets `--ui-list-row-fill` on its own group,
    and the row composes its wash over it.
- **Found, and fixed in a follow-up of its own:** the visit editor's dock
  had stopped sitting on its floor beside its searches (owner, 2026-11-06).
  Since Phase 6 the field takes its fill from the bar and stamps
  `data-fill`, so the dock's `:has(> [uifill])` matched nothing and its own
  unlayered `align-items: center` beat the bar's floor rule: with the
  visit's people over the service search, the ✓ floated between them and
  the field. The follow-up deletes both rules (the list's first shrink,
  to 136 feature selectors); it moves those pixels, so it is not in this
  phase.

## 7. The showcase

Two views of one truth: a page that puts one element in every context side
by side, and on each element's page the contexts that element has. Both
read the elements' context tables, so neither can say something the code
does not do.

### 7.1 A «Contexts» page (`/foundations/contexts`)

In the Foundations chapter, after Materials: «Contexts — how an element
takes its look from where it stands». Three sections.

1. **One element, every place.** The owner's example first. Above the
   matrix, the one piece of markup every cell uses, in a code view:

   ```html
   <button uiButton><ui-label uiIcon="action.add">Добави</ui-label></button>
   ```

   Below it, a row of real containers, each holding exactly that markup:
   content, top bar, bottom bar, sheet header, floating bar, section header,
   card, list row, form row, notice, and over a photograph. The menu and the
   alert open from their own cells (both are top-layer surfaces). Under
   each cell, its context's name and the values the element resolved, read
   from its attributes at run time («bordered · neutral · regular ·
   icon-only»), and the knobs a theme set on it, read from its computed
   style («radius: capsule»). The page's bar has:
   - **an element picker** (a `ui-segmented-control` or `ui-choice-menu`):
     button, label, badge, text field, search field, switch, chip,
     segmented control, choice menu, avatar, progress view. The columns are
     the contexts that element's table names;
   - **«Override»**: adds one explicit input to every cell
     (`uiButtonStyle="bordered"` for the button) to show that it wins
     everywhere, except where a context resets it (the menu, the alert);
   - **«Sample theme»**: switches the matrix to a showcase-only theme
     (`sample-theme.ts` with `provideUiLooks`, `sample-theme.css` with its
     context blocks) that makes the bar buttons glass capsules and a list
     row's accessory plain. Every cell keeps the same markup; only the two
     theme files differ, which is the proof that a theme restyles a context
     from one place (§ 3.6). The sample sheet scopes its blocks under the
     page's `[data-sample-theme]`, the one prefix `theme-contexts.spec.ts`
     allows, because the page is the subtree the switch changes;
   - light and dark, and language, as every page has.

2. **Contexts inside contexts.** The cases of § 3.5, each a small live
   composition: a menu opened from a top-bar button (the trigger keeps the
   bar's look, the items take the menu's), a list inside a card, a button
   and a badge over a media card, a chosen row raising its accessories' ink.
3. **In the app.** For each context, the screens of the Screens chapter
   where it appears, as lazy `sc-phone-frame`s (three to start: `visits` for the top bar and the segmented
   control, `profile` for list rows and badges, `book` for the floating
   bar), each linking to
   `/screens/<slug>`. After the migration those screens carry no styling
   inputs for these looks, so they are the proof in the real app.

The words are paired in a new `catalog/words/contexts.words.ts`: no check
reports a missing pair, and the page would mix Bulgarian and English.

### 7.2 Each element's page: an «In context» section

The element-docs ADR (2026-12-09) fixes a page's layout to named fields
and asks for an owner decision to add one; the owner added `contexts`
(§ 8, Q7):

- **A generated table, not prose.** `build-element-docs.mjs` reads the
  element's `*.context.ts` and prints «In context»: context · look · size,
  and the knobs the default context sheet sets there, after the examples,
  the way it prints the API from the source.
- **A live strip.** The docs record names one example,
  `contexts: { example: 'in-context' }`, whose component draws the element
  in each of its contexts with the shared `sc-context-strip` (the same part
  the Contexts page uses for a row of its matrix).
- **Containers get the inverse table.** The pages of the providers
  (toolbar, sheet header, the two action bars, section header, card, list
  group, menu, alert, tab bar, notice) print «What it gives its content»:
  context, backdrop and what it resets, read from the provider.
- **Elements without a context** print one line saying so (§ 5.13).
- **Hand-written pages** get the section when they convert under the ADR,
  not as a new hand-written section; until then the Contexts page shows
  their contexts. The four converted pages (button, menu, modal sheet, tab
  bar) get it in the phases that touch them.

### 7.3 Checks

`contexts.spec.ts` (§ 6.2); `examples/examples.spec.ts` renders each
strip; the showcase's accessibility scan reads `/foundations/contexts`;
the catalogue row and page icon are held by the specs that hold every
page's.

As built in the completion pass, where it departs from the plan:

- **Roles draw themselves.** A `uiButton` with `uiRole="close"` or
  `"confirm"` and nothing inside draws the role's standard label: its glyph,
  named in the app's words (`provideUiWords`; the web app and the showcase's
  frames hand over `shell.ui` from the translations). A caller's `ui-label`
  with words and no glyph keeps its name and takes the role's glyph. The
  modal sheet's close, the site menu, the gallery lightbox and the features'
  done buttons adopt the roles.
- **A form's section header is the list label**
  (`SECTION_HEADER_LOOKS.form`, the row added to § 5.9's table).
- **A text field in a list row is plain** (`TEXT_FIELD_LOOKS.listRow`, the
  row added to § 5.4's table), as in a form row: the row draws the segment.
  The hover cue that darkens a bordered field's frame skips a plain one,
  which has no frame (`text-field.spec.ts`). The one product field in a row,
  the visit editor's team note, loses its frame and its inset; no screen of
  the Screens chapter shows it, so it was captured on its own.
- **The media slots give `backdrop: media`** (`UI_MEDIA_SLOT_ENVIRONMENT` in
  `media-slot.ts`): `[uiHeadlinePlate]`, `[uiPassBadge]` and
  `[uiOccasionDetail]` provide it, so a badge there is the on-media plate
  with nothing written. `creativo/contextual-defaults` reports, and its fix
  deletes, a `uiBackdrop="media"` that a slot or a container already gives.
  Four photo overlays keep theirs (the courses and hiring sections, the
  landing hero, the gallery lightbox's close): they stand on a photograph no
  container of the design system draws.
- **A control's size reaches what it holds.** `uiButton`, `button[uiChip]`
  and `ui-avatar-group` provide `controlSize` (a chip one rung under its
  own: its face is smaller than its capsule), which is `containerValues`'s
  `SET_AROUND` in the lint model. The glyph's size is a knob,
  `--ui-icon-size`, that the button sets per size; the avatar reads
  `--ui-avatar-fit` before its tier, the knob three feature sheets now set
  on their own triggers. Eight ratchet entries go, and two more with the
  badge and the date tile (below): the list is 109 design-system and 129
  feature selectors (from 115 and 133).
- **The badge and the date tile read `surfaceSecondary`** (§ 5.8's as-built
  note). Visible: a past visit's tile in a list group's row is the surface
  chip a muted card already gave it (visits, the analytics card), lighter
  than the grey in light and darker in dark. **Ruled by the owner on
  2026-12-16: keep it.** The six captures it changes (visits lived-in, and
  the analytics card lived-in and empty, each in light and dark) are the
  accepted look.
- **The Contexts page, § 7.1.** «Override» and «Sample theme» are sections
  of their own, each over its own matrix, with switches, not controls in the
  page's bar. «Override» has two switches, because only one of them is
  reset: an input written on the button wins in every place, the menu's
  surface included; a modifier set around the cells reaches the content, the
  bar and the row, and a menu sets its own style for its surface. Under
  every cell, «knobs» reads the element's computed style (`--ui-button-*`,
  `--ui-list-row-*`): a registered property prints its resolved value
  (`radius: 9999px`, `ink: #121212`), another its token by name. The sample
  sheet is held by the showcase's `sample-theme.spec.ts` (its blocks under
  `[data-sample-theme]`, the element index's `@uiCssVar` names as each
  element's knobs), not by `theme-contexts.spec.ts`, which holds the app's
  sheet alone. «In the app» is `sc-screen-phones`: lazy phones of `visits`,
  `profile` and `book`, each linking to its screen's page.
- **«In context» on hand-written pages**, as the earlier phases did for the
  badge, the avatar, the progress view, the section header and the list row,
  ahead of their conversion: `sc-context-table` on the text, search, unit
  and time fields, the switch, the chip, the segmented control, the choice
  menu, and the date pill and date row (on the month picker's page). Where
  an element is not drawn, the cell says what to write instead
  (`looksOrInstead`, `drawnWhere`).
- **«What it gives its content» is read at run time.** `sc-gives-table`
  holds a hidden probe inside a real container, and sets a value of every
  key around it: it prints the context and backdrop the container gives, the
  keys it resets and those it sets, then each element's look there from its
  own table. On hand-written pages: the toolbar (top and bottom), the card
  (plain and muted), the notice, the alert, the list group and a row in it
  (on the list row's page) and the two action bars. On generated pages, a
  docs file names it with `contexts: { example,
gives: true }`, for which the builder prints no table: the form, the tab
  bar and the modal sheet (its body, and its header's slots in the top
  bar). The menu's and the section header's pages keep their element
  tables; the sheet header is the modal sheet's header.

## 8. Rulings

Each question was put with a recommendation; on 2026-12-15 the owner took
every one. The decision record repeats them.

| #   | Question                                                                                                                                                                        | Ruling                                                                                                                                                                                                                                                                                                          |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Q1  | The mechanism: DI resolution with CSS inheritance (§ 3.2), or CSS style queries?                                                                                                | **DI with CSS inheritance.** Style queries only once Baseline widely available (about November 2028) or if the browser targets narrow.                                                                                                                                                                          |
| Q2  | May `uiButtonStyle` (and the other style inputs) default to `automatic`?                                                                                                        | **Yes.** It is SwiftUI's name, and the only way a container can choose. Plain content keeps `borderedProminent`.                                                                                                                                                                                                |
| Q3  | Where do `uiButton`, `uiBadge` and `ui-progress-view` move so `patterns` can use them?                                                                                          | **A new `libs/ui/components/menus-and-actions` library** (`@creativo/ui/menus-and-actions`) under `patterns`, re-exported by nothing. Then `ui-alert` and `ui-toast` draw the one button. Not taken: move `alert` and `toast` up into `controls`.                                                               |
| Q4  | Is a form a context (`form[uiForm]` on the native form)?                                                                                                                        | **Yes**, as a directive on `<form>`, not a wrapper element. Its looks (§§ 5.4–5.6, **new**) are judged on the Contexts page before a screen adopts them.                                                                                                                                                        |
| Q5  | A new element, `ui-label` (≙ `Label`)?                                                                                                                                          | **Yes.** It is what lets a bar show only the glyph and keep the word as the name, retiring 90 `[uiIconOnly]` + `aria-label` pairs.                                                                                                                                                                              |
| Q6  | `ui-avatar`'s display tiers, `tile` (64) and `extraLarge` (112), which are not on the shared control scale                                                                      | **Their own input, `uiDisplaySize`,** which wins over the context's size, so `uiControlSize` and `[uiControlSize]` mean one thing everywhere. The shared scale does not gain `extraLarge`: `--control-size-extraLarge` is a portrait's 112, and no control renders at that scale (`avatar.ts`).                 |
| Q7  | A new named field, `contexts`, in the element-docs record                                                                                                                       | **Yes**, generated from the context table with one example per page (§ 7.2).                                                                                                                                                                                                                                    |
| Q8  | After the zero-pixel migration, should the bars and the alert move toward iOS 26 (glass groups, outline glyphs, the Done action tinted and apart; capsule answers in an alert)? | **Deferred** to a separate decision, made once in the button's and label's tables and seen on the Contexts page first. Not part of this plan.                                                                                                                                                                   |
| Q9  | New roles `confirm`, `cancel` and `close` on `uiButton` (iOS 26's `ButtonRole`)                                                                                                 | **Yes**: a bar's close and done buttons then need no glyph or name written at the use.                                                                                                                                                                                                                          |
| Q10 | May a theme change which look a context takes (`provideUiLooks`), or only what that look measures and paints (the knobs)?                                                       | **Both, built with the environment in Phase 1.** The override is one step in the resolver, and the showcase's sample theme keeps it working while Creativo has one brand. Not taken: knobs only, until a second brand exists.                                                                                   |
| Q11 | Where do the context blocks live?                                                                                                                                               | **One sheet, `libs/ui/support/tokens/theme-contexts.css`,** beside the scheme files: one file shows how every context looks, and a brand overrides one file. Not taken: each element sets its own context knobs in its own sheet, nearer the element, but a brand would then need to know every element's file. |

## 9. Rulings of the handoff after PR #230

PR #230 left a handoff of open items (A.1–A.17, B.1–B.3, C.1–C.10, D.1–D.2,
E.1–E.3). Closing it took the rulings below, 2026-12-16 to 2026-12-17. Code
comments cite them by number («R13»). R1–R4 are the owner's answers; the rest
follow SwiftUI and the HIG, or were settled while the work was merged.

**The rule behind all of them.** An element's look depends on where it
stands only where SwiftUI itself changes that view by its place. Everywhere
else the look is an explicit input on the element, or a documented knob set
on the caller's own class.

| #   | Ruling                                                                                                                                                                                                                                                                                                                                                                                                                              |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1  | Empty Home keeps the «Запази час» booking tile. While the tile is on screen, the empty state keeps its words and has no button.                                                                                                                                                                                                                                                                                                     |
| R2  | A list row's disclosure chevron (›) takes the tertiary ink, as iOS draws it.                                                                                                                                                                                                                                                                                                                                                        |
| R3  | The showcase shows team, team-account, permissions and permission-level lived-in only (no Empty).                                                                                                                                                                                                                                                                                                                                   |
| R4  | The segmented control in a bar stands as tall as the bar's buttons (revised 2026-12-17; it was «the visits Past/Upcoming switch stays small (36pt)»): `regular` in a top or bottom bar, `large` in a floating bar, `small` elsewhere (≙ iOS 26, a segmented `Picker` in a `ToolbarItem`). The template writes no size.                                                                                                              |
| R5  | English says «Directions» (Apple Maps' word), not «Get directions»; the accessible name stays «Directions to {{location}}».                                                                                                                                                                                                                                                                                                         |
| R6  | A section header's title wraps; it is never cut with «…» (a `Section` header has no line limit).                                                                                                                                                                                                                                                                                                                                    |
| R7  | A menu trigger in a row owns its 44pt hit area and gives the row's block padding back; no feature margin.                                                                                                                                                                                                                                                                                                                           |
| R8  | A disabled control keeps the default arrow cursor (macOS shows no not-allowed cursor).                                                                                                                                                                                                                                                                                                                                              |
| R9  | `uiFont="caption"` sets no colour (`.font(.caption)` doesn't); a caption that should be secondary says `uiForegroundStyle="secondary"`.                                                                                                                                                                                                                                                                                             |
| R10 | `--ui-async-image-zoom` is a hover-only knob; the work gallery has no press zoom.                                                                                                                                                                                                                                                                                                                                                   |
| R11 | A notice's retry is the same accent bordered button everywhere.                                                                                                                                                                                                                                                                                                                                                                     |
| R12 | One shared selection mark (≙ Photos' `checkmark.circle.fill`), used by the service card and the gallery.                                                                                                                                                                                                                                                                                                                            |
| R13 | iOS 26 placement. A floating bar's non-primary controls stand on glass (`.buttonStyle(.glass)`). A popover menu stays a menu of plain commands (`Menu { Button(…) }`); only a sheet of commands is a list of rows. Cancelling a visit is a destructive list row (≙ Calendar's «Delete Event»). Review and analytics heads are `ui-section-header` with increased prominence. A one-line name is cut at its tail with `uiLineLimit`. |
| R14 | The visit editor's ✓ stands inside its `ui-sheet-action-bar` and takes the bar's size.                                                                                                                                                                                                                                                                                                                                              |
| R15 | Lint refuses an inline `styles:` on a feature or `apps/web` component (R31 moved every one to a sheet).                                                                                                                                                                                                                                                                                                                             |
| R16 | A spinner in a row or a bar stays regular (`ProgressView` changes size only with `.controlSize`).                                                                                                                                                                                                                                                                                                                                   |
| R17 | The dead feature CSS is deleted, the never-drawn staff FAB's rules included.                                                                                                                                                                                                                                                                                                                                                        |
| R18 | The value pill is one design-system recipe, an existing element's style or shape rather than a new element.                                                                                                                                                                                                                                                                                                                         |
| R19 | `trend.up` / `trend.down` are drawn by hand at the house stroke weight.                                                                                                                                                                                                                                                                                                                                                             |
| R20 | The landing's locations map is a `ui-map`.                                                                                                                                                                                                                                                                                                                                                                                          |
| R21 | The sheet headline loads the gauge only for a hero; the booking and appointments bundle ceilings come down by what that saves.                                                                                                                                                                                                                                                                                                      |
| R22 | An analytics placeholder tile is the loaded tile's height at ≤375px; a number and its unit never break apart.                                                                                                                                                                                                                                                                                                                       |
| R23 | The account notifications row keeps its chevron: iOS marks a row that opens.                                                                                                                                                                                                                                                                                                                                                        |
| R24 | The visit editor's folds are `ui-disclosure-group`. A value shown only while folded fades through the feature's own class.                                                                                                                                                                                                                                                                                                          |
| R25 | The disclosure group's ⌄ stays in the secondary ink; R2's tertiary is for the › push chevron.                                                                                                                                                                                                                                                                                                                                       |
| R26 | A section footer lines up with its header (a `Section` footer shares the header's inset).                                                                                                                                                                                                                                                                                                                                           |
| R27 | A sheet bar's primary made of bare words keeps its wrap; one whose words sit in a `ui-label` or span is cut at the tail.                                                                                                                                                                                                                                                                                                            |
| R28 | The staff cluster's view menu leaves the DOM (`@if`) at the width where it hides.                                                                                                                                                                                                                                                                                                                                                   |
| R29 | A row whose value can run long says `uiTrailingDrops`.                                                                                                                                                                                                                                                                                                                                                                              |
| R30 | A success or destructive mark colours the `ui-icon` only; the figure beside it stays ink.                                                                                                                                                                                                                                                                                                                                           |
| R31 | Every feature and web component with an inline `styles:` moves it to a sheet, which then falls under `creativo/feature-sheet-scope`.                                                                                                                                                                                                                                                                                                |
| R32 | Bulgarian says «Directions» one way, «Упътвания» (Google Maps' word, already in the footer and the privacy text), aria «Упътвания до {{location}}»; `landing.nav.primary` «Навигация» names a landmark and stays.                                                                                                                                                                                                                   |
| R33 | The landing map frames with `ui-map`'s default zoom cap: a zoom-22 cap rested on a blank tile.                                                                                                                                                                                                                                                                                                                                      |
| R34 | A control in a bar stands as tall as its neighbours: the size its place resolves, never a `uiControlSize` that differs (lint `offRung`). A stacked page bar's quiet way out stays small. The showcase's top bar is the toolbar at its own height (52) with its controls at 44.                                                                                                                                                      |
| R35 | A glyph keeps its size wherever it stands (≙ an SF Symbol's point size). A button whose `ui-label` shows its title keeps the title on one line, cut at its tail when squeezed, unless `uiMultiline`; the button gives way down to its glyph and padding. Bare words in a button keep their wrap (R27).                                                                                                                              |

## Sources

Apple (checked 2026-12-15; the live documentation lists iOS 27 symbols):

- SwiftUI environment: [EnvironmentValues](https://developer.apple.com/documentation/swiftui/environmentvalues),
  [environment(\_:\_:)](<https://developer.apple.com/documentation/swiftui/view/environment(_:_:)>),
  [Configuring views](https://developer.apple.com/documentation/swiftui/configuring-views),
  [View styles](https://developer.apple.com/documentation/swiftui/view-styles).
- Buttons: [Button](https://developer.apple.com/documentation/swiftui/button),
  [buttonStyle(\_:)](<https://developer.apple.com/documentation/swiftui/view/buttonstyle(_:)>),
  [PrimitiveButtonStyle.automatic](https://developer.apple.com/documentation/swiftui/primitivebuttonstyle/automatic),
  [ButtonRole](https://developer.apple.com/documentation/swiftui/buttonrole),
  [ButtonStyleConfiguration](https://developer.apple.com/documentation/swiftui/buttonstyleconfiguration),
  [ButtonBorderShape](https://developer.apple.com/documentation/swiftui/buttonbordershape),
  [ControlSize](https://developer.apple.com/documentation/swiftui/controlsize).
- Toolbars: [ToolbarItemPlacement](https://developer.apple.com/documentation/swiftui/toolbaritemplacement),
  [sharedBackgroundVisibility(\_:)](<https://developer.apple.com/documentation/swiftui/toolbarcontent/sharedbackgroundvisibility(_:)>),
  [ToolbarSpacer](https://developer.apple.com/documentation/swiftui/toolbarspacer).
- Other styles and containers: [Label](https://developer.apple.com/documentation/swiftui/label),
  [List](https://developer.apple.com/documentation/swiftui/list),
  [Form](https://developer.apple.com/documentation/swiftui/form),
  [Picker](https://developer.apple.com/documentation/swiftui/picker),
  [ToggleStyle](https://developer.apple.com/documentation/swiftui/togglestyle),
  [TextFieldStyle](https://developer.apple.com/documentation/swiftui/textfieldstyle),
  [Populating SwiftUI menus with adaptive controls](https://developer.apple.com/documentation/swiftui/populating-swiftui-menus-with-adaptive-controls),
  [alert(\_:isPresented:actions:message:)](<https://developer.apple.com/documentation/swiftui/view/alert(_:ispresented:actions:message:)>),
  [swipeActions(edge:allowsFullSwipe:content:)](<https://developer.apple.com/documentation/swiftui/view/swipeactions(edge:allowsfullswipe:content:)>),
  [SymbolVariants](https://developer.apple.com/documentation/swiftui/symbolvariants),
  [badge(\_:)](<https://developer.apple.com/documentation/swiftui/view/badge(_:)>),
  [Material](https://developer.apple.com/documentation/swiftui/material),
  [Adopting Liquid Glass](https://developer.apple.com/documentation/technologyoverviews/adopting-liquid-glass).
- Human Interface Guidelines: [Toolbars](https://developer.apple.com/design/human-interface-guidelines/toolbars),
  [Buttons](https://developer.apple.com/design/human-interface-guidelines/buttons),
  [Tab bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars),
  [Menus](https://developer.apple.com/design/human-interface-guidelines/menus),
  [Materials](https://developer.apple.com/design/human-interface-guidelines/materials),
  [SF Symbols](https://developer.apple.com/design/human-interface-guidelines/sf-symbols).
- WWDC25: [Build a SwiftUI app with the new design (323)](https://developer.apple.com/videos/play/wwdc2025/323/),
  [Get to know the new design system (356)](https://developer.apple.com/videos/play/wwdc2025/356/),
  [Meet Liquid Glass (219)](https://developer.apple.com/videos/play/wwdc2025/219/),
  [What's new in SwiftUI (256)](https://developer.apple.com/videos/play/wwdc2025/256/).

Where the sources disagree or say nothing, the plan says so: the menu
icon's edge (§ 2.2), whether `confirmationAction` turns prominent by itself
(the reference pages do not say; HIG and session 356 describe the tinted
Done action), the default control size in a toolbar, and a toggle or a
picker in an iOS toolbar.

The web platform (checked 2026-12-15 on [webstatus.dev](https://webstatus.dev)
and MDN's compatibility data):
[@container style queries](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@container)
(Chrome 111, Safari 18, Firefox 151; Baseline newly available since
2026-05-19), `@scope` (Chrome 118, Firefox 146, Safari 26.4), `if()`
(Chrome 137 only), `@property` (Baseline newly available since 2024-07-09),
`:has()` (Baseline widely available since 2026-06-19). Angular 22.3's
default targets are read from `@angular/build/src/utils/supported-browsers.js`
(`baseline widely available on 2026-05-07`); the repository has no
browserslist of its own.

In the repository: the element index (`docs/ui-elements.md`), the
composition reference (`.claude/skills/creativo-design/references/composition.md`),
`docs/styling-conventions.md`, the tab bar ADR (2026-12-14), the screens
ADR (2026-12-15), the element-docs ADR (2026-12-09), and the
styling-typography case study (Phase 4, the reverted style-query
attempt).
