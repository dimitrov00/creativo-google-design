import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiIcon, UiLogo, UiTextDirective } from '@creativo/ui/foundations';
import { UiGrid, UiStack } from '@creativo/ui/layout-and-organization';
import { UiInteractiveDirective } from '@creativo/ui/inputs';
import {
  CATALOG,
  CATALOG_ENTRIES,
  chapterPath,
} from '@creativo/showcase/catalog/navigation';
import { ElementDocs } from '@creativo/showcase/catalog/element-docs.service';
import {
  ScAnatomy,
  type ScAnatomyMeasure,
  type ScAnatomyPart,
} from '@creativo/showcase/shared/anatomy';

interface Place {
  readonly title: string;
  readonly eyebrow: string;
  readonly lede: string;
  readonly path: string;
  readonly count: number;
}

interface Habit {
  readonly title: string;
  readonly text: string;
}

@Component({
  selector: 'cr-home-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    ScAnatomy,
    UiButton,
    UiGrid,
    UiIcon,
    UiInteractiveDirective,
    UiLogo,
    UiStack,
    UiTextDirective,
  ],
  templateUrl: './home.page.html',
  styleUrl: './home.page.css',
})
export class HomePage {
  private readonly docs = inject(ElementDocs);

  protected readonly figures = computed(() => {
    const elements = this.docs.elements();
    return [
      { figure: elements.length || '…', label: 'exported elements' },
      { figure: CATALOG_ENTRIES.length, label: 'pages' },
      {
        figure: new Set(elements.map((element) => element.library)).size || '…',
        label: 'entry points',
      },
    ];
  });

  protected readonly places: readonly Place[] = CATALOG.filter(
    (group) => group.id !== 'start',
  ).map((group) => ({
    title: group.title,
    eyebrow: group.eyebrow,
    lede: group.lede,
    // A card opens the chapter it names, not that chapter's first page.
    path:
      group.id === 'foundations'
        ? '/foundations'
        : group.components
          ? chapterPath(group.id)
          : (group.entries[0]?.path ?? '/'),
    count: group.entries.length,
  }));

  protected readonly habits: readonly Habit[] = [
    {
      title: 'Examples',
      text: 'Every style, size and state on a canvas, with the attribute strings that produce them.',
    },
    {
      title: 'Anatomy',
      text: 'The live element, magnified, with its pieces numbered and its real sizes measured.',
    },
    {
      title: 'API',
      text: 'Inputs, models and outputs, generated from the source so the table cannot drift.',
    },
    {
      title: 'Not this when',
      text: 'The element to reach for instead, so nobody builds a second dropdown.',
    },
  ];

  protected readonly parts: readonly ScAnatomyPart[] = [
    { target: 'ui-icon', label: 'Glyph' },
    { target: '.home__label', label: 'Label' },
    { target: 'button', label: 'Container', side: 'bottom', at: 0.82 },
  ];

  protected readonly measures: readonly ScAnatomyMeasure[] = [
    { target: 'button', axis: 'block' },
  ];
}
