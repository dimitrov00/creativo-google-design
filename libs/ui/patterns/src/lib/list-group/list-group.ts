import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
} from '@angular/core';
import {
  injectUiEnvironment,
  provideUiEnvironment,
  uiEnvironment,
  type UiEnvironmentSource,
} from '@creativo/ui/environment';

/**
 * List group — the segmented grouped list (M3-expressive "list group",
 * read through this DS's SwiftUI vocabulary: ≙ `List { Section { … } }`
 * in inset-grouped style, minus the section chrome).
 *
 * The GROUP is chromeless: no surface, no elevation, no border — it is a
 * vertical run with a hairline seam (half a space unit) between rows. It
 * gives its rows the `list` context, and every row standing in it paints
 * its own segment surface (list-row.css, `list-row.context.ts`):
 * `--sys-color-surface-secondary` on a page (the container-on-surface role
 * that stays visible on a white page where `surface` == `background`), and
 * the glass `--sys-color-fill` on a popover. The inner seams take the
 * subtle radius, and the group's outer corners take the prominent rung —
 * the card tier — so a group reads as "a card exploded into segments": the
 * group writes them (`--ui-list-row-start-radius`,
 * `--ui-list-row-end-radius`) on its first and last child. Pressing a
 * segment morphs it to the full prominent radius (the M3 shape morph); the
 * shared state layer follows for free via `border-radius: inherit`.
 *
 * Contract:
 * - Children are `ui-list-row`s (any form — `a`, `button`, `li`,
 *   element). NO `ui-divider`s — the seam IS the separator.
 * - Prominent rows stay STANDALONE (their primary fill + own radius);
 *   a group is a run of plain rows.
 * - A selected row lays the accent wash over its own fill, and every fill a
 *   group gives its rows has its own `[data-selected]` style: the segment
 *   grey (`--sys-color-surface-secondary`) on a page, and the glass fill
 *   (`--sys-color-fill`) on a popover. A prominent row is a call to action,
 *   never a pick, so it has none.
 * - On a popover a row is a fill, and its quiet line reads the secondary
 *   ink for a fill: the secondary stamp and a status line's detail, on
 *   the rows the fill is painted on, never a disabled one (owner,
 *   2026-12-11; the row writes `--ui-quiet-ink`). Consumers write the
 *   ordinary `uiForegroundStyle="secondary"`.
 * - What is behind its rows' content is the segment grey
 *   (`backdrop: 'surfaceSecondary'`), or a menu's material in a menu.
 * - `ul[uiListGroup]` keeps semantic-list groups (`li[uiListRow]` rows)
 *   real lists for AT counts, same recipe.
 * ```html
 * <ui-list-group>
 *   <a uiListRow [uiInteractive]="true">…</a>
 *   <a uiListRow [uiInteractive]="true">…</a>
 * </ui-list-group>
 * ```
 *
 * @uiPurpose Groups list rows into one segmented run, each row its own surface
 *   with a hairline seam between them.
 * @uiSwiftUI `List` with `Section`, in the `.insetGrouped` list style
 * @uiAliases list, grouped list, section, table, settings list, menu list
 * @uiNotThis Free content on one surface is `ui-card`.
 */
@Component({
  selector: 'ui-list-group, ul[uiListGroup], nav[uiListGroup]',
  template: `<ng-content />`,
  styleUrl: './list-group.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Unscoped like every pattern: bare `.ui-*` selectors are the styling
  // contract and must reach projected children (see list-row.ts).
  encapsulation: ViewEncapsulation.None,
  providers: [provideUiEnvironment(UiListGroup)],
  host: {
    class: 'ui-list-group',
    '[attr.data-ui-context]': 'standsIn().context',
    '[attr.data-ui-provides]': 'environment().context',
  },
})
export class UiListGroup implements UiEnvironmentSource {
  /** Where the group itself stands (stamped as `data-ui-context`). */
  protected readonly standsIn = injectUiEnvironment();

  /**
   * What the group gives its rows (stamped as `data-ui-provides`): the list,
   * on the segment grey its rows paint (`surfaceSecondary`). In a menu the
   * rows are translucent segments over the menu's material (list-row.css),
   * so there the material stays what is behind them.
   */
  readonly environment = uiEnvironment(() => {
    const inMenu = this.standsIn().context === 'menu';
    return {
      context: 'list',
      backdrop: inMenu ? undefined : 'surfaceSecondary',
      backgroundProminence: inMenu ? undefined : 'standard',
    };
  });
}
