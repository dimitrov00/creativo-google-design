import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  afterNextRender,
  inject,
  signal,
} from '@angular/core';
import {
  UiMap,
  type UiMapColorScheme,
  type UiMapPin,
} from '@creativo/ui/content';
import {
  UiIcon,
  UiFrameDirective,
  UiRadiusDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import {
  UiStack,
  UiCard,
  UiListGroup,
  UiListRow,
} from '@creativo/ui/layout-and-organization';

import { ScCaption } from '@creativo/showcase/shared/caption';
import { ScDemo } from '@creativo/showcase/shared/demo';
import { type ScKey, ScKeys } from '@creativo/showcase/shared/keys';
import { ScPage } from '@creativo/showcase/shared/page';
import { ScPractice } from '@creativo/showcase/shared/practice';
import { ScSection } from '@creativo/showcase/shared/section';

/** One sample shop: a row of the list and a pin of the map. */
interface Shop {
  readonly id: string;
  readonly name: string;
  readonly address: string;
  readonly lat: number;
  readonly lng: number;
}

/** The demo catalogue's two shops, where its seed puts them. */
const SHOPS: readonly Shop[] = [
  {
    id: 'center',
    name: 'Creativo · Center',
    address: '120 Tsar Simeon Veliki Blvd, Stara Zagora',
    lat: 42.4271,
    lng: 25.6366,
  },
  {
    id: 'mladost',
    name: 'Creativo · Mladost',
    address: '14 Armeyska St, Mladost, Stara Zagora',
    lat: 42.46,
    lng: 25.685,
  },
];

/** The theme the shell wrote on `<html>`, as the map names its basemaps. */
function schemeOf(root: Element): UiMapColorScheme {
  return root.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
}

@Component({
  selector: 'cr-map-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScCaption,
    ScDemo,
    ScKeys,
    ScPage,
    ScPractice,
    ScSection,
    UiCard,
    UiFrameDirective,
    UiIcon,
    UiListGroup,
    UiListRow,
    UiMap,
    UiRadiusDirective,
    UiStack,
    UiTextDirective,
  ],
  templateUrl: './map.page.html',
  styleUrl: './map.page.css',
})
export class MapPage {
  private readonly root = inject(DOCUMENT).documentElement;

  protected readonly shops = SHOPS;

  /**
   * Every shop as a pin: its label is the name a row prints, and its edge
   * chip's says what the chip does.
   */
  protected readonly pins: readonly UiMapPin[] = SHOPS.map((shop) => ({
    id: shop.id,
    lat: shop.lat,
    lng: shop.lng,
    label: shop.name,
    indicatorLabel: `Show ${shop.name} on the map`,
  }));

  /** A picture of one place: the first shop, alone, its pin no control. */
  protected readonly place = SHOPS[0] as Shop;
  protected readonly placePins: readonly UiMapPin[] = this.pins.slice(0, 1);

  /** Usage: the chosen shop, held by the page. */
  protected readonly chosen = signal<string | null>(null);

  /** The covered map: its choice, and how much of it the sheet covers. */
  protected readonly sheetChosen = signal<string | null>(null);
  protected readonly covered = 0.45;

  /**
   * The basemap follows the site's theme. It is read where the shell writes
   * it, `data-theme` on `<html>`, and read again whenever that changes.
   */
  protected readonly scheme = signal<UiMapColorScheme>(schemeOf(this.root));

  /** The pins and the edge chips are native buttons: the keys are a button's. */
  protected readonly keys: readonly ScKey[] = [
    {
      keys: ['Tab'],
      does: 'Move to the next pin, or to an edge chip whose pin is out of view.',
    },
    {
      keys: ['Space', 'Return'],
      does: 'Press the focused pin: its id is reported through uiPinSelect, and the chosen pin brings the camera back. Press a chip, named by its indicatorLabel: the camera brings its pin into view.',
    },
  ];

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      if (typeof MutationObserver !== 'function') return;
      const observer = new MutationObserver(() =>
        this.scheme.set(schemeOf(this.root)),
      );
      observer.observe(this.root, {
        attributes: true,
        attributeFilter: ['data-theme'],
      });
      destroyRef.onDestroy(() => observer.disconnect());
    });
  }

  /** A pin or a row picks its shop; the chosen one, picked again, clears it. */
  protected choose(id: string): void {
    this.chosen.set(this.chosen() === id ? null : id);
  }

  /**
   * A row of the covered map picks its shop. The chosen shop's row sets
   * nothing new, so it asks the map to bring the shop back (`reveal`).
   */
  protected pickCovered(map: UiMap, id: string): void {
    if (this.sheetChosen() === id) map.reveal(id);
    else this.sheetChosen.set(id);
  }
}
