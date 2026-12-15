import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  computed,
  contentChildren,
  input,
} from '@angular/core';
import { UiIcon, type UiIconName } from '@creativo/ui/icons';
import { UiMaterialDirective } from '@creativo/ui/modifiers';
import { UiBadge } from '@creativo/ui/button';
import {
  provideUiEnvironment,
  uiEnvironment,
  type UiEnvironmentSource,
} from '@creativo/ui/environment';

/**
 * One destination of a `ui-tab-bar`: its glyph over its word, a count on
 * the glyph's corner when something waits there. The glyph takes its look
 * from the bar (≙ the tab bar's `.symbolVariant(.fill)`): the intent's
 * filled variant, `<intent>.fill`, on the large step (`icon.context.ts`).
 *
 * `uiSelected` is PAINT ONLY, as on `uiListRow`: which tab is current is a
 * fact about the route, and the link says it — bind `aria-current="page"`
 * from the same truth (the router's `ariaCurrentWhenActive="page"`). The
 * count is drawn, not read: put it in the tab's name (`aria-label`), the
 * way the app says «Анализи, 3 чакат».
 *
 * @uiPartOf uiTabBar
 * @uiPurpose One destination of the tab bar: a link (or a button) with a
 *   glyph, a word and an optional count.
 * @uiSlot default The tab's word, one short noun («Visits»).
 */
@Component({
  selector: 'a[uiTab], button[uiTab]',
  imports: [UiBadge, UiIcon],
  // The word comes first and the count after it, as `uiButton` writes its
  // own: what the tab draws then reads «Analytics 3», the start of a label
  // that words the count («Analytics, 3 to decide», WCAG 2.5.3). The CSS
  // stacks the glyph over the word all the same.
  template: `
    <span class="ui-tab-bar__word"><ng-content /></span>
    <span class="ui-tab-bar__glyph">
      <ui-icon [uiName]="uiIcon()" />
      @if (uiBadgeCount() > 0) {
        <span
          uiBadge
          uiTone="accent"
          uiProminence="increased"
          class="ui-tab-bar__badge"
          aria-hidden="true"
          data-testid="ui-tab-count"
          >{{ uiBadgeCount() }}</span
        >
      }
    </span>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'ui-tab-bar__tab',
    '[attr.data-selected]': "uiSelected() ? '' : null",
  },
})
export class UiTab {
  /** The tab's glyph — `tab.*` from the icon set; the bar draws its
   *  `.fill` sibling where the set has one. */
  readonly uiIcon = input.required<UiIconName>();
  /** The current destination: raised on the thumb, its glyph in the accent. */
  readonly uiSelected = input(false);
  /** Hung on the glyph's corner when above zero; say it in the tab's name too. */
  readonly uiBadgeCount = input(0);
}

/**
 * ≙ the iOS 26 tab bar (`TabView`): an app's top-level destinations at
 * the foot of a phone, in a floating capsule of the house glass. Each
 * destination is a `uiTab` link; under the current one sits a raised
 * thumb, and when the place changes the thumb GLIDES to the new tab on the
 * segmented control's spring, as iOS slides its selection across the bar.
 *
 * ### Why it looks like a segmented control, and is not one
 * They share one grammar on purpose (owner, 2026-12-15): a filled capsule
 * track, one white thumb on the raised elevation, one glide. A chosen
 * place looks chosen the same way everywhere. They are not the same
 * control. A segmented control switches views INSIDE one page and holds a
 * value; a tab bar moves between the app's sections, so its tabs are
 * links, the current one says `aria-current="page"`, and none of them ever
 * performs an action (Apple HIG, Tab bars).
 *
 * ### What the element does not decide
 * Where the bar sits and when it shows (a phone's floating bottom edge),
 * which tabs a person gets, and the routes — the app's shell owns those and
 * gives the capsule its width. The element draws the capsule, the tabs and
 * the selection.
 *
 * @uiPurpose The app's top-level destinations on a phone: a floating glass
 *   capsule of tabs, each a glyph over a word, the current one raised.
 * @uiSwiftUI `TabView` with `.tabItem { Label(…) }`; `.badge(_:)` for a count
 * @uiAliases tab bar, tabs, bottom navigation, bottom nav, bottom bar, nav
 *   bar, app navigation, dock
 * @uiNotThis Switching views inside one page is `ui-segmented-control`; a
 *   page's own bottom buttons are `ui-page-action-bar`.
 * @uiSlot default Three or four `uiTab` links, in the order of the places.
 */
@Component({
  selector: 'nav[uiTabBar]',
  template: `
    <span class="ui-tab-bar__thumb" aria-hidden="true"></span>
    <ng-content />
  `,
  styleUrl: './tab-bar.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Unscoped: bare `.ui-*`/`[data-*]` selectors never match a component's
  // own HOST element under emulated encapsulation (see avatar.ts) — and
  // global `.ui-*` classes are this system's actual styling contract (§3.1).
  encapsulation: ViewEncapsulation.None,
  // The one glass recipe, at its regular thickness.
  hostDirectives: [UiMaterialDirective],
  providers: [provideUiEnvironment(UiTabBar)],
  host: {
    class: 'ui-tab-bar',
    '[attr.data-ui-provides]': 'environment().context',
    '[attr.data-empty]': "selectedIndex() < 0 ? '' : null",
    '[style.--ui-tab-bar-count]': 'tabs().length',
    '[style.--ui-tab-bar-index]': 'thumbIndex()',
  },
})
export class UiTabBar implements UiEnvironmentSource {
  protected readonly tabs = contentChildren(UiTab);

  /** What the bar gives its tabs (stamped as `data-ui-provides`): the tab
   *  bar, on its glass. It resets the styles a caller set above it
   *  (`UI_CONTEXT_RESETS_STYLES`): a tab bar draws its tabs its own way. */
  readonly environment = uiEnvironment(() => ({
    context: 'tabBar',
    backdrop: 'material',
    backgroundProminence: 'standard',
  }));

  /** The current tab's slot, `-1` for none. */
  protected readonly selectedIndex = computed(() =>
    this.tabs().findIndex((tab) => tab.uiSelected()),
  );

  /** Where the thumb stands: the current slot, or (hidden) the first. */
  protected readonly thumbIndex = computed(() =>
    Math.max(this.selectedIndex(), 0),
  );
}
