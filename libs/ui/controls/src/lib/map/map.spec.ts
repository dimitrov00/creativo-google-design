import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UiMap, type UiMapPin } from './map';
import {
  MAPLIBRE_SOURCES,
  type MapLibreNamespace,
  type MapLibreSources,
} from './maplibre-loader';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('UiMap', () => {
  it('fails soft when MapLibre cannot be fetched — logs, leaves the pane empty, rejects nothing', async () => {
    const logged = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    // What a stale deploy or a dropped connection gives a lazy chunk.
    const offline = new TypeError(
      'Failed to fetch dynamically imported module',
    );
    const sources: MapLibreSources = {
      library: () => Promise.reject(offline),
      stylesheet: async () => '',
    };
    TestBed.configureTestingModule({
      providers: [{ provide: MAPLIBRE_SOURCES, useValue: sources }],
    });

    const fixture = TestBed.createComponent(UiMap);
    fixture.detectChanges();
    await fixture.whenStable();

    // Before the fix the load was awaited OUTSIDE the try: the rejection
    // escaped `initialise` unhandled and nothing was logged.
    await vi.waitFor(() =>
      expect(logged).toHaveBeenCalledWith(
        '[ui-map] failed to initialise:',
        offline,
      ),
    );
    const host: HTMLElement = fixture.nativeElement;
    expect(host.querySelector('[data-ui-map-canvas]')?.childElementCount).toBe(
      0,
    );
  });
});

/*
 * ── THE PINS AND THEIR EDGE CHIPS, FOR A KEYBOARD AND A READER ───────
 * MapLibre needs WebGL, so the library is stood in for by the least it is
 * asked for: a map that hears `on`/`off` and projects a coordinate, and a
 * marker that puts its element in the map's container. A pin's longitude
 * and latitude ARE its pixels here, less however far the map was panned —
 * so a test places a pin on or off a 400 × 300 pane by its coordinates.
 */
type Listener = () => void;

class FakeMap {
  private readonly listeners = new Map<string, Set<Listener>>();
  /** How far the map was panned, in pixels. */
  panX = 0;

  constructor(readonly options: { readonly container: HTMLElement }) {
    FakeMap.made.push(this);
  }

  static made: FakeMap[] = [];

  on(type: string, listener: Listener): this {
    const heard = this.listeners.get(type) ?? new Set<Listener>();
    heard.add(listener);
    this.listeners.set(type, heard);
    return this;
  }

  off(type: string, listener: Listener): this {
    this.listeners.get(type)?.delete(listener);
    return this;
  }

  fire(type: string): void {
    for (const listener of [...(this.listeners.get(type) ?? [])]) listener();
  }

  project([lng, lat]: [number, number]): { x: number; y: number } {
    return { x: lng - this.panX, y: lat };
  }

  /** A pan: the camera moves, and MapLibre says so. */
  pan(panX: number): void {
    this.panX = panX;
    this.fire('move');
  }

  remove(): void {
    this.listeners.clear();
  }

  resize(): void {
    /* The pane's size is the test's to state. */
  }
  setStyle(): void {
    /* No basemap to swap. */
  }
  fitBounds(): void {
    /* No camera to frame. */
  }
  easeTo(): void {
    /* No camera to move. */
  }
  flyTo(): void {
    /* No camera to fly. */
  }

  /* The style's own registry: what the map adds to the style it shows. */
  readonly images = new Set<string>();
  readonly sources = new Map<string, FakeSource>();
  readonly layers: { readonly id: string; readonly layout: object }[] = [];
  hasImage(id: string): boolean {
    return this.images.has(id);
  }
  addImage(id: string): void {
    this.images.add(id);
  }
  getSource(id: string): FakeSource | undefined {
    return this.sources.get(id);
  }
  addSource(id: string, source: { readonly data: unknown }): void {
    this.sources.set(id, new FakeSource(source.data));
  }
  getLayer(id: string): object | undefined {
    return this.layers.find((layer) => layer.id === id);
  }
  addLayer(layer: { readonly id: string; readonly layout: object }): void {
    this.layers.push(layer);
  }
  /** A scheme swap: the new style drops what was added to the last. */
  swapStyle(): void {
    this.images.clear();
    this.sources.clear();
    this.layers.length = 0;
    this.fire('style.load');
  }
}

/** A GeoJSON source: the data it was last given. */
class FakeSource {
  constructor(public data: unknown) {}
  setData(data: unknown): void {
    this.data = data;
  }
}

/** The points a footprint's data stands on. */
const pointsOf = (data: unknown): number[][] =>
  (
    data as {
      readonly features: { readonly geometry: { coordinates: number[] } }[];
    }
  ).features.map((feature) => feature.geometry.coordinates);

class FakeMarker {
  private readonly element: HTMLElement;

  constructor(options: { readonly element: HTMLElement }) {
    this.element = options.element;
  }

  setLngLat(): this {
    return this;
  }

  addTo(map: FakeMap): this {
    map.options.container.appendChild(this.element);
    return this;
  }

  remove(): void {
    this.element.remove();
  }
}

describe('UiMap · pins and edge chips', () => {
  const PANE = { width: 400, height: 300 };
  const NEAR: UiMapPin = { id: 'near', lat: 150, lng: 200, label: 'Център' };
  const FAR: UiMapPin = { id: 'far', lat: 150, lng: 900, label: 'Младост' };

  let fixture: ComponentFixture<UiMap>;
  let map: FakeMap;

  const host = (): HTMLElement => fixture.nativeElement;
  const pin = (label: string): HTMLButtonElement => {
    const found = host().querySelector<HTMLButtonElement>(
      `.ui-map__pin[aria-label="${label}"]`,
    );
    if (found === null) throw new Error(`no pin «${label}»`);
    return found;
  };
  const chip = (label: string): HTMLButtonElement => {
    const found = host().querySelector<HTMLButtonElement>(
      `.ui-map__indicator[aria-label="${label}"]`,
    );
    if (found === null) throw new Error(`no edge chip «${label}»`);
    return found;
  };

  beforeEach(async () => {
    FakeMap.made = [];
    // jsdom has neither; the map asks for both.
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe(): void {
          /* Nothing resizes in jsdom. */
        }
        disconnect(): void {
          /* Nothing to stop. */
        }
      },
    );
    vi.stubGlobal('matchMedia', () => ({ matches: false }));

    const sources: MapLibreSources = {
      library: async () =>
        ({ Map: FakeMap, Marker: FakeMarker }) as unknown as MapLibreNamespace,
      stylesheet: async () => '',
    };
    TestBed.configureTestingModule({
      providers: [{ provide: MAPLIBRE_SOURCES, useValue: sources }],
    });
    fixture = TestBed.createComponent(UiMap);
    fixture.componentRef.setInput('uiPins', [NEAR, FAR]);
    fixture.detectChanges();
    await vi.waitFor(() => expect(FakeMap.made).toHaveLength(1));
    map = FakeMap.made[0] as FakeMap;

    // jsdom lays nothing out: the pane's size is stated, then the style
    // «loads», which is when the map places its pins and chips.
    const layer = host().querySelector<HTMLElement>('[data-ui-map-indicators]');
    Object.defineProperty(layer, 'clientWidth', { value: PANE.width });
    Object.defineProperty(layer, 'clientHeight', { value: PANE.height });
    map.fire('load');
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('stands an unseen footprint at every pin in the style’s labels, so a city label steps aside', () => {
    map.fire('style.load');
    const footprint = map.getLayer('ui-map-pin-footprint') as {
      readonly type: string;
      readonly layout: Record<string, unknown>;
    };
    // On top of the style (added last), placed whatever overlaps it, and
    // the labels beneath that collide with it are not.
    expect(map.layers.at(-1)).toBe(footprint);
    expect(footprint.type).toBe('symbol');
    expect(footprint.layout['icon-allow-overlap']).toBe(true);
    expect(footprint.layout['icon-ignore-placement']).toBe(false);
    expect(footprint.layout['icon-anchor']).toBe('bottom');
    expect(map.hasImage('ui-map-pin-footprint')).toBe(true);
    expect(pointsOf(map.getSource('ui-map-pins')?.data)).toEqual([
      [200, 150],
      [900, 150],
    ]);

    // It follows the pin set…
    fixture.componentRef.setInput('uiPins', [NEAR]);
    fixture.detectChanges();
    expect(pointsOf(map.getSource('ui-map-pins')?.data)).toEqual([[200, 150]]);

    // …and comes back on the next style.
    map.swapStyle();
    expect(map.getLayer('ui-map-pin-footprint')).toBeDefined();
    expect(pointsOf(map.getSource('ui-map-pins')?.data)).toEqual([[200, 150]]);
  });

  it('keeps the chip of a pin on screen out of the tab order and out of a reader’s way', () => {
    const near = chip('Център');
    expect(near.hasAttribute('data-visible')).toBe(false);
    expect(near.tabIndex).toBe(-1);
    expect(near.getAttribute('aria-hidden')).toBe('true');
    // The pin itself is the control for a place on screen.
    expect(pin('Център').tabIndex).toBe(0);
  });

  it('offers the chip of a pin the viewport cut off: shown, tabbable and named', () => {
    const far = chip('Младост');
    expect(far.hasAttribute('data-visible')).toBe(true);
    expect(far.tabIndex).toBe(0);
    expect(far.hasAttribute('aria-hidden')).toBe(false);
    expect(far.getAttribute('aria-label')).toBe('Младост');
  });

  it('does not hide the layer that holds the chips: a hidden box round a focusable button says nothing', () => {
    const layer = host().querySelector('[data-ui-map-indicators]');
    expect(layer?.hasAttribute('aria-hidden')).toBe(false);
    // Exactly one of the two chips can take the keyboard.
    expect(
      [...host().querySelectorAll<HTMLElement>('.ui-map__indicator')].filter(
        (el) => el.tabIndex === 0,
      ),
    ).toHaveLength(1);
  });

  it('swaps them as the map pans', () => {
    // 600 px along: the far pin is in view, the near one is cut off.
    map.pan(600);

    expect(chip('Младост').hasAttribute('data-visible')).toBe(false);
    expect(chip('Младост').tabIndex).toBe(-1);
    expect(chip('Младост').getAttribute('aria-hidden')).toBe('true');
    expect(chip('Център').hasAttribute('data-visible')).toBe(true);
    expect(chip('Център').tabIndex).toBe(0);
    expect(chip('Център').hasAttribute('aria-hidden')).toBe(false);
  });

  it('hands the keyboard to the pin when the chip it was on goes away', () => {
    chip('Младост').focus();
    expect(document.activeElement).toBe(chip('Младост'));

    // Pressing a chip brings its pin back — which is when the chip leaves.
    map.pan(600);

    expect(document.activeElement).toBe(pin('Младост'));
  });

  it('says which pin is chosen with aria-pressed, on the pin and on its chip', async () => {
    for (const label of ['Център', 'Младост']) {
      expect(pin(label).getAttribute('aria-pressed')).toBe('false');
      expect(chip(label).getAttribute('aria-pressed')).toBe('false');
    }

    fixture.componentRef.setInput('uiSelectedPinId', 'far');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(pin('Младост').getAttribute('aria-pressed')).toBe('true');
    expect(pin('Младост').hasAttribute('data-active')).toBe(true);
    expect(chip('Младост').getAttribute('aria-pressed')).toBe('true');
    expect(pin('Център').getAttribute('aria-pressed')).toBe('false');
    expect(pin('Център').hasAttribute('data-active')).toBe(false);

    fixture.componentRef.setInput('uiSelectedPinId', null);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(pin('Младост').getAttribute('aria-pressed')).toBe('false');
  });

  it('asks the owner for a pin on a press of the pin or of its chip', () => {
    const asked: string[] = [];
    fixture.componentInstance.uiPinSelect.subscribe((id) => asked.push(id));
    pin('Център').click();
    chip('Младост').click();
    expect(asked).toEqual(['near', 'far']);
  });
});

/*
 * ── THE LICENCE TERMS STAY IN SIGHT ──────────────────────────────────
 * MapLibre mounts its attribution in the canvas's bottom corner; under a
 * sheet nobody could ever see it. The owner already says how much of the
 * map the sheet covers (`uiBottomInsetFraction`), so the map stands its
 * bottom corners on that line — the camera's half-height cap included.
 */
describe('UiMap · the bottom corners stand above what covers the map', () => {
  beforeEach(() => {
    const sources: MapLibreSources = {
      // Never settles: the corners are the map's own, MapLibre or not.
      library: () => new Promise<never>(() => undefined),
      stylesheet: async () => '',
    };
    TestBed.configureTestingModule({
      providers: [{ provide: MAPLIBRE_SOURCES, useValue: sources }],
    });
  });

  function render(fraction?: number): HTMLElement {
    const fixture = TestBed.createComponent(UiMap);
    if (fraction !== undefined) {
      fixture.componentRef.setInput('uiBottomInsetFraction', fraction);
    }
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }
  const inset = (host: HTMLElement) =>
    host.style.getPropertyValue('--ui-map-bottom-inset');

  it('publishes the covered share of its height, nothing when nothing covers it', () => {
    expect(inset(render())).toBe('0%');
    expect(inset(render(0.48))).toBe('48%');
  });

  it('never lifts them past half the map, as the camera never frames past it', () => {
    expect(inset(render(0.92))).toBe('50%');
    expect(inset(render(-1))).toBe('0%');
  });

  it('stands both of MapLibre’s bottom corners on that line', () => {
    const css = readFileSync(resolve(__dirname, 'map.css'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\s+/g, ' ');
    expect(css).toContain(
      '.ui-map .maplibregl-ctrl-bottom-left, .ui-map .maplibregl-ctrl-bottom-right { bottom: var(--ui-map-bottom-inset, 0%); }',
    );
  });
});

/*
 * ── THE ATTRIBUTION WEARS THE HOUSE'S INK ────────────────────────────
 * MapLibre's sheet is unlayered and paints the compact attribution a white
 * pill with a black (i) on a half-white puck. A layered rule never beats
 * it, so the theming lives unlayered and out-specifies the vendor's
 * compact rules; the (i) is a mask over the strip's ink, so it follows
 * the theme. jsdom cascades nothing, so the sheet itself is the guard.
 */
describe('UiMap · the attribution wears the house’s ink', () => {
  const sheet = readFileSync(resolve(__dirname, 'map.css'), 'utf8').replace(
    /\/\*[\s\S]*?\*\//g,
    '',
  );
  const layer = sheet.slice(
    sheet.indexOf('@layer sys-components {'),
    sheet.indexOf('\n}\n') + 2,
  );
  const unlayered = sheet.replace(layer, '').replace(/\s+/g, ' ');

  it('themes the strip outside every layer, where it can beat MapLibre’s own', () => {
    expect(layer).not.toContain('maplibregl-ctrl-attrib');
    expect(unlayered).toContain(
      '.maplibregl-map .maplibregl-ctrl.maplibregl-ctrl-attrib { background-color: color-mix( in srgb, var(--sys-color-background) 70%, transparent ); color: var(--sys-color-secondary-label); }',
    );
  });

  it('draws the (i) in the strip’s ink, never MapLibre’s black image on a white puck', () => {
    expect(unlayered).toContain(
      '.maplibregl-map .maplibregl-ctrl.maplibregl-ctrl-attrib .maplibregl-ctrl-attrib-button { background-image: none; background-color: transparent; }',
    );
    const glyph = unlayered.slice(
      unlayered.indexOf(
        '.maplibregl-map .maplibregl-ctrl-attrib .maplibregl-ctrl-attrib-button::before {',
      ),
    );
    expect(glyph).toMatch(/^[^}]*background-color: currentColor;/);
    expect(glyph).toMatch(/^[^}]*mask: url\("data:image\/svg\+xml/);
  });

  it('themes every MapLibre map the house draws, not only a ui-map', () => {
    // The landing's locations map is a MapLibre instance of its own: keyed
    // on `.ui-map`, its strip stayed MapLibre's white puck beside a themed
    // booking map.
    expect(unlayered).not.toMatch(/\.ui-map [^{]*maplibregl-ctrl-attrib/);
  });

  it('rings the (i) with the house focus ring, never MapLibre’s blue glow', () => {
    const BUTTON =
      '.maplibregl-map .maplibregl-ctrl.maplibregl-ctrl-attrib .maplibregl-ctrl-attrib-button';
    expect(unlayered).toContain(`${BUTTON}:focus { box-shadow: none; }`);
    expect(unlayered).toContain(
      `${BUTTON}:focus-visible { outline: var(--sys-focus-ring-width) solid var(--sys-color-ring); outline-offset: var(--sys-focus-ring-offset); }`,
    );
  });
});
