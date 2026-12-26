import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import {
  UiButton,
  UiToolbar,
  UiMenu,
  UiMenuItem,
  UiMenuTrigger,
  UiPageActionBar,
} from '@creativo/ui/menus-and-actions';

import { UiListGroup, UiListRow } from '@creativo/ui/layout-and-organization';
import { ScFigure, ScFigures } from '@creativo/showcase/shared/figure';

/**
 * One menu, `<ui-menu>` with a trigger and two items, where a menu stands
 * most: each opens to the side its place gives it — below a top bar, above
 * a bar at the foot of the screen, by the room it finds in a row. Nothing
 * here names a placement.
 */
@Component({
  selector: 'sc-ex-menu-in-context',
  imports: [
    ScFigure,
    ScFigures,
    UiButton,
    UiListGroup,
    UiListRow,
    UiMenu,
    UiMenuItem,
    UiMenuTrigger,
    UiPageActionBar,
    UiToolbar,
  ],
  template: `
    <sc-figures>
      <sc-figure scCaption="Top bar · opens below" scCode="ui-toolbar">
        <ui-toolbar>
          <ui-menu
            uiLabel="More"
            [uiPresented]="open() === 'top'"
            (uiDismissed)="open.set(null)"
          >
            <button
              uiMenuTrigger
              uiButton
              type="button"
              (click)="toggle('top')"
            >
              More
            </button>
            <button uiMenuItem type="button">Edit</button>
            <button uiMenuItem type="button" uiMenuItemRole="destructive">
              Delete
            </button>
          </ui-menu>
        </ui-toolbar>
      </sc-figure>
      <sc-figure
        scCaption="List row · by the room it finds"
        scCode="ui-list-row [uiTrailing]"
      >
        <ui-list-group>
          <ui-list-row uiTrailingDrops>
            Sort by
            <ui-menu
              uiTrailing
              uiLabel="Sort by"
              [uiPresented]="open() === 'row'"
              (uiDismissed)="open.set(null)"
            >
              <button
                uiMenuTrigger
                uiButton
                type="button"
                (click)="toggle('row')"
              >
                Newest
              </button>
              <button uiMenuItem type="button">Newest</button>
              <button uiMenuItem type="button">Oldest</button>
            </ui-menu>
          </ui-list-row>
        </ui-list-group>
      </sc-figure>
      <sc-figure
        scCaption="Floating bar · opens above"
        scCode="ui-page-action-bar"
      >
        <div class="menu-in-context__pane">
          <ui-page-action-bar uiAnchor="pane">
            <ui-menu
              uiLabel="More"
              [uiPresented]="open() === 'bottom'"
              (uiDismissed)="open.set(null)"
            >
              <button
                uiMenuTrigger
                uiButton
                type="button"
                (click)="toggle('bottom')"
              >
                More
              </button>
              <button uiMenuItem type="button">Edit</button>
              <button uiMenuItem type="button" uiMenuItemRole="destructive">
                Delete
              </button>
            </ui-menu>
          </ui-page-action-bar>
        </div>
      </sc-figure>
    </sc-figures>
  `,
  styles: `
    /* A box the floating bar pins to, as a page's foot. */
    .menu-in-context__pane {
      position: relative;
      min-block-size: 8rem;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MenuInContextExample {
  /** The menu open now, by its figure; one at a time. */
  protected readonly open = signal<'top' | 'row' | 'bottom' | null>(null);

  protected toggle(which: 'top' | 'row' | 'bottom'): void {
    this.open.set(this.open() === which ? null : which);
  }
}
