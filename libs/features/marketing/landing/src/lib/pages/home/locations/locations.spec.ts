import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { onTestFinished, vi } from 'vitest';
import {
  MAPLIBRE_SOURCES,
  UiMap,
  type MapLibreSources,
} from '@creativo/ui/controls';
import { CLOCK_PORTS } from '@creativo/infrastructure/port-tokens';
import type { ShopLocation } from '@creativo/domains/scheduling/entities';
import type { UtcEpochMs } from '@creativo/domains/foundation/primitives';
import { memoryClockPorts, utcMs } from '@creativo/domains/contracts/testing';
import {
  provideTestCatalog,
  provideTestI18n,
  testShops,
} from '@creativo/features/marketing/landing/testing';
import { LocationsComponent } from './locations';
import { shopVm } from './locations.presenter';

/**
 * The section as the page mounts it: the stored shops (the demo
 * catalogue's two, in their `sortOrder`), each photo resolved to its own
 * path as the test media port does.
 */
function mount(shops: readonly ShopLocation[] = testShops()) {
  const fixture = TestBed.createComponent(LocationsComponent);
  fixture.componentRef.setInput(
    'shops',
    shops.map((shop) =>
      shopVm(
        shop,
        shop.photos.map((photo) => photo.mediaPath),
      ),
    ),
  );
  return fixture;
}

/** The section's map, ahead of the sheet's in the document. */
function sectionMap(fixture: ReturnType<typeof mount>): UiMap {
  return fixture.debugElement.query(By.css('ui-map[data-locations-map]'))
    .componentInstance as UiMap;
}

describe('LocationsComponent', () => {
  it('renders every location as an explorable card and opens its detail sheet', async () => {
    await TestBed.configureTestingModule({
      imports: [LocationsComponent],
      providers: [
        ...provideTestI18n(),
        ...provideTestCatalog(),
        { provide: CLOCK_PORTS, useValue: memoryClockPorts() },
      ],
    }).compileComponents();

    const fixture = mount();
    fixture.detectChanges();
    await fixture.whenStable();
    const host: HTMLElement = fixture.nativeElement;

    expect(host.querySelectorAll('.location-card').length).toBe(2);
    expect(
      host.querySelectorAll(
        '.location-card h3 > button.location-card__open[aria-haspopup="dialog"]',
      ).length,
    ).toBe(2);
    // The open button prints the venue's name, and that name is its
    // accessible name: no aria-label over it.
    expect(
      host.querySelectorAll('.location-card__open[aria-label]').length,
    ).toBe(0);
    // Maps place-card register: a trailing circular action cluster — the
    // quiet call button + the tinted directions button per card.
    expect(
      host.querySelectorAll(
        '.location-card a.ui-button[href^="tel:"][data-icon-only]',
      ).length,
    ).toBe(2);
    expect(host.querySelectorAll('.location-card__maps').length).toBe(2);
    // Open/closed lines ride the shared ui-status-indicator pattern.
    expect(
      host.querySelectorAll('.location-card ui-status-indicator').length,
    ).toBe(2);
    // Icons are named by INTENT (semantic registry keys); the registry
    // resolves the directions intent to inline SVG artwork.
    const directions = host.querySelector<HTMLElement>(
      '.location-card__maps ui-icon',
    );
    expect(directions?.getAttribute('data-name')).toBe('location.directions');
    expect(directions?.querySelector('svg.ui-icon__glyph path')).not.toBeNull();
    expect(host.querySelector('ui-map[data-locations-map]')).not.toBeNull();
    expect(host.querySelector('.location-card__media')).toBeNull();

    const sheet = host.querySelector<HTMLElement>(
      '#location-detail-sheet.ui-sheet[role="dialog"]',
    );
    expect(sheet).not.toBeNull();
    expect(sheet?.hasAttribute('data-presented')).toBe(false);

    const firstCard = host.querySelector<HTMLElement>('.location-card__open');
    firstCard?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    fixture.detectChanges();
    await fixture.whenStable();

    expect(sheet?.hasAttribute('data-presented')).toBe(true);
    expect(
      host.querySelector('ui-map[data-location-sheet-map]'),
    ).not.toBeNull();
    // Opening hours: the status is the segmented run's LABEL — chrome
    // above the group, neither a container around it nor an eighth day
    // segment. Today = uiSelected.
    const hours = host.querySelector('.location-sheet__hours');
    expect(hours?.tagName).toBe('UI-STACK');
    expect(
      hours?.querySelector(
        ':scope > ui-status-indicator.location-sheet__hours-label',
      ),
    ).not.toBeNull();
    const week = hours?.querySelector('ul.ui-list-group.location-sheet__week');
    expect(week?.querySelectorAll(':scope > li.ui-list-row').length).toBe(7);
    expect(
      host.querySelector('.location-sheet__week li.ui-list-row[data-selected]'),
    ).not.toBeNull();

    // The sheet's ONE action row is the bottom ui-sheet-action-bar —
    // visible for the sheet's whole open lifetime (no scroll-triggered
    // reveal), with no duplicate CTA cluster in the intro. Every bar
    // control shares the large 52px tier (no mixed sizes within one
    // group), and the book link is named by the words it prints.
    expect(host.querySelector('.location-sheet__hero-actions')).toBeNull();
    const toolbar = host.querySelector<HTMLElement>(
      'ui-sheet-action-bar.location-sheet__toolbar',
    );
    expect(toolbar).not.toBeNull();
    expect(toolbar?.hasAttribute('data-visible')).toBe(true);
    const toolbarActions = toolbar?.querySelectorAll<HTMLElement>('.ui-button');
    expect(toolbarActions?.length).toBe(3);
    toolbarActions?.forEach((button) => {
      expect(button.getAttribute('data-control-size')).toBe('large');
      expect(button.getAttribute('tabindex')).toBeNull();
    });
    // The bar floats over the sheet's content: its call and directions
    // stand on glass and the book link is the prominent one (≙ iOS 26
    // `.buttonStyle(.glass)` beside the key action; R13), by placement.
    expect(
      [...(toolbarActions ?? [])].map((button) =>
        button.getAttribute('data-button-style'),
      ),
    ).toEqual(['glass', 'glass', 'borderedProminent']);
    // The book link's words stand in a span of their own, so the bar cuts
    // them at the tail on a narrow sheet (R27) — no rule of the sheet's.
    const book = toolbar?.querySelector<HTMLElement>('a[uiPrimaryAction]');
    expect(book?.hasAttribute('aria-label')).toBe(false);
    expect(book?.textContent?.trim()).toBe('Запази час');
    expect(book?.querySelector(':scope > span')?.textContent?.trim()).toBe(
      'Запази час',
    );

    // The address is a Label whose pin keeps to its first line when it
    // wraps (≙ HStack(alignment: .firstTextBaseline)).
    const address = host.querySelector<HTMLElement>(
      'ui-label.location-sheet__address',
    );
    expect(address?.getAttribute('data-alignment')).toBe('firstTextBaseline');
    expect(address?.querySelector('ui-icon')?.getAttribute('data-name')).toBe(
      'location.place',
    );

    // No card surface and no hairline around the hours: the stack gap
    // separates the label from the run, and between days the seam IS the
    // separator. "Today" is conveyed to AT via SR-only text instead of a
    // redundant visual tag on the already-emphasized row.
    expect(hours?.querySelector('ui-card')).toBeNull();
    expect(hours?.querySelector('ui-divider')).toBeNull();
    expect(host.querySelector('.location-sheet__today-tag')).toBeNull();
    expect(
      host.querySelector(
        '.location-sheet__week li.ui-list-row[data-selected] [data-visually-hidden]',
      ),
    ).not.toBeNull();
  });

  it('prints each stored shop’s own name, address, number and map link, and its own photos — none for a shop with none', async () => {
    await TestBed.configureTestingModule({
      imports: [LocationsComponent],
      providers: [
        ...provideTestI18n(),
        ...provideTestCatalog(),
        { provide: CLOCK_PORTS, useValue: memoryClockPorts() },
      ],
    }).compileComponents();

    const fixture = mount();
    fixture.detectChanges();
    await fixture.whenStable();
    const host: HTMLElement = fixture.nativeElement;

    expect(host.querySelector('#locations-title')?.textContent?.trim()).toBe(
      'Нашите локации.',
    );
    const cards = host.querySelectorAll<HTMLElement>('.location-card');
    expect(cards[0]?.querySelector('h3')?.textContent?.trim()).toBe(
      'Креативо · Център',
    );
    expect(cards[1]?.textContent).toContain(
      'ул. „Армейска“ 14, Младост, Стара Загора',
    );
    expect(
      cards[1]?.querySelector('a[href^="tel:"]')?.getAttribute('href'),
    ).toBe('tel:+359887654321');
    // No stored map link: «directions» leads to the shop's coordinates.
    expect(
      cards[0]?.querySelector('.location-card__maps')?.getAttribute('href'),
    ).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=42.4271,25.6366',
    );

    // The centre stores two photos: its sheet shows them, and its number
    // as the shop prints it.
    cards[0]
      ?.querySelector('.location-card__open')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(
      host.querySelectorAll('.location-sheet__gallery .showcase-gallery figure')
        .length,
    ).toBe(2);
    expect(
      host.querySelector('.location-sheet__phone-line')?.textContent?.trim(),
    ).toBe('+359 88 123 4567');

    // Mladost stores none: its sheet has no gallery at all.
    cards[1]
      ?.querySelector('.location-card__open')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(host.querySelector('.location-sheet__gallery')).toBeNull();
  });

  it('heads one stored shop as the one place to find, and centres the map on it', async () => {
    await TestBed.configureTestingModule({
      imports: [LocationsComponent],
      providers: [
        ...provideTestI18n(),
        ...provideTestCatalog(),
        { provide: CLOCK_PORTS, useValue: memoryClockPorts() },
      ],
    }).compileComponents();

    const [centre] = testShops();
    const fixture = mount(testShops().slice(0, 1));
    fixture.detectChanges();
    await fixture.whenStable();
    const host: HTMLElement = fixture.nativeElement;

    expect(host.querySelector('#locations-title')?.textContent?.trim()).toBe(
      'Един адрес.',
    );
    expect(host.querySelectorAll('.location-card').length).toBe(1);
    // A lone shop is the one on show before any sheet opens (≙ the
    // selection's initial value): its pin filled, the camera on it at the
    // selected zoom.
    const map = sectionMap(fixture);
    expect(map.uiSelectedPinId()).toBe(centre?.id);
    expect(map.uiSelectedZoom()).toBe(13);
  });

  it('fails soft when MapLibre cannot be fetched — logs, keeps the list, rejects nothing', async () => {
    const logged = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    onTestFinished(() => logged.mockRestore());
    // What a stale deploy or a dropped connection gives a lazy chunk.
    const offline = new TypeError(
      'Failed to fetch dynamically imported module',
    );
    const sources: MapLibreSources = {
      library: () => Promise.reject(offline),
      stylesheet: async () => '',
    };
    await TestBed.configureTestingModule({
      imports: [LocationsComponent],
      providers: [
        ...provideTestI18n(),
        ...provideTestCatalog(),
        { provide: CLOCK_PORTS, useValue: memoryClockPorts() },
        { provide: MAPLIBRE_SOURCES, useValue: sources },
      ],
    }).compileComponents();

    const fixture = mount();
    fixture.detectChanges();
    await fixture.whenStable();

    // Both maps — the section's and the sheet's — are `ui-map`, which
    // catches the load: each logs, and nothing escapes unhandled.
    await vi.waitFor(() =>
      expect(
        logged.mock.calls.filter(
          ([message, error]) =>
            message === '[ui-map] failed to initialise:' && error === offline,
        ),
      ).toHaveLength(2),
    );
    const host: HTMLElement = fixture.nativeElement;
    expect(host.querySelectorAll('.location-card').length).toBe(2);
    expect(host.querySelector('[data-locations-map] canvas')).toBeNull();
    expect(host.querySelector('[data-location-sheet-map] canvas')).toBeNull();
  });

  /**
   * The section's map is the design system's (≙ `Map(selection:)` with a
   * `Marker` per shop): a pin per stored shop, named by its place, its edge
   * chip by what it does, framed as close as MapLibre goes; no pin chosen
   * until a shop is opened, then that shop's — from its row or from its
   * pin, which opens the sheet too. The sheet's map is `ui-map` as well
   * (≙ `Map { Marker }`, no selection): the shop on show, alone, its pin a
   * picture of the place, with no edge chip.
   */
  it('draws a pin per shop on ui-map, and chooses the shop whose sheet opens', async () => {
    await TestBed.configureTestingModule({
      imports: [LocationsComponent],
      providers: [
        ...provideTestI18n(),
        ...provideTestCatalog(),
        { provide: CLOCK_PORTS, useValue: memoryClockPorts() },
      ],
    }).compileComponents();

    const fixture = mount();
    fixture.detectChanges();
    await fixture.whenStable();
    const host: HTMLElement = fixture.nativeElement;
    const map = sectionMap(fixture);
    const sheetMap = fixture.debugElement.query(
      By.css('ui-map[data-location-sheet-map]'),
    ).componentInstance as UiMap;
    const [centre, mladost] = testShops();

    expect(map.uiPins().map((pin) => [pin.id, pin.label])).toEqual([
      [centre?.id, 'Креативо · Център'],
      [mladost?.id, 'Креативо · Младост'],
    ]);
    // A chip shows its shop and chooses nothing: it says so, not the name
    // its pin says.
    expect(map.uiPins().map((pin) => pin.indicatorLabel)).toEqual([
      'Покажи Креативо · Център на картата',
      'Покажи Креативо · Младост на картата',
    ]);
    expect(map.uiPins()[1]).toMatchObject({
      lat: mladost?.latitude,
      lng: mladost?.longitude,
    });
    expect(map.uiSelectedPinId()).toBeNull();
    expect(map.uiSelectable()).toBe(true);

    host
      .querySelector<HTMLElement>('.location-card__open')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(map.uiSelectedPinId()).toBe(centre?.id);
    expect(sheetMap.uiPins()).toEqual([map.uiPins()[0]]);
    expect(sheetMap.uiSelectedPinId()).toBe(centre?.id);
    expect(sheetMap.uiSelectedZoom()).toBe(14.5);
    expect(sheetMap.uiSelectable()).toBe(false);
    expect(sheetMap.uiOffscreenIndicators()).toBe(false);

    // A pin opens its own shop. (Its edge chip asks nothing: ui-map moves
    // the camera to the pin and emits no choice.)
    map.uiPinSelect.emit(mladost?.id ?? '');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(map.uiSelectedPinId()).toBe(mladost?.id);
    expect(sheetMap.uiPins()).toEqual([map.uiPins()[1]]);
    expect(sheetMap.uiSelectedPinId()).toBe(mladost?.id);
    expect(
      host.querySelector('#location-sheet-title')?.textContent?.trim(),
    ).toBe('Креативо · Младост');
    expect(
      host
        .querySelector('#location-detail-sheet')
        ?.hasAttribute('data-presented'),
    ).toBe(true);
  });

  /**
   * Re-opening the chosen shop from its row sets no new choice, so the
   * section's map is asked to bring it back (≙ setting the camera to the
   * place again after a pan away); a new choice moves the camera by
   * itself, and a press of the chosen pin brings it back in `ui-map`.
   */
  it('brings the chosen shop back on the map when its row opens it again', async () => {
    await TestBed.configureTestingModule({
      imports: [LocationsComponent],
      providers: [
        ...provideTestI18n(),
        ...provideTestCatalog(),
        { provide: CLOCK_PORTS, useValue: memoryClockPorts() },
      ],
    }).compileComponents();

    const fixture = mount();
    fixture.detectChanges();
    await fixture.whenStable();
    const host: HTMLElement = fixture.nativeElement;
    const map = sectionMap(fixture);
    const reveal = vi.spyOn(map, 'reveal');
    const [centre, mladost] = testShops();
    const openRow = async (index: number): Promise<void> => {
      host
        .querySelectorAll<HTMLElement>('.location-card__open')
        .item(index)
        .dispatchEvent(new MouseEvent('click', { bubbles: true }));
      fixture.detectChanges();
      await fixture.whenStable();
    };

    // A new choice: the selection moves the camera.
    await openRow(0);
    expect(map.uiSelectedPinId()).toBe(centre?.id);
    expect(reveal).not.toHaveBeenCalled();

    // The same shop again, from its row: nothing new is set, so it asks.
    await openRow(0);
    expect(reveal).toHaveBeenCalledExactlyOnceWith(centre?.id);

    // Its pin, or another shop's, asks nothing of the map.
    map.uiPinSelect.emit(centre?.id ?? '');
    map.uiPinSelect.emit(mladost?.id ?? '');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(map.uiSelectedPinId()).toBe(mladost?.id);
    expect(reveal).toHaveBeenCalledTimes(1);
  });

  /**
   * The open/closed line and the sheet's bold «today» row run on the SHOP's
   * clock — each stored shop's own zone (Europe/Sofia), read through the
   * injected clock — never the visitor's device.
   * Pinned at four Sofia instants (EEST, UTC+3), one per status line.
   */
  describe('on the shop clock', () => {
    async function renderAt(now: UtcEpochMs) {
      await TestBed.configureTestingModule({
        imports: [LocationsComponent],
        providers: [
          ...provideTestI18n(),
          ...provideTestCatalog(),
          { provide: CLOCK_PORTS, useValue: memoryClockPorts(now) },
        ],
      }).compileComponents();
      const fixture = mount();
      fixture.detectChanges();
      await fixture.whenStable();
      return fixture;
    }

    /** Each card's status line (tone + text), centre first. */
    function cardLines(host: HTMLElement): readonly string[] {
      return Array.from(
        host.querySelectorAll<HTMLElement>(
          '.location-card ui-status-indicator',
        ),
        (line) =>
          `${line.getAttribute('data-tone')} · ${(line.textContent ?? '')
            .replace(/\s+/g, ' ')
            .trim()}`,
      );
    }

    /** Opens the centre's sheet and reads its bold (selected) week rows. */
    async function boldRows(
      fixture: Awaited<ReturnType<typeof renderAt>>,
    ): Promise<readonly string[]> {
      const host: HTMLElement = fixture.nativeElement;
      host
        .querySelector<HTMLElement>('.location-card__open')
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      fixture.detectChanges();
      await fixture.whenStable();
      return Array.from(
        host.querySelectorAll<HTMLElement>(
          '.location-sheet__week li.ui-list-row[data-selected]',
        ),
        (row) => (row.textContent ?? '').replace(/\s+/g, ' ').trim(),
      );
    }

    it('names Monday for the centre and Tuesday for Mladost on a Sunday, with Sunday bold', async () => {
      // Sunday 2026-09-20, 12:00 in Sofia.
      const fixture = await renderAt(utcMs('2026-09-20T09:00:00Z'));

      expect(cardLines(fixture.nativeElement)).toEqual([
        'destructive · Затворено Отваря в Понеделник в 09:00',
        'destructive · Затворено Отваря в Вторник в 10:00',
      ]);
      expect(await boldRows(fixture)).toEqual(['Неделя Днес Почивен']);
    });

    it('warns that the centre closes soon at 19:10 on a weekday, with that day bold', async () => {
      // Thursday 2026-09-17, 19:10 in Sofia — 50 minutes before 20:00.
      const fixture = await renderAt(utcMs('2026-09-17T16:10:00Z'));

      expect(cardLines(fixture.nativeElement)).toEqual([
        'warning · Отворено Скоро затваря · 20:00',
        'destructive · Затворено Отваря в Петък в 10:00',
      ]);
      expect(await boldRows(fixture)).toEqual(['Четвъртък Днес 09:00 – 20:00']);
    });

    it('says when today opens at 08:30, before either shop opens', async () => {
      // Thursday 2026-09-17, 08:30 in Sofia.
      const fixture = await renderAt(utcMs('2026-09-17T05:30:00Z'));

      expect(cardLines(fixture.nativeElement)).toEqual([
        'destructive · Затворено Отваря в 09:00',
        'destructive · Затворено Отваря в 10:00',
      ]);
      expect(await boldRows(fixture)).toEqual(['Четвъртък Днес 09:00 – 20:00']);
    });

    it('names the next day at 20:30, after closing', async () => {
      // Thursday 2026-09-17, 20:30 in Sofia.
      const fixture = await renderAt(utcMs('2026-09-17T17:30:00Z'));

      expect(cardLines(fixture.nativeElement)).toEqual([
        'destructive · Затворено Отваря в Петък в 09:00',
        'destructive · Затворено Отваря в Петък в 10:00',
      ]);
      expect(await boldRows(fixture)).toEqual(['Четвъртък Днес 09:00 – 20:00']);
    });

    it('keeps the open line while open — «Closes at 20:00» at noon', async () => {
      // Thursday 2026-09-17, 12:00 in Sofia.
      const fixture = await renderAt(utcMs('2026-09-17T09:00:00Z'));

      expect(cardLines(fixture.nativeElement)).toEqual([
        'success · Отворено Затваря в 20:00',
        'success · Отворено Затваря в 19:00',
      ]);
    });
  });
});
