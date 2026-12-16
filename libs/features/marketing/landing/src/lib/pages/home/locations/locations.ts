import { isPlatformBrowser } from '@angular/common';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  PLATFORM_ID,
  ViewEncapsulation,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { UiButton } from '@creativo/ui/button';
import {
  MapLibreLoader,
  UiMap,
  UiModalSheet,
  type UiMapPin,
} from '@creativo/ui/controls';
import {
  UI_ICON_OVERRIDES,
  UiIcon,
  UiIconRegistry,
  UiLabel,
} from '@creativo/ui/icons';
import { UiStack } from '@creativo/ui/layout';
import {
  UiTextDirective,
  UiVisuallyHiddenDirective,
  UiWeightDirective,
} from '@creativo/ui/modifiers';
import { UiControlSizeDirective } from '@creativo/ui/environment';
import {
  UiListGroup,
  UiListRow,
  UiSectionHeader,
  UiSheetActionBar,
  UiStatusIndicator,
} from '@creativo/ui/patterns';
import type { Map as MapLibreMap, Marker as MapLibreMarker } from 'maplibre-gl';
import {
  LocalDate,
  TimeZone,
  type LocationId,
  type UtcEpochMs,
} from '@core/primitives';
import { ShopOpening } from '@core/components';
import { RosterSystem, ZonedTimeSystem } from '@core/systems';
import { CLOCK_PORTS } from '@creativo/infrastructure/port-tokens';
import { ClockClosing, formatClock } from '@creativo/ui/wall-clock';
import { ThemeService } from '@creativo/features/shared/shell';
import {
  CatalogWording,
  ShowcaseGalleryComponent,
} from '@creativo/features/shared/catalog';
import { shopsHeadingKey } from './locations.presenter';
import type { ShopVm } from './locations.vm';

/** Theme-matched basemap styles (OpenFreeMap hosts both). */
const MAP_STYLE_URLS = {
  light: 'https://tiles.openfreemap.org/styles/positron',
  dark: 'https://tiles.openfreemap.org/styles/dark',
} as const;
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
export class LocationsComponent implements AfterViewInit {
  private readonly elementRef = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly destroyRef = inject(DestroyRef);
  private readonly transloco = inject(TranslocoService);
  /** The app's scheme: the basemaps follow it. */
  protected readonly theme = inject(ThemeService);
  private readonly clock = inject(CLOCK_PORTS);
  // The sheet's imperative MapLibre DOM can't host <ui-icon>, but its pin's
  // glyph is still built by the SAME registry (plus any provideUiIcons
  // overrides), so a remap of 'location.pin' — in code or from the
  // backend's manifest — reaches the map without touching this file.
  private readonly icons = inject(UiIconRegistry);
  private readonly iconOverrides = inject(UI_ICON_OVERRIDES, {
    optional: true,
  });
  // The DS's one way to MapLibre — the library AND its stylesheet, which
  // left the global bundle (2026-09-26) and now arrives with the map. The
  // section's map is `ui-map`, which loads it the same way; the sheet's
  // small map below still builds its own instance (see `ngAfterViewInit`).
  private readonly mapLibre = inject(MapLibreLoader);
  /** The catalogue's localized pairs, in the session's language. */
  protected readonly words = inject(CatalogWording);

  /**
   * The ACTIVE shops, in their `sortOrder` — the stored `locations`
   * (`shopVm`), never an authored list. The page draws this section only
   * once the read has answered with a shop; the map's pins, the rows and
   * the sheet all follow the list as it changes.
   */
  readonly shops = input.required<readonly ShopVm[]>();
  /** «Лесно ще ни намериш.» for one shop, «Нашите локации.» for more. */
  protected readonly headingKey = computed(() => shopsHeadingKey(this.shops()));

  private sheetMap: MapLibreMap | undefined;
  private sheetMarker: MapLibreMarker | undefined;
  // `ngAfterViewInit` is async (it awaits MapLibre's lazy load, then
  // waits on the map's own async 'load' event) — on a slow connection, or if
  // Safari reloads a backgrounded tab, the component can be destroyed before
  // that work resumes. Any DestroyRef.onDestroy() call made after the fact
  // throws NG0911 (uncaught, from inside MapLibre's render loop / Angular's
  // CD cycle) — confirmed live to also stall unrelated reveal animations
  // elsewhere on the page. This flag guards every post-await/async
  // continuation so they bail out instead of touching an already-torn-down
  // DestroyRef.
  private destroyed = false;

  protected readonly weekdayKeys = WEEKDAY_KEYS;
  protected readonly weekOrder = WEEK_DISPLAY_ORDER;
  /** The dictionary, for the template's status lines (never bare literals). */
  protected readonly ShopOpening = ShopOpening;

  protected readonly activeIndex = signal(0);
  /**
   * The map's selection: the shop whose sheet was opened last, `null`
   * until one is. Its pin stays filled, and the camera on it, after the
   * sheet closes, as the section's map always kept it.
   */
  protected readonly chosenShopId = signal<LocationId | null>(null);
  /**
   * One pin per shop, named by what a press does: it opens that shop
   * («Разгледай Център»).
   */
  protected readonly pins = computed<readonly UiMapPin[]>(() =>
    this.shops().map((shop) => ({
      id: shop.id,
      lat: shop.latitude,
      lng: shop.longitude,
      label: this.transloco.translate('landing.location.exploreLocation', {
        location: this.words.text(shop.name),
      }),
    })),
  );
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
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
    });

    // The sheet's basemap follows the app theme — setStyle swaps tiles in
    // place (the DOM marker survives; it's positioned by projection, not by
    // a style layer). The section's `ui-map` takes the scheme as an input.
    effect(() => {
      this.sheetMap?.setStyle(MAP_STYLE_URLS[this.theme.theme()]);
    });

    if (isPlatformBrowser(this.platformId)) {
      const timer = window.setInterval(
        () => this.now.set(this.clock.nowUtcMs()),
        STATUS_REFRESH_MS,
      );
      this.destroyRef.onDestroy(() => window.clearInterval(timer));
    }
  }

  async ngAfterViewInit(): Promise<void> {
    if (!isPlatformBrowser(this.platformId)) return;

    const host = this.elementRef.nativeElement;

    // The library and its stylesheet, lazily and once for every map in the
    // app, already pointed at its worker (see `MapLibreLoader`). Chunks that
    // cannot be fetched (offline, a deploy that replaced them) fail as soft
    // as no WebGL does below: logged, the sheet's map left empty, the
    // location list untouched.
    const maplibregl = await this.mapLibre.load().catch((error: unknown) => {
      console.error('[cr-locations] map failed to load:', error);
      return null;
    });
    if (!maplibregl || this.destroyed) return;

    // The sheet's own small map. Its one pin only shows where the shop is —
    // a picture, not a choice — which `ui-map` (every pin a selectable
    // toggle) has no form for, so it stays a MapLibre instance of its own.
    // Its container sits inside <ui-sheet>, which this component hides via
    // `visibility: hidden` (not `display: none`) while closed, so the
    // container already has real, stable layout dimensions here regardless
    // of whether the sheet is currently open — no need to defer this until
    // the sheet's first open.
    const sheetMapContainer = host.querySelector<HTMLElement>(
      '[data-location-sheet-map]',
    );
    const initialLocation = this.activeLocation();
    if (sheetMapContainer && initialLocation) {
      const location = initialLocation;
      try {
        const sheetMap = new maplibregl.Map({
          container: sheetMapContainer,
          style: MAP_STYLE_URLS[this.theme.theme()],
          center: [location.longitude, location.latitude],
          zoom: 14.5,
          attributionControl: { compact: true },
          cooperativeGestures: true,
        });
        this.sheetMap = sheetMap;
        this.collapseAttribution(sheetMap, sheetMapContainer);
        sheetMap.on('error', (event) =>
          console.error('[cr-locations] sheet map error:', event.error),
        );
        sheetMap.on('load', () => {
          if (this.destroyed) return;
          const element = this.createSheetPinElement();
          this.sheetMarker = new maplibregl.Marker({
            element,
            anchor: 'bottom',
          })
            .setLngLat([location.longitude, location.latitude])
            .addTo(sheetMap);
        });

        this.destroyRef.onDestroy(() => this.sheetMap?.remove());
      } catch (error) {
        console.error('[cr-locations] sheet map failed to initialize:', error);
      }
    }
  }

  /**
   * MapLibre's compact attribution control mounts EXPANDED, so every map
   * opened with the full "OpenFreeMap © OpenMapTiles · Data from
   * OpenStreetMap" strip lying across its bottom edge. Collapsing it to
   * the (i) puck is exactly what MapLibre itself does on drag
   * (`_updateCompactMinimize`): drop the `maplibregl-compact-show` class.
   *
   * It can't be done at construction time: the control mounts EMPTY
   * (`maplibregl-attrib-empty`, no style loaded yet) and only stamps the
   * expanded classes once the first `styledata` fills the credits in — so
   * this waits for the class to appear, collapses once, and then detaches.
   * Detaching matters: a theme swap re-runs `setStyle`, and re-collapsing
   * behind a user who deliberately opened the credits would be rude.
   * Nothing is lost either way — the puck still expands on tap.
   */
  private collapseAttribution(map: MapLibreMap, container: HTMLElement): void {
    const collapse = (): void => {
      const attribution = container.querySelector(
        '.maplibregl-ctrl-attrib.maplibregl-compact-show',
      );
      if (!attribution) return;
      attribution.classList.remove('maplibregl-compact-show');
      map.off('styledata', collapse);
    };
    // Listener teardown rides `map.remove()` (already registered by the
    // caller) for the case where the style never resolves.
    map.on('styledata', collapse);
    collapse();
  }

  protected openLocation(index: number): void {
    const location = this.shops()[index];
    this.activeIndex.set(index);
    // The map's selection: the chosen pin fills and the camera flies to it
    // (`ui-map`, at `uiSelectedZoom`).
    this.chosenShopId.set(location?.id ?? null);
    this.sheetOpen.set(true);
    this.sheetClosing.set(false);
    // Scroller reset on open is ui-modal-sheet's own contract now.

    if (!location || !this.sheetMap) return;
    const center: [number, number] = [location.longitude, location.latitude];
    this.sheetMap.jumpTo({ center, zoom: 14.5 });
    this.sheetMarker?.setLngLat(center);
  }

  /** A pin, or the edge chip standing in for it, chose its shop: open it. */
  protected openShop(pinId: string): void {
    const index = this.shops().findIndex((shop) => shop.id === pinId);
    if (index >= 0) this.openLocation(index);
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

  /**
   * Builds the sheet map's pin: a rounded head carrying a shop icon plus a
   * pointed tail so the marker's `anchor: 'bottom'` lands exactly on the
   * coordinate, filled as the shop on show. It opens nothing, so it is a
   * picture inside the map's `role="group"`, never a control with no name.
   * Created imperatively for MapLibre, outside Angular's view tree: its
   * chrome lives in the GLOBAL locations-map.css (imported by styles.css),
   * because MapLibre-created DOM never receives Angular's `_ngcontent-*`
   * attribute — see that file's header.
   */
  private createSheetPinElement(): HTMLElement {
    const element = document.createElement('span');
    element.className = 'locations-map__pin';
    element.setAttribute('data-active', '');

    const head = document.createElement('span');
    head.className = 'locations-map__pin-head';

    const icon = this.icons.createElement(
      document,
      'location.pin',
      this.iconOverrides,
    );
    if (icon) {
      icon.classList.add('locations-map__pin-icon');
      head.appendChild(icon);
    }

    const tail = document.createElement('span');
    tail.className = 'locations-map__pin-tail';

    element.append(head, tail);
    return element;
  }
}
