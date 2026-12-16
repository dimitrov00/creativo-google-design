import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Directive,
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
 * SwiftUI draws it in the footnote style and the secondary ink, inset to
 * where the rows' content starts (an inset-grouped list's footer lines up
 * with the cells' text, not with the section's edge), and lets it wrap.
 * This is that look, on the element the caller writes it on (a `p`, a
 * `span`): the footnote role, the secondary ink, the row's inline inset
 * (`--sys-space-regular`, the padding a row's content starts at) and no
 * margin of its own, with its lines balanced for reading.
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
 *   what follows from it, in the secondary ink, inset to the rows' content.
 */
@Directive({
  selector: '[uiSectionFooter]',
  host: { class: 'ui-list-group__footer' },
})
export class UiSectionFooter {}
