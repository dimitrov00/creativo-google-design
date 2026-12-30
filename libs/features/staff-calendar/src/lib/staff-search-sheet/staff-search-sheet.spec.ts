import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideTransloco } from '@jsverse/transloco';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { of } from 'rxjs';
import {
  BookingContact,
  SearchQuery,
} from '@creativo/domains/booking/components';
import type { Appointment } from '@creativo/domains/booking/entities';
import { SearchFilterSystem } from '@creativo/domains/booking/systems';
import {
  BarberId,
  LocalDate,
  ServiceId,
} from '@creativo/domains/foundation/primitives';
import {
  FIXTURE_NOW,
  FIXTURE_NOW_UTC_MS,
  FIXTURE_TIME_ZONE,
  FIXTURE_TODAY,
  minute,
} from '@creativo/domains/contracts/testing';
import {
  appointmentFixture,
  seatFixture,
} from '@creativo/domains/booking/testing';
import type { VisitLookup } from '@creativo/features/visit-browser';
import { UiModalSheet } from '@creativo/ui/presentation';
import { type SearchLink, StaffDayStore } from '../staff-day.store';
import { SEARCH_RECENTS_KEY, loadRecents } from './staff-search-recents';
import { StaffSearchSheet } from './staff-search-sheet';

const IVAN = BarberId.of('b-ivan');
const NIKO = BarberId.of('b-niko');
const FADE = ServiceId.of('svc-fade');
const CUT = ServiceId.of('svc-classic-cut');

const LOOKUP: VisitLookup = {
  serviceName: (id) =>
    id === FADE ? 'Фейд' : id === CUT ? 'Класическо' : null,
  barberName: (id) => (id === IVAN ? 'Иван' : id === NIKO ? 'Нико' : null),
  barberAvatarSrc: () => null,
  locationName: () => null,
  locationCount: 1,
};

function visit(
  id: string,
  name: string,
  barber = IVAN,
  service = CUT,
): Appointment {
  return appointmentFixture({
    ...BookingContact.NONE,
    id: id as Appointment['id'],
    localDate: LocalDate.addDays(FIXTURE_TODAY, 1),
    startMinutes: minute(600),
    barberIds: [barber],
    seats: [seatFixture({ barberId: barber, serviceId: service })],
    contactName: name,
  });
}

const POOL = [
  visit('a', 'Иван Петров'),
  visit('b', 'Иван Георгиев', NIKO, FADE),
  visit('c', 'Мартин Илиев', NIKO, FADE),
];

/** Just what the sheet reads of the store — signals and a few calls. */
function fakeStore(seed: SearchLink | null = null) {
  return {
    takeSearchSeed: vi.fn(() => seed),
    pool: signal<readonly Appointment[]>(POOL),
    searchCapped: signal(false),
    searchStale: signal(false),
    searchLoading: signal(false),
    shopNow: signal(FIXTURE_NOW),
    zone: signal(FIXTURE_TIME_ZONE),
    nowUtcMs: signal(FIXTURE_NOW_UTC_MS),
    shopNowAt: signal(() => FIXTURE_NOW),
    goToDay: vi.fn(),
    closeSearch: vi.fn(),
  };
}

@Component({
  imports: [StaffSearchSheet],
  template: `<main>
    <button data-searching hidden>Hidden entry</button>
    <button data-searching>Search</button>
    <lib-staff-search-sheet
      [open]="open()"
      [catalog]="catalog"
      [unnamedClient]="'Клиент без име'"
      [callingCode]="'359'"
      [locale]="'bg-BG'"
    />
  </main>`,
})
class Host {
  readonly catalog = LOOKUP;
  readonly open = signal(true);
}

describe('StaffSearchSheet', () => {
  let fixture: ComponentFixture<Host>;
  let store: ReturnType<typeof fakeStore>;
  const el = <T extends Element>(selector: string) =>
    fixture.nativeElement.querySelector(selector) as T | null;
  const all = (selector: string) =>
    Array.from(
      fixture.nativeElement.querySelectorAll(selector),
    ) as HTMLElement[];

  async function mount(
    seed: SearchLink | null = null,
    open = true,
  ): Promise<void> {
    store = fakeStore(seed);
    TestBed.configureTestingModule({
      imports: [Host],
      providers: [
        provideTransloco({
          config: {
            availableLangs: ['bg'],
            defaultLang: 'bg',
            missingHandler: { logMissingKey: false },
          },
          loader: class {
            getTranslation() {
              return of({});
            }
          },
        }),
        { provide: StaffDayStore, useValue: store },
      ],
    });
    fixture = TestBed.createComponent(Host);
    fixture.componentInstance.open.set(open);
    fixture.detectChanges();
    await fixture.whenStable();
    // The frame the sheet focuses its designated field in.
    vi.advanceTimersByTime(80);
    fixture.detectChanges();
  }

  const type = (text: string) => {
    const input = el<HTMLInputElement>(
      '[data-testid="staff-search-input"]',
    ) as HTMLInputElement;
    input.value = text;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const after = (ms: number) => {
    vi.advanceTimersByTime(ms);
    fixture.detectChanges();
  };
  const cards = () => all('lib-staff-search-sheet lib-visit-row');

  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    TestBed.resetTestingModule();
    localStorage.clear();
  });

  it('opens idle and full screen: no cards, the field in the page’s own bar, the starters above it', async () => {
    await mount();
    expect(cards()).toHaveLength(0);
    // The page's bottom bar holds the field (its fade, its floor, the
    // keyboard) at the bar's rung; the field draws no band of its own.
    expect(
      el(
        'ui-toolbar[data-placement="bottom"][data-avoids-keyboard] > ui-search-field[data-control-size="large"]',
      ),
    ).not.toBeNull();
    expect(el('ui-search-field[data-pinned]')).toBeNull();
    expect(el('ui-sheet[data-full-screen]')).not.toBeNull();
    expect(el('[data-testid="staff-search-recents"]')).toBeNull();
    // Mail's «Suggestions» before anything is typed — tomorrow, the barbers —
    // under their keys; «Кога» says it has more («Всички опции ›»), the
    // barbers, all shown, do not.
    expect(
      all('[data-suggest-mode] ui-section-header [uiTitle]').map((h) =>
        h.textContent?.trim(),
      ),
    ).toEqual(['staff.search.key.when', 'staff.search.key.barber']);
    // Module headings: `uiHeaderProminence="increased"` on the sheet's body
    // reaches them over the sheet's own `standard` (≙ `.headerProminence`).
    expect(
      all('[data-suggest-mode] ui-section-header').map((h) =>
        h.getAttribute('data-header-prominence'),
      ),
    ).toEqual(['increased', 'increased']);
    expect(
      all('[data-testid="staff-search-see-all"]').map((b) =>
        b.getAttribute('data-field'),
      ),
    ).toEqual(['WHEN']);
    // The barbers are faces over their names, a plain press each.
    const faces = all(
      '[data-testid="staff-search-faces"] button.ui-person-tile',
    );
    expect(faces.map((tile) => tile.getAttribute('data-suggestion'))).toEqual([
      'BARBER:b-ivan',
      'BARBER:b-niko',
    ]);
    expect(faces.every((tile) => !tile.hasAttribute('aria-pressed'))).toBe(
      true,
    );
    expect(
      all('[data-suggest-mode] [data-testid="staff-search-suggestion"]').map(
        (row) => row.getAttribute('data-suggestion'),
      ),
    ).toEqual([
      `WHEN:${LocalDate.addDays(FIXTURE_TODAY, 1)}..${LocalDate.addDays(FIXTURE_TODAY, 1)}`,
      'BARBER:b-ivan',
      'BARBER:b-niko',
    ]);
    // The field's capsule shares the bar entry's view-transition name.
    expect(
      el<HTMLElement>('.ui-search-field__frame')?.style.viewTransitionName,
    ).toBe('staff-search-field');
  });

  it.each([false, true])(
    'grows only from a visible button until typing, reduced motion %s',
    async (reduced) => {
      let measureField: (() => void) | null = null;
      vi.stubGlobal('matchMedia', (media: string) => ({
        matches: media.includes('prefers-reduced-motion') && reduced,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }));
      vi.stubGlobal(
        'ResizeObserver',
        class {
          constructor(private readonly callback: () => void) {}
          observe(target: HTMLElement) {
            if (target.matches('ui-search-field')) measureField = this.callback;
          }
          disconnect = vi.fn();
        },
      );
      await mount();
      const inputBar = el<HTMLElement>('ui-search-field') as HTMLElement;
      const visible = el<HTMLElement>(
        '[data-searching]:not([hidden])',
      ) as HTMLElement;
      const origin = vi
        .spyOn(visible, 'getBoundingClientRect')
        .mockReturnValue(new DOMRect(80, 60, 44, 44));
      vi.spyOn(inputBar, 'getBoundingClientRect').mockReturnValue(
        new DOMRect(20, 600, 220, 44),
      );
      expect(origin).not.toHaveBeenCalled();
      if (reduced) expect(measureField).toBeNull();
      else {
        (measureField as (() => void) | null)?.();
        expect(inputBar.style.getPropertyValue('--staff-search-origin')).toBe(
          'translate(60px, -540px) scale(0.2, 1)',
        );
      }
      expect(inputBar.hasAttribute('data-growing')).toBe(!reduced);
      type('Иван');
      expect(inputBar.hasAttribute('data-growing')).toBe(false);
      expect(document.activeElement).toBe(field());
      after(85);
      expect(cards()).toHaveLength(2);
    },
  );

  it('appends a broad search without replacing the first match and abandons it on a new query', async () => {
    await mount();
    store.pool.set([
      ...Array.from({ length: 10 }, (_, n) => visit(`result-${n}`, 'Иван')),
      visit('other', 'Мария', NIKO),
    ]);
    type('Иван');
    after(85);
    expect(cards()).toHaveLength(0);
    after(20);
    const first = cards()[0];
    expect(cards()).toHaveLength(1);
    expect(el('lib-visit-list[aria-busy="true"]')).not.toBeNull();
    for (let count = 2; count <= 10; count++) {
      after(20);
      expect(cards()).toHaveLength(count);
      expect(cards()[0]).toBe(first);
    }
    expect(el('lib-visit-list[aria-busy]')).toBeNull();

    type('Ива');
    after(85);
    expect(cards()).toHaveLength(0);
    after(20);
    expect(cards()).toHaveLength(1);
    type('Мария');
    after(85);
    after(100);
    expect(cards()).toHaveLength(1);
    expect(cards()[0]?.textContent).toContain('Мария');
  });

  it('adds a starter as a filter, and the starters leave', async () => {
    await mount();
    press('[data-suggestion="BARBER:b-niko"]');
    expect(chipIds()).toEqual(['BARBER']);
    expect(chip('BARBER')?.textContent).toContain('Нико');
    expect(cards()).toHaveLength(2);
    expect(el('[data-suggest-mode]')).toBeNull();
  });

  it('opens a key’s whole list from its group’s «Всички опции»', async () => {
    await mount();
    press('[data-testid="staff-search-see-all"][data-field="WHEN"]');
    expect(el('[data-suggest-mode="VALUES"]')).not.toBeNull();
    expect(el('[data-testid="staff-search-see-all"]')).toBeNull();
    expect(chipIds()).toEqual(['WHEN']);
  });

  it('scans the window only after the 80 ms typing pause', async () => {
    await mount();
    type('иван');
    after(79);
    expect(cards()).toHaveLength(0);
    after(2);
    expect(cards()).toHaveLength(2);
  });

  it('keeps the same barber button, filters and caret through typing and the results scan', async () => {
    const offers = vi.spyOn(SearchFilterSystem, 'suggestions');
    const keep = vi.spyOn(SearchFilterSystem, 'keep');
    try {
      await mount();
      const barber = () => el('[data-suggestion="BARBER:b-ivan"]');
      const starter = barber();
      expect(starter).not.toBeNull();
      for (const text of ['И', 'Ив', 'Иван']) {
        type(text);
        after(20);
        expect(barber()).toBe(starter);
        expect(document.activeElement).toBe(field());
      }
      expect(keep).not.toHaveBeenCalled();
      after(65);
      expect(keep).toHaveBeenCalledTimes(1);
      expect(offers).toHaveBeenCalledTimes(1);
      expect(barber()).toBe(starter);
      expect(document.activeElement).toBe(field());
      expect(cards()).toHaveLength(2);
      expect(el('[data-testid="staff-search-line-client"]')).not.toBeNull();
      expect(
        el('lib-visit-row lib-staff-event-head[data-truncate-lines]'),
      ).toBeNull();
      store.pool.set([visit('later', 'Иван', NIKO)]);
      fixture.detectChanges();
      expect(offers).toHaveBeenCalledTimes(2);
      expect(barber()).toBeNull();
      expect(cards()).toHaveLength(1);
    } finally {
      offers.mockRestore();
      keep.mockRestore();
    }
  });

  const press = (selector: string) => {
    (el<HTMLButtonElement>(selector) as HTMLButtonElement).click();
    fixture.detectChanges();
  };
  const field = () =>
    el<HTMLInputElement>(
      '[data-testid="staff-search-input"]',
    ) as HTMLInputElement;
  /** A chosen filter's chip over the field (or a key being picked). */
  const chip = (id: string) =>
    el<HTMLButtonElement>(
      `[data-testid="staff-search-filter"][data-filter="${id}"]`,
    );
  const chipIds = () =>
    all('[data-testid="staff-search-filter"]').map((c) =>
      c.getAttribute('data-filter'),
    );

  it('prepares an inert shell without reading the window, consuming a seed or moving focus', async () => {
    const suggestions = vi.spyOn(SearchFilterSystem, 'suggestions');
    const stored = vi.spyOn(Storage.prototype, 'getItem');
    try {
      await mount(null, false);
      const shell = el<HTMLElement>('lib-staff-search-sheet');
      const input = field();
      expect(shell?.hidden).toBe(true);
      expect(shell?.hasAttribute('inert')).toBe(true);
      expect(input.closest('[data-sheet-autofocus]')).toBeNull();
      expect(document.activeElement).not.toBe(input);
      expect(suggestions).not.toHaveBeenCalled();
      expect(stored).not.toHaveBeenCalledWith(SEARCH_RECENTS_KEY);
      expect(store.takeSearchSeed).not.toHaveBeenCalled();
      expect(cards()).toHaveLength(0);
      store.takeSearchSeed.mockReturnValueOnce({
        barberId: NIKO,
        fromLocalDate: FIXTURE_TODAY,
        toLocalDate: LocalDate.addDays(FIXTURE_TODAY, 60),
      });
      fixture.componentInstance.open.set(true);
      fixture.detectChanges();
      after(80);
      expect(field()).toBe(input);
      expect(shell?.hidden).toBe(false);
      expect(shell?.hasAttribute('inert')).toBe(false);
      expect(store.takeSearchSeed).toHaveBeenCalledTimes(1);
      expect(cards()).toHaveLength(2);
      expect(document.activeElement).not.toBe(input);
    } finally {
      suggestions.mockRestore();
      stored.mockRestore();
    }
  });

  it('cancels the pending scan, restores keyboard focus and reopens without the previous query', async () => {
    await mount(null, false);
    const entry = el<HTMLButtonElement>('[data-searching]:not([hidden])');
    entry?.focus();
    const show = (open: boolean) => {
      fixture.componentInstance.open.set(open);
      fixture.detectChanges();
      after(80);
    };
    show(true);
    expect(document.activeElement).toBe(field());
    type('Иван');
    show(false);
    expect(document.activeElement).toBe(entry);
    expect(field().value).toBe('');
    expect(el('.ui-search-field__dropdown')).toBeNull();
    expect(el('[data-testid="staff-search-commit-row"]')).toBeNull();
    expect(cards()).toHaveLength(0);
    show(true);
    expect(store.takeSearchSeed).toHaveBeenCalledTimes(2);
    expect(document.activeElement).toBe(field());
    expect(field().value).toBe('');
    expect(el('[data-testid="staff-search-filter"]')).toBeNull();
    expect(cards()).toHaveLength(0);
  });

  it('can dismiss the field before the first paint without scanning the visit window', async () => {
    await mount(null, false);
    const offers = vi.spyOn(SearchFilterSystem, 'suggestions');
    try {
      fixture.componentInstance.open.set(true);
      fixture.detectChanges();
      expect(field().closest('[data-sheet-autofocus]')).not.toBeNull();
      expect(el('[data-testid="staff-search-input-dismiss"]')).not.toBeNull();
      fixture.componentInstance.open.set(false);
      fixture.detectChanges();
      after(100);
      expect(offers).not.toHaveBeenCalled();
      fixture.componentInstance.open.set(true);
      fixture.detectChanges();
      type('Мария');
      expect(el('[data-testid="staff-search-commit-row"]')).not.toBeNull();
      after(100);
      expect(field().value).toBe('Мария');
      expect(offers).toHaveBeenCalledTimes(1);
    } finally {
      offers.mockRestore();
    }
  });

  it('waits for the first window before reporting a search as empty', async () => {
    await mount(null, false);
    store.searchLoading.set(true);
    store.pool.set([]);
    fixture.componentInstance.open.set(true);
    fixture.detectChanges();
    type('Иван');
    after(100);
    expect(el('[data-testid="staff-search-loading"]')).not.toBeNull();
    expect(el('[data-testid="staff-search-empty"]')).toBeNull();
    store.pool.set(POOL);
    store.searchLoading.set(false);
    fixture.detectChanges();
    expect(cards()).toHaveLength(2);
    expect(el('[data-testid="staff-search-loading"]')).toBeNull();
    type('Мария');
    after(100);
    expect(el('[data-testid="staff-search-empty"]')).not.toBeNull();
  });

  it('looks up each service once per index and refreshes it with the window', async () => {
    await mount(null, false);
    const service = vi.spyOn(LOOKUP, 'serviceName');
    try {
      store.pool.set(
        Array.from({ length: 60 }, (_, i) => visit('a-' + i, 'Иван')),
      );
      fixture.componentInstance.open.set(true);
      fixture.detectChanges();
      after(100);
      expect(service).toHaveBeenCalledTimes(1);
      store.pool.set([visit('later', 'Иван', IVAN, FADE)]);
      fixture.detectChanges();
      expect(service.mock.calls).toEqual([[CUT], [FADE]]);
    } finally {
      service.mockRestore();
    }
  });

  it('opens on the caret, the ✕ beside the field and the keys in a card over it', async () => {
    await mount();
    expect(field().closest('[data-sheet-autofocus]')).not.toBeNull();
    expect(document.activeElement).toBe(field());
    expect(
      field()
        .closest('ui-search-field')
        ?.getAttribute('data-dropdown-placement'),
    ).toBe('above');
    expect(el('[data-testid="staff-search-input-dismiss"]')).not.toBeNull();
    expect(
      all(
        '[data-testid="staff-search-keys"] [data-testid="staff-search-suggestion"]',
      ).map((row) => row.getAttribute('data-suggestion')),
    ).toEqual(['FIELD:WHEN', 'FIELD:BARBER', 'FIELD:SERVICE', 'FIELD:STATUS']);
  });

  it('lets the typed suggestion wrap and returns to the caret with ArrowUp', async () => {
    await mount();
    type('Иван');
    after(85);
    const first = el<HTMLButtonElement>(
      '[data-testid="staff-search-commit-row"]',
    );
    if (!first) throw new Error('Missing commit row');
    expect(first.hasAttribute('data-label-wraps')).toBe(true);
    field().dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }),
    );
    fixture.detectChanges();
    expect(document.activeElement).toBe(first);
    first.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }),
    );
    fixture.detectChanges();
    expect(document.activeElement).toBe(field());
    expect(field().value).toBe('Иван');
    expect(all('[data-testid="staff-search-text"]')).toHaveLength(0);
  });

  it('opens on the RESULTS of a search a link asked for («Виж записите»): the barber, the span and the live statuses stand, the cards are there, the field keeps no caret', async () => {
    await mount({
      barberId: NIKO,
      fromLocalDate: FIXTURE_TODAY,
      toLocalDate: LocalDate.addDays(FIXTURE_TODAY, 60),
    });
    expect(store.takeSearchSeed).toHaveBeenCalledTimes(1);
    expect(
      all('[data-testid="staff-search-filter"]').map((chip) =>
        chip.getAttribute('data-filter'),
      ),
    ).toHaveLength(3);
    expect(cards().length).toBe(2);
    expect(document.activeElement).not.toBe(field());
    expect(el('[data-testid="staff-search-keys"]')).toBeNull();
  });

  it('ends the search on the ✕ beside the field', async () => {
    await mount();
    press('[data-testid="staff-search-input-dismiss"]');
    expect(store.closeSearch).toHaveBeenCalled();
  });

  /** «Приложи» in the bar: the set being picked is applied. */
  const applySet = () => press('[data-testid="staff-search-apply"]');

  it('scans on Apply without rescanning the parked query for each draft change', async () => {
    await mount();
    const keep = vi.spyOn(SearchFilterSystem, 'keep');
    try {
      press('[data-suggestion="BARBER:b-niko"]');
      expect(cards()).toHaveLength(2);
      expect(keep).toHaveBeenCalledTimes(1);
      press('[data-testid="staff-search-filter"][data-filter="BARBER"]');
      press('[data-suggestion="BARBER:b-ivan"]');
      press('[data-suggestion="BARBER:b-niko"]');
      expect(keep).toHaveBeenCalledTimes(1);
      applySet();
      expect(keep).toHaveBeenCalledTimes(2);
      expect(cards()).toHaveLength(1);
    } finally {
      keep.mockRestore();
    }
  });

  it('picks a key, ticks a value, applies: the key stands as a chip until «Приложи» replaces its word', async () => {
    await mount();
    press('[data-testid="staff-search-keys"] [data-suggestion="FIELD:BARBER"]');
    expect(chip('BARBER')?.getAttribute('aria-expanded')).toBe('true');
    expect(chip('BARBER')?.textContent).toContain('staff.search.key.barber');
    // The free keys leave while a key is open; the placeholder names it.
    expect(
      el('[data-testid="staff-search-keys"] [data-suggestion]'),
    ).toBeNull();
    expect(field().placeholder).toContain('staff.search.scopedPlaceholder');
    // A tick is not yet a filter: the values stay, «Приложи» counts the set
    // and stands where the ✕ was.
    press('[data-suggestion="BARBER:b-niko"]');
    expect(
      el('[data-suggestion="BARBER:b-niko"]')?.getAttribute('aria-pressed'),
    ).toBe('true');
    expect(chip('BARBER')?.textContent).toContain('staff.search.key.barber');
    expect(el('[data-testid="staff-search-apply"]')?.textContent).toContain(
      'staff.search.applyCount',
    );
    expect(el('[data-testid="staff-search-input-dismiss"]')).toBeNull();
    applySet();
    expect(chip('BARBER')?.textContent).toContain('Нико');
    expect(chip('BARBER')?.getAttribute('aria-expanded')).toBe('false');
    expect(chip('BARBER')?.getAttribute('data-selected')).toBe('');
    expect(el('[data-testid="staff-search-apply"]')).toBeNull();
    expect(el('[data-testid="staff-search-input-dismiss"]')).not.toBeNull();
    expect(cards()).toHaveLength(2);
    // No token in the field any more: the filters float over it.
    expect(all('.ui-search-field__token')).toHaveLength(0);
  });

  it('lays «Услуга» out as cover cards, «Махни филтъра» after the last of them', async () => {
    await mount();
    press(
      '[data-testid="staff-search-keys"] [data-suggestion="FIELD:SERVICE"]',
    );
    press('cr-service-card[data-tile="SERVICE:svc-fade"] button');
    applySet();
    press('[data-testid="staff-search-filter"][data-filter="SERVICE"]');
    const grid = el('[data-testid="staff-search-service-grid"]') as HTMLElement;
    const remove = el('[data-suggestion="REMOVE:SERVICE"]') as HTMLElement;
    expect(grid).not.toBeNull();
    expect(remove).not.toBeNull();
    // The removal comes LAST, after the cards, as on every other key.
    expect(
      grid.compareDocumentPosition(remove) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('lets a set that was not applied go on Escape', async () => {
    await mount();
    press('[data-testid="staff-search-keys"] [data-suggestion="FIELD:BARBER"]');
    press('[data-suggestion="BARBER:b-niko"]');
    field().dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }),
    );
    fixture.detectChanges();
    expect(chip('BARBER')).toBeNull();
    expect(el('[data-testid="staff-search-apply"]')).toBeNull();
  });

  it('parks the typed search while a pressed filter’s values are open, and brings it back', async () => {
    await mount();
    press('[data-testid="staff-search-keys"] [data-suggestion="FIELD:BARBER"]');
    press('[data-suggestion="BARBER:b-niko"]');
    applySet();
    type('иван');
    after(100);
    expect(cards()).toHaveLength(1);

    press('[data-testid="staff-search-filter"][data-filter="BARBER"]');
    // The text now narrows the values, which are the page meanwhile.
    expect(field().value).toBe('');
    expect(cards()).toHaveLength(0);
    expect(el('[data-suggestion="BARBER:b-niko"]')).not.toBeNull();

    press('[data-suggestion="BARBER:b-ivan"]');
    applySet();
    expect(field().value).toBe('иван');
    expect(cards()).toHaveLength(2);
  });

  it('keeps the chips in the order their filters were added', async () => {
    await mount();
    // Barber, then When — the reverse of the order the keys are listed in.
    press('[data-testid="staff-search-keys"] [data-suggestion="FIELD:BARBER"]');
    press('[data-suggestion="BARBER:b-niko"]');
    applySet();
    press('[data-suggestion="FIELD:WHEN"]');
    // «Кога» holds one span: a tap applies it.
    press('[data-suggestion^="WHEN:"]');
    expect(chipIds()).toEqual(['BARBER', 'WHEN']);
  });

  it('lets the keys the typed text does not name leave the list, and opens a named key without the text', async () => {
    await mount();
    type('ни');
    after(100);
    expect(el('[data-suggestion^="FIELD:"]')).toBeNull();
    // Untranslated here, a key reads as its catalogue path.
    type('staff.search.key.barber');
    after(100);
    expect(
      all('[data-testid="staff-search-suggestion"]').map((row) =>
        row.getAttribute('data-suggestion'),
      ),
    ).toEqual(['FIELD:BARBER']);
    press('[data-suggestion="FIELD:BARBER"]');
    expect(chip('BARBER')?.getAttribute('aria-expanded')).toBe('true');
    press('[data-suggestion="BARBER:b-niko"]');
    applySet();
    expect(field().value).toBe('');
    expect(cards()).toHaveLength(2);
  });

  it('opens a pressed filter on its held set: ticks to change it, «Приложи» to apply, «Махни филтъра» last', async () => {
    await mount();
    press('[data-testid="staff-search-keys"] [data-suggestion="FIELD:BARBER"]');
    press('[data-suggestion="BARBER:b-niko"]');
    applySet();
    press('[data-testid="staff-search-filter"][data-filter="BARBER"]');
    expect(chip('BARBER')?.getAttribute('aria-expanded')).toBe('true');
    expect(
      el('[data-suggestion="BARBER:b-niko"]')?.getAttribute('aria-pressed'),
    ).toBe('true');
    expect(
      el('[data-suggestion="BARBER:b-ivan"]')?.getAttribute('aria-pressed'),
    ).toBe('false');

    expect(chip('BARBER')?.querySelector('ui-avatar')).toBeNull();
    expect(chip('BARBER')?.textContent).not.toContain('Нико');
    expect(
      el('[data-suggestion="BARBER:b-niko"]')?.querySelectorAll('ui-avatar'),
    ).toHaveLength(1);
    // A second tick joins the set; the values stay until it is applied, and
    // then the chip says both with a group of faces.
    press('[data-suggestion="BARBER:b-ivan"]');
    expect(el('[data-suggestion="REMOVE:BARBER"]')).not.toBeNull();
    expect(chip('BARBER')?.textContent).not.toContain('Иван');
    applySet();
    expect(chip('BARBER')?.textContent).toContain('Нико, Иван');
    expect(
      chip('BARBER')?.querySelectorAll('ui-avatar-group ui-avatar'),
    ).toHaveLength(2);

    // A tick taken off, applied: one barber again.
    press('[data-testid="staff-search-filter"][data-filter="BARBER"]');
    press('[data-suggestion="BARBER:b-ivan"]');
    applySet();
    expect(chip('BARBER')?.textContent).not.toContain('Иван');
    expect(chip('BARBER')?.querySelector('ui-avatar-group')).toBeNull();

    // Every tick off, applied: the filter goes.
    press('[data-testid="staff-search-filter"][data-filter="BARBER"]');
    press('[data-suggestion="BARBER:b-niko"]');
    applySet();
    expect(chip('BARBER')).toBeNull();

    press('[data-suggestion="FIELD:BARBER"]');
    press('[data-suggestion="BARBER:b-niko"]');
    applySet();
    press('[data-testid="staff-search-filter"][data-filter="BARBER"]');
    press('[data-suggestion="REMOVE:BARBER"]');
    expect(chip('BARBER')).toBeNull();
    expect(el('[data-suggestion="FIELD:BARBER"]')).not.toBeNull();
  });

  it('closes a pressed filter’s values on a second press', async () => {
    await mount();
    press('[data-suggestion="BARBER:b-niko"]');
    press('[data-testid="staff-search-filter"][data-filter="BARBER"]');
    expect(el('[data-suggestion="REMOVE:BARBER"]')).not.toBeNull();
    press('[data-testid="staff-search-filter"][data-filter="BARBER"]');
    expect(el('[data-suggestion="REMOVE:BARBER"]')).toBeNull();
    expect(cards()).toHaveLength(2);
  });

  it('adds a value the typed text names, taking the text with it', async () => {
    await mount();
    type('ни');
    after(100);
    press('[data-suggestion="BARBER:b-niko"]');
    expect(chip('BARBER')?.textContent).toContain('Нико');
    expect(field().value).toBe('');
    expect(cards()).toHaveLength(2);
  });

  it('shows the card of keys only while the field has the focus', async () => {
    await mount();
    const card = () => el('.ui-search-field__dropdown');
    expect(card()).not.toBeNull();
    field().blur();
    fixture.detectChanges();
    expect(card()).toBeNull();
    field().focus();
    fixture.detectChanges();
    expect(card()).not.toBeNull();
  });

  it('keeps Escape while a key is open, closing the key, then the card, and lets it reach the sheet after', async () => {
    await mount();
    press('[data-testid="staff-search-keys"] [data-suggestion="FIELD:BARBER"]');
    const escape = () => {
      const event = new KeyboardEvent('keydown', {
        key: 'Escape',
        bubbles: true,
        cancelable: true,
      });
      field().dispatchEvent(event);
      fixture.detectChanges();
      return event;
    };
    escape();
    expect(chip('BARBER')).toBeNull();
    expect(el('[data-testid="staff-search-keys"]')).not.toBeNull();
    expect(store.closeSearch).not.toHaveBeenCalled();
    // The card is the next thing Escape puts away…
    escape();
    expect(el('.ui-search-field__dropdown')).toBeNull();
    expect(store.closeSearch).not.toHaveBeenCalled();
    // …and with nothing open it is the sheet's, which ends the search.
    escape();
    expect(store.closeSearch).toHaveBeenCalled();
  });

  it('keeps the search as a recent when a card is opened, moves the schedule to its day and asks for its sheet, staying open', async () => {
    await mount();
    const picked: string[] = [];
    fixture.debugElement
      .query(By.directive(StaffSearchSheet))
      .componentInstance.visitPicked.subscribe((id: string) => picked.push(id));
    type('иван');
    after(100);
    (cards()[0]?.querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(store.goToDay).toHaveBeenCalledWith(
      LocalDate.addDays(FIXTURE_TODAY, 1),
    );
    expect(picked).toEqual(['a']);
    // The visit's sheet opens OVER the search; closing it comes back here.
    expect(store.closeSearch).not.toHaveBeenCalled();
    expect(loadRecents(localStorage).map((q) => q.searchText)).toEqual([
      'иван',
    ]);
  });

  it('takes the typed text as a chip on the ✓, and on Return, freeing the field', async () => {
    await mount();
    type('иван');
    after(100);
    expect(
      el('[data-testid="staff-search-commit-row"]')?.textContent,
    ).toContain('staff.search.commitText');
    press('button[data-testid="staff-search-commit"]');
    expect(
      all('[data-testid="staff-search-text"]').map((c) =>
        c.textContent?.trim(),
      ),
    ).toEqual(['иван']);
    expect(field().value).toBe('');
    expect(cards()).toHaveLength(2);

    // The next word narrows on top of the chip; Return takes it too.
    type('петров');
    after(100);
    expect(cards()).toHaveLength(1);
    field().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    fixture.detectChanges();
    expect(all('[data-testid="staff-search-text"]')).toHaveLength(2);
    expect(cards()).toHaveLength(1);
    expect(el('button[data-testid="staff-search-commit"]')).toBeNull();
  });

  it('puts a taken text back in the field when its chip is pressed', async () => {
    await mount();
    type('иван');
    after(100);
    press('button[data-testid="staff-search-commit"]');
    press('[data-testid="staff-search-text"]');
    expect(all('[data-testid="staff-search-text"]')).toHaveLength(0);
    expect(field().value).toBe('иван');
    expect(cards()).toHaveLength(2);
  });

  it('keeps the search as a recent on Return, once however often it is pressed', async () => {
    await mount();
    type('мартин');
    after(100);
    const input = el<HTMLInputElement>(
      '[data-testid="staff-search-input"]',
    ) as HTMLInputElement;
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(loadRecents(localStorage)).toHaveLength(1);
  });

  it('keeps a search built from filters as a recent when the ✕ ends it, and an empty one not at all', async () => {
    await mount();
    press('[data-testid="staff-search-input-dismiss"]');
    expect(loadRecents(localStorage)).toEqual([]);
    press('[data-suggestion="BARBER:b-niko"]');
    press('[data-testid="staff-search-input-dismiss"]');
    expect(
      loadRecents(localStorage).map((recent) =>
        recent.searchFilters.map((filter) => filter.searchFilterField),
      ),
    ).toEqual([['BARBER']]);
  });

  it('shows the device’s recents when idle, runs one again, and clears them', async () => {
    localStorage.setItem(
      SEARCH_RECENTS_KEY,
      JSON.stringify([SearchQuery.withText(SearchQuery.empty(), 'мартин')]),
    );
    await mount();
    const recent = el<HTMLButtonElement>(
      '[data-testid="staff-search-recent"]',
    ) as HTMLButtonElement;
    expect(recent.textContent).toContain('мартин');
    // Its heading is a module heading too: the sheet body's
    // `uiHeaderProminence="increased"` reaches it (≙ `.headerProminence`).
    expect(
      el(
        '[data-testid="staff-search-recents"] ui-section-header',
      )?.getAttribute('data-header-prominence'),
    ).toBe('increased');
    recent.click();
    fixture.detectChanges();
    expect(cards()).toHaveLength(1);
    expect(
      el<HTMLInputElement>('[data-testid="staff-search-input"]')?.value,
    ).toBe('мартин');
  });

  it('forgets the recents when cleared', async () => {
    localStorage.setItem(
      SEARCH_RECENTS_KEY,
      JSON.stringify([SearchQuery.withText(SearchQuery.empty(), 'мартин')]),
    );
    await mount();
    el<HTMLButtonElement>(
      '[data-testid="staff-search-clear-recents"]',
    )?.click();
    fixture.detectChanges();
    expect(el('[data-testid="staff-search-recents"]')).toBeNull();
    expect(loadRecents(localStorage)).toEqual([]);
  });

  it('rebuilds the cards when the window is replaced, and says when it is capped', async () => {
    await mount();
    type('иван');
    after(100);
    expect(cards()).toHaveLength(2);
    store.pool.set([visit('d', 'Иван Нов')]);
    store.searchCapped.set(true);
    fixture.detectChanges();
    expect(cards()).toHaveLength(1);
    expect(el('[data-testid="staff-search-footnote"]')?.textContent).toContain(
      'staff.day.searchTruncated',
    );
  });

  it('closes the search when the sheet is dismissed', async () => {
    await mount();
    expect(store.closeSearch).not.toHaveBeenCalled();
    fixture.debugElement
      .query(By.directive(UiModalSheet))
      .triggerEventHandler('dismissed');
    expect(store.closeSearch).toHaveBeenCalledTimes(1);
  });
});
