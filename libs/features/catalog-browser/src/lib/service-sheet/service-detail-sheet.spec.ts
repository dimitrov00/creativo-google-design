import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  ApplicationRef,
  Component,
  type Provider,
  signal,
  type Type,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import {
  Translation,
  TranslocoLoader,
  provideTransloco,
} from '@jsverse/transloco';
import { Injectable } from '@angular/core';
import { Observable, of } from 'rxjs';
import {
  CATALOG_PORTS,
  FEEDBACK_CALL_PORTS,
  MEDIA_RESOLVE_PORTS,
  SERVICE_GALLERY_READ_PORTS,
} from '@creativo/infrastructure/ports';
import { ServiceDetailSheetComponent } from './service-detail-sheet';
import { ServiceRatings } from './service-ratings';
import { UiChoiceMenu } from '@creativo/ui/selection-and-input';
import {
  CompositionKind,
  ServiceComposition,
  ServicePhotoLifecycle,
  VariantIcon,
} from '@creativo/domains/catalog/components';
import type { Service } from '@creativo/domains/catalog/entities';
import { RepositoryError } from '@creativo/domains/contracts/errors';
import {
  BarberId,
  Currency,
  CustomerId,
  Result,
  ServiceId,
  ServicePhotoId,
  ServiceVariantId,
} from '@creativo/domains/foundation/primitives';
import {
  cents,
  duration,
  serviceFixture,
  termsFixture,
  performersOf,
} from '@creativo/domains/booking/testing';
import {
  memoryCatalogReadPorts,
  memoryServiceGalleryReadPorts,
  servicePhotoFixture,
} from '@creativo/domains/catalog/testing';
import {
  FIXTURE_NOW_UTC_MS,
  memoryMediaResolvePorts,
} from '@creativo/domains/contracts/testing';
import type { BarberVm, ServiceVm } from '../content/catalog.vm';

const bg: Translation = {
  landing: {
    services: {
      from: 'от',
      book: 'Запази час',
      bookService: 'Запази {{service}}',
      variantsLabel: 'Опции',
      includesLabel: 'Включва',
      whoLabel: 'Кой и цена',
      priceList: 'Ценоразпис',
      allBarbers: 'Всички бръснари',
      nBarbers: '{{count}} бръснари',
      openService: 'Отвори {{service}}',
      bookWithBarber: 'Запази при {{barber}}',
      bookServiceWith: 'Запази {{service}} при {{barber}}',
      goToPhoto: 'Снимка {{index}}',
      savings: 'Спестяваш {{amount}}',
      bundle: 'Пакет',
      durationLabel: 'мин',
      offeredBy: 'Услуги при {{barber}}',
    },
    nav: { close: 'Затвори', back: 'Назад' },
  },
  marketing: {
    servicesPage: { galleryLabel: 'Галерия' },
    gallery: { gridView: 'Решетка', carouselView: 'Лента' },
  },
};

@Injectable()
class Loader implements TranslocoLoader {
  getTranslation(): Observable<Translation> {
    return of(bg);
  }
}

const SERVICE: ServiceVm = {
  id: ServiceId.of('svc-classic-cut'),
  compositionKind: CompositionKind.Single,
  name: { en: 'Classic cut', bg: 'Класическа подстрижка' },
  description: { en: 'A precise cut.', bg: 'Прецизна подстрижка.' },
  variants: [],
  offerings: [
    {
      barberId: BarberId.of('ivan'),
      base: {
        priceCents: cents(1450),
        currency: Currency.EUR,
        minutes: duration(35),
      },
    },
  ],
  upsellOnly: false,
  gallery: [],
  currency: Currency.EUR,
  priceFromCents: cents(1450),
  cardPrice: { cheapestCents: cents(1450), spread: false },
  minutesRange: { min: duration(35), max: duration(35) },
};

const BARBERS: readonly BarberVm[] = [
  {
    id: BarberId.of('ivan'),
    name: { en: 'Ivan Kolev', bg: 'Иван Колев' },
    title: { en: 'Chief barber', bg: 'Главен бръснар' },
    bio: { en: 'Twelve years.', bg: 'Дванадесет години.' },
    avatarSrc: 'https://example.test/barbers/ivan.jpg',
    hasAvatar: true,
    objectPosition: '50% 25%',
    specialty: { en: 'Scissors', bg: 'Ножица' },
    gallery: [],
  },
];

/** A host that overrides the docked action, exactly as onboarding does. */
@Component({
  imports: [ServiceDetailSheetComponent],
  template: `
    <cr-service-detail-sheet [service]="service()" [barbers]="barbers()">
      <button sheet-actions type="button" data-testid="host-action">
        Избери
      </button>
    </cr-service-detail-sheet>
  `,
})
class OverridingHost {
  readonly service = signal(SERVICE);
  readonly barbers = signal(BARBERS);
}

/** A host that projects nothing — the marketing default should stand in. */
@Component({
  imports: [ServiceDetailSheetComponent],
  template: `<cr-service-detail-sheet
    [service]="service()"
    [barbers]="barbers()"
  />`,
})
class DefaultHost {
  readonly service = signal(SERVICE);
  readonly barbers = signal(BARBERS);
}

/**
 * The stored twin of a fixture view model — the catalogue entity the sheet
 * asks `CatalogPricingSystem` about (performers, the bundle saving): Ivan
 * offers it at `priceCents` / `minutes`, which are also its own terms.
 */
function stored(
  id: string,
  priceCents: number,
  minutes: number,
  parts: readonly string[] = [],
): Service {
  const terms = termsFixture(priceCents, minutes);
  return serviceFixture({
    id: ServiceId.of(id),
    ...terms,
    offerings: [{ barberId: BarberId.of('ivan'), overrides: [], ...terms }],
    ...(parts.length > 0
      ? ServiceComposition.bundle(parts.map((part) => ServiceId.of(part)))
      : ServiceComposition.single()),
  });
}

/** The live catalogue behind the fixtures below — their entity twins. */
const CATALOG: readonly Service[] = [
  stored('svc-classic-cut', 1450, 35),
  stored('svc-shave', 1200, 25),
  stored('svc-full-care', 2150, 55, ['svc-classic-cut', 'svc-shave']),
  stored('svc-wash', 110, 10),
  stored('svc-trim', 220, 15),
  stored('svc-wash-trim', 330, 25, ['svc-wash', 'svc-trim']),
];

async function render(host: Type<unknown>, extra: readonly Provider[] = []) {
  await TestBed.configureTestingModule({
    imports: [host],
    providers: [
      ...extra,
      provideRouter([]),
      {
        provide: CATALOG_PORTS,
        useValue: memoryCatalogReadPorts({
          services: CATALOG,
          barbers: performersOf(CATALOG),
        }),
      },
      { provide: MEDIA_RESOLVE_PORTS, useValue: memoryMediaResolvePorts() },
      ...provideTransloco({
        config: {
          availableLangs: ['bg', 'en'],
          defaultLang: 'bg',
          fallbackLang: 'bg',
          missingHandler: { logMissingKey: false },
        },
        loader: Loader,
      }),
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(host);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('ServiceDetailSheetComponent — the [sheet-actions] contract', () => {
  it('falls back to the marketing Book CTA when a host projects nothing', async () => {
    const host = await render(DefaultHost);
    const cta = host.querySelector('[data-testid="catalog-sheet-book"]');
    expect(cta).not.toBeNull();
    expect(cta?.getAttribute('href')).toBe('/book?service=svc-classic-cut');
    // Chained projection: the fallback has to reach the INNER sheet's
    // docked bar, not just render somewhere in the composite.
    expect(cta?.closest('ui-sheet-action-bar')).not.toBeNull();
  });

  it('lets a host replace the docked action entirely', async () => {
    const host = await render(OverridingHost);
    const own = host.querySelector('[data-testid="host-action"]');
    expect(own).not.toBeNull();
    expect(own?.closest('ui-sheet-action-bar')).not.toBeNull();
    // The default must be GONE, not stacked underneath it.
    expect(host.querySelector('[data-testid="catalog-sheet-book"]')).toBeNull();
  });

  it('renders the same body for both hosts — only the action differs', async () => {
    const withOverride = await render(OverridingHost);
    const overrideText = withOverride.textContent ?? '';
    TestBed.resetTestingModule();
    const withDefault = await render(DefaultHost);
    const defaultText = withDefault.textContent ?? '';

    for (const shared of ['Класическа подстрижка', 'Иван Колев']) {
      expect(overrideText).toContain(shared);
      expect(defaultText).toContain(shared);
    }
  });
});

describe('Service ratings filter', () => {
  it('only reads on expansion and drops the barber filter when it no longer applies', async () => {
    const calls: unknown[] = [];
    TestBed.configureTestingModule({
      imports: [ServiceRatings],
      providers: [
        {
          provide: FEEDBACK_CALL_PORTS,
          useValue: {
            readServiceRatings: async (params: unknown) => {
              calls.push(params);
              return Result.ok({ buckets: [0, 0, 0, 0, 0], latest: null });
            },
          },
        },
        ...provideTransloco({
          config: {
            defaultLang: 'bg',
            availableLangs: ['bg', 'en'],
            missingHandler: { logMissingKey: false },
          },
          loader: Loader,
        }),
      ],
    });
    const fixture = TestBed.createComponent(ServiceRatings);
    const host: HTMLElement = fixture.nativeElement;
    const serviceId = SERVICE.id;
    const ivan = BARBERS[0];
    if (!ivan) throw new Error('Missing fixture barber');
    const niko = {
      ...ivan,
      id: BarberId.of('niko'),
      name: { bg: 'Нико', en: 'Niko' },
      avatarSrc: '',
    };
    fixture.componentRef.setInput('serviceId', serviceId);
    fixture.componentRef.setInput('allLabel', 'Всички');
    fixture.componentRef.setInput('performers', [
      { barber: ivan },
      { barber: niko },
    ]);
    await fixture.whenStable();
    expect(calls).toEqual([]);
    host
      .querySelector<HTMLButtonElement>('[data-testid="ratings-open"]')
      ?.click();
    await fixture.whenStable();
    expect(calls).toEqual([{ serviceId, barberId: null }]);
    const menu: UiChoiceMenu = fixture.debugElement.query(
      By.directive(UiChoiceMenu),
    ).componentInstance;
    expect(menu.uiOptions().map((option) => option.avatarSrc)).toEqual([
      undefined,
      ivan.avatarSrc,
      null,
    ]);
    const filterFaces = () =>
      host.querySelectorAll('[data-testid="ratings-barber"] ui-avatar');
    expect(filterFaces()).toHaveLength(0);
    menu.uiPicked.emit(niko.id);
    await fixture.whenStable();
    expect(calls.at(-1)).toEqual({ serviceId, barberId: niko.id });
    expect(filterFaces()).toHaveLength(1);
    fixture.componentRef.setInput('performers', [{ barber: ivan }]);
    await fixture.whenStable();
    expect(host.querySelector('ui-choice-menu')).toBeNull();
    expect(calls.at(-1)).toEqual({ serviceId, barberId: null });
  });
});

/*
 * THE ACCENT LAW ON THE SHEET'S HEAD (2026-09-29): one orange; colour is a
 * shape, words are ink. A bundle's mark and its saving wear the accent as
 * THINGS — a wash capsule led by an accent glyph — and never as tinted
 * small words.
 */
const SHAVE: ServiceVm = {
  ...SERVICE,
  id: ServiceId.of('svc-shave'),
  name: { en: 'Shave', bg: 'Бръснене' },
  offerings: [
    {
      barberId: BarberId.of('ivan'),
      base: {
        priceCents: cents(1200),
        currency: Currency.EUR,
        minutes: duration(25),
      },
    },
  ],
  priceFromCents: cents(1200),
  cardPrice: { cheapestCents: cents(1200), spread: false },
  minutesRange: { min: duration(25), max: duration(25) },
};

const BUNDLE: ServiceVm = {
  ...SERVICE,
  id: ServiceId.of('svc-full-care'),
  compositionKind: CompositionKind.Bundle,
  name: { en: 'Full care', bg: 'Пълна грижа' },
  includes: [ServiceId.of('svc-classic-cut'), ServiceId.of('svc-shave')],
  offerings: [
    {
      barberId: BarberId.of('ivan'),
      base: {
        priceCents: cents(2150),
        currency: Currency.EUR,
        minutes: duration(55),
      },
    },
  ],
  priceFromCents: cents(2150),
  cardPrice: { cheapestCents: cents(2150), spread: false },
  minutesRange: { min: duration(55), max: duration(55) },
};

@Component({
  imports: [ServiceDetailSheetComponent],
  template: `<cr-service-detail-sheet
    [service]="service()"
    [barbers]="barbers()"
    [catalogServices]="catalog()"
  />`,
})
class BundleHost {
  readonly service = signal(BUNDLE);
  readonly barbers = signal(BARBERS);
  readonly catalog = signal<readonly ServiceVm[]>([SERVICE, SHAVE, BUNDLE]);
}

const WASH: ServiceVm = {
  ...SERVICE,
  id: ServiceId.of('svc-wash'),
  name: { en: 'Wash', bg: 'Измиване' },
  offerings: [
    {
      barberId: BarberId.of('ivan'),
      base: {
        priceCents: cents(110),
        currency: Currency.EUR,
        minutes: duration(10),
      },
    },
  ],
  priceFromCents: cents(110),
  cardPrice: { cheapestCents: cents(110), spread: false },
  minutesRange: { min: duration(10), max: duration(10) },
};

const TRIM: ServiceVm = {
  ...SERVICE,
  id: ServiceId.of('svc-trim'),
  name: { en: 'Trim', bg: 'Оформяне' },
  offerings: [
    {
      barberId: BarberId.of('ivan'),
      base: {
        priceCents: cents(220),
        currency: Currency.EUR,
        minutes: duration(15),
      },
    },
  ],
  priceFromCents: cents(220),
  cardPrice: { cheapestCents: cents(220), spread: false },
  minutesRange: { min: duration(15), max: duration(15) },
};

const WASH_TRIM: ServiceVm = {
  ...SERVICE,
  id: ServiceId.of('svc-wash-trim'),
  compositionKind: CompositionKind.Bundle,
  name: { en: 'Wash and trim', bg: 'Измиване и оформяне' },
  includes: [ServiceId.of('svc-wash'), ServiceId.of('svc-trim')],
  offerings: [
    {
      barberId: BarberId.of('ivan'),
      base: {
        priceCents: cents(330),
        currency: Currency.EUR,
        minutes: duration(25),
      },
    },
  ],
  priceFromCents: cents(330),
  cardPrice: { cheapestCents: cents(330), spread: false },
  minutesRange: { min: duration(25), max: duration(25) },
};

@Component({
  imports: [ServiceDetailSheetComponent],
  template: `<cr-service-detail-sheet
    [service]="service()"
    [barbers]="barbers()"
    [catalogServices]="catalog()"
  />`,
})
class ExactSumBundleHost {
  readonly service = signal(WASH_TRIM);
  readonly barbers = signal(BARBERS);
  readonly catalog = signal<readonly ServiceVm[]>([WASH, TRIM, WASH_TRIM]);
}

describe('ServiceDetailSheetComponent — a bundle under the accent law', () => {
  const byId = (host: HTMLElement, id: string): HTMLElement | null =>
    host.querySelector(`[data-testid="${id}"]`);

  it('marks a bundle with the accent capsule, its glyph drawn by the badge itself', async () => {
    const host = await render(BundleHost);
    const mark = byId(host, 'catalog-sheet-bundle');
    expect(mark?.classList.contains('ui-badge')).toBe(true);
    expect(mark?.getAttribute('data-tone')).toBe('accent');
    expect(mark?.textContent?.trim()).toBe('Пакет');
    // ONE glyph grammar: the badge's own, never a hand-projected icon.
    const glyphs = mark?.querySelectorAll('ui-icon') ?? [];
    expect(glyphs).toHaveLength(1);
    expect(glyphs[0]?.classList.contains('ui-badge__glyph')).toBe(true);
    expect(glyphs[0]?.getAttribute('data-name')).toBe('service.bundle');
  });

  it('states the saving as an accent capsule led by the price tag, its words in ink', async () => {
    const host = await render(BundleHost);
    const saving = byId(host, 'catalog-sheet-savings');
    expect(saving?.classList.contains('ui-badge')).toBe(true);
    expect(saving?.getAttribute('data-tone')).toBe('accent');
    expect(saving?.getAttribute('data-prominence')).toBe('standard');
    // 14,50 + 12,00 apart, 21,50 together.
    expect(saving?.textContent?.replace(/[\u202f\u00a0]/g, ' ').trim()).toBe(
      'Спестяваш 5,00 €',
    );
    const glyph = saving?.querySelector('ui-icon');
    expect(glyph?.classList.contains('ui-badge__glyph')).toBe(true);
    expect(glyph?.getAttribute('data-name')).toBe('promo.sum');
    expect(glyph?.getAttribute('aria-hidden')).toBe('true');
    // On a line of its own, UNDER the two facts: beside them it ran past
    // a 330 phone and every fact on the row wrapped.
    const facts = byId(host, 'catalog-sheet-facts');
    expect(facts?.getAttribute('data-axis')).toBe('horizontal');
    expect(facts?.childElementCount).toBe(2);
    expect(facts?.contains(saving ?? null)).toBe(false);
    expect(facts?.nextElementSibling).toBe(saving);
    expect(saving?.parentElement?.getAttribute('data-axis')).toBe('vertical');
    // No tinted small words anywhere in the head.
    expect(saving?.hasAttribute('data-foreground-style')).toBe(false);
    expect(
      host.querySelector(
        '[data-foreground-style="accent"]:not(ui-icon), [data-foreground-style="promo"]:not(ui-icon)',
      ),
    ).toBeNull();
  });

  it('says nothing of a saving, and draws no mark, on a single service', async () => {
    const host = await render(DefaultHost);
    expect(byId(host, 'catalog-sheet-bundle')).toBeNull();
    expect(byId(host, 'catalog-sheet-savings')).toBeNull();
  });

  it('lists the bundle’s members as rows a tap away', async () => {
    const host = await render(BundleHost);
    expect(byId(host, 'service-row-svc-classic-cut')).not.toBeNull();
    expect(byId(host, 'service-row-svc-shave')).not.toBeNull();
  });

  // DEP-10: the saving is whole cents. 1,10 + 2,20 apart and 3,30 together
  // saves nothing — the float sum (3.3000000000000003) printed a
  // «Спестяваш 0,00 €» capsule.
  it('says nothing of a saving on a bundle priced exactly at its members’ sum', async () => {
    const host = await render(ExactSumBundleHost);
    expect(byId(host, 'catalog-sheet-bundle')).not.toBeNull();
    expect(byId(host, 'catalog-sheet-savings')).toBeNull();
  });
});

/*
 * PASS D, DEP-19: the sheet words a price in the service's STORED currency.
 * The retired formatter hard-coded EUR, so an EUR service reads exactly as
 * before and a BGN-priced one now prints its own «лв.» (was «€»).
 */
@Component({
  imports: [ServiceDetailSheetComponent],
  template: `<cr-service-detail-sheet
    [service]="service()"
    [barbers]="barbers()"
  />`,
})
class BgnHost {
  readonly service = signal<ServiceVm>({ ...SERVICE, currency: Currency.BGN });
  readonly barbers = signal(BARBERS);
}

describe('ServiceDetailSheetComponent — prices in the stored currency (DEP-19)', () => {
  const fromPrice = (host: HTMLElement): string | undefined =>
    host
      .querySelector('.service-sheet__summary-price')
      ?.textContent?.replace(/[\u202f\u00a0]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  it('words an EUR service’s "from" price exactly as before', async () => {
    const host = await render(DefaultHost);
    expect(fromPrice(host)).toBe('от 14,50 €');
  });

  it('words a BGN-priced service in its own currency', async () => {
    const host = await render(BgnHost);
    expect(fromPrice(host)).toBe('от 14,50 лв.');
  });
});

describe('ServiceDetailSheetComponent — inks said on the words', () => {
  it('says the price’s weight and ink on the price itself', async () => {
    const host = await render(DefaultHost);
    const price = host.querySelector('.service-sheet__summary-price');
    expect(price?.getAttribute('data-weight')).toBe('semibold');
    expect(price?.getAttribute('data-foreground-style')).toBe('primary');
  });

  it('keeps each performer’s price in the row’s ink: it is the row’s figure', async () => {
    const host = await render(DefaultHost);
    const cards = host.querySelectorAll('button.service-performer-card');
    expect(cards.length).toBeGreaterThan(0);
    for (const card of cards) {
      expect(card.hasAttribute('role')).toBe(false);
      expect(
        card.querySelectorAll('ui-avatar[aria-hidden="true"]'),
      ).toHaveLength(1);
    }
    // The grid reads first; the toggle turns it into the list's rows.
    host
      .querySelector<HTMLButtonElement>(
        '[data-testid="catalog-sheet-performers-view"]',
      )
      ?.click();
    TestBed.inject(ApplicationRef).tick();
    const rows = host.querySelectorAll('button.service-performer');
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(row.hasAttribute('role')).toBe(false);
      expect(
        row.querySelectorAll('ui-avatar[aria-hidden="true"]'),
      ).toHaveLength(1);
      expect(row.getAttribute('data-trailing-prominence')).toBe('primary');
      expect(
        row.querySelector(':scope > [uitrailing].service-performer__price'),
      ).not.toBeNull();
    }
  });

  it('keeps no ink, no weight and no entrance of its own in its sheet', () => {
    const css = readFileSync(
      resolve(__dirname, 'service-detail-sheet.css'),
      'utf8',
    ).replace(/\/\*[\s\S]*?\*\//g, '');
    expect(css).not.toMatch(
      /\bcolor:|font-weight|animation|ui-modal-sheet|\.ui-/,
    );
  });
});

/** A bundle with options: every module of the sheet is on screen. */
@Component({
  imports: [ServiceDetailSheetComponent],
  template: `<cr-service-detail-sheet
    [service]="service()"
    [barbers]="barbers()"
    [catalogServices]="catalog()"
  />`,
})
class EveryModuleHost {
  readonly service = signal<ServiceVm>({
    ...BUNDLE,
    variants: [
      {
        id: ServiceVariantId.of('long'),
        name: { en: 'Long hair', bg: 'Дълга коса' },
        variantIcon: VariantIcon.Length,
      },
    ],
  });
  readonly barbers = signal(BARBERS);
  readonly catalog = signal<readonly ServiceVm[]>([SERVICE, SHAVE, BUNDLE]);
}

describe('ServiceDetailSheetComponent — the module heads (client card #10, R13)', () => {
  const heads = (host: HTMLElement): HTMLElement[] =>
    Array.from(
      host.querySelectorAll<HTMLElement>(
        '.service-sheet__details ui-section-header',
      ),
    );

  it('heads «Опции», «Включва» and «Кой и цена» as section headers at increased prominence, said once on their container', async () => {
    const host = await render(EveryModuleHost);
    const container = host.querySelector('.service-sheet__details');
    expect(container?.hasAttribute('uiheaderprominence')).toBe(true);
    expect(
      heads(host).map((head) => [
        head.querySelector(':scope > [uititle]')?.textContent?.trim(),
        head.getAttribute('data-header-prominence'),
      ]),
    ).toEqual([
      ['Опции', 'increased'],
      ['Включва', 'increased'],
      ['Кой и цена', 'increased'],
    ]);
    // No head names its own prominence: the container says it once.
    for (const head of heads(host)) {
      expect(head.hasAttribute('uiheaderprominence')).toBe(false);
    }
    // The regions keep their names.
    for (const [region, title] of [
      ['.service-sheet__includes', 'service-includes-title'],
      ['.service-performers', 'service-performers-title'],
    ] as const) {
      expect(host.querySelector(region)?.getAttribute('aria-labelledby')).toBe(
        title,
      );
      expect(
        host.querySelector(`#${title}`)?.closest('ui-section-header'),
      ).not.toBeNull();
    }
  });

  it('makes the view toggle the heading’s one action: plain, small, icon-only, and it still flips the reading', async () => {
    const host = await render(EveryModuleHost);
    const toggle = host.querySelector<HTMLButtonElement>(
      '[data-testid="catalog-sheet-performers-view"]',
    );
    expect(toggle?.hasAttribute('uisectionaction')).toBe(true);
    expect(toggle?.closest('ui-section-header')).toBe(
      host.querySelector('#service-performers-title')?.parentElement,
    );
    expect(toggle?.getAttribute('data-ui-context')).toBe('sectionHeader');
    expect(toggle?.getAttribute('data-button-style')).toBe('plain');
    expect(toggle?.getAttribute('data-control-size')).toBe('small');
    expect(toggle?.hasAttribute('data-icon-only')).toBe(true);
    // The grid reads first; the action turns it into the list's rows.
    expect(host.querySelector('button.service-performer')).toBeNull();
    toggle?.click();
    TestBed.inject(ApplicationRef).tick();
    expect(host.querySelector('button.service-performer')).not.toBeNull();
  });
});

/*
 * THE SHOP'S OWN GALLERY (`docs/designs/catalogue-editor.md` «Gallery»):
 * the photos the shop published for the service lead the sheet's gallery,
 * the editorial art follows them; a read that fails leaves the art alone.
 */
const ART = ['/work/art-1.jpg', '/work/art-2.jpg'] as const;

/** A host whose service carries editorial art. */
@Component({
  imports: [ServiceDetailSheetComponent],
  template: `<cr-service-detail-sheet
    [service]="service()"
    [barbers]="barbers()"
  />`,
})
class ArtHost {
  readonly service = signal<ServiceVm>({ ...SERVICE, gallery: ART });
  readonly barbers = signal(BARBERS);
}

/** A published photo of the classic cut at place `sortOrder`. */
function cutPhoto(id: string, sortOrder: number) {
  return servicePhotoFixture({
    id: ServicePhotoId.of(id),
    serviceId: SERVICE.id,
    sortOrder,
    photoMediaPath: `media/services/${SERVICE.id}/gallery/${id}`,
  });
}

/** The gallery's pictures, in their order — `[]` when no gallery is drawn. */
function framesOf(host: HTMLElement): readonly (string | null)[] {
  return Array.from(
    host.querySelectorAll('cr-showcase-gallery ui-async-image img'),
    (image) => image.getAttribute('src'),
  );
}

/** The read's answer and the pictures' resolves land a few promise turns later. */
async function settleGallery(): Promise<void> {
  const app = TestBed.inject(ApplicationRef);
  for (let pass = 0; pass < 4; pass++) {
    await new Promise((resolve) => setTimeout(resolve, 0));
    app.tick();
  }
}

describe('ServiceDetailSheetComponent — the shop’s own photos lead the gallery', () => {
  it('shows the published photos first, in their places, then the editorial art', async () => {
    const waiting = servicePhotoFixture({
      ...cutPhoto('op-wait', 0),
      subjectCustomerId: CustomerId.of('cus-petar'),
      ...ServicePhotoLifecycle.awaitingConsent(FIXTURE_NOW_UTC_MS),
    });
    const host = await render(ArtHost, [
      {
        provide: SERVICE_GALLERY_READ_PORTS,
        useValue: memoryServiceGalleryReadPorts({
          servicePhotos: [cutPhoto('op-b', 2), waiting, cutPhoto('op-a', 1)],
        }),
      },
    ]);
    await settleGallery();

    expect(framesOf(host)).toEqual([
      `https://media.test/media/services/${SERVICE.id}/gallery/op-a`,
      `https://media.test/media/services/${SERVICE.id}/gallery/op-b`,
      ...ART,
    ]);
  });

  it('keeps the editorial art alone when the photos’ read fails', async () => {
    const host = await render(ArtHost, [
      {
        provide: SERVICE_GALLERY_READ_PORTS,
        useValue: {
          observePublishedServicePhotos: () =>
            of(Result.err(RepositoryError.unavailable())),
        },
      },
    ]);
    await settleGallery();

    expect(framesOf(host)).toEqual([...ART]);
  });

  it('draws a gallery from the photos alone when the service has no art', async () => {
    const host = await render(DefaultHost, [
      {
        provide: SERVICE_GALLERY_READ_PORTS,
        useValue: memoryServiceGalleryReadPorts({
          servicePhotos: [cutPhoto('op-a', 0)],
        }),
      },
    ]);
    await settleGallery();

    expect(framesOf(host)).toEqual([
      `https://media.test/media/services/${SERVICE.id}/gallery/op-a`,
    ]);
  });

  it('draws no gallery at all with neither photos nor art', async () => {
    const host = await render(DefaultHost);
    await settleGallery();

    expect(host.querySelector('cr-showcase-gallery')).toBeNull();
  });
});
