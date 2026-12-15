import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  booleanAttribute,
  input,
} from '@angular/core';
import {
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
 */
export type UiToolbarBackground = 'automatic' | 'hidden' | 'scrim';

/**
 * Horizontal bar — app header / action bar (top), or a bottom action bar.
 *
 * It says where its content stands (≙ SwiftUI's toolbar placement): a top
 * bar gives its items `topBar`, a bottom one `bottomBar`, and both stand
 * them on the bar's surface — except a `hidden` bar, which adds nothing, so
 * what is behind its items is what is behind the page. It stamps that
 * context as `data-ui-provides`. A transparent bar over media writes no
 * `--ui-control-backdrop` (today's look; docs/designs/contextual-styling.md
 * § 4).
 *
 * @uiPurpose A horizontal bar for a page header or a bottom action bar that
 *   holds its title and actions.
 * @uiSwiftUI `.toolbar` with `ToolbarItem`
 * @uiAliases toolbar, app bar, header bar, navbar, action bar
 * @uiNotThis A sheet's own top bar is `ui-sheet-header`; a page's docked
 *   actions are `ui-page-action-bar`.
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
  },
})
export class UiToolbar implements UiEnvironmentSource {
  readonly uiSticky = input(false, { transform: booleanAttribute });
  readonly uiPlacement = input<UiToolbarPlacement>('top');
  readonly uiToolbarBackground = input<UiToolbarBackground>('automatic');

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
