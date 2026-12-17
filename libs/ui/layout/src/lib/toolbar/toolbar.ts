import {
  ChangeDetectionStrategy,
  Component,
  Directive,
  ViewEncapsulation,
  booleanAttribute,
  computed,
  input,
} from '@angular/core';
import {
  UI_CONTROL_BACKDROP_FROSTED,
  provideUiEnvironment,
  uiEnvironment,
  type UiEnvironmentSource,
} from '@creativo/ui/environment';

/** SwiftUI parity: `ToolbarItemPlacement` top bar vs `.bottomBar`. */
export type UiToolbarPlacement = 'top' | 'bottom';
/** ≙ SwiftUI `.toolbarBackground(_:)` visibility — `automatic` chrome or `hidden`. */
/**
 * ≙ SwiftUI `.toolbarBackground(_:for:)`.
 *
 * `automatic` is the solid bar with a hairline. `hidden` is transparent chrome
 * for bars over media (and, when sticky, plain page surface so scrolled
 * content never slides through the controls). `scrim` is the third: the bar
 * itself stays transparent and a fade ramps UP from its bottom edge, so
 * content dissolves as it passes underneath — the mirror of
 * `ui-page-action-bar`'s bottom ramp, and the right chrome for a bar floating
 * over something that must stay visible behind it, like a map.
 * `pinnedHeader` is a scrim bar that carries a pinned header row (a month's
 * weekday key): a bar with a header in it is a header, and a header is
 * solid, so its own box stands on the page ground and the same ramp hangs
 * off its bottom edge, 3 rem tall (`--ui-toolbar-fade-clearance`), where the
 * content scrolling up dissolves under it instead of being cut
 * (≙ `.toolbarBackgroundVisibility(.visible)` over the soft scroll edge;
 * iOS Calendar's month view).
 */
export type UiToolbarBackground =
  'automatic' | 'hidden' | 'scrim' | 'pinnedHeader';

/**
 * Horizontal bar — app header / action bar (top), or a bottom action bar.
 *
 * It says where its content stands (≙ SwiftUI's toolbar placement): a top
 * bar gives its items `topBar`, a bottom one `bottomBar`, and both stand
 * them on the bar's surface — except a `hidden` bar, which adds nothing, so
 * what is behind its items is what is behind the page. It stamps that
 * context as `data-ui-provides`. A sticky `scrim` bar, which content
 * scrolls under, frosts its translucent controls: it writes
 * `--ui-control-backdrop` (control-backdrop.ts in `@creativo/ui/environment`;
 * ≙ iOS 26, where a toolbar's items are glass). Every other bar is opaque
 * where its controls stand, or still behind them, and writes nothing (the
 * cost rule). A transparent bar over media writes nothing either (today's
 * look; docs/designs/contextual-styling.md § 4).
 *
 * Its principal item (`uiToolbarPrincipal`, ≙ `ToolbarItem(placement:
 * .principal)`) is centred on the bar whatever the items before and after
 * it weigh.
 *
 * WHAT A PAGE READS OFF ITS BAR (2026-12-17). `--ui-toolbar-fade-clearance`
 * (on `:root`): the depth of the fade a `scrim` or `pinnedHeader` bar hangs
 * below its edge (≙ iOS 26's soft scroll edge under a bar). A page that
 * scrolls something to the top under a sticky bar adds it to the bar's
 * height in that thing's `scroll-margin-block-start`, so it lands where the
 * ramp has ended, never in its near-opaque top. The bar publishes the fade
 * only: its height is its content's (a collapsed title, a weekday key) and
 * the caller measures it — unlike `ui-sheet-header`, whose height its own
 * items fix and whose `--ui-sheet-header-clearance` is the whole room.
 *
 * @uiPurpose A horizontal bar for a page header or a bottom action bar that
 *   holds its title and actions.
 * @uiSwiftUI `.toolbar` with `ToolbarItem`
 * @uiAliases toolbar, app bar, header bar, navbar, action bar
 * @uiNotThis A sheet's own top bar is `ui-sheet-header`; a page's docked
 *   actions are `ui-page-action-bar`.
 * @uiCssVar --ui-toolbar-fade-clearance The depth of the fade a `scrim` or `pinnedHeader` bar hangs below its edge (3rem): what a page scrolls to under the bar adds it to the bar's height in its `scroll-margin-block-start`, so it lands past the ramp. Published on `:root`; the bar's own height is the caller's to measure.
 */
@Component({
  selector: 'ui-toolbar',
  template: `<ng-content />`,
  styleUrl: './toolbar.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Unscoped: bare `.ui-*`/`[data-*]` selectors never match a component's
  // own HOST element under emulated encapsulation (see avatar.ts) — and
  // global `.ui-*` classes are this system's actual styling contract (§3.1).
  encapsulation: ViewEncapsulation.None,
  providers: [provideUiEnvironment(UiToolbar)],
  host: {
    class: 'ui-toolbar',
    '[attr.data-ui-provides]': 'environment().context',
    '[attr.data-sticky]': "uiSticky() ? '' : null",
    '[attr.data-placement]': 'uiPlacement()',
    '[attr.data-toolbar-background]': 'uiToolbarBackground()',
    '[style.--ui-control-backdrop]': 'controlBackdrop()',
  },
})
export class UiToolbar implements UiEnvironmentSource {
  readonly uiSticky = input(false, { transform: booleanAttribute });
  readonly uiPlacement = input<UiToolbarPlacement>('top');
  readonly uiToolbarBackground = input<UiToolbarBackground>('automatic');

  /** The CSS channel beside the environment: a sticky scrim bar is the one
   *  that content scrolls under, so its translucent controls frost. */
  protected readonly controlBackdrop = computed(() =>
    this.uiSticky() && this.uiToolbarBackground() === 'scrim'
      ? UI_CONTROL_BACKDROP_FROSTED
      : null,
  );

  /** What the bar gives its items: where they stand and what is behind
   *  them, the bar's own fill (not raised) unless its background is hidden. */
  readonly environment = uiEnvironment(() => {
    const paints = this.uiToolbarBackground() !== 'hidden';
    return {
      context: this.uiPlacement() === 'bottom' ? 'bottomBar' : 'topBar',
      backdrop: paints ? 'surface' : undefined,
      backgroundProminence: paints ? 'standard' : undefined,
    };
  });
}

/**
 * The bar's principal item (≙ `ToolbarItem(placement: .principal)`): centred
 * on the BAR, whatever the items before and after it weigh. A view switch
 * between a back button and two trailing actions sits in the bar's middle,
 * not in the middle of the room the others leave. It stands out of the
 * row's inline flow (the items around it lay out as if it were not there:
 * one spacer between the leading and the trailing items) and keeps the
 * block place its row gives it, so it may stand inside a row of the
 * caller's own. The bar is its containing block: nothing between them may
 * be positioned.
 *
 * WHERE IT GOES. SwiftUI's `ToolbarItem(placement: .principal) { … }` is a
 * wrapper, and so is this, on an element the caller owns:
 * `<div uiToolbarPrincipal><ui-segmented-control …/></div>`. Its part class
 * is one class (0,1,0), and an element's own sheet that positions its host
 * outranks it: a button with a dot badge, a count or a spinner is
 * `position: relative` at (0,2,0) (button.css) and would stand in the row,
 * uncentred. Written straight on an element, then, only one whose sheet
 * sets no position, inset or inline margin on its host (the segmented
 * control's sheet sets none).
 *
 * @uiPartOf ui-toolbar
 * @uiPurpose Centres one item, a title or a view switch, on the toolbar
 *   whatever the leading and trailing items weigh.
 */
@Directive({
  selector: '[uiToolbarPrincipal]',
  host: { class: 'ui-toolbar__principal' },
})
export class UiToolbarPrincipal {}

/**
 * A run of the bar's items that read as one control (≙ `ToolbarItemGroup`,
 * whose items iOS 26 draws as one shared capsule in the bar): the items
 * stand half a unit apart, each keeps its own surface, and together they are
 * one capsule cut into segments — the subtle rung on the inner corners, in
 * the house squircle as every rounded rectangle is, the capsule's round ends
 * on the group's outer ones, and an item pressed eases whole into the
 * group's own shape and back (the morph). Three separate acts that
 * belong together (a view menu, a search, a filter), never one choice: that
 * is `ui-segmented-control`.
 *
 * WHERE IT GOES. A wrapper the caller owns, as SwiftUI's
 * `ToolbarItemGroup { … }` is: `<div uiToolbarItemGroup>` round the bar's
 * buttons. An item may be the button itself or an element that holds one (a
 * choice menu round its trigger): the group shapes the item through the
 * button's own corner knobs (`--ui-button-radius` and
 * `--ui-button-corner-shape`), which reach the button inside, never through
 * a rule of its own on the button, and resets them on what opens from an
 * item (a menu's popover keeps its own corners). The shape is said in
 * physical corners and mirrored in a right-to-left bar.
 *
 * @uiPartOf ui-toolbar
 * @uiPurpose Draws a run of the toolbar's buttons as one segmented capsule
 *   (≙ `ToolbarItemGroup`): subtle squircle seams, round ends, a press that
 *   eases the item round.
 */
@Directive({
  selector: '[uiToolbarItemGroup]',
  host: { class: 'ui-toolbar__group' },
})
export class UiToolbarItemGroup {}
