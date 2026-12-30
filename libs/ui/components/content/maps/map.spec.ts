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
    expect(fixture.componentInstance.uiLoadFailed()).toBe(false);
    expect(fixture.componentInstance.uiReady()).toBe(false);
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
    expect(fixture.componentInstance.uiLoadFailed()).toBe(true);
    expect(fixture.componentInstance.uiReady()).toBe(false);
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
 * The camera moves nothing; each move is written down (`moves`), so a test
 * reads where the camera was sent and how.
 */
type Listener = () => void;

/** What the map is built with: where its camera opens. */
interface FakeMapOptions {
  readonly container: HTMLElement;
  readonly center?: readonly [number, number];
  readonly zoom?: number;
  readonly bounds?: unknown;
  readonly fitBoundsOptions?: { readonly maxZoom?: number };
}

/** A camera move, as the map was asked for it. */
interface CameraMove {
  readonly how: 'fitBounds' | 'easeTo' | 'flyTo';
  readonly center?: readonly [number, number];
  readonly zoom?: number;
  readonly maxZoom?: number;
  readonly duration?: number;
}

class FakeMap {
  private readonly listeners = new Map<string, Set<Listener>>();
  /** How far the map was panned, in pixels. */
  panX = 0;
  /** Every camera move asked of the map, in order. */
  readonly moves: CameraMove[] = [];
  readonly stop = vi.fn();
  readonly isMoving = vi.fn(() => false);
  /** MapLibre's canvas: focusable, as an interactive map's is. */
  private readonly canvas = document.createElement('canvas');

  constructor(readonly options: FakeMapOptions) {
    this.canvas.tabIndex = 0;
    options.container.appendChild(this.canvas);
    FakeMap.made.push(this);
  }

  getCanvas(): HTMLCanvasElement {
    return this.canvas;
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
  fitBounds(
    _bounds: unknown,
    options: { readonly maxZoom?: number; readonly duration?: number },
  ): void {
    this.moves.push({
      how: 'fitBounds',
      maxZoom: options.maxZoom,
      duration: options.duration,
    });
  }
  easeTo(options: Omit<CameraMove, 'how'>): void {
    this.moves.push({ how: 'easeTo', ...pick(options) });
  }
  flyTo(options: Omit<CameraMove, 'how'>): void {
    this.moves.push({ how: 'flyTo', ...pick(options) });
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

/** The parts of a camera move a test reads. */
const pick = ({
  center,
  zoom,
  duration,
}: Omit<CameraMove, 'how'>): Omit<CameraMove, 'how'> => ({
  center,
  zoom,
  duration,
});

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

const PANE = { width: 400, height: 300 };
const NEAR: UiMapPin = { id: 'near', lat: 150, lng: 200, label: 'Център' };
const FAR: UiMapPin = { id: 'far', lat: 150, lng: 900, label: 'Младост' };

/** A `ui-map` on the stand-in MapLibre: built with `inputs`, its style loaded. */
async function build(
  inputs: Readonly<Record<string, unknown>> = {},
  reducedMotion = false,
): Promise<{ fixture: ComponentFixture<UiMap>; map: FakeMap }> {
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
  vi.stubGlobal('matchMedia', () => ({ matches: reducedMotion }));

  const sources: MapLibreSources = {
    library: async () =>
      ({ Map: FakeMap, Marker: FakeMarker }) as unknown as MapLibreNamespace,
    stylesheet: async () => '',
  };
  TestBed.configureTestingModule({
    providers: [{ provide: MAPLIBRE_SOURCES, useValue: sources }],
  });
  const fixture = TestBed.createComponent(UiMap);
  fixture.componentRef.setInput('uiPins', [NEAR, FAR]);
  for (const [name, value] of Object.entries(inputs)) {
    fixture.componentRef.setInput(name, value);
  }
  fixture.detectChanges();
  await vi.waitFor(() => expect(FakeMap.made).toHaveLength(1));
  const map = FakeMap.made[0] as FakeMap;

  // jsdom lays nothing out: the pane's size is stated, then the style
  // «loads», which is when the map places its pins and chips.
  const host: HTMLElement = fixture.nativeElement;
  const layer = host.querySelector<HTMLElement>('[data-ui-map-indicators]');
  Object.defineProperty(layer, 'clientWidth', { value: PANE.width });
  Object.defineProperty(layer, 'clientHeight', { value: PANE.height });
  map.fire('load');
  fixture.detectChanges();
  await fixture.whenStable();
  return { fixture, map };
}

/** A pin of `host`'s map by its place's name. */
function pinOf(host: HTMLElement, label: string): HTMLElement {
  const found = host.querySelector<HTMLElement>(
    `.ui-map__pin[aria-label="${label}"]`,
  );
  if (found === null) throw new Error(`no pin «${label}»`);
  return found;
}

/** An edge chip of `host`'s map by its place's name. */
function chipOf(host: HTMLElement, label: string): HTMLButtonElement {
  const found = host.querySelector<HTMLButtonElement>(
    `.ui-map__indicator[aria-label="${label}"]`,
  );
  if (found === null) throw new Error(`no edge chip «${label}»`);
  return found;
}

describe('UiMap · pins and edge chips', () => {
  let fixture: ComponentFixture<UiMap>;
  let map: FakeMap;

  const host = (): HTMLElement => fixture.nativeElement;
  const pin = (label: string): HTMLElement => pinOf(host(), label);
  const chip = (label: string): HTMLButtonElement => chipOf(host(), label);

  beforeEach(async () => {
    ({ fixture, map } = await build());
  });

  it('lets the host replace the loading message with a usable map', () => {
    expect(fixture.componentInstance.uiReady()).toBe(true);
    expect(fixture.componentInstance.uiLoadFailed()).toBe(false);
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

  it('measures the chips from the map one can see: a pin under the sheet is cut off, and its chip stands above the sheet', async () => {
    const under: UiMapPin = {
      id: 'under',
      lat: 250,
      lng: 200,
      label: 'Под листа',
    };
    TestBed.resetTestingModule();
    ({ fixture, map } = await build({
      uiPins: [NEAR, under],
      uiBottomInsetFraction: 0.5,
    }));
    // 300 px tall, the lower half under a sheet: the seen map is 0–150.
    const chipped = chip('Под листа');
    expect(chipped.hasAttribute('data-visible')).toBe(true);
    // Straight down from the seen middle (200, 75), stopped short of the
    // sheet's edge by the bottom padding: 150 − 56 = 94.
    expect(chipped.style.transform).toBe(
      'translate(-50%, -50%) translate(200px, 94px)',
    );
    expect(chip('Център').hasAttribute('data-visible')).toBe(false);

    // The sheet lowered: the pin is in sight, and its chip leaves.
    fixture.componentRef.setInput('uiBottomInsetFraction', 0);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(chip('Под листа').hasAttribute('data-visible')).toBe(false);
  });

  it('hands the keyboard to the pin when the chip it was on goes away', () => {
    chip('Младост').focus();
    expect(document.activeElement).toBe(chip('Младост'));

    // Pressing a chip brings its pin back — which is when the chip leaves.
    map.pan(600);

    expect(document.activeElement).toBe(pin('Младост'));
  });

  it('says which pin is chosen with aria-pressed on the pin; its chip wears the fill, is no toggle, and says aria-current', async () => {
    for (const label of ['Център', 'Младост']) {
      expect(pin(label).getAttribute('aria-pressed')).toBe('false');
      expect(chip(label).hasAttribute('aria-pressed')).toBe(false);
      expect(chip(label).hasAttribute('aria-current')).toBe(false);
    }

    fixture.componentRef.setInput('uiSelectedPinId', 'far');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(pin('Младост').getAttribute('aria-pressed')).toBe('true');
    expect(pin('Младост').hasAttribute('data-active')).toBe(true);
    expect(chip('Младост').hasAttribute('data-active')).toBe(true);
    expect(chip('Младост').hasAttribute('aria-pressed')).toBe(false);
    // The fill is for the eye; a reader hears the chip shows the choice.
    expect(chip('Младост').getAttribute('aria-current')).toBe('true');
    expect(pin('Център').getAttribute('aria-pressed')).toBe('false');
    expect(pin('Център').hasAttribute('data-active')).toBe(false);
    expect(chip('Център').hasAttribute('aria-current')).toBe(false);

    fixture.componentRef.setInput('uiSelectedPinId', null);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(pin('Младост').getAttribute('aria-pressed')).toBe('false');
    expect(chip('Младост').hasAttribute('aria-current')).toBe(false);
  });

  it('names an edge chip for what it does when the owner words it, and the pin by its place', async () => {
    fixture.componentRef.setInput('uiPins', [
      { ...NEAR, indicatorLabel: 'Покажи Център на картата' },
      { ...FAR, indicatorLabel: 'Покажи Младост на картата' },
    ]);
    fixture.componentRef.setInput('uiSelectedPinId', 'far');
    fixture.detectChanges();
    await fixture.whenStable();

    const far = chip('Покажи Младост на картата');
    expect(far.tabIndex).toBe(0);
    expect(far.getAttribute('aria-current')).toBe('true');
    // The pin is still the place: it chooses it.
    expect(pin('Младост').getAttribute('aria-pressed')).toBe('true');
    expect(
      host().querySelector('.ui-map__indicator[aria-label="Младост"]'),
    ).toBeNull();
  });

  it('says a kept pin as the new set names it (a language switch renames every place)', async () => {
    const kept = pin('Център');
    fixture.componentRef.setInput('uiPins', [
      { ...NEAR, label: 'Center' },
      { ...FAR, label: 'Mladost' },
    ]);
    fixture.detectChanges();
    await fixture.whenStable();

    // The same button, not a new one (a pin does not blink), renamed.
    expect(pin('Center')).toBe(kept);
    expect(chip('Mladost').tabIndex).toBe(0);
    expect(host().querySelector('[aria-label="Център"]')).toBeNull();
    expect(host().querySelectorAll('.ui-map__pin')).toHaveLength(2);
  });

  it('asks the owner for a pin on a press of the pin, and moves no camera of its own for one not chosen', () => {
    const asked: string[] = [];
    fixture.componentInstance.uiPinSelect.subscribe((id) => asked.push(id));
    map.moves.length = 0;
    pin('Център').click();
    expect(asked).toEqual(['near']);
    // The owner decides; choosing is what moves the camera.
    expect(map.moves).toEqual([]);
  });

  it('brings the chosen pin back when it is pressed again, after a pan (≙ position set to .item again)', async () => {
    const asked: string[] = [];
    fixture.componentInstance.uiPinSelect.subscribe((id) => asked.push(id));
    fixture.componentRef.setInput('uiSelectedPinId', 'near');
    fixture.detectChanges();
    await fixture.whenStable();

    // The person pans away; the choice is unchanged, so nothing re-runs.
    map.pan(600);
    map.moves.length = 0;
    pin('Център').click();

    expect(map.moves).toEqual([
      { how: 'flyTo', center: [200, 150], zoom: 14, duration: 700 },
    ]);
    // …and the owner still hears the press.
    expect(asked).toEqual(['near']);
  });

  it('brings its pin into view on a press of an edge chip, and chooses nothing', () => {
    const asked: string[] = [];
    fixture.componentInstance.uiPinSelect.subscribe((id) => asked.push(id));
    map.moves.length = 0;

    chip('Младост').click();

    // ≙ MapUserLocationButton: the camera moves, the selection stays.
    expect(map.moves).toEqual([
      { how: 'flyTo', center: [900, 150], zoom: 14, duration: 700 },
    ]);
    expect(asked).toEqual([]);
    expect(pin('Младост').getAttribute('aria-pressed')).toBe('false');
  });
});

describe('UiMap · the camera', () => {
  it('cancels the queued camera tick before navigation hides the map', async () => {
    const { fixture, map } = await build();
    fixture.componentRef.setInput('uiSelectedPinId', 'far');
    fixture.detectChanges();
    map.isMoving.mockReturnValueOnce(true);
    fixture.componentInstance.interruptFlight();
    expect(map.stop).toHaveBeenCalledOnce();
    fixture.componentRef.setInput('uiActive', false);
    fixture.detectChanges();
    fixture.componentRef.setInput('uiActive', true);
    fixture.detectChanges();
    expect(map.stop).toHaveBeenCalledOnce();
    expect(map.moves.at(-1)).toMatchObject({
      center: [900, 150],
      duration: 0,
    });
  });

  it('stops a hidden flight and frames its destination once without animating on return', async () => {
    const { fixture, map } = await build();
    fixture.componentRef.setInput('uiSelectedPinId', 'far');
    fixture.detectChanges();
    expect(map.moves.at(-1)?.how).toBe('flyTo');
    map.isMoving.mockReturnValueOnce(true);
    fixture.componentRef.setInput('uiActive', false);
    fixture.detectChanges();
    expect(map.stop).toHaveBeenCalledOnce();
    map.moves.length = 0;
    fixture.componentInstance.reveal('near');
    expect(map.moves).toHaveLength(0);
    fixture.componentRef.setInput('uiActive', true);
    fixture.detectChanges();
    expect(map.moves).toEqual([
      { how: 'easeTo', center: [900, 150], zoom: 14, duration: 0 },
    ]);
    expect(FakeMap.made).toHaveLength(1);
    expect(
      pinOf(fixture.nativeElement, 'Младост').getAttribute('aria-pressed'),
    ).toBe('true');

    // A settled camera can have been panned intentionally.
    map.pan(600);
    fixture.componentRef.setInput('uiActive', false);
    fixture.detectChanges();
    fixture.componentRef.setInput('uiActive', true);
    fixture.detectChanges();
    expect(map.moves).toHaveLength(1);
    expect(map.stop).toHaveBeenCalledOnce();
  });

  it('frames every pin no closer than uiFitMaxZoom, when it is built and when the choice is cleared', async () => {
    const { fixture, map } = await build({ uiFitMaxZoom: 19 });
    expect(map.options.fitBoundsOptions?.maxZoom).toBe(19);
    // Framed at once on load (the coverage's effect frames the same view
    // again on its first run).
    expect(map.moves.length).toBeGreaterThan(0);
    for (const move of map.moves) {
      expect(move).toEqual({ how: 'fitBounds', maxZoom: 19, duration: 0 });
    }

    fixture.componentRef.setInput('uiSelectedPinId', 'near');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.componentRef.setInput('uiSelectedPinId', null);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(map.moves.at(-1)).toEqual({
      how: 'fitBounds',
      maxZoom: 19,
      duration: 700,
    });
  });

  it('brings a pin into view when the owner asks (reveal), and chooses nothing (≙ position set to .item again)', async () => {
    const { fixture, map } = await build({ uiSelectedPinId: 'near' });
    const asked: string[] = [];
    fixture.componentInstance.uiPinSelect.subscribe((id) => asked.push(id));
    // The person pans away; re-opening the chosen place from the owner's
    // own list changes no input, so the owner asks for the move.
    map.pan(600);
    map.moves.length = 0;

    fixture.componentInstance.reveal('near');

    expect(map.moves).toEqual([
      { how: 'flyTo', center: [200, 150], zoom: 14, duration: 700 },
    ]);
    expect(asked).toEqual([]);
    expect(
      pinOf(fixture.nativeElement, 'Център').getAttribute('aria-pressed'),
    ).toBe('true');

    // A place the map does not have moves nothing.
    map.moves.length = 0;
    fixture.componentInstance.reveal('elsewhere');
    expect(map.moves).toEqual([]);
  });

  it('reveals at once when motion is reduced', async () => {
    const { fixture, map } = await build({ uiSelectedPinId: 'near' }, true);
    map.moves.length = 0;

    fixture.componentInstance.reveal('near');

    expect(map.moves).toEqual([
      { how: 'easeTo', center: [200, 150], zoom: 14, duration: 0 },
    ]);
  });

  it('frames at 15 when the owner says nothing', async () => {
    const { map } = await build();
    expect(map.options.fitBoundsOptions?.maxZoom).toBe(15);
  });

  it('opens on a choice made before it is built: straight there, no frame of every pin and no flight', async () => {
    const { map } = await build({ uiSelectedPinId: 'far', uiSelectedZoom: 13 });

    expect(map.options.center).toEqual([900, 150]);
    expect(map.options.zoom).toBe(13);
    expect(map.options.bounds).toBeUndefined();
    // One instant placement (it lifts the pin clear of what covers the
    // map), and nothing after it — the choice's effect, which runs again
    // once the map is ready, does not fly to where the camera already is.
    expect(map.moves).toEqual([
      { how: 'easeTo', center: [900, 150], zoom: 13, duration: 0 },
    ]);
  });

  it('moves at once when motion is reduced', async () => {
    const { fixture, map } = await build({ uiSelectedPinId: 'near' }, true);
    map.moves.length = 0;

    fixture.componentRef.setInput('uiSelectedPinId', 'far');
    fixture.detectChanges();
    await fixture.whenStable();
    pinOf(fixture.nativeElement, 'Младост').click();
    chipOf(fixture.nativeElement, 'Център').click();

    expect(map.moves.map(({ how, duration }) => ({ how, duration }))).toEqual([
      { how: 'easeTo', duration: 0 },
      { how: 'easeTo', duration: 0 },
      { how: 'easeTo', duration: 0 },
    ]);
  });
});

describe('UiMap · pins that are pictures (uiSelectable false)', () => {
  it('draws each pin as an image named by its place: no button, no tab stop, no toggle, no hover', async () => {
    const { fixture } = await build({
      uiSelectable: false,
      uiSelectedPinId: 'near',
    });
    const host: HTMLElement = fixture.nativeElement;
    const near = pinOf(host, 'Център');

    expect(host.querySelector('button.ui-map__pin')).toBeNull();
    expect(near.tagName).toBe('SPAN');
    expect(near.getAttribute('role')).toBe('img');
    expect(near.hasAttribute('tabindex')).toBe(false);
    expect(near.hasAttribute('aria-pressed')).toBe(false);
    expect(
      near.querySelector('.ui-map__pin-head')?.hasAttribute('data-interactive'),
    ).toBe(false);
    // The place the map is of is still drawn filled.
    expect(near.hasAttribute('data-active')).toBe(true);
    expect(pinOf(host, 'Младост').hasAttribute('data-active')).toBe(false);
  });

  it('asks the owner nothing when a picture is pressed', async () => {
    const { fixture, map } = await build({
      uiSelectable: false,
      uiSelectedPinId: 'near',
    });
    const asked: string[] = [];
    fixture.componentInstance.uiPinSelect.subscribe((id) => asked.push(id));
    map.moves.length = 0;

    pinOf(fixture.nativeElement, 'Център').click();

    expect(asked).toEqual([]);
    expect(map.moves).toEqual([]);
  });

  it('builds its pins again when what they are changes', async () => {
    const { fixture } = await build({ uiSelectable: false });
    const host: HTMLElement = fixture.nativeElement;
    expect(pinOf(host, 'Център').tagName).toBe('SPAN');

    fixture.componentRef.setInput('uiSelectable', true);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(pinOf(host, 'Център').tagName).toBe('BUTTON');
    expect(host.querySelectorAll('.ui-map__pin')).toHaveLength(2);
  });

  it('hands the keyboard to the map when the chip it was on goes away, as a picture takes none', async () => {
    const { fixture, map } = await build({ uiSelectable: false });
    const far = chipOf(fixture.nativeElement, 'Младост');
    far.focus();

    map.pan(600);

    expect(document.activeElement).toBe(map.getCanvas());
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
    // Keyed on `.ui-map`, the landing's map — a MapLibre instance of its own
    // until it moved onto `ui-map` — kept MapLibre's white puck beside a
    // themed booking map. Keyed on MapLibre's container, no map can.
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
