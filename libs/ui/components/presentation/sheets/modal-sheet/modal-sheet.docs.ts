import type { ElementPageDocs } from '@creativo/ui/docs';

export const DOCS: ElementPageDocs = {
  path: '/controls/modal-sheet',
  title: 'Modal sheet',
  elements: ['ui-modal-sheet', 'ui-sheet-header', 'ui-sheet-action-bar'],
  practices: [
    {
      rule: 'Close the sheet from its owner.',
      reason:
        'The `(dismissed)` output is a request. Escape, the backdrop, a drag on the bar and the close control all fire it, and the owner flips `open` itself.',
    },
    {
      rule: 'Mark the large title in the content.',
      reason:
        'Label it `uiSheetLargeTitle` and the bar collapses by itself: the compact `[sheet-title]` lands when the large title scrolls under the bar. `labelledBy` names the sheet by that title’s `id`.',
    },
    {
      rule: 'Ask for automatic sizing for a form.',
      reason:
        'The default, `page`, is the wide set piece for a gallery or a location. A form’s rows are designed at a phone’s width, and at `page` a wide viewport puts a label at the far left and its value far from it.',
    },
    {
      rule: 'Fit a short sheet to its content.',
      reason:
        'The `fitted` input turns the sheet’s height into a cap, for confirmations and short notices. A sheet whose content arrives asynchronously stays unfitted, or its height jumps as it loads.',
    },
    {
      rule: 'Always show a way out.',
      reason:
        'With `bareHeader`, or with `closeControl` off, the content carries a dismiss control of its own. The grabber, the scrim and Escape still dismiss, but a way out that needs no gesture is not optional.',
    },
    {
      rule: 'Pin under a page’s bar by its published clearance.',
      reason:
        'A sticky aside under `ui-sheet-header uiPage` stands `--ui-sheet-header-clearance` from the top, never a sum of the bar’s parts written again: the bar keeps room for its fade in every state, so nothing pinned moves when it lands.',
    },
    {
      rule: 'Dock the actions in ui-sheet-action-bar.',
      reason:
        'Project the bar into `[sheet-overlay]`, outside the scrolling body, and end the body with `--ui-sheet-action-bar-clearance` of padding. A bar that has to sit inside the scrolling body takes `uiAnchor="scroll"`; never leave such a bar on `overlay`.',
    },
  ],
  examples: [
    {
      id: 'usage',
      title: 'Usage',
      about:
        'The owner holds the state: `open` presents the sheet and `(dismissed)` asks to close it. What is given to no named slot is the scrolling body, which pads itself with `--modal-sheet-safe`, the sheet’s own gutter.',
    },
    {
      id: 'presentation-sizing',
      title: 'Presentation sizing',
      about:
        '`uiPresentationSizing` says how wide the surface may grow on regular widths. `page`, the default, trades the drawer measure for the wide container. `automatic` keeps the drawer measure a form’s rows were designed at. On a phone both are the full-width bottom sheet.',
    },
    {
      id: 'fitted-with-a-docked-bar',
      title: 'Fitted, with a docked bar',
      about:
        'By default the sheet is as tall as the viewport allows, whatever it holds. `fitted` makes that height a cap: short content hugs, and long content still scrolls at the same ceiling. The bar shows the slot contract of `ui-sheet-action-bar`: the button marked `uiPrimaryAction` docks at the trailing edge, filled, and the rest cluster at the leading one on the bar’s glass, every one at the bar’s large size (≙ iOS 26’s floating bar, `.buttonStyle(.glass)`); neither writes a look. `uiVisible` is the owner’s. Here the bar shows only while there is a change to apply, and while hidden it is `inert`.',
    },
    {
      id: 'inline-title',
      title: 'Inline title',
      about:
        '`titleAlwaysVisible` is for a utility picker: the bar title shows from the start (the shell writes `uiTitleDisplayMode="inline"` on its header, ≙ `.navigationBarTitleDisplayMode(.inline)`), and there is no large title to collapse. `labelledBy` then points at the `[sheet-title]` itself. The chrome’s fade still waits for content to scroll under the bar.',
    },
    {
      id: 'bare-header',
      title: 'Bare header',
      about:
        '`bareHeader` strips the bar to its grabber, for a sheet that names itself in its first row: a bar above it would be a second row of chrome saying the same thing. The shell writes `uiToolbarVisibility="hidden"` on its header (≙ `.toolbarVisibility(.hidden, for: .navigationBar)`). The header element stays, because on a phone it owns the grabber and the drag; where the sheet has no grabber (a wider, centred sheet, or a full-screen one) nothing of the bar is drawn. The sheet then carries its own dismiss control in `[sheet-accessory]`.',
    },
    {
      id: 'full-screen',
      title: 'Full screen',
      about:
        '`fullScreen` matches SwiftUI’s `.fullScreenCover`: the sheet is the screen, with no rounding, no grabber and no drag to dismiss. Escape and the page’s own control still dismiss. `closeControl` off drops the bar’s close control for a page whose way out lives elsewhere; the bar keeps its title and its leading slot.',
    },
    {
      id: 'a-close-that-completes',
      title: 'A close that completes',
      about:
        'A sheet that plays its exit has three states. The owner sets `closing` while the exit plays and finishes on `(closeFinished)`, which fires once when the scrim’s fade ends, so no timer repeats the motion tokens. The host stamps the state as `data-state`: `open`, `closing` or `closed`.',
    },
    {
      id: 'the-bar-and-the-dock-on-their-own',
      title: 'The bar and the dock on their own',
      about:
        'Both parts also stand outside the shell. `ui-sheet-header` watches its nearest scrolling ancestor: when the element marked `uiSheetLargeTitle` slides under the bar, the compact `[uiTitle]` lands with the bar’s fill and hairline. For the scroll-linked version, whoever composes the header and the content declares `timeline-scope: --ui-sheet-headline` on its own element that holds both: this shell does it on its scroller, and a page on its root. `ui-sheet-action-bar` with `uiAnchor="scroll"` is the last child of the scrolling body and pins itself with `position: sticky`. Scroll the sample.',
    },
    {
      id: 'a-primary-short-of-room',
      title: 'A primary short of room',
      about:
        'The same docked row at three widths. With room the primary hugs its label; short of room the secondary keeps its box, and the primary gives way and ends its words in «…» on one line (≙ a `Text`’s tail truncation). The cut is on the words’ own box, never the button, so the count lifted onto its corner stays whole. Under each, the same words written straight in the button: with no box of their own there is nothing to cut, so that primary keeps its words’ floor and wraps them inside its capsule. Put a primary’s words in a `ui-label` or a `span` for the cut. Last, an icon-only primary (a ✓ whose label is `iconOnly`) beside a long verb: it has no words to cut, so it never gives way and keeps its 52 × 52 square; the verb, which stands on the bar’s glass as any secondary does and says on its own class that it may shrink, wraps instead.',
    },
    {
      id: 'on-a-page',
      title: 'The bar on a page',
      about:
        'With `uiPage` the header heads a page the document scrolls: no grabber, and it lands with the house fade on the page’s ground. Landed, its title stands on the bar’s centre between two equal sides (≙ `UINavigationBar` centring an inline title), and `(uiLandedChange)` tells the page, which takes its chart switch out of the bar once its chart has scrolled away (≙ removing a `ToolbarItem`). What the page pins under the bar stands `--ui-sheet-header-clearance` from the top: the bar’s standing height and its fade, the same whether it has landed or not. Scroll the sample.',
    },
  ],
  contexts: {
    example: 'what-it-gives',
    gives: true,
    about:
      'Read from DI inside a real sheet that stays closed: its body is plain content on the sheet’s surface, its section headers at the `standard` prominence, and its header’s slots stand in the top bar. Under each, what each element takes there from its own table.',
  },
  keyboard: {
    about:
      'The sheet shares one behaviour with every sheet surface: the body scroll lock, the focus trap and the focus restore on close. Focus lands on the surface when the sheet opens, so no control wears a ring at every open, unless the content marks a field `data-sheet-autofocus`. Both keys stop at the sheet, so a sheet stacked on another closes alone.',
    keys: [
      {
        keys: ['Tab', 'Shift Tab'],
        does: 'Move through the sheet’s controls and wrap at the ends. Focus stays inside the sheet.',
      },
      {
        keys: ['Esc'],
        does: 'Ask to close the sheet, reported through dismissed.',
      },
    ],
  },
};
