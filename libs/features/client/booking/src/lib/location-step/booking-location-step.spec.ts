import { Component, input, output } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import type { Translation } from '@jsverse/transloco';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ShopLocation } from '@creativo/domains/scheduling/entities';
import { LocationId } from '@creativo/domains/foundation/primitives';
import { locationFixture } from '@creativo/domains/booking/testing';
import { memoryCatalogReadPorts } from '@creativo/domains/catalog/testing';
import { CATALOG_PORTS } from '@creativo/infrastructure/port-tokens';
import { UiMap, type UiMapPin } from '@creativo/ui/controls';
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
  readonly uiPins = input<readonly UiMapPin[]>([]);
  readonly uiSelectedPinId = input<string | null>(null);
  readonly uiColorScheme = input<string>('light');
  readonly uiBottomInsetFraction = input(0);
  readonly uiTopInsetPx = input(0);
  readonly uiSelectedZoom = input(14);
  readonly uiCooperativeGestures = input(true);
  readonly uiPinSelect = output<string>();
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
