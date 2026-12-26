import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { UiPersonTile } from '@creativo/ui/selection-and-input';
import { UiGrid, UiStack } from '@creativo/ui/layout-and-organization';
import { UiTextDirective } from '@creativo/ui/foundations';
import { type UiMarkedRun, UiMarkedText } from '@creativo/ui/content';
import { SampleLanguage } from '@creativo/showcase/catalog/sample-language.service';
import {
  ScAnatomy,
  type ScAnatomyMeasure,
  type ScAnatomyPart,
} from '@creativo/showcase/shared/anatomy';
import { ScCaption } from '@creativo/showcase/shared/caption';
import { ScDemo } from '@creativo/showcase/shared/demo';
import { ScFigure, ScFigures } from '@creativo/showcase/shared/figure';
import { type ScKey, ScKeys } from '@creativo/showcase/shared/keys';
import { ScPage } from '@creativo/showcase/shared/page';
import { ScPractice } from '@creativo/showcase/shared/practice';
import { ScSection } from '@creativo/showcase/shared/section';

/** One person of a sample grid. */
interface Person {
  readonly id: string;
  readonly name: string;
  /** Their photo; `null` draws the monogram. */
  readonly src: string | null;
}

/** A name with the letters a search matched in it. */
interface MarkedName {
  readonly name: string;
  readonly runs: readonly UiMarkedRun[];
}

@Component({
  selector: 'cr-person-tile-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScAnatomy,
    ScCaption,
    ScDemo,
    ScFigure,
    ScFigures,
    ScKeys,
    ScPage,
    ScPractice,
    ScSection,
    UiGrid,
    UiMarkedText,
    UiPersonTile,
    UiStack,
    UiTextDirective,
  ],
  templateUrl: './person-tile.page.html',
  styleUrl: './person-tile.page.css',
})
export class PersonTilePage {
  /** The samples' language: a marked name is cut into runs in it. */
  private readonly samples = inject(SampleLanguage);

  /** The element's pieces, found on the live element by selector. */
  protected readonly anatomyParts: readonly ScAnatomyPart[] = [
    {
      target: '.ui-person-tile__face',
      label: 'Face',
      note: 'The avatar at its tile size. Hover, press and the focus ring show here.',
      at: 0.3,
    },
    {
      target: '.ui-person-tile__check',
      label: 'Mark',
      note: 'Only on a choice: an empty ring unticked, the accent check ticked.',
    },
    {
      target: '.ui-person-tile__name',
      label: 'Name',
      note: 'Projected, centred, two lines at most. It is the button’s accessible name.',
      side: 'bottom',
    },
  ];
  protected readonly anatomyMeasures: readonly ScAnatomyMeasure[] = [
    { target: '.ui-person-tile__face', axis: 'block' },
  ];

  /** A shop's barbers: two with a photo, the rest as their monograms. */
  protected readonly people: readonly Person[] = [
    {
      id: 'ivan',
      name: 'Ivan Petrov',
      src: 'https://i.pravatar.cc/128?img=12',
    },
    { id: 'georgi', name: 'Georgi Dimov', src: null },
    {
      id: 'martin',
      name: 'Martin Kolev',
      src: 'https://i.pravatar.cc/128?img=32',
    },
    { id: 'nikolay', name: 'Nikolay Stoyanov', src: null },
    { id: 'stefan', name: 'Stefan Iliev', src: null },
    { id: 'elena', name: 'Elena Vasileva', src: null },
  ];

  /** The first three: the grid of a question with one answer. */
  protected readonly trio = this.people.slice(0, 3);

  /** The photo of the states row. */
  protected readonly photo = 'https://i.pravatar.cc/128?img=25';

  /** Usage: the tile last pressed. */
  protected readonly pressed = signal<string | null>(null);

  /** A choice: the ticked ids, held by the page in the people's order. */
  protected readonly ticked = signal<readonly string[]>(['ivan']);

  /** One of a set: the single id the page keeps. */
  protected readonly barber = signal('georgi');

  /**
   * A name with its match marked. The runs are cut from the name, so they
   * are said here in the samples' language and not swapped on the page.
   */
  protected readonly marked = computed<MarkedName>(() =>
    this.samples.language() === 'bg'
      ? {
          name: 'Елена Василева',
          runs: [
            { text: 'Ел', hit: true },
            { text: 'ена Василева', hit: false },
          ],
        }
      : {
          name: 'Elena Vasileva',
          runs: [
            { text: 'El', hit: true },
            { text: 'ena Vasileva', hit: false },
          ],
        },
  );

  /** A native button: the platform's own keys, and no handler in the element. */
  protected readonly keys: readonly ScKey[] = [
    { keys: ['Tab', 'Shift Tab'], does: 'Move from one tile to the next.' },
    {
      keys: ['Space', 'Return'],
      does: 'Press the tile. On a choice, the owner ticks it or clears it.',
    },
  ];

  /** Ticks a person, or clears the tick, keeping the people's order. */
  protected toggle(id: string): void {
    const ticked = this.ticked();
    const next = ticked.includes(id)
      ? ticked.filter((other) => other !== id)
      : [...ticked, id];
    this.ticked.set(
      this.people
        .map((person) => person.id)
        .filter((each) => next.includes(each)),
    );
  }
}
