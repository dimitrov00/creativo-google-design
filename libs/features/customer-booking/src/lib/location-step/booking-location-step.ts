import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { LocationId } from '@creativo/domains/foundation/primitives';
import { loadedLanguage } from '@creativo/infrastructure/i18n/angular';
import {
  CatalogContentService,
  CatalogWording,
} from '@creativo/features/catalog-browser';
import { ThemeService } from '@creativo/features/shell';
import { UiProgressView } from '@creativo/ui/status';
import { UiButton, UiToolbar } from '@creativo/ui/menus-and-actions';
import { UiMap, type UiMapPin } from '@creativo/ui/content';
import {
  UiIcon,
  UiForegroundStyleDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import {
  UiStack,
  UiListGroup,
  UiListRow,
} from '@creativo/ui/layout-and-organization';

import {
  UI_DETENT_FRACTION,
  type UiDetent,
  UiDetentSheet,
  UiNotice,
} from '@creativo/ui/presentation';
import { BookingFlowStore } from '../booking-flow.store';

/** One shop as the sheet lists it. `id` is `null` for the "any shop" row. */
interface ShopRowVm {
  readonly key: string;
  readonly id: LocationId | null;
  readonly name: string;
  readonly detail: string;
}

/** The row that means "don't filter by shop". */
const ANY_SHOP_KEY = 'any';

/** The sheet cannot drag below medium. Keep one fifth of its covered
 * area for the rounded edge and spring, and omit the rest of the GL
 * surface. Its size stays fixed throughout the drag and camera flight. */
const MAP_CROP = UI_DETENT_FRACTION.medium * 0.8;

/**
 * Step 1 — where.
 *
 * ### Why the map fills the screen and the list rides over it
 * "Which of these places?" is a spatial question, so it gets a spatial answer.
 * Apple's own pattern for this — Maps, Find My, the Store — is a full-bleed map
 * with the list on a sheet that drags between detents: pull it up to read, push
 * it down to look. There is deliberately **no map/list mode switch**, because
 * the two are not modes; they are the same question at two zoom levels, and the
 * sheet's height is how the user says which one they are currently thinking
 * with. A segmented control would make them pick a tool before answering.
 *
 * The map and the list are also the same selection: tapping a pin highlights
 * its row, tapping a row flies the camera. Neither is the primary — which is
 * why the map failing (no WebGL, a blocked worker) costs nothing here. The
 * list is fully usable on its own.
 *
 * ### Why this step is FIRST, and optional
 * First because it changes everything after it: which barbers exist, which
 * services are offered, which hours apply. Optional because "any shop" is a
 * real answer — someone optimising for the soonest appointment rather than the
 * nearest chair should not be made to pick, and with barbers whose weeks span
 * both shops, not picking genuinely widens what is on offer.
 *
 * It is offered as a first-class **row**, not a "Skip" link: a row that says
 * *Any shop — wherever is soonest* names what will happen. "Skip" only names
 * what you are avoiding, and makes an ordinary choice feel like a shortcut.
 */
@Component({
  selector: 'lib-booking-location-step',
  imports: [
    TranslocoDirective,
    UiButton,
    UiDetentSheet,
    UiForegroundStyleDirective,
    UiIcon,
    UiListGroup,
    UiListRow,
    UiMap,
    UiNotice,
    UiProgressView,
    UiToolbar,
    UiStack,
    UiTextDirective,
  ],
  templateUrl: './booking-location-step.html',
  styleUrl: './booking-location-step.css',
  host: { 'data-testid': 'booking-location-step' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BookingLocationStep {
  readonly active = input(true);
  private readonly transloco = inject(TranslocoService);
  private readonly theme = inject(ThemeService);

  protected readonly catalog = inject(CatalogContentService);
  protected readonly content = inject(CatalogWording);
  protected readonly store = inject(BookingFlowStore);

  /**
   * Opens at `medium` — the working height. Tall enough to show both shops and
   * the "any shop" row without hiding the map that explains where they are.
   *
   * No `small` peek here: the action bar occupies the pane's bottom edge, so a
   * 20% sheet would be almost entirely behind it — a detent that shows nothing
   * is a detent that wastes a drag. `medium` already leaves half the map
   * visible, which is what the peek was for.
   */
  protected readonly detent = signal<UiDetent>('medium');
  protected readonly detents: readonly UiDetent[] = ['medium', 'large'];

  protected readonly colorScheme = computed(() => this.theme.theme());

  /**
   * The toolbar floats OVER the map (scrim chrome), so the camera has to keep
   * pins out from under it — `--control-size-large`, the bar's own height.
   */
  protected readonly toolbarInset = 52;

  protected readonly mapCropPercent = MAP_CROP * 100;

  /** Preserve the full pane's visible bounds. UiMap caps coverage at
   * half the original pane for the expanded sheet. Express that same
   * visible height in the smaller canvas for pins, chips and credits. */
  protected readonly mapInset = computed(() => {
    const covered = Math.min(0.5, UI_DETENT_FRACTION[this.detent()]);
    return (covered - MAP_CROP) / (1 - MAP_CROP);
  });

  /** The language whose words have loaded (`loadedLanguage`), else `null`. */
  private readonly loadedLang = toSignal(loadedLanguage(this.transloco), {
    initialValue: null,
  });

  /** The map, asked to bring the chosen shop back (`reveal`). */
  private readonly map = viewChild<UiMap>('shopsMap');

  /**
   * One pin per shop, named by it: the pin chooses its shop. While the view
   * has cut a pin off, the DS map's edge chip stands in for it, and that
   * chip only brings the shop into view (≙ moving a `Map`'s camera, which
   * leaves its selection alone), so it is named for that — «Покажи … на
   * картата», as the review step's chip is — once the words have loaded.
   */
  protected readonly pins = computed<readonly UiMapPin[]>(() => {
    const lang = this.loadedLang();
    return this.catalog.locations().map((shop) => {
      const label = this.content.text(shop.name);
      return {
        id: shop.id,
        lat: shop.latitude,
        lng: shop.longitude,
        label,
        ...(lang === null
          ? {}
          : {
              indicatorLabel: this.transloco.translate(
                'booking.location.showOnMap',
                { location: label },
                lang,
              ),
            }),
      };
    });
  });

  /** Which pin is filled. `null` under "any shop" — nothing is singled out. */
  protected readonly selectedPinId = computed(() => this.store.locationId());

  protected readonly rows = computed<readonly ShopRowVm[]>(() => {
    // A selection changes the pressed state, never the translated list.
    this.loadedLang();
    const any: ShopRowVm = {
      key: ANY_SHOP_KEY,
      id: null,
      name: this.transloco.translate('booking.location.any.title'),
      detail: this.transloco.translate('booking.location.any.detail'),
    };

    return [
      any,
      ...this.catalog.locations().map((shop) => ({
        key: shop.id,
        id: shop.id,
        name: this.content.text(shop.name),
        detail: this.content.text(shop.address),
      })),
    ];
  });

  /** What the CTA says — naming the outcome, not the mechanism. */
  protected readonly continueLabel = computed(() =>
    this.store.locationId() === null
      ? this.transloco.translate('booking.location.continueAny')
      : this.transloco.translate('booking.continue'),
  );

  private readonly forward = viewChild('forward', {
    read: ElementRef<HTMLElement>,
  });

  protected revealForKeyboard(row: EventTarget | null): void {
    // At the middle detent a long address or larger type can put the
    // focused shop under Continue. Only the expanded detent can scroll.
    if (!(row instanceof HTMLElement) || !row.matches(':focus-visible')) return;
    const action = this.forward()?.nativeElement;
    if (
      action &&
      row.getBoundingClientRect().bottom > action.getBoundingClientRect().top
    ) {
      this.detent.set('large');
    }
  }

  protected advance(): void {
    const before = this.store.step();
    this.store.next();
    if (this.store.step() !== before) this.map()?.interruptFlight();
  }

  protected select(row: ShopRowVm, keyboard = false): void {
    // The shop already chosen, pressed again (after a pan, say): the choice
    // does not change, so by itself the camera would not move. Ask the map
    // to bring it back, as setting a `Map`'s position to the place again
    // does once the user has moved the camera away.
    if (row.id === this.store.locationId()) {
      if (row.id !== null) this.map()?.reveal(row.id);
    } else {
      this.store.selectLocation(row.id);
    }
    // Picking a specific shop is a request to SEE it: drop the sheet to the
    // shorter detent so the camera flight is actually visible. Choosing "any
    // shop" has nothing to look at, so the sheet stays where it is.
    if (row.id !== null && !keyboard) this.detent.set('medium');
  }

  /** A pin tap selects its row — the map and the list are one selection. */
  protected selectPin(pinId: string): void {
    // The DS map hands back its pin's generic id; every pin was built from a
    // catalogue shop's id (`pins`), so it IS a `LocationId` by construction.
    const locationId = LocationId.of(pinId);
    const shop = this.catalog
      .locations()
      .find((candidate) => candidate.id === locationId);
    if (!shop) return;
    if (shop.id !== this.store.locationId()) this.store.selectLocation(shop.id);
    this.detent.set('medium');
  }
}
