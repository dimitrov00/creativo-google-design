import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  UiGrid,
  UiStack,
  UiSectionHeader,
} from '@creativo/ui/layout-and-organization';

import { CHAPTERS, chapterPath } from '@creativo/showcase/catalog/navigation';
import { ScChapterTile } from '@creativo/showcase/shared/chapter-tile';
import { ScPage } from '@creativo/showcase/shared/page';
import { ScTile } from '@creativo/showcase/shared/tile';
import { anchorOf } from '@creativo/showcase/shared/toc';

/**
 * The components index: the chapters as tiles, then every documented page
 * under its chapter. The chapters and their pages are the catalogue's
 * (`navigation.ts`).
 */
@Component({
  selector: 'cr-controls-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    ScChapterTile,
    ScPage,
    ScTile,
    UiGrid,
    UiSectionHeader,
    UiStack,
  ],
  templateUrl: './components.page.html',
  styleUrl: './components.page.css',
})
export class ControlsPage {
  protected readonly chapters = CHAPTERS;
  protected readonly anchorOf = anchorOf;
  protected readonly chapterPath = chapterPath;
}
