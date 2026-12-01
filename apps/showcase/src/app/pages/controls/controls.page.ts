import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { UiGrid, UiStack } from '@creativo/ui/layout';
import { UiSectionHeader } from '@creativo/ui/patterns';
import { CHAPTERS, chapterPath } from '@showcase/catalog/catalog';
import { ScChapterTile } from '@showcase/shared/chapter-tile';
import { ScPage } from '@showcase/shared/page';
import { ScTile } from '@showcase/shared/tile';
import { anchorOf } from '@showcase/shared/toc';

/**
 * The components index: the chapters as tiles, then every documented page
 * under its chapter. The chapters and their pages are the catalogue's
 * (`catalog.ts`).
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
  templateUrl: './controls.page.html',
  styleUrl: './controls.page.css',
})
export class ControlsPage {
  protected readonly chapters = CHAPTERS;
  protected readonly anchorOf = anchorOf;
  protected readonly chapterPath = chapterPath;
}
