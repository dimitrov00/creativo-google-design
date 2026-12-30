import { Component, input, output, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import type { Translation } from '@jsverse/transloco';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ShopLocation } from '@creativo/domains/scheduling/entities';
import { LocationId } from '@creativo/domains/foundation/primitives';
import { locationFixture } from '@creativo/domains/booking/testing';
import { memoryCatalogReadPorts } from '@creativo/domains/catalog/testing';
import { CATALOG_PORTS } from '@creativo/infrastructure/ports';
import { UI_DETENT_FRACTION } from '@creativo/ui/presentation';
import { UiMap, type UiMapPin } from '@creativo/ui/content';
import {
  bookingPortProviders,
  provideBookingTestI18n,
} from '../../testing/booking-shell.rig';
import { BookingFlowStore } from '../booking-flow.store';
import { BookingLocationStep } from './booking-location-step';

/** The chip's sentence; every other key answers as itself. */
const COPY: Translation = {
  booking: { location: { showOnMap: 'Покажи {{location}} на картата' } },
};

/**
 * The step's map, inert, keeping what the step asked of it. jsdom has no
 * WebGL, so the real one only logs its failure to start; what this spec
 * asks is what the step hands it and when it asks it to show a shop.
 */
// eslint-disable-next-line @angular-eslint/component-selector -- a test double answers to the DS selector it stands in for.
@Component({ selector: 'ui-map', template: '' })
class InertMap {
  readonly uiActive = input(true);
  readonly uiReady = signal(false);
  readonly uiLoadFailed = signal(false);
  readonly uiPins = input<readonly UiMapPin[]>([]);
  readonly uiSelectedPinId = input<string | null>(null);
  readonly uiColorScheme = input<string>('light');
  readonly uiBottomInsetFraction = input(0);
  readonly uiTopInsetPx = input(0);
  readonly uiSelectedZoom = input(14);
  readonly uiCooperativeGestures = input(true);
  readonly uiPinSelect = output<string>();
  readonly interruptFlight = vi.fn();
  readonly revealed: string[] = [];
  reveal(pinId: string): void {
    this.revealed.push(pinId);
  }
}

function shops(): readonly ShopLocation[] {
  return [
    locationFixture({
      id: LocationId.of('loc-center'),
      name: { en: 'Creativo · Center', bg: 'Креативо · Център' },
    }),
    locationFixture({
      id: LocationId.of('loc-mladost'),
      name: { en: 'Creativo · Mladost', bg: 'Креативо · Младост' },
    }),
  ];
}

async function render(): Promise<{
  fixture: ComponentFixture<BookingLocationStep>;
  map: InertMap;
  store: BookingFlowStore;
}> {
  TestBed.overrideComponent(BookingLocationStep, {
    remove: { imports: [UiMap] },
    add: { imports: [InertMap] },
  });
  await TestBed.configureTestingModule({
    imports: [BookingLocationStep],
    providers: [
      provideRouter([]),
      ...provideBookingTestI18n(COPY),
      ...bookingPortProviders(),
      // The shell's, component-scoped there; the step alone needs it.
      BookingFlowStore,
      {
        provide: CATALOG_PORTS,
        useValue: memoryCatalogReadPorts({ locations: shops() }),
      },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(BookingLocationStep);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  const map = fixture.debugElement.query(By.directive(InertMap))
    .componentInstance as InertMap;
  return { fixture, map, store: TestBed.inject(BookingFlowStore) };
}

function row(
  fixture: ComponentFixture<BookingLocationStep>,
  key: string,
): HTMLButtonElement {
  const found = (
    fixture.nativeElement as HTMLElement
  ).querySelector<HTMLButtonElement>(
    `[data-testid="booking-location-row"][data-location="${key}"]`,
  );
  if (found === null) throw new Error(`no row for ${key}`);
  return found;
}

/*
 * The map and the list are one selection (≙ `Map(selection:)` beside a
 * List): a pin chooses its shop; the edge chip that stands in for a pin the
 * view has cut off only shows it, and is named for that; and the list
 * re-opening the shop already chosen brings it back into view.
 */
describe('BookingLocationStep — the map', () => {
  beforeEach(() => TestBed.resetTestingModule());

  it('pauses the retained camera while shopping and restores the same choice on Back', async () => {
    const { fixture, map } = await render();
    row(fixture, 'loc-center').click();
    fixture.detectChanges();
    expect(map.uiActive()).toBe(true);
    const forward = (fixture.nativeElement as HTMLElement).querySelector(
      '[data-testid="booking-location-continue"]',
    );
    if (!(forward instanceof HTMLButtonElement)) throw new Error('No Continue');
    forward.click();
    // Cancel the camera tick in the click, before the next change detection.
    expect(map.interruptFlight).toHaveBeenCalledOnce();
    fixture.componentRef.setInput('active', false);
    fixture.detectChanges();
    expect(map.uiActive()).toBe(false);
    fixture.componentRef.setInput('active', true);
    fixture.detectChanges();
    expect(map.uiActive()).toBe(true);
    expect(map.uiSelectedPinId()).toBe('loc-center');
    expect(row(fixture, 'loc-center').getAttribute('aria-pressed')).toBe(
      'true',
    );
  });

  it('keeps the list usable while tiles load and if the map fails', async () => {
    const { fixture, map } = await render();
    const canvas = (fixture.nativeElement as HTMLElement).querySelector(
      '[data-testid="booking-location-map"]',
    );
    const status = () =>
      (fixture.nativeElement as HTMLElement).querySelector(
        '[data-testid="booking-map-status"]',
      );
    expect(status()?.textContent).toContain('booking.location.mapLoading');
    expect(canvas?.hasAttribute('inert')).toBe(true);
    expect(status()?.closest('[inert]')).toBeNull();
    map.uiLoadFailed.set(true);
    fixture.detectChanges();
    expect(status()?.textContent).toContain('booking.location.mapError');
    expect(canvas?.hasAttribute('inert')).toBe(true);
    expect(row(fixture, 'any').disabled).toBe(false);
    expect(row(fixture, 'any').closest('[inert]')).toBeNull();
    map.uiReady.set(true);
    fixture.detectChanges();
    expect(status()).toBeNull();
    expect(canvas?.hasAttribute('inert')).toBe(false);
  });

  it('only exposes map controls when the sheet leaves room for them', async () => {
    const { fixture, map } = await render();
    const host = fixture.nativeElement as HTMLElement;
    const canvas = host.querySelector('[data-testid="booking-location-map"]');
    const handle = host.querySelector<HTMLButtonElement>(
      '[data-testid="booking-location-sheet"] button[aria-expanded]',
    );
    handle?.focus();
    handle?.click();
    fixture.detectChanges();
    expect(handle?.getAttribute('aria-expanded')).toBe('true');
    // Style loading may complete after the user has expanded the list.
    map.uiReady.set(true);
    fixture.detectChanges();
    expect(canvas?.hasAttribute('inert')).toBe(true);
    expect(handle?.closest('[inert]')).toBeNull();
    expect(row(fixture, 'loc-center').closest('[inert]')).toBeNull();
    expect(document.activeElement).toBe(handle);
    handle?.click();
    fixture.detectChanges();
    expect(handle?.getAttribute('aria-expanded')).toBe('false');
    expect(canvas?.hasAttribute('inert')).toBe(false);
    expect(document.activeElement).toBe(handle);
  });

  it('draws a smaller canvas while keeping the camera bounds at both sheet heights', async () => {
    const { fixture, map } = await render();
    const host = fixture.nativeElement as HTMLElement;
    const canvas = host.querySelector<HTMLElement>(
      '[data-testid="booking-location-map"]',
    );
    const cropped = Number.parseFloat(canvas?.style.insetBlockEnd ?? '') / 100;
    expect(cropped).toBeGreaterThan(0);
    expect(cropped).toBeLessThan(UI_DETENT_FRACTION.medium);
    const visible = () => (1 - cropped) * (1 - map.uiBottomInsetFraction());
    expect(visible()).toBeCloseTo(1 - UI_DETENT_FRACTION.medium);
    const handle = host.querySelector<HTMLButtonElement>(
      '[data-testid="booking-location-sheet"] button[aria-expanded]',
    );
    handle?.click();
    fixture.detectChanges();
    expect(handle?.getAttribute('aria-expanded')).toBe('true');
    expect(visible()).toBeCloseTo(0.5);
    expect(map.uiTopInsetPx()).toBe(52);
    expect(canvas?.style.insetBlockEnd).toBe(String(cropped * 100) + '%');
  });

  it('changes the pressed row and pin without remounting checks or resaving a repeated choice', async () => {
    const { fixture, map, store } = await render();
    const select = vi.spyOn(store, 'selectLocation');
    const any = row(fixture, 'any');
    const centre = row(fixture, 'loc-center');
    const first = any.querySelector<HTMLElement>('[uiTrailing]');
    const second = centre.querySelector<HTMLElement>('[uiTrailing]');
    expect(second?.style.visibility).toBe('hidden');
    centre.click();
    fixture.detectChanges();
    expect(any.querySelector('[uiTrailing]')).toBe(first);
    expect(centre.querySelector('[uiTrailing]')).toBe(second);
    expect(first?.style.visibility).toBe('hidden');
    expect(second?.style.visibility).toBe('');
    expect(centre.getAttribute('aria-pressed')).toBe('true');
    expect(any.getAttribute('aria-pressed')).toBe('false');
    centre.click();
    map.uiPinSelect.emit('loc-center');
    fixture.detectChanges();
    expect(select).toHaveBeenCalledTimes(1);
    expect(map.revealed).toEqual(['loc-center']);
  });

  it('names each shop’s edge chip for what it does, not by the name its pin says', async () => {
    const { map } = await render();

    expect(map.uiPins().map((pin) => [pin.id, pin.label])).toEqual([
      ['loc-center', 'Креативо · Център'],
      ['loc-mladost', 'Креативо · Младост'],
    ]);
    expect(map.uiPins().map((pin) => pin.indicatorLabel)).toEqual([
      'Покажи Креативо · Център на картата',
      'Покажи Креативо · Младост на картата',
    ]);
  });

  it('brings the chosen shop back into view when its row is pressed again, and only then', async () => {
    const { fixture, map, store } = await render();

    // A new choice moves the camera by itself (the map answers the
    // selection): nothing is asked of it.
    row(fixture, 'loc-center').click();
    fixture.detectChanges();
    expect(store.locationId()).toBe('loc-center');
    expect(map.uiSelectedPinId()).toBe('loc-center');
    expect(map.revealed).toEqual([]);

    // The same shop again: the choice stands, so the step asks.
    row(fixture, 'loc-center').click();
    fixture.detectChanges();
    expect(store.locationId()).toBe('loc-center');
    expect(map.revealed).toEqual(['loc-center']);

    // «Any shop» has nothing to show.
    row(fixture, 'any').click();
    fixture.detectChanges();
    row(fixture, 'any').click();
    fixture.detectChanges();
    expect(store.locationId()).toBeNull();
    expect(map.revealed).toEqual(['loc-center']);
  });
});
