import { isPlatformBrowser } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  PLATFORM_ID,
  ViewEncapsulation,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiMap, type UiMapPin } from '@creativo/ui/content';
import { UiModalSheet, UiSheetActionBar } from '@creativo/ui/presentation';
import {
  UiIcon,
  UiTextDirective,
  UiVisuallyHiddenDirective,
  UiWeightDirective,
  UiControlSizeDirective,
} from '@creativo/ui/foundations';
import {
  UiLabel,
  UiStack,
  UiListGroup,
  UiListRow,
  UiSectionHeader,
} from '@creativo/ui/layout-and-organization';

import { UiStatusIndicator } from '@creativo/ui/status';
import {
  LocalDate,
  TimeZone,
  type LocationId,
  type UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { ShopOpening } from '@creativo/domains/scheduling/components';
import { RosterSystem } from '@creativo/domains/scheduling/systems';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import { CLOCK_PORTS } from '@creativo/infrastructure/ports';
import { loadedLanguage } from '@creativo/infrastructure/i18n/angular';
import { ClockClosing, formatClock } from '@creativo/ui/foundations/formatting';
import { ThemeService } from '@creativo/features/shell';
import {
  CatalogWording,
  ShowcaseGalleryComponent,
} from '@creativo/features/catalog-browser';
import { shopsHeadingKey } from './locations.presenter';
import type { ShopVm } from './locations.vm';

const STATUS_REFRESH_MS = 60_000;

/** Index convention: 0 is Sunday, 6 is Saturday — the ISO weekday mod 7. */
const WEEKDAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;
/** Display order for the week list — starts Monday, ends Sunday. */
const WEEK_DISPLAY_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;

/**
 * What a shop's status line says: `RosterSystem.shopOpeningAt`'s tag
 * (`ShopOpening`, the field `shopOpening` — «Closes at 20:00», the
 * closing-soon warning, «Opens at 10:00», «Opens Tuesday at 10:00») and the
 * words it is printed with.
 */
interface ShopOpeningLine {
  readonly isOpen: boolean;
  readonly shopOpening: ShopOpening;
  readonly time: string;
  readonly dayIndex: number;
}

@Component({
  selector: 'cr-locations',
  imports: [
    ShowcaseGalleryComponent,
    TranslocoDirective,
    UiButton,
    UiControlSizeDirective,
    UiIcon,
    UiLabel,
    UiListGroup,
    UiListRow,
    UiMap,
    UiModalSheet,
    UiSectionHeader,
    UiSheetActionBar,
    UiStack,
    UiStatusIndicator,
    UiTextDirective,
    UiVisuallyHiddenDirective,
    UiWeightDirective,
  ],
  templateUrl: './locations.html',
  styleUrl: './locations.css',
  // Unscoped: the stylesheet names its own host by tag (`cr-locations`,
  // `display: contents`), which emulated scoping would never match. It
  // styles only its own classes, all `locations`/`location-`-prefixed.
  encapsulation: ViewEncapsulation.None,
  host: {
    'data-testid': 'landing-locations',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LocationsComponent {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly destroyRef = inject(DestroyRef);
  /** The app's scheme: both maps' basemaps follow it. */
  protected readonly theme = inject(ThemeService);
  private readonly clock = inject(CLOCK_PORTS);
  /** The catalogue's localized pairs, in the session's language. */
  protected readonly words = inject(CatalogWording);
  private readonly transloco = inject(TranslocoService);
  /** The language whose words have loaded (`loadedLanguage`), else `null`. */
  private readonly language = toSignal(loadedLanguage(this.transloco), {
    initialValue: null,
  });
  /** The section's map, asked to bring the chosen shop back (`reveal`). */
  private readonly shopsMap = viewChild<UiMap>('shopsMap');

  /**
   * The ACTIVE shops, in their `sortOrder` — the stored `locations`
   * (`shopVm`), never an authored list. The page draws this section only
   * once the read has answered with a shop; the map's pins, the rows and
   * the sheet all follow the list as it changes.
   */
  readonly shops = input.required<readonly ShopVm[]>();
  /** «Лесно ще ни намериш.» for one shop, «Нашите локации.» for more. */
  protected readonly headingKey = computed(() => shopsHeadingKey(this.shops()));

  protected readonly weekdayKeys = WEEKDAY_KEYS;
  protected readonly weekOrder = WEEK_DISPLAY_ORDER;
  /** The dictionary, for the template's status lines (never bare literals). */
  protected readonly ShopOpening = ShopOpening;

  protected readonly activeIndex = signal(0);
  /** The shop whose sheet was opened last, `null` until one is. */
  private readonly openedShopId = signal<LocationId | null>(null);
  /**
   * The section map's selection (≙ `Map(selection:)`): the shop opened
   * last — its pin stays filled, and the camera on it, after the sheet
   * closes, as the section's map always kept it. Before any is opened, a
   * lone shop is the one on show (the selection's initial value), so its
   * pin is filled and the map sits on it at the selected zoom; of several,
   * none is chosen and the map frames them all.
   */
  protected readonly chosenShopId = computed<LocationId | null>(() => {
    const shops = this.shops();
    return (
      this.openedShopId() ??
      (shops.length === 1 ? (shops[0]?.id ?? null) : null)
    );
  });
  /**
   * One pin per shop, named by its place («Креативо · Център»), as every
   * `ui-map` pin is: a reader hears the place and that it is chosen. Its
   * edge chip only brings the shop into view, so it says that
   * («Покажи Креативо · Център на картата»), once the words have loaded.
   */
  protected readonly pins = computed<readonly UiMapPin[]>(() => {
    const lang = this.language();
    return this.shops().map((shop) => {
      const label = this.words.text(shop.name);
      return {
        id: shop.id,
        lat: shop.latitude,
        lng: shop.longitude,
        label,
        ...(lang === null
          ? {}
          : {
              indicatorLabel: this.transloco.translate(
                'landing.location.showOnMap',
                { location: label },
                lang,
              ),
            }),
      };
    });
  });
  /**
   * The sheet's map: the shop on show, alone (≙ a place card's `Map` with
   * its one `Marker`), the same pin the section draws for it — a picture
   * there, not a control.
   */
  protected readonly sheetPins = computed<readonly UiMapPin[]>(() => {
    const shown = this.activeLocation()?.id;
    return this.pins().filter((pin) => pin.id === shown);
  });
  protected readonly sheetOpen = signal(false);
  protected readonly sheetClosing = signal(false);
  /** The clock's instant, re-read every minute — the status lines' "now". */
  private readonly now = signal<UtcEpochMs>(this.clock.nowUtcMs());
  /**
   * The open sheet's bold row: today on the ACTIVE shop's own calendar (the
   * UTC calendar while the list is somehow empty).
   */
  protected readonly todayIndex = computed(
    () => this.wallAt(this.activeLocation()?.timeZone ?? TimeZone.UTC).day,
  );
  protected readonly activeLocation = computed<ShopVm | undefined>(
    () => this.shops()[this.activeIndex()] ?? this.shops()[0],
  );

  constructor() {
    if (isPlatformBrowser(this.platformId)) {
      const timer = window.setInterval(
        () => this.now.set(this.clock.nowUtcMs()),
        STATUS_REFRESH_MS,
      );
      this.destroyRef.onDestroy(() => window.clearInterval(timer));
    }
  }

  /**
   * A shop's row opens it. Re-opening the shop already chosen changes no
   * selection, so the section's map is asked to bring it back (≙ setting
   * the camera to the place again after a pan away from it); a new choice
   * moves the camera by itself.
   */
  protected openLocation(index: number): void {
    const id = this.shops().at(index)?.id ?? null;
    if (id !== null && id === this.chosenShopId()) {
      this.shopsMap()?.reveal(id);
    }
    this.present(index);
  }

  /**
   * A pin chose its shop: open it. (Pressing the chosen pin again brings
   * the camera back by itself; the edge chip standing in for a pin the view
   * has cut off only brings it into view, and asks nothing.)
   */
  protected openShop(pinId: string): void {
    const index = this.shops().findIndex((shop) => shop.id === pinId);
    if (index >= 0) this.present(index);
  }

  private present(index: number): void {
    this.activeIndex.set(index);
    // The section map's selection: the chosen pin fills and the camera
    // flies to it (`ui-map`, at `uiSelectedZoom`); the sheet's map shows
    // the same shop.
    this.openedShopId.set(this.shops().at(index)?.id ?? null);
    this.sheetOpen.set(true);
    this.sheetClosing.set(false);
    // Scroller reset on open is ui-modal-sheet's own contract now.
  }

  protected closeLocation(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    if (!this.sheetOpen() || this.sheetClosing()) return;
    // No timer: close completion arrives as the shell's `closeFinished`
    // (its own exit-transition listener), so the CSS motion tokens stay
    // the single source of truth for the exit duration.
    this.sheetClosing.set(true);
  }

  /**
   * Whether `location` is open right now, plus what to say about it — "Closes
   * at 20:00" while open, "Opens at 10:00" if today's hours haven't started
   * yet, or "Opens Tuesday at 10:00" scanning forward when today's closed
   * (or already past closing): `RosterSystem.shopOpeningAt`'s answer, read
   * on the SHOP's wall clock — the location's zone, never the visitor's
   * device (Law 7.2).
   */
  protected statusFor(location: ShopVm): ShopOpeningLine {
    const { localDate, minute } = ZonedTimeSystem.toLocal(
      this.now(),
      location.timeZone,
    );
    const opening = RosterSystem.shopOpeningAt(
      location.week,
      localDate,
      minute,
      location.closedDates,
    );
    return {
      isOpen:
        opening.shopOpening === ShopOpening.ClosesAt ||
        opening.shopOpening === ShopOpening.ClosesSoon,
      shopOpening: opening.shopOpening,
      time:
        opening.atMinutes === null
          ? ''
          : formatClock(opening.atMinutes, ClockClosing.EndOfDay),
      // The `WEEKDAY_KEYS` index (Sunday = 0 — the ISO weekday mod 7).
      dayIndex: LocalDate.weekday(opening.localDate) % 7,
    };
  }

  /**
   * The shop's wall clock now, in its `timeZone`: the weekday as a
   * `WEEKDAY_KEYS` index (Sunday = 0 — the ISO weekday mod 7).
   */
  private wallAt(timeZone: TimeZone): { readonly day: number } {
    const { localDate } = ZonedTimeSystem.toLocal(this.now(), timeZone);
    return { day: LocalDate.weekday(localDate) % 7 };
  }

  /** Completes the close on the shell's exit-transition callback. */
  protected finishClosing(): void {
    this.sheetOpen.set(false);
    this.sheetClosing.set(false);
  }
}
