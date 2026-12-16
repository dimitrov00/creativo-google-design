import { isPlatformBrowser } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  PLATFORM_ID,
  ViewEncapsulation,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import type {
  GeoJSONSource,
  GeoJSONSourceSpecification,
  Map as MapLibreMap,
  Marker as MapLibreMarker,
} from 'maplibre-gl';
import { UI_ICON_OVERRIDES, UiIconRegistry } from '@creativo/ui/icons';
import { MapLibreLoader, type MapLibreNamespace } from './maplibre-loader';

// Every map in the app loads MapLibre — library and stylesheet — through the
// one loader; the landing's locations section takes it from here.
export {
  MAPLIBRE_SOURCES,
  MapLibreLoader,
  type MapLibreNamespace,
  type MapLibreSources,
} from './maplibre-loader';

/** One place on the map. `id` is what selection and the output are keyed by. */
export interface UiMapPin {
  readonly id: string;
  readonly lat: number;
  readonly lng: number;
  /** Announced to AT on the pin's button. */
  readonly label: string;
}

export type UiMapColorScheme = 'light' | 'dark';

/** Theme-matched basemaps. OpenFreeMap hosts both, and needs no API key. */
const STYLE_URLS: Readonly<Record<UiMapColorScheme, string>> = {
  light: 'https://tiles.openfreemap.org/styles/positron',
  dark: 'https://tiles.openfreemap.org/styles/dark',
};

/**
 * THE PINS' FOOTPRINT in the basemap's own label placement. A pin is an HTML
 * marker, which the style's symbol collision never sees, so a city label
 * («София») was drawn under the pin and read around it. An unseen icon the
 * pin's size (the 44 head over its tail, 48 tall, standing on its point) is
 * placed at every pin in a symbol layer on top of the style: it is placed
 * first, whatever overlaps it, and the labels beneath that collide with it
 * step aside — as the map's own labels clear a `Marker` in MapKit.
 */
const PIN_FOOTPRINT = {
  source: 'ui-map-pins',
  layer: 'ui-map-pin-footprint',
  image: 'ui-map-pin-footprint',
  width: 44,
  height: 48,
} as const;

/** Off-screen indicator geometry — extra clearance at the bottom for the attribution strip. */
const EDGE_PADDING = 34;
const BOTTOM_EDGE_PADDING = 56;

/**
 * A map with pins — ≙ SwiftUI's `Map` with `Marker`s.
 *
 * Promoted out of the landing's locations section when `/book` needed the same
 * thing, and it carries all of that section's hard-won knowledge rather than
 * re-learning it: the loader the library comes through, MapLibre's attribution that mounts
 * expanded, stacking containment for the cooperative-gesture veil, and why
 * pin transforms must never be transitioned.
 *
 * **Fails soft.** No WebGL — an old browser, a locked-down environment, a CSP
 * blocking MapLibre's worker — or MapLibre's chunks failing to load leaves an
 * empty pane and logs, never an unhandled rejection. Every consumer
 * must therefore keep a non-map path to the same information; on `/book` that
 * is the list in the sheet, which is the primary surface anyway.
 *
 * **Selection is a two-way conversation.** `uiSelectedPinId` drives which pin
 * is filled and where the camera sits; tapping a pin emits `uiPinSelect` and
 * the owner decides. Nothing is selected implicitly. The fill is for the
 * eye; a reader hears the same choice as `aria-pressed` on the pin.
 *
 * @uiPurpose An interactive map with pins, one of which can be selected.
 * @uiSwiftUI `Map` with `Marker`
 * @uiAliases map, pins, markers, locations, maplibre
 */
@Component({
  selector: 'ui-map',
  // The indicators' layer is NOT hidden from assistive technology: it holds
  // real buttons, and a hidden container around focusable controls gives a
  // reader a tab stop that says nothing. Each chip is taken out of the tab
  // order and out of the reader's way by itself, while its pin is on screen
  // (`presentIndicator`).
  template: `
    <div class="ui-map__canvas" data-ui-map-canvas></div>
    <div class="ui-map__indicators" data-ui-map-indicators></div>
  `,
  styleUrl: './map.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Unscoped: bare `.ui-*`/`[data-*]` selectors never match a component's
  // own HOST element under emulated encapsulation (see avatar.ts) — and the
  // pin/indicator DOM below is created imperatively for MapLibre, so it never
  // receives Angular's `_ngcontent-*` attribute at all.
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'ui-map',
    '[style.--ui-map-bottom-inset]': 'coveredShare()',
  },
})
export class UiMap {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly hostRef = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly icons = inject(UiIconRegistry);
  private readonly iconOverrides = inject(UI_ICON_OVERRIDES, {
    optional: true,
  });
  private readonly mapLibre = inject(MapLibreLoader);

  readonly uiPins = input<readonly UiMapPin[]>([]);
  readonly uiSelectedPinId = input<string | null>(null);
  readonly uiColorScheme = input<UiMapColorScheme>('light');
  /** Padding used when fitting every pin into view, in pixels. */
  readonly uiFitPadding = input(64);
  /** Zoom used when the camera moves to a selected pin. */
  readonly uiSelectedZoom = input(14);
  /**
   * Arrow chips that point at pins the current viewport has cut off, tapping
   * one brings it back. Worth it whenever the user can pan freely.
   */
  readonly uiOffscreenIndicators = input(true);
  /**
   * Require two fingers to pan (MapLibre's `cooperativeGestures`).
   *
   * Right for a map embedded in a SCROLLING page, where one-finger panning
   * would swallow the page's own scroll. Wrong for a map that fills a fixed
   * pane and is the primary thing on screen — there, two fingers is a tax on
   * the main interaction, and there is no page scroll to protect.
   */
  readonly uiCooperativeGestures = input(true);
  /**
   * How much of the map's bottom edge is covered by something else — a sheet
   * — as a fraction of its height.
   *
   * Fed into MapLibre's camera padding, so framing and every `flyTo` centre on
   * the VISIBLE part. Without it a full-bleed map under a sheet politely
   * centres its pins behind the sheet, which is the single most common way
   * this layout goes wrong.
   */
  readonly uiBottomInsetFraction = input(0);
  /**
   * The covered strip as a share of the map's height, for MapLibre's own
   * corners (map.css): the attribution keeps its licence terms in sight
   * just above the sheet (≙ MapKit's Legal label, which stays inside the
   * map's safe area over a presented sheet). Capped at half, as the camera's
   * padding is: a sheet at its tallest covers the corner as it covers the
   * map.
   */
  protected readonly coveredShare = computed(
    () => `${Math.min(Math.max(this.uiBottomInsetFraction(), 0), 0.5) * 100}%`,
  );
  /**
   * Pixels of the map's TOP edge covered by something else — a toolbar
   * floating over it.
   *
   * A fixed height rather than a fraction, because chrome is a fixed height.
   * Without it a fit puts a pin exactly under the bar: measured, one landed at
   * y=52 with a 52px toolbar over it.
   */
  readonly uiTopInsetPx = input(0);

  readonly uiPinSelect = output<string>();

  private map: MapLibreMap | null = null;
  private maplibre: MapLibreNamespace | null = null;
  private markers = new Map<
    string,
    { marker: MapLibreMarker; element: HTMLElement }
  >();
  private indicators = new Map<
    string,
    { element: HTMLElement; arrow: SVGSVGElement | null }
  >();
  private destroyed = false;
  /** The map exists and its style has loaded — markers may be attached. */
  private readonly ready = signal(false);
  /** The camera has been framed on a real pin set at least once. */
  private fitted = false;

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.map?.remove();
    });

    afterNextRender(() => void this.initialise());

    /**
     * Markers follow the pin set, not the constructor.
     *
     * A live catalog arrives AFTER the map is built, so a component that only
     * placed markers during `initialise` renders an empty world map and stays
     * that way. Verified: zero pins at world zoom while the catalog resolved a
     * moment later. This syncs whenever either the pins or readiness changes.
     */
    effect(() => {
      const pins = this.uiPins();
      if (!this.ready()) return;
      untracked(() => this.syncPins(pins));
    });

    /**
     * Selection drives both the fill and the camera.
     *
     * `ready()` is a dependency on purpose: a selection made before the style
     * loads would otherwise fly a map that is about to be re-framed by the
     * first pin sync, and the framing would win. Depending on readiness makes
     * the effect re-run once there is actually a map to move, which is why
     * changing the choice now moves the camera every time rather than most
     * times.
     */
    effect(() => {
      const selectedId = this.uiSelectedPinId();
      if (!this.ready()) return;
      untracked(() => {
        this.paintSelection(selectedId);
        this.moveTo(selectedId);
      });
    });

    effect(() => {
      const scheme = this.uiColorScheme();
      // eslint-disable-next-line security/detect-object-injection -- closed union.
      this.map?.setStyle(STYLE_URLS[scheme]);
    });

    /**
     * Re-frame when the sheet's coverage changes.
     *
     * The coverage is expressed EXACTLY ONCE, per camera call — as asymmetric
     * `padding` on `fitBounds` and as a vertical `offset` on `flyTo`. The
     * first pass also set it as the transform's persistent padding, which
     * double-counted it and pushed the pins above the visible strip; removing
     * the per-call padding instead went the other way, because `fitBounds`
     * computes its camera from `options.padding` alone and never consults the
     * transform. One mechanism, stated at every call site, is the only version
     * that behaves the same every time.
     */
    effect(() => {
      const fraction = this.uiBottomInsetFraction();
      if (!this.ready()) return;
      untracked(() => {
        void fraction;
        // Only the "all of them" framing depends on the coverage; a selected
        // pin is re-centred by its own flight.
        if (this.uiSelectedPinId() === null) this.frameAll(this.uiPins(), 0);
      });
    });
  }

  private async initialise(): Promise<void> {
    if (!isPlatformBrowser(this.platformId)) return;

    const container = this.hostRef.nativeElement.querySelector<HTMLElement>(
      '[data-ui-map-canvas]',
    );
    if (!container) return;

    try {
      // The library AND its stylesheet (off the initial path since
      // 2026-09-26), already pointed at its worker — see
      // `MapLibreLoader`. Inside the try: chunks that cannot be fetched
      // (offline, a deploy that replaced them) fail as soft as no WebGL.
      const maplibregl = await this.mapLibre.load();
      if (this.destroyed) return;
      this.maplibre = maplibregl;

      const pins = this.uiPins();
      const map = new maplibregl.Map({
        container,
        style: STYLE_URLS[this.uiColorScheme()],
        // Framed here only if the pins are already known; otherwise `syncPins`
        // frames them the moment they arrive.
        ...(pins.length > 0
          ? {
              bounds: boundsOf(pins),
              fitBoundsOptions: {
                padding: this.uiFitPadding(),
                maxZoom: 15,
                duration: 0,
              },
            }
          : { center: [0, 0] as [number, number], zoom: 1 }),
        attributionControl: { compact: true },
        cooperativeGestures: this.uiCooperativeGestures(),
      });
      this.map = map;
      collapseAttribution(map, container);
      map.on('error', (event) =>
        console.error('[ui-map] map error:', event.error),
      );
      // Every style that loads — the first, and each scheme swap, which
      // drops what was added to the last — gets the pins' footprint.
      map.on('style.load', () => this.addFootprint(map));

      // A map in a flexible pane is routinely constructed before its
      // container has its final size — here the pane starts at zero and grows
      // once layout settles, and MapLibre sizes its canvas ONCE at
      // construction. Without this the canvas stays at its initial box and
      // paints black forever. Verified: canvas 371x300 inside a 371x762 pane.
      const resizeObserver = new ResizeObserver(() => map.resize());
      resizeObserver.observe(container);
      this.destroyRef.onDestroy(() => resizeObserver.disconnect());

      map.on('load', () => {
        if (this.destroyed) return;
        if (this.uiOffscreenIndicators()) this.setupIndicators(map);
        // Flips the sync effect on; it places whatever pins exist by then.
        this.ready.set(true);
      });
    } catch (error) {
      // MapLibre's chunks failed to load, no WebGL, or a CSP blocking the
      // worker. Logged rather than swallowed: it can also mask a real,
      // fixable bug. Consumers keep a list.
      console.error('[ui-map] failed to initialise:', error);
    }
  }

  /**
   * Bring the markers in line with the pin set: add what is new, drop what is
   * gone, leave the rest alone so a re-render does not make every pin blink.
   */
  private syncPins(pins: readonly UiMapPin[]): void {
    const map = this.map;
    const maplibregl = this.maplibre;
    if (!map || !maplibregl) return;

    const wanted = new Set(pins.map((pin) => pin.id));
    for (const [id, entry] of this.markers) {
      if (wanted.has(id)) continue;
      entry.marker.remove();
      this.markers.delete(id);
    }

    for (const pin of pins) {
      if (this.markers.has(pin.id)) continue;
      const element = this.createPinElement(pin);
      const marker = new maplibregl.Marker({ element, anchor: 'bottom' })
        .setLngLat([pin.lng, pin.lat])
        .addTo(map);
      this.markers.set(pin.id, { marker, element });
    }

    map
      .getSource<GeoJSONSource>(PIN_FOOTPRINT.source)
      ?.setData(footprintOf(pins));

    if (this.uiOffscreenIndicators()) this.syncIndicators();

    // Frame the pins the FIRST time there are any. Re-framing on every later
    // change would yank the camera out from under someone who had panned.
    if (!this.fitted && pins.length > 0) {
      this.fitted = true;
      // A selection made while the catalog was still loading owns the camera —
      // framing everything here would silently override the choice the user
      // already made.
      if (this.uiSelectedPinId() === null) {
        this.frameAll(pins, 0);
      } else {
        this.moveTo(this.uiSelectedPinId());
      }
    }

    this.paintSelection(this.uiSelectedPinId());
  }

  /** The pins' footprint on the style just loaded (see `PIN_FOOTPRINT`). */
  private addFootprint(map: MapLibreMap): void {
    const { source, layer, image, width, height } = PIN_FOOTPRINT;
    if (!map.hasImage(image)) {
      // Fully transparent: it takes room in the placement, and paints
      // nothing.
      map.addImage(image, {
        width,
        height,
        data: new Uint8Array(width * height * 4),
      });
    }
    if (map.getSource(source) === undefined) {
      map.addSource(source, {
        type: 'geojson',
        data: footprintOf(this.uiPins()),
      });
    }
    if (map.getLayer(layer) === undefined) {
      // On top of the style, so it is placed first.
      map.addLayer({
        id: layer,
        type: 'symbol',
        source,
        layout: {
          'icon-image': image,
          'icon-anchor': 'bottom',
          'icon-allow-overlap': true,
          'icon-ignore-placement': false,
        },
      });
    }
  }

  /**
   * A rounded head carrying a place glyph plus a pointed tail, so the marker's
   * `anchor: 'bottom'` lands exactly on the coordinate. Built imperatively for
   * MapLibre, outside Angular's view tree — its chrome lives in the GLOBAL
   * `map.css` for exactly that reason.
   */
  /** Fit every pin into the part of the map that is not covered. */
  private frameAll(pins: readonly UiMapPin[], duration: number): void {
    if (pins.length === 0) return;
    const edge = this.uiFitPadding();
    this.map?.fitBounds(boundsOf(pins), {
      padding: {
        top: edge + this.uiTopInsetPx(),
        left: edge,
        right: edge,
        bottom: edge + this.bottomInsetPx(this.uiBottomInsetFraction()),
      },
      maxZoom: 15,
      duration,
    });
  }

  private bottomInsetPx(fraction: number): number {
    if (fraction <= 0) return 0;
    const height = this.hostRef.nativeElement.getBoundingClientRect().height;
    // Always keep HALF the map to frame into. A sheet at its tallest detent
    // covers ~92%, and fitting bounds into the 8% sliver that remains threw
    // the pins off-screen — and left them there, because the camera keeps that
    // state when the sheet comes back down. Framing against a half viewport
    // puts them in the top half, which is exactly where they should be the
    // moment the sheet is lowered.
    return Math.min(height * fraction, height * 0.5);
  }

  private createPinElement(pin: UiMapPin): HTMLElement {
    const element = document.createElement('button');
    element.type = 'button';
    element.className = 'ui-map__pin';
    element.setAttribute('aria-label', pin.label);

    const head = document.createElement('span');
    head.className = 'ui-map__pin-head';
    // The one sanctioned hover/press grammar. Stamped on the HEAD, not the
    // button: the ::after state layer inherits the head's 50% radius, and the
    // press scale must not fight the inline `transform` MapLibre rewrites on
    // the button on every `move` event.
    head.setAttribute('data-interactive', '');

    // The pin's glyph, through the same registry as <ui-icon> — MapLibre owns
    // this DOM, so it is built imperatively rather than as a component.
    const icon = this.icons.createElement(
      document,
      'location.pin',
      this.iconOverrides,
    );
    if (icon) {
      icon.classList.add('ui-map__pin-icon');
      head.appendChild(icon);
    }

    const tail = document.createElement('span');
    tail.className = 'ui-map__pin-tail';

    element.append(head, tail);
    element.addEventListener('click', () => this.uiPinSelect.emit(pin.id));
    return element;
  }

  /**
   * The chosen pin, said twice from the one fact: `data-active` paints the
   * accent fill, `aria-pressed` tells a reader which place is chosen — the
   * fill alone told nobody who could not see it. Every pin is a real
   * two-state toggle, so the others say `false`. The edge chip that stands
   * in for an off-screen pin says what its pin says.
   */
  private paintSelection(selectedId: string | null): void {
    for (const [id, { element }] of this.markers) {
      const active = id === selectedId;
      element.toggleAttribute('data-active', active);
      element.setAttribute('aria-pressed', String(active));
    }
    for (const [id, { element }] of this.indicators) {
      const active = id === selectedId;
      element.toggleAttribute('data-active', active);
      element.setAttribute('aria-pressed', String(active));
    }
  }

  /**
   * Move the camera to match the selection.
   *
   * Selecting a pin flies IN to it; clearing the selection pulls back OUT to
   * frame every pin. The symmetry matters: "any of them" is a statement about
   * the whole set, so the map should show the whole set — leaving it zoomed on
   * whichever pin was last chosen contradicts what was just chosen.
   */
  private moveTo(selectedId: string | null): void {
    const map = this.map;
    if (!map) return;
    const pins = this.uiPins();

    if (selectedId === null) {
      if (pins.length === 0) return;
      this.frameAll(pins, prefersReducedMotion() ? 0 : 700);
      return;
    }

    const pin = pins.find((candidate) => candidate.id === selectedId);
    if (!pin) return;

    const center: [number, number] = [pin.lng, pin.lat];
    const zoom = this.uiSelectedZoom();
    // Lift the target by half the covered height so the pin lands in the
    // MIDDLE of the visible strip rather than the middle of the whole map,
    // which would put it behind the sheet.
    const offset: [number, number] = [
      0,
      (this.uiTopInsetPx() - this.bottomInsetPx(this.uiBottomInsetFraction())) /
        2,
    ];
    if (prefersReducedMotion()) {
      // `jumpTo` takes no offset — `easeTo` with zero duration is the same
      // instant move and does.
      map.easeTo({ center, zoom, offset, duration: 0 });
    } else {
      map.flyTo({ center, zoom, offset, duration: 700 });
    }
  }

  /**
   * Chips on the viewport edge pointing at pins that are currently off-screen.
   *
   * Each chip's position walks the ray from the pane's centre toward the true
   * point and stops at the first padded edge it crosses, so the chip sits on
   * the bearing of the thing it refers to.
   */
  private setupIndicators(map: MapLibreMap): void {
    const update = (): void => this.positionIndicators(map);
    this.indicatorUpdate = update;
    update();
    map.on('move', update);
    this.destroyRef.onDestroy(() => map.off('move', update));
  }

  /** Rebuild the edge chips for the current pin set. */
  private syncIndicators(): void {
    const container = this.hostRef.nativeElement.querySelector<HTMLElement>(
      '[data-ui-map-indicators]',
    );
    if (!container) return;

    for (const { element } of this.indicators.values()) element.remove();
    this.indicators.clear();

    for (const pin of this.uiPins()) {
      const element = document.createElement('button');
      element.type = 'button';
      element.className = 'ui-map__indicator';
      element.setAttribute('data-interactive', '');
      element.setAttribute('aria-label', pin.label);

      const arrow = this.icons.createElement(
        document,
        'location.recenter',
        this.iconOverrides,
      );
      if (arrow) {
        arrow.classList.add('ui-map__indicator-arrow');
        element.appendChild(arrow);
      }

      element.addEventListener('click', () => this.uiPinSelect.emit(pin.id));
      // Out of the way until the viewport is known to have cut its pin off.
      this.presentIndicator(pin.id, element, false);
      container.appendChild(element);
      this.indicators.set(pin.id, { element, arrow });
    }

    this.indicatorUpdate?.();
  }

  private indicatorUpdate: (() => void) | null = null;

  /**
   * An edge chip is a control only while its pin is off screen. The rest
   * of the time it is drawn clear (`opacity: 0`, map.css) but is still a
   * `button` in the document — and every pin on screen used to add one
   * silent, invisible tab stop. So what the eye is told, the keyboard and
   * a reader are told with it: out of the tab order and hidden while the
   * pin is in view, back in both the moment the viewport cuts it off.
   *
   * A chip that is pressed brings its pin back, which is exactly when it
   * goes away again — so the keyboard, left on a control that is no longer
   * there, is handed to the pin it was pointing at.
   */
  private presentIndicator(
    pinId: string,
    element: HTMLElement,
    shown: boolean,
  ): void {
    // Asked on every `move` of a pan, many times a second: nothing is
    // written unless the answer changed (a chip just made has no `tabindex`
    // yet and takes its first).
    if (
      element.hasAttribute('tabindex') &&
      element.hasAttribute('data-visible') === shown
    ) {
      return;
    }
    if (!shown && element.ownerDocument.activeElement === element) {
      // First, so focus never rests on a hidden control. `preventScroll`:
      // the pin is on screen already, and a browser scrolling the map's
      // own box to show it would shift the canvas.
      this.markers.get(pinId)?.element.focus({ preventScroll: true });
    }
    element.toggleAttribute('data-visible', shown);
    element.tabIndex = shown ? 0 : -1;
    if (shown) element.removeAttribute('aria-hidden');
    else element.setAttribute('aria-hidden', 'true');
  }

  private positionIndicators(map: MapLibreMap): void {
    const container = this.hostRef.nativeElement.querySelector<HTMLElement>(
      '[data-ui-map-indicators]',
    );
    if (!container) return;
    {
      const width = container.clientWidth;
      const height = container.clientHeight;
      if (!width || !height) return;
      const centerX = width / 2;
      const centerY = height / 2;
      const minX = EDGE_PADDING;
      const maxX = width - EDGE_PADDING;
      // Chrome floating over the top edge (`uiTopInsetPx`) pushes the
      // indicators down as it pushes the camera: an arrow under a toolbar
      // points at nothing anyone can see.
      const minY = EDGE_PADDING + this.uiTopInsetPx();
      const maxY = height - BOTTOM_EDGE_PADDING;

      for (const pin of this.uiPins()) {
        const entry = this.indicators.get(pin.id);
        if (!entry) continue;
        const point = map.project([pin.lng, pin.lat]);
        const visible =
          point.x >= 0 && point.x <= width && point.y >= 0 && point.y <= height;

        this.presentIndicator(pin.id, entry.element, !visible);
        if (visible) continue;

        const dx = point.x - centerX;
        const dy = point.y - centerY;
        let t = 1;
        if (dx < 0) t = Math.min(t, (minX - centerX) / dx);
        if (dx > 0) t = Math.min(t, (maxX - centerX) / dx);
        if (dy < 0) t = Math.min(t, (minY - centerY) / dy);
        if (dy > 0) t = Math.min(t, (maxY - centerY) / dy);
        t = Math.max(t, 0);

        entry.element.style.transform = `translate(-50%, -50%) translate(${
          centerX + dx * t
        }px, ${centerY + dy * t}px)`;
        if (!entry.arrow) continue;
        entry.arrow.style.transform = `rotate(${
          (Math.atan2(dy, dx) * 180) / Math.PI + 90
        }deg)`;
      }
    }
  }
}

function boundsOf(
  pins: readonly UiMapPin[],
): [[number, number], [number, number]] {
  const lngs = pins.map((pin) => pin.lng);
  const lats = pins.map((pin) => pin.lat);
  return [
    [Math.min(...lngs), Math.min(...lats)],
    [Math.max(...lngs), Math.max(...lats)],
  ];
}

/** The pins as the points their footprint stands on. */
function footprintOf(
  pins: readonly UiMapPin[],
): GeoJSONSourceSpecification['data'] {
  return {
    type: 'FeatureCollection',
    features: pins.map((pin) => ({
      type: 'Feature',
      properties: {},
      geometry: { type: 'Point', coordinates: [pin.lng, pin.lat] },
    })),
  };
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * MapLibre's compact attribution control mounts EXPANDED, so every map opens
 * with the full credits strip across its bottom edge. Collapsing it to the (i)
 * puck is exactly what MapLibre does on drag (`_updateCompactMinimize`).
 *
 * It cannot be done at construction: the control mounts EMPTY and only stamps
 * the expanded classes once the first `styledata` fills the credits in. So
 * this waits for the class, collapses once, and detaches — re-collapsing
 * behind a user who deliberately opened the credits would be rude, and a theme
 * swap re-runs `setStyle`. Nothing is lost: the puck still expands on tap.
 */
function collapseAttribution(map: MapLibreMap, container: HTMLElement): void {
  const collapse = (): void => {
    const attribution = container.querySelector(
      '.maplibregl-ctrl-attrib.maplibregl-compact-show',
    );
    if (!attribution) return;
    attribution.classList.remove('maplibregl-compact-show');
    map.off('styledata', collapse);
  };
  map.on('styledata', collapse);
  collapse();
}
