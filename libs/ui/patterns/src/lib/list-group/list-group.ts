import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Directive,
  Injector,
  ViewEncapsulation,
  inject,
} from '@angular/core';
import {
  injectUiEnvironment,
  provideUiEnvironment,
  uiEnvironment,
  type UiEnvironmentSource,
} from '@creativo/ui/environment';
import { UI_POPOVER_SURFACE } from '../menu/popover-surface';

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
 * - A row may arrive wrapped (an `li` holding a menu's trigger, a
 *   component's host around the row it emits, `ui-swipe-actions`): the
 *   wrapper is one cell of the run (≙ a List cell, whatever view the
 *   ForEach yields), a block the row inside fills, and the run's corners
 *   reach the row through it. A wrapper that wants another box (a grid, a
 *   clip) says so in its own sheet.
 * - In a menu (`ui-menu`, a search field's suggestions) the run registers
 *   with the surface it stands on (`UI_POPOVER_SURFACE`), and the surface
 *   paints the platter under it.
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
 * - A row stamped from a template declared OUTSIDE the group
 *   (`ngTemplateOutlet`) stands where the template was written, not in the
 *   group: Angular's DI follows the declaration, so it would draw the
 *   `content` look — no segment fill, no chevron. Hand the outlet the
 *   group's `contentInjector` (≙ SwiftUI: a view a `@ViewBuilder` returns
 *   takes the environment of the container it is placed in, never of where
 *   it was written) and the row stands in the group, as a row written
 *   inside it does (on `ul[uiListGroup]` the reference is
 *   `#group="uiListGroup"`; a bare `#group` names the `ul`):
 *   ```html
 *   <ui-list-group #group>
 *     <ng-container
 *       [ngTemplateOutlet]="personRow"
 *       [ngTemplateOutletInjector]="group.contentInjector"
 *     />
 *   </ui-list-group>
 *   <ng-template #personRow><a uiListRow …>…</a></ng-template>
 *   ```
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
 * @uiCssVar --ui-section-header-inset The inset a section's labels stand on, in place of none (flush with the group's outer edge): set on a box holding the section, it moves its standard header (`ui-section-header`) and its footer (`uiSectionFooter`) together.
 * @uiCssVar --ui-section-footer-inset A section footer's (`uiSectionFooter`) own inline inset, in place of its section's header's (`--ui-section-header-inset`, none when unset).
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
  exportAs: 'uiListGroup',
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
   * For an `ngTemplateOutlet` in the group whose template is declared
   * outside it (`[ngTemplateOutletInjector]="group.contentInjector"`): DI
   * follows the declaration, so without it the template's rows stand where
   * it was written — the page's `content` — not in the group. It is the
   * group's own injector, so the template's rows stand where rows written
   * inside the group do (≙ a `@ViewBuilder`'s view taking the environment
   * of where it is placed). `ui-menu` hands its own the same way.
   */
  readonly contentInjector: Injector = inject(Injector);

  constructor() {
    // A run standing in a menu tells the surface it stands on, so the
    // surface paints the platter under it (`UI_POPOVER_SURFACE`). Once, at
    // birth: where a group stands is where it was declared.
    const surface = inject(UI_POPOVER_SURFACE, { optional: true });
    if (surface === null || this.standsIn().context !== 'menu') return;
    surface.holdsList.update((count) => count + 1);
    inject(DestroyRef).onDestroy(() =>
      surface.holdsList.update((count) => count - 1),
    );
  }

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

/**
 * A section's FOOTER (≙ `Section { … } footer: { Text("…") }`): the note
 * under a group of rows that says what the group does or what follows from
 * it — «The seat is held for 15 minutes», «Every shop the member works in».
 * SwiftUI draws it in the footnote style and the secondary ink, on the
 * same inset as the section's header, and lets it wrap. This is that look,
 * on the element the caller writes it on (a `p`, a `span`): the footnote
 * role, the secondary ink, no margin of its own, its lines balanced for
 * reading, and the inset its section's standard header stands on — flush
 * with the group's outer edge, as `ui-section-header` stands, so header
 * and footer start on one line. A section whose labels stand on another
 * inset says so once, with `--ui-section-header-inset` on a box that holds
 * both; `--ui-section-footer-inset` moves the footer alone.
 *
 * It stands UNDER its group, in the stack that holds the section, as a
 * standard `ui-section-header` stands over it: the stack's spacing is the
 * step between the group and the note, so a section reads header · rows ·
 * footer on one rhythm. Never inside the group, whose children are rows.
 * ```html
 * <ui-stack uiSpacing="compact">
 *   <ui-list-group>…</ui-list-group>
 *   <p uiSectionFooter>Мястото се пази 15 минути.</p>
 * </ui-stack>
 * ```
 *
 * @uiPartOf ui-list-group
 * @uiPurpose The footnote under a group of rows: what the section does or
 *   what follows from it, in the secondary ink, on its header's inset.
 */
@Directive({
  selector: '[uiSectionFooter]',
  host: { class: 'ui-list-group__footer' },
})
export class UiSectionFooter {}
