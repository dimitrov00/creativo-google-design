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
}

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
