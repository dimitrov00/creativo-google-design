import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { EnvironmentProviders, Injectable } from '@angular/core';
import {
  Translation,
  TranslocoLoader,
  TranslocoService,
  provideTransloco,
} from '@jsverse/transloco';
import { Observable, of } from 'rxjs';
import {
  APPOINTMENT_READ_PORTS,
  AUTH_SESSION_PORTS,
  ARTICLE_PORTS,
  AVATAR_PORTS,
  CATALOG_PORTS,
  CLOCK_PORTS,
  DEFAULT_LOCATION_PORTS,
  INBOX_PORTS,
  LOCATION_LOAD_PORTS,
  PROFILE_PORTS,
  PROGRAM_IMAGE_RESOLVE_PORTS,
  SHOP_EVENT_BODY_READ_PORTS,
  SHOP_EVENT_READ_PORTS,
} from '@creativo/infrastructure/ports';
import type {
  ShopEvent,
  ShopEventBody,
} from '@creativo/domains/marketing/entities';
import type { ShopLocation } from '@creativo/domains/scheduling/entities';
import type {
  EventsQuery,
  ShopEventReadPorts,
} from '@creativo/domains/marketing/ports';
import {
  LocalDate,
  LocationId,
  Result,
} from '@creativo/domains/foundation/primitives';
import { at, locationFixture } from '@creativo/domains/booking/testing';
import {
  FIXTURE_EVENT_DAY,
  memoryProgramsWorld,
  memoryArticlePorts,
  memoryShopEventBodyReadPorts,
  memoryShopEventReadPorts,
  shopEventOf,
} from '@creativo/domains/marketing/testing';
import {
  FIXTURE_NOW_UTC_MS,
  FIXTURE_TODAY,
  memoryAvatarPorts,
  memoryClockPorts,
  textFixture,
} from '@creativo/domains/contracts/testing';
import { memoryAppointmentReadPorts } from '@creativo/domains/scheduling/testing';
import {
  memoryCatalogReadPorts,
  memoryDefaultLocationPorts,
  memoryLocationLoadPorts,
} from '@creativo/domains/catalog/testing';
import {
  memoryAuthSessionPorts,
  memoryProfilePorts,
} from '@creativo/domains/identity/testing';
import { memoryInboxPorts } from '@creativo/domains/notifications/testing';
import { LanguageService } from '@creativo/features/shell';
import { MarketingEvents } from './marketing-events';

/*
 * Time is pinned: the page's clock is `CLOCK_PORTS` at `FIXTURE_NOW_UTC_MS`
 * (2026-09-28 09:00 in Sofia), and every event sits on a fixed shop day —
 * `FIXTURE_EVENT_DAY` (Monday 2026-10-05) and after for upcoming, a week
 * before `FIXTURE_TODAY` for past. Nothing reads the wall clock.
 */

/** An upcoming event on `FIXTURE_EVENT_DAY` (+ `dayOffset`) at `hh:mm` shop time. */
function event(id: string, dayOffset = 0, hours = 19, minutes = 0): ShopEvent {
  return shopEventOf(id, {
    localDate: LocalDate.addDays(FIXTURE_EVENT_DAY, dayOffset),
    startMinutes: at(hours, minutes),
  });
}

/** The two shops of a multi-shop tenant — «Център» (the default) and «Младост». */
const TWO_SHOPS: readonly ShopLocation[] = [
  locationFixture({ shortName: textFixture('Center', 'Център') }),
  locationFixture({
    id: LocationId.of('loc-mladost'),
    shortName: textFixture('Mladost', 'Младост'),
    sortOrder: 1,
  }),
];

/** A past event — a week before `FIXTURE_TODAY`, 19:00 shop time. */
function pastEvent(id: string): ShopEvent {
  return shopEventOf(id, { localDate: LocalDate.addDays(FIXTURE_TODAY, -7) });
}

@Injectable()
class TestTranslationLoader implements TranslocoLoader {
  getTranslation(): Observable<Translation> {
    return of({});
  }
}

function provideTestI18n(): EnvironmentProviders[] {
  return provideTransloco({
    config: {
      availableLangs: ['bg', 'en'],
      defaultLang: 'en',
      fallbackLang: 'en',
      missingHandler: { logMissingKey: false },
    },
    loader: TestTranslationLoader,
  });
}

/**
 * The page's read over the memory double (which splits the seeded events on
 * the query's instant, as the adapter's `utcEpochMs` range does), every
 * query it makes recorded in `asked`.
 */
function recordedEventReads(
  events: readonly ShopEvent[],
  asked: EventsQuery[],
): ShopEventReadPorts {
  const reads = memoryShopEventReadPorts(memoryProgramsWorld({ events }));
  return {
    observeEvents: (query) => {
      asked.push(query);
      return reads.observeEvents(query);
    },
  };
}

async function configure(
  upcoming: readonly ShopEvent[],
  past: readonly ShopEvent[] = [],
  asked: EventsQuery[] = [],
  shops: readonly ShopLocation[] = [locationFixture()],
  eventBodies: readonly ShopEventBody[] = [],
): Promise<ComponentFixture<MarketingEvents>> {
  await TestBed.configureTestingModule({
    imports: [MarketingEvents],
    providers: [
      provideRouter([]),
      ...provideTestI18n(),
      { provide: ARTICLE_PORTS, useValue: memoryArticlePorts() },
      {
        provide: SHOP_EVENT_READ_PORTS,
        useValue: recordedEventReads([...upcoming, ...past], asked),
      },
      // The descriptions, read when an event is opened.
      {
        provide: SHOP_EVENT_BODY_READ_PORTS,
        useValue: memoryShopEventBodyReadPorts(
          memoryProgramsWorld({ eventBodies }),
        ),
      },
      // A description's pictures, by id.
      {
        provide: PROGRAM_IMAGE_RESOLVE_PORTS,
        useValue: {
          resolveProgramImage: async (programId: string, imageId: string) =>
            Result.ok(`https://media.test/${programId}/${imageId}`),
        },
      },
      // The catalogue's ACTIVE shops, which a row names at a multi-shop tenant.
      {
        provide: CATALOG_PORTS,
        useValue: memoryCatalogReadPorts({ locations: shops }),
      },
      { provide: CLOCK_PORTS, useValue: memoryClockPorts(FIXTURE_NOW_UTC_MS) },
      // An anonymous visitor: the session double's default principal.
      { provide: AUTH_SESSION_PORTS, useValue: memoryAuthSessionPorts() },
      // The shared header's account circle reads its photo off the
      // session identity — no avatar for an anonymous visitor.
      { provide: AVATAR_PORTS, useValue: memoryAvatarPorts() },
      // The shared session model behind that chrome reads the profile.
      { provide: PROFILE_PORTS, useValue: memoryProfilePorts(new Map()) },
      // …and its menu counts upcoming visits.
      {
        // The shell menu's notifications row reads the inbox.
        provide: INBOX_PORTS,
        useValue: memoryInboxPorts(new Map()),
      },
      {
        provide: APPOINTMENT_READ_PORTS,
        useValue: memoryAppointmentReadPorts([]),
      },
      // …and its schedule row names the default location's shop day.
      {
        provide: LOCATION_LOAD_PORTS,
        useValue: memoryLocationLoadPorts(
          memoryProgramsWorld({ locations: [locationFixture()] }),
        ),
      },
      {
        provide: DEFAULT_LOCATION_PORTS,
        useValue: memoryDefaultLocationPorts(),
      },
    ],
  }).compileComponents();

  return TestBed.createComponent(MarketingEvents);
}

describe('MarketingEvents', () => {
  it('defaults to the Upcoming tab and shows its empty state with an Instagram fallback', async () => {
    const fixture = await configure([]);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const host: HTMLElement = fixture.nativeElement;
    expect(host.querySelector('[data-testid="events-empty"]')).not.toBeNull();
    expect(
      host.querySelector('[data-testid="events-empty"] a[href*="instagram"]'),
    ).not.toBeNull();
    // The design system's empty state (≙ ContentUnavailableView): the
    // action stands apart from the copy as its `uiActions`.
    expect(
      host.querySelector(
        '[data-testid="events-empty"] ui-empty-state a[uiactions]',
      ),
    ).not.toBeNull();
    // Its description under the headline is secondary ink, as careers' is.
    expect(
      host
        .querySelector('[data-testid="events-empty"] ui-empty-state p[uitext]')
        ?.getAttribute('data-foreground-style'),
    ).toBe('secondary');
  });

  it('lists upcoming events on the default tab', async () => {
    const fixture = await configure([event('event_1')]);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const host: HTMLElement = fixture.nativeElement;
    const list = host.querySelector('[data-testid="events-list"]');
    expect(list?.querySelectorAll('button[uilistrow]').length).toBe(1);
  });

  it('switches to the Past tab and re-queries, with no Instagram fallback in its empty state', async () => {
    const asked: EventsQuery[] = [];
    const fixture = await configure([], [], asked);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const host: HTMLElement = fixture.nativeElement;
    (
      host.querySelector('[data-testid="events-tab-past"]') as HTMLButtonElement
    ).click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(host.querySelector('[data-testid="events-empty"]')).not.toBeNull();
    expect(
      host.querySelector('[data-testid="events-empty"] a[href*="instagram"]'),
    ).toBeNull();
    expect(
      host
        .querySelector('[data-testid="events-empty"] ui-empty-state p[uitext]')
        ?.getAttribute('data-foreground-style'),
    ).toBe('secondary');
    // The past tab re-queries the other side of the same pinned now.
    expect(asked).toEqual([
      { nowUtcMs: FIXTURE_NOW_UTC_MS, upcoming: true },
      { nowUtcMs: FIXTURE_NOW_UTC_MS, upcoming: false },
    ]);
  });

  it('lists past events on the Past tab, split on the pinned now', async () => {
    const fixture = await configure([event('event_1')], [pastEvent('event_0')]);
    const host = await render(fixture, 'en');
    expect(rowDates(host)).toEqual(['Mon, Oct 5, 19:00']);
    (
      host.querySelector('[data-testid="events-tab-past"]') as HTMLButtonElement
    ).click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(rowDates(host)).toEqual(['Mon, Sep 21, 19:00']);
  });

  // Flip 4, F4-11: a row's date is the shop's wall clock as stored, in the
  // active language. The expected strings are the legacy formatter's own
  // output for the same events (its zoned `toLocaleString` with these
  // options, run once before the flip), so the pins prove fidelity.
  it("formats each row's date from the shop wall clock in en", async () => {
    const host = await render(
      await configure([event('event_1'), event('event_2', 1, 9, 5)]),
      'en',
    );

    expect(rowDates(host)).toEqual(['Mon, Oct 5, 19:00', 'Tue, Oct 6, 09:05']);
  });

  it("formats each row's date from the shop wall clock in bg", async () => {
    const host = await render(
      await configure([event('event_1'), event('event_2', 1, 9, 5)]),
      'bg',
    );

    expect(rowDates(host)).toEqual(['пн, 5.10, 19:00', 'вт, 6.10, 09:05']);
  });

  // OR-37: at a multi-shop tenant a row names the shop its event is at; an
  // event at no shop keeps the date alone.
  it('names the shop after the date at a multi-shop tenant', async () => {
    const atMladost = shopEventOf('event_1', {
      localDate: FIXTURE_EVENT_DAY,
      locationId: LocationId.of('loc-mladost'),
    });
    const host = await render(
      await configure(
        [atMladost, event('event_2', 1, 9, 5)],
        [],
        [],
        TWO_SHOPS,
      ),
      'bg',
    );

    expect(rowDates(host)).toEqual([
      'пн, 5.10, 19:00 · Младост',
      'вт, 6.10, 09:05',
    ]);
  });

  it('prints the date alone at a one-shop tenant, the event at that shop', async () => {
    const atCenter = shopEventOf('event_1', {
      localDate: FIXTURE_EVENT_DAY,
      locationId: LocationId.of('loc-center'),
    });
    const host = await render(await configure([atCenter]), 'en');

    expect(rowDates(host)).toEqual(['Mon, Oct 5, 19:00']);
  });

  /** The page with its first event tapped, and its description answered. */
  async function openFirstEvent(
    fixture: ComponentFixture<MarketingEvents>,
  ): Promise<HTMLElement> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    host.querySelector<HTMLElement>('[data-testid="events-event"]')?.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return host;
  }

  it('opens an event’s sheet on its words, when it is and the ways to answer', async () => {
    const fixture = await configure([
      {
        ...event('event_1'),
        title: textFixture('Open Chair Day', 'Ден на отворените столове'),
        description: textFixture('Walk-in trims', 'Подстригвания'),
      },
    ]);
    const host = await openFirstEvent(fixture);

    const sheet = host.querySelector('[data-testid="contact-sheet"]');
    expect(sheet?.querySelector('h2')?.textContent?.trim()).toBe(
      'Open Chair Day',
    );
    // The row's own date line, whole.
    expect(
      sheet
        ?.querySelector('[data-testid="contact-sheet-when"]')
        ?.textContent?.trim(),
    ).toBe(
      host
        .querySelector('[data-testid="events-event"] [uifont="footnote"]')
        ?.textContent?.trim(),
    );
    expect(
      sheet
        ?.querySelector('[data-testid="contact-sheet-summary"]')
        ?.textContent?.trim(),
    ).toBe('Walk-in trims');
    expect(host.querySelector('[data-testid="contact-sheet-body"]')).toBeNull();
  });

  it('draws the opened event’s description, read then, with its pictures', async () => {
    const stored = event('event_1');
    const fixture = await configure(
      [stored],
      [],
      [],
      [locationFixture()],
      [
        {
          id: stored.id,
          body: textFixture(
            '# What happens\n\n![The chair](act-0123_1600x900)',
            '# Какво ще има\n\n![Столът](act-0123_1600x900)',
          ),
        },
      ],
    );
    const host = await openFirstEvent(fixture);

    const body = host.querySelector('[data-testid="contact-sheet-body"]');
    expect(body?.querySelector('[role="heading"]')?.textContent?.trim()).toBe(
      'What happens',
    );
    expect(body?.querySelector('img')?.getAttribute('src')).toBe(
      `https://media.test/${stored.id}/act-0123_1600x900`,
    );
  });
});

/**
 * Renders in `lang`. The shell's language service applies its own default
 * (`bg`) when the chrome first creates it — in the app, long before a row
 * arrives; here the memory read answers in the same pass — so it is booted
 * first and the visitor's language is applied after it.
 */
async function render(
  fixture: ComponentFixture<MarketingEvents>,
  lang: 'en' | 'bg',
): Promise<HTMLElement> {
  TestBed.inject(LanguageService);
  TestBed.inject(TranslocoService).setActiveLang(lang);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture.nativeElement;
}

/** Each listed row's formatted date, in order. */
function rowDates(host: HTMLElement): string[] {
  return Array.from(
    host.querySelectorAll(
      '[data-testid="events-list"] button[uilistrow] [uifont="footnote"]',
    ),
    (cell) => cell.textContent?.trim() ?? '',
  );
}
