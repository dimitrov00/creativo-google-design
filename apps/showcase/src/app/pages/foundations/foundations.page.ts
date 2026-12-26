import { ChangeDetectionStrategy, Component } from '@angular/core';
import { UiGrid } from '@creativo/ui/layout-and-organization';
import { CATALOG } from '@creativo/showcase/catalog/navigation';
import { ScChapterTile } from '@creativo/showcase/shared/chapter-tile';
import { ScPage } from '@creativo/showcase/shared/page';

/**
 * The Foundations landing page: each foundation as a tile, the way the HIG
 * opens its own Foundations. The pages are the catalogue's.
 */
@Component({
  selector: 'cr-foundations-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ScChapterTile, ScPage, UiGrid],
  template: `
    <sc-page scTitle="Foundations" [scWide]="true">
      <ui-grid [uiAdaptiveMinimum]="'13.5rem'" uiSpacing="comfortable">
        @for (page of pages; track page.path) {
          <sc-chapter-tile
            [scName]="page.name"
            [scPath]="page.path"
            [scIcon]="page.icon ?? null"
            [scNote]="page.summary ?? null"
          />
        }
      </ui-grid>
    </sc-page>
  `,
})
export class FoundationsPage {
  protected readonly pages =
    CATALOG.find((group) => group.id === 'foundations')?.entries ?? [];
}
