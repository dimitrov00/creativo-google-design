import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { UiGrid } from '@creativo/ui/layout-and-organization';
import { UiTextDirective } from '@creativo/ui/foundations';
import { UiNotice } from '@creativo/ui/presentation';
import { CHAPTERS } from '@creativo/showcase/catalog/navigation';
import { ScPage } from '@creativo/showcase/shared/page';
import { ScTile } from '@creativo/showcase/shared/tile';
import { map } from 'rxjs';

/**
 * A chapter's landing page: its pages as tiles, the way the HIG lands on
 * «Menus and actions» before a component. The chapters and their pages are
 * the catalogue's.
 */
@Component({
  selector: 'cr-chapter-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, ScPage, ScTile, UiGrid, UiNotice, UiTextDirective],
  template: `
    <sc-page
      [scTitle]="chapter()?.title ?? 'Chapter'"
      [scAbstract]="chapter()?.lede ?? null"
      scEyebrow="Components"
      [scWide]="true"
    >
      @if (chapter(); as found) {
        <ui-grid [uiAdaptiveMinimum]="'13.5rem'" uiSpacing="comfortable">
          @for (entry of found.entries; track entry.path) {
            <sc-tile
              [scName]="entry.name"
              [scPath]="entry.path"
              [scElement]="entry.elements[0] ?? null"
              [scCount]="entry.elements.length"
            />
          }
        </ui-grid>
      } @else {
        <ui-notice uiTone="warning" uiIcon="notice.warning">
          <span uiNoticeTitle>No chapter answers to this name</span>
          <a routerLink="/controls" uiText uiFont="callout"
            >See every component</a
          >
        </ui-notice>
      }
    </sc-page>
  `,
})
export class ChapterPage {
  private readonly id = toSignal(
    inject(ActivatedRoute).paramMap.pipe(map((params) => params.get('id'))),
    { initialValue: null },
  );

  protected readonly chapter = computed(
    () => CHAPTERS.find((group) => group.id === this.id()) ?? null,
  );
}
