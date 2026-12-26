import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { EnvironmentProviders, Injectable, signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import {
  Translation,
  TranslocoLoader,
  TranslocoService,
  provideTransloco,
} from '@jsverse/transloco';
import { BehaviorSubject, Observable, firstValueFrom, of } from 'rxjs';
import { By } from '@angular/platform-browser';
import {
  CatalogEdit,
  type CatalogCall,
  ServiceAddOn,
  ServiceGalleryEdit,
  ServiceLifecycle,
  type ServiceGalleryCall,
  ServicePhotoLifecycle,
  ServiceSchedule,
  ServiceStatus,
  VariantIcon,
} from '@creativo/domains/catalog/components';
import { Role } from '@creativo/domains/identity/components';
import type {
  Service,
  ServiceCategory,
  ServiceDraftRecord,
  ServicePhoto,
} from '@creativo/domains/catalog/entities';
import { CatalogErrorCode } from '@creativo/domains/catalog/errors';
import {
  PipelineError,
  PipelineErrorCode,
  RepositoryError,
} from '@creativo/domains/contracts/errors';
import type {
  CatalogEditorReadPorts,
  CatalogReadPorts,
} from '@creativo/domains/catalog/ports';
import {
  BarberId,
  MediaRefId,
  Result,
  ServiceCategoryId,
  ServiceId,
  ServicePhotoId,
  ServiceVariantId,
  UserId,
} from '@creativo/domains/foundation/primitives';
import {
  FIXTURE_NOW_UTC_MS,
  FIXTURE_TIME_ZONE,
  localDate,
  memoryIdPorts,
  memoryMediaResolvePorts,
  textFixture,
} from '@creativo/domains/contracts/testing';
import {
  cents,
  serviceFixture,
  termsFixture,
} from '@creativo/domains/booking/testing';
import {
  memoryCatalogEditorReadPorts,
  memoryCatalogReadPorts,
  memoryServiceGalleryStaffReadPorts,
  servicePhotoFixture,
} from '@creativo/domains/catalog/testing';
import { registeredUserFixture } from '@creativo/domains/identity/testing';
import { AccountStateService } from '@creativo/features/session';
import {
  CATALOG_EDIT_PORTS,
  CATALOG_EDITOR_READ_PORTS,
  CATALOG_PORTS,
  CLOCK_PORTS,
  ID_PORTS,
  MEDIA_RESOLVE_PORTS,
  SERVICE_GALLERY_EDIT_PORTS,
  SERVICE_GALLERY_STAFF_READ_PORTS,
  STAGED_UPLOAD_PORTS,
} from '@creativo/infrastructure/ports';
import { ShopZoneService } from '@creativo/features/shop-time';
import { UiModalSheet } from '@creativo/ui/presentation';
import { AdminServices } from './admin-services';

/*
 * The admin services page over the in-memory catalogue: the list by
 * category, the two sheets, and every act it sends to `editCatalog` —
 * recorded here and answered as the case sets. The live lists do not move
 * when an act lands; the callable's own suite proves the writes.
 */

const HAIR: ServiceCategory = {
  id: ServiceCategoryId.of('hair'),
  name: textFixture('Hair', 'Коса'),
  sortOrder: 0,
};
const BEARD: ServiceCategory = {
  id: ServiceCategoryId.of('beard'),
  name: textFixture('Beard', 'Брада'),
  sortOrder: 1,
};
const CUT = serviceFixture({
  id: ServiceId.of('svc-cut'),
  categoryId: HAIR.id,
  sortOrder: 0,
});
const FADE = serviceFixture({
  id: ServiceId.of('svc-fade'),
  name: textFixture('Skin fade', 'Скин фейд'),
  categoryId: HAIR.id,
  ...termsFixture(3250, 45),
  offerings: [
    { barberId: BarberId.of('ivan'), overrides: [], ...termsFixture(3250, 45) },
  ],
  sortOrder: 1,
});
const SHAVE = serviceFixture({
  id: ServiceId.of('svc-shave'),
  name: textFixture('Hot towel shave', 'Бръснене с гореща кърпа'),
  categoryId: BEARD.id,
  serviceStatus: ServiceStatus.Archived,
  sortOrder: 2,
});

const SHORT = ServiceVariantId.of('short');
const LONG = ServiceVariantId.of('long');
/**
 * A cut by hair length, each length at its own terms; Ivan and Niko both
 * price long hair their own way.
 */
const LENGTHS = serviceFixture({
  id: ServiceId.of('svc-lengths'),
  name: textFixture('Scissor cut', 'Подстригване с ножица'),
  categoryId: HAIR.id,
  ...termsFixture(2800, 30),
  variants: [
    {
      variantId: SHORT,
      name: textFixture('Short hair', 'Къса коса'),
      variantIcon: null,
      ...termsFixture(2800, 30),
    },
    {
      variantId: LONG,
      name: textFixture('Long hair', 'Дълга коса'),
      variantIcon: VariantIcon.Length,
      ...termsFixture(3400, 45),
    },
  ],
  offerings: [
    {
      barberId: BarberId.of('ivan'),
      ...termsFixture(3000, 30),
      overrides: [{ variantId: LONG, ...termsFixture(3600, 50) }],
    },
    {
      barberId: BarberId.of('niko'),
      ...termsFixture(2600, 30),
      overrides: [{ variantId: LONG, ...termsFixture(3200, 45) }],
    },
  ],
  sortOrder: 2,
});

/** The signed-in content editor. */
const EDITOR = registeredUserFixture({
  id: UserId.of('u-editor'),
  roles: [Role.ContentManager],
});

/**
 * Every act the page sent — to `editCatalog` and to `editServiceGallery` —
 * the pictures it staged, and what the next act is answered with.
 */
const calls: {
  sent: CatalogCall.Edit[];
  gallery: ServiceGalleryCall.Edit[];
  staged: string[];
  refusal: PipelineError | null;
} = { sent: [], gallery: [], staged: [], refusal: null };

beforeEach(() => {
  calls.sent = [];
  calls.gallery = [];
  calls.staged = [];
  calls.refusal = null;
});

function catalogueWords(lang: string): Translation {
  const file = resolve(
    __dirname,
    `../../../../../infrastructure/i18n/src/assets/i18n/${lang}.json`,
  );
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- a fixed path to the app's own catalogue.
  const catalogue = JSON.parse(readFileSync(file, 'utf8')) as {
    readonly admin: { readonly services: Translation };
    readonly visits: { readonly retry: string };
    readonly landing: { readonly services: { readonly from: string } };
    readonly errors: Translation;
  };
  return {
    admin: { services: catalogue.admin.services },
    visits: { retry: catalogue.visits.retry },
    landing: { services: { from: catalogue.landing.services.from } },
    errors: catalogue.errors,
  };
}

@Injectable()
class TestTranslationLoader implements TranslocoLoader {
  getTranslation(lang: string): Observable<Translation> {
    return of(catalogueWords(lang));
  }
}

function provideTestI18n(): EnvironmentProviders[] {
  return provideTransloco({
    config: {
      availableLangs: ['bg', 'en'],
      defaultLang: 'bg',
      fallbackLang: 'bg',
      reRenderOnLangChange: true,
      missingHandler: { logMissingKey: false },
    },
    loader: TestTranslationLoader,
  });
}

async function configure(
  services: readonly Service[] = [CUT, FADE, SHAVE],
  categories: readonly ServiceCategory[] = [HAIR, BEARD],
  reads: CatalogEditorReadPorts = memoryCatalogEditorReadPorts({ services }),
  servicePhotos: readonly ServicePhoto[] = [],
  catalog: CatalogReadPorts = memoryCatalogReadPorts({ categories }),
): Promise<{ fixture: ComponentFixture<AdminServices>; host: HTMLElement }> {
  await TestBed.configureTestingModule({
    imports: [AdminServices],
    providers: [
      provideRouter([]),
      ...provideTestI18n(),
      { provide: CATALOG_EDITOR_READ_PORTS, useValue: reads },
      { provide: CATALOG_PORTS, useValue: catalog },
      { provide: ID_PORTS, useValue: memoryIdPorts('operation-0123456789') },
      { provide: MEDIA_RESOLVE_PORTS, useValue: memoryMediaResolvePorts() },
      // The shop's today: 28 September 2026 on its own wall clock.
      {
        provide: CLOCK_PORTS,
        useValue: { nowUtcMs: () => FIXTURE_NOW_UTC_MS },
      },
      {
        provide: ShopZoneService,
        useValue: { defaultZone: () => signal(FIXTURE_TIME_ZONE) },
      },
      {
        provide: AccountStateService,
        useValue: { userId: signal(EDITOR.id), account: signal(EDITOR) },
      },
      {
        provide: SERVICE_GALLERY_STAFF_READ_PORTS,
        useValue: memoryServiceGalleryStaffReadPorts({ servicePhotos }),
      },
      {
        provide: SERVICE_GALLERY_EDIT_PORTS,
        useValue: {
          editServiceGallery: async (call: ServiceGalleryCall.Edit) => {
            calls.gallery.push(call);
            return calls.refusal === null
              ? Result.ok({
                  serviceGalleryEdit: call.serviceGalleryEdit,
                  servicePhotoStatus: null,
                })
              : Result.err(calls.refusal);
          },
        },
      },
      {
        provide: STAGED_UPLOAD_PORTS,
        useValue: {
          stageUpload: async (userId: string, stagedName: string) => {
            calls.staged.push(`${userId}/${stagedName}`);
            return Result.ok(undefined);
          },
        },
      },
      {
        provide: CATALOG_EDIT_PORTS,
        useValue: {
          editCatalog: async (call: CatalogCall.Edit) => {
            calls.sent.push(call);
            return calls.refusal === null
              ? Result.ok({ catalogEdit: call.catalogEdit })
              : Result.err(calls.refusal);
          },
        },
      },
    ],
  }).compileComponents();
  const transloco = TestBed.inject(TranslocoService);
  await firstValueFrom(transloco.load('bg'));
  const fixture = TestBed.createComponent(AdminServices);
  await settle(fixture);
  return { fixture, host: fixture.nativeElement };
}

/** Renders, lets an answered call land (a promise the zoneless page does not track), renders again. */
async function settle(fixture: ComponentFixture<AdminServices>): Promise<void> {
  fixture.detectChanges();
  await fixture.whenStable();
  await new Promise((done) => setTimeout(done));
  fixture.detectChanges();
}

function byTestId<T extends HTMLElement = HTMLElement>(
  host: HTMLElement,
  testId: string,
): T {
  const found = host.querySelector<T>(`[data-testid="${testId}"]`);
  if (found === null) throw new Error(`no [data-testid="${testId}"]`);
  return found;
}

function textOf(host: HTMLElement, testId: string): string {
  return byTestId(host, testId).textContent?.replace(/\s+/g, ' ').trim() ?? '';
}

function type(host: HTMLElement, testId: string, value: string): void {
  const field = byTestId<HTMLInputElement>(host, testId);
  field.value = value;
  field.dispatchEvent(new Event('input'));
}

/** Pushes a sheet's «Преводи», types a field in a language there and
 *  hands it to the sheet with the page's ✓. */
async function translate(
  fixture: ComponentFixture<AdminServices>,
  host: HTMLElement,
  prefix: string,
  field: string,
  text: string,
): Promise<void> {
  byTestId(host, `${prefix}-translations`).click();
  await settle(fixture);
  type(host, `${prefix}-translations-${field}-en`, text);
  await settle(fixture);
  byTestId(host, `${prefix}-translations-apply`).click();
  await settle(fixture);
}

/** A typed figure, committed as the field commits it (on `change`). */
function commit(host: HTMLElement, testId: string, value: string): void {
  const field = byTestId<HTMLInputElement>(host, testId);
  field.value = value;
  field.dispatchEvent(new Event('change'));
}

/** An alert's answer, drawn wherever the alert draws itself. */
function pressInDocument(testId: string): void {
  const found = document.querySelector<HTMLElement>(
    `[data-testid="${testId}"]`,
  );
  if (found === null) throw new Error(`no [data-testid="${testId}"]`);
  found.click();
}

/** Is a variant's page pushed, in the service form's place? */
function variantPageOpen(host: HTMLElement): boolean {
  return host.querySelector('[data-testid="services-variant-page"]') !== null;
}

/** The services page with the length cut listed, its service sheet open. */
async function openLengths(): Promise<{
  fixture: ComponentFixture<AdminServices>;
  host: HTMLElement;
}> {
  const opened = await configure([CUT, FADE, LENGTHS, SHAVE]);
  byTestId(opened.host, 'services-row-svc-lengths').click();
  await settle(opened.fixture);
  return opened;
}

/** Is a sheet up: drawn, and not on its way out (jsdom runs no animation). */
function sheetOpen(fixture: ComponentFixture<AdminServices>): boolean {
  const sheet = fixture.debugElement.query(By.directive(UiModalSheet));
  return sheet !== null && !(sheet.componentInstance as UiModalSheet).closing();
}

describe('AdminServices', () => {
  it('draws no logo bar: its back leads to «Профил», where «Салонът» lists it (2026-12-21)', async () => {
    const { host } = await configure();
    expect(host.querySelector('cr-site-header')).toBeNull();
    expect(byTestId(host, 'admin-services-back').getAttribute('href')).toBe(
      '/account/profile',
    );
    expect(
      byTestId(host, 'admin-services-title').hasAttribute('uisheetlargetitle'),
    ).toBe(true);
  });

  it('lists every category under its name, its services with the terms clients see', async () => {
    const { host } = await configure();
    const hair = byTestId(host, 'services-category-hair');
    expect(hair.querySelector('h2')?.textContent?.trim()).toBe('Коса');
    expect(textOf(host, 'services-row-terms-svc-cut')).toBe('30 мин · 28,00 €');
    expect(textOf(host, 'services-row-terms-svc-fade')).toBe(
      '45 мин · 32,50 €',
    );
    expect(
      byTestId(host, 'services-category-beard').querySelector('h2')
        ?.textContent,
    ).toContain('Брада');
  });

  it('shows a service’s photo alone, nothing over it: a new one its placeholder', async () => {
    const { fixture, host } = await configure();
    byTestId(host, 'services-add').click();
    await settle(fixture);
    byTestId(host, 'services-add-service').click();
    await settle(fixture);

    const cover = byTestId(host, 'services-cover');
    expect(cover.querySelector('[uiCaption]')).toBeNull();
    expect(
      cover.querySelector('ui-icon[data-name="service.placeholder"]'),
    ).not.toBeNull();
  });

  it('adds a service right in its category from the row at the category’s foot', async () => {
    const { fixture, host } = await configure();
    const add = byTestId(host, 'services-category-add-beard');
    expect(add.textContent?.trim()).toBe('Нова услуга');
    expect(add.getAttribute('aria-label')).toBe('Нова услуга в „Брада“');

    add.click();
    await settle(fixture);
    expect(sheetOpen(fixture)).toBe(true);
    expect(textOf(host, 'services-service-category-value')).toBe('Брада');
  });

  it('pushes the translations as a page of the sheet, the visit sheet’s way: ‹ in the bar, its own ✓ in the dock', async () => {
    const { fixture, host } = await configure();
    byTestId(host, 'services-row-svc-fade').click();
    await settle(fixture);

    byTestId(host, 'services-service-translations').click();
    await settle(fixture);
    expect(byTestId(host, 'services-service-translations-page')).toBeTruthy();
    expect(
      byTestId(host, 'services-service-sheet').querySelectorAll(
        'ui-modal-sheet',
      ).length,
    ).toBe(0);
    // The ‹ stands in the bar as the bar's (`UiSheetLeading`): round, the
    // chevron alone, as the ✕ opposite it.
    const back = byTestId(host, 'services-service-back');
    expect(back.dataset['uiContext']).toBe('topBar');
    expect(back.hasAttribute('data-icon-only')).toBe(true);
    // The dock carries the page's ✓, not the service's acts.
    expect(
      byTestId(host, 'services-service-translations-apply').getAttribute(
        'title',
      ),
    ).toBe('Запази преводите');
    expect(
      host.querySelector('[data-testid="services-service-save"]'),
    ).toBeNull();
    expect(
      host.querySelector('[data-testid="services-service-later"]'),
    ).toBeNull();

    // ‹ leaves without what was typed on the page, back on the row that
    // pushed it (a spy: another test's sheet may still take the document's
    // focus in this run).
    type(host, 'services-service-translations-name-en', 'Fade');
    await settle(fixture);
    const row = byTestId(host, 'services-service-translations');
    const focused = vi.spyOn(row, 'focus');
    back.click();
    await settle(fixture);
    expect(
      host.querySelector('[data-testid="services-service-translations-page"]'),
    ).toBeNull();
    expect(
      host.querySelector('[data-testid="services-service-back"]'),
    ).toBeNull();
    expect(focused).toHaveBeenCalledWith({ preventScroll: true });
    expect(byTestId(host, 'services-service-save')).toBeTruthy();

    // ✓ hands the translations to the sheet; nothing is sent until «Запази».
    byTestId(host, 'services-service-translations').click();
    await settle(fixture);
    expect(
      byTestId<HTMLInputElement>(host, 'services-service-translations-name-en')
        .value,
    ).toBe('Skin fade');
    type(host, 'services-service-translations-name-en', 'Fade');
    await settle(fixture);
    byTestId(host, 'services-service-translations-apply').click();
    await settle(fixture);
    expect(calls.sent).toEqual([]);
    byTestId(host, 'services-service-save').click();
    await settle(fixture);
    expect(calls.sent).toEqual([
      expect.objectContaining({ name: { bg: 'Скин фейд', en: 'Fade' } }),
    ]);
  });

  it('folds preparation and clean-up away, its value what the chair is held for', async () => {
    const { fixture, host } = await configure();
    byTestId(host, 'services-row-svc-cut').click();
    await settle(fixture);

    expect(textOf(host, 'services-service-chair-value')).toBe('Няма');
    expect(
      byTestId(host, 'services-service-chair').getAttribute('aria-expanded'),
    ).toBe('false');
    byTestId(host, 'services-service-chair').click();
    await settle(fixture);
    commit(host, 'services-service-setup', '5');
    commit(host, 'services-service-cleanup', '10');
    await settle(fixture);

    expect(
      byTestId(host, 'services-service-chair').getAttribute('aria-expanded'),
    ).toBe('true');
    expect(textOf(host, 'services-service-chair-value')).toBe('5 + 10 мин');
  });

  it('adds a service: the words in each language and the terms, sent as ADD_SERVICE with an operation id of its own', async () => {
    const { fixture, host } = await configure();
    byTestId(host, 'services-add').click();
    await settle(fixture);
    byTestId(host, 'services-add-service').click();
    await settle(fixture);
    expect(sheetOpen(fixture)).toBe(true);

    type(host, 'services-service-name-bg', 'Детска прическа');
    await translate(fixture, host, 'services-service', 'name', 'Kids cut');
    commit(host, 'services-service-price', '18,50');
    commit(host, 'services-service-duration', '25');
    await settle(fixture);
    byTestId(host, 'services-service-save').click();
    await settle(fixture);

    expect(calls.sent).toEqual([
      {
        catalogEdit: CatalogEdit.AddService,
        name: { bg: 'Детска прическа', en: 'Kids cut' },
        description: { bg: '', en: '' },
        categoryId: HAIR.id,
        priceCents: 1850,
        currency: 'EUR',
        durationMinutes: 25,
        setupMinutes: 0,
        cleanupMinutes: 0,
        ...ServiceAddOn.none(),
        serviceStatus: ServiceStatus.Active,
        operationId: expect.stringMatching(/^operation-0123456789/),
      },
    ]);
    expect(sheetOpen(fixture)).toBe(false);
  });

  it('writes the words in the page’s language, the other languages a «Преводи» row away', async () => {
    const { fixture, host } = await configure();
    byTestId(host, 'services-row-svc-fade').click();
    await settle(fixture);

    expect(byTestId(host, 'services-service-name-bg')).toBeTruthy();
    expect(
      host.querySelector('[data-testid="services-service-name-en"]'),
    ).toBeNull();
    expect(
      byTestId(host, 'services-service-translations').querySelector(
        'ui-icon[data-name="field.translation"]',
      ),
    ).not.toBeNull();
    expect(textOf(host, 'services-service-translations-value')).toBe('English');

    byTestId(host, 'services-service-translations').click();
    await settle(fixture);

    expect(
      byTestId<HTMLInputElement>(host, 'services-service-translations-name-en')
        .value,
    ).toBe('Skin fade');
    // Pushed from its row, the page takes the focus itself: no control
    // does (the visit sheet's pages').
    expect(
      byTestId(host, 'services-service-translations-page').querySelector(
        '[data-sheet-autofocus]',
      ),
    ).toBeNull();
    // Every language alike: a heading with the 文A, its own first.
    const sections = [
      ...byTestId(host, 'services-service-translations-page').querySelectorAll(
        'section',
      ),
    ];
    expect(sections.map((s) => s.getAttribute('data-testid'))).toEqual([
      'services-service-translations-bg',
      'services-service-translations-en',
    ]);
    for (const section of sections) {
      expect(
        section
          .querySelector('ui-section-header ui-icon')
          ?.getAttribute('data-name'),
      ).toBe('field.translation');
    }
    expect(
      host.querySelector(
        '[data-testid="services-service-translations-en-missing"]',
      ),
    ).toBeNull();
  });

  it('mends the sheet’s own words from the translations too: one text, two places to type it', async () => {
    const { fixture, host } = await configure();
    byTestId(host, 'services-row-svc-fade').click();
    await settle(fixture);
    byTestId(host, 'services-service-translations').click();
    await settle(fixture);

    const own = byTestId<HTMLInputElement>(
      host,
      'services-service-translations-name-bg',
    );
    expect(own.value).toBe('Скин фейд');
    type(host, 'services-service-translations-name-bg', 'Фейд');
    await settle(fixture);
    byTestId(host, 'services-service-translations-apply').click();
    await settle(fixture);

    expect(
      byTestId<HTMLInputElement>(host, 'services-service-name-bg').value,
    ).toBe('Фейд');
  });

  it('says on the row which translation still misses its words, as it happens', async () => {
    const { fixture, host } = await configure();
    byTestId(host, 'services-row-svc-fade').click();
    await settle(fixture);

    await translate(fixture, host, 'services-service', 'description', '');

    expect(textOf(host, 'services-service-translations-value')).toBe(
      'Липсва: English',
    );
    expect(
      byTestId(host, 'services-service-translations-value').querySelector(
        'ui-icon[data-name="field.incomplete"]',
      ),
    ).not.toBeNull();
  });

  it('keeps a new service’s description behind the «＋ Добави описание» row: pressed, it comes in in every language, the caret in it', async () => {
    const { fixture, host } = await configure();
    byTestId(host, 'services-add').click();
    await settle(fixture);
    byTestId(host, 'services-add-service').click();
    await settle(fixture);

    expect(
      host.querySelector('[data-testid="services-service-description-bg"]'),
    ).toBeNull();
    const add = byTestId(host, 'services-service-description-add');
    expect(add.textContent?.trim()).toBe('Добави описание');
    expect(add.querySelector('ui-icon[data-name="action.add"]')).not.toBeNull();
    // An add row of the form, in its grouped container, as «＋ Добави
    // вариант»: its plus where the rows' glyphs stand.
    expect(add.hasAttribute('uiListRow')).toBe(true);
    expect(add.closest('ui-list-group')).not.toBeNull();

    // The caret goes to the new field: read off the focus call itself, as
    // another test's sheet may still hold the document's focus in this run.
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    add.click();
    await settle(fixture);
    expect(
      host.querySelector('[data-testid="services-service-description-add"]'),
    ).toBeNull();
    expect(focus.mock.contexts).toContain(
      byTestId(host, 'services-service-description-bg'),
    );
    focus.mockRestore();

    byTestId(host, 'services-service-translations').click();
    await settle(fixture);
    expect(
      byTestId(host, 'services-service-translations-description-en'),
    ).toBeTruthy();
  });

  it('draws a description already written, with no row to add it', async () => {
    const { fixture, host } = await configure();
    byTestId(host, 'services-row-svc-fade').click();
    await settle(fixture);

    expect(
      byTestId<HTMLTextAreaElement>(host, 'services-service-description-bg')
        .value.length,
    ).toBeGreaterThan(0);
    expect(
      host.querySelector('[data-testid="services-service-description-add"]'),
    ).toBeNull();
  });

  it('marks the heading of a language that misses its words, the sheet’s own included', async () => {
    const { fixture, host } = await configure();
    byTestId(host, 'services-add').click();
    await settle(fixture);
    byTestId(host, 'services-add-service').click();
    await settle(fixture);

    type(host, 'services-service-name-bg', 'Детска прическа');
    await settle(fixture);
    byTestId(host, 'services-service-translations').click();
    await settle(fixture);

    const missing = byTestId(host, 'services-service-translations-en-missing');
    expect(missing.textContent?.trim()).toBe('Липсва');
    expect(
      missing.querySelector('ui-icon[data-name="field.incomplete"]'),
    ).not.toBeNull();
    expect(
      host.querySelector(
        '[data-testid="services-service-translations-bg-missing"]',
      ),
    ).toBeNull();

    type(host, 'services-service-translations-name-en', 'Kids cut');
    await settle(fixture);
    expect(
      host.querySelector(
        '[data-testid="services-service-translations-en-missing"]',
      ),
    ).toBeNull();

    type(host, 'services-service-translations-name-bg', '');
    await settle(fixture);
    expect(
      textOf(host, 'services-service-translations-bg-missing').trim(),
    ).toBe('Липсва');
  });

  it('stops a save while a translation misses its words: says which and opens the translations at the word missing', async () => {
    const { fixture, host } = await configure();
    byTestId(host, 'services-add').click();
    await settle(fixture);
    byTestId(host, 'services-add-service').click();
    await settle(fixture);

    type(host, 'services-service-name-bg', 'Детска прическа');
    await settle(fixture);
    byTestId(host, 'services-service-save').click();
    await settle(fixture);

    expect(calls.sent).toEqual([]);
    expect(sheetOpen(fixture)).toBe(true);
    expect(textOf(host, 'services-service-owed')).toBe(
      'Липсва превод на: English.',
    );
    expect(textOf(host, 'services-service-translations-owed')).toBe(
      'Липсва превод на: English.',
    );
    const english = byTestId<HTMLInputElement>(
      host,
      'services-service-translations-name-en',
    );
    expect(english.getAttribute('aria-invalid')).toBe('true');
    expect(english.hasAttribute('data-owed')).toBe(true);

    type(host, 'services-service-translations-name-en', 'Kids cut');
    await settle(fixture);
    expect(
      host.querySelector('[data-testid="services-service-translations-owed"]'),
    ).toBeNull();
    byTestId(host, 'services-service-translations-apply').click();
    await settle(fixture);
    expect(
      host.querySelector('[data-testid="services-service-owed"]'),
    ).toBeNull();
    byTestId(host, 'services-service-save').click();
    await settle(fixture);
    expect(calls.sent).toHaveLength(1);
  });

  it('puts the caret in its own field when the page’s language misses the word', async () => {
    const { fixture, host } = await configure();
    byTestId(host, 'services-add').click();
    await settle(fixture);
    byTestId(host, 'services-add-service').click();
    await settle(fixture);

    await translate(fixture, host, 'services-service', 'name', 'Kids cut');
    byTestId(host, 'services-service-save').click();
    await settle(fixture);

    expect(calls.sent).toEqual([]);
    expect(textOf(host, 'services-service-owed')).toBe(
      'Липсва превод на: Български.',
    );
    expect(
      host.querySelector('[data-testid="services-service-translations-page"]'),
    ).toBeNull();
    const own = byTestId<HTMLInputElement>(host, 'services-service-name-bg');
    expect(own.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(own);
  });

  it('stops a draft and a schedule as it stops a save', async () => {
    const { fixture, host } = await configure();
    byTestId(host, 'services-row-svc-fade').click();
    await settle(fixture);
    await translate(fixture, host, 'services-service', 'name', '');
    await settle(fixture);
    byTestId(host, 'services-service-later').click();
    await settle(fixture);
    byTestId(host, 'services-service-save-draft').click();
    await settle(fixture);

    expect(calls.sent).toEqual([]);
    expect(textOf(host, 'services-service-owed')).toBe(
      'Липсва превод на: English.',
    );
  });

  it('makes a category in place from the category menu: the category sheet stacks, and the service takes what it adds', async () => {
    const categories = new BehaviorSubject<
      Result<readonly ServiceCategory[], RepositoryError>
    >(Result.ok([HAIR, BEARD]));
    const { fixture, host } = await configure(
      [CUT, FADE, SHAVE],
      [HAIR, BEARD],
      undefined,
      [],
      {
        ...memoryCatalogReadPorts({ categories: [HAIR, BEARD] }),
        observeCategories: () => categories,
      },
    );
    byTestId(host, 'services-row-svc-cut').click();
    await settle(fixture);
    byTestId(host, 'services-service-category').click();
    await settle(fixture);
    byTestId(host, 'services-service-category-new').click();
    await settle(fixture);

    type(host, 'services-category-name-bg', 'Деца');
    await translate(fixture, host, 'services-category', 'name', 'Kids');
    await settle(fixture);
    byTestId(host, 'services-category-save').click();
    await settle(fixture);
    expect(calls.sent).toEqual([
      expect.objectContaining({
        catalogEdit: CatalogEdit.AddCategory,
        categoryName: { bg: 'Деца', en: 'Kids' },
      }),
    ]);

    const KIDS: ServiceCategory = {
      id: ServiceCategoryId.of('kids'),
      name: textFixture('Kids', 'Деца'),
      sortOrder: 2,
    };
    categories.next(Result.ok([HAIR, BEARD, KIDS]));
    await settle(fixture);
    expect(sheetOpen(fixture)).toBe(true);
    byTestId(host, 'services-service-save').click();
    await settle(fixture);
    expect(calls.sent.at(-1)).toMatchObject({
      catalogEdit: CatalogEdit.ChangeService,
      categoryId: KIDS.id,
    });
  });

  it('sets the archived services apart, folded at the page’s foot, and opens one there to be restored', async () => {
    const { fixture, host } = await configure();
    // Out of its category: the category lists what clients can book.
    expect(
      byTestId(host, 'services-category-beard').querySelector(
        '[data-testid="services-row-svc-shave"]',
      ),
    ).toBeNull();
    const archive = byTestId(host, 'services-archived');
    expect(textOf(host, 'services-archived-fold')).toContain('Архивирани');
    expect(textOf(host, 'services-archived-count')).toBe('1');
    const fold = byTestId(host, 'services-archived-fold');
    expect(fold.getAttribute('aria-expanded')).toBe('false');
    fold.click();
    await settle(fixture);
    expect(fold.getAttribute('aria-expanded')).toBe('true');
    expect(
      archive.querySelector('[data-testid="services-row-svc-shave"]'),
    ).not.toBeNull();
    expect(textOf(host, 'services-row-terms-svc-shave')).toBe(
      '30 мин · 28,00 €',
    );

    byTestId(host, 'services-row-svc-shave').click();
    await settle(fixture);
    expect(textOf(host, 'services-service-status')).toBe('Върни в каталога');
    byTestId(host, 'services-service-status').click();
    await settle(fixture);
    expect(calls.sent.at(-1)).toMatchObject({
      catalogEdit: CatalogEdit.SetServiceStatus,
      serviceId: SHAVE.id,
      serviceStatus: ServiceStatus.Active,
    });
  });

  it('keeps the archive out of arranging: only what is offered moves', async () => {
    const { fixture, host } = await configure();
    byTestId(host, 'services-order-start').click();
    await settle(fixture);
    expect(host.querySelector('[data-testid="services-archived"]')).toBeNull();
  });

  it('archives a stored service from its sheet', async () => {
    const { fixture, host } = await configure();
    byTestId(host, 'services-row-svc-cut').click();
    await settle(fixture);
    expect(textOf(host, 'services-service-status')).toBe('Архивирай');
    byTestId(host, 'services-service-status').click();
    await settle(fixture);
    expect(calls.sent.at(-1)).toMatchObject({
      catalogEdit: CatalogEdit.SetServiceStatus,
      serviceId: CUT.id,
      serviceStatus: ServiceStatus.Archived,
    });
  });

  describe('a service’s cover', () => {
    const COVER_PATH = 'media/services/svc-cut/operation-0123456789-9';
    const COVERED = serviceFixture({
      id: CUT.id,
      categoryId: HAIR.id,
      sortOrder: 0,
      coverMediaId: MediaRefId.of('operation-0123456789-9'),
      coverMediaPath: COVER_PATH,
      coverMediaWidth: 1600,
      coverMediaHeight: 900,
      coverMediaBlurhash: null,
      coverMediaFocalX: 0.5,
      coverMediaFocalY: 0.5,
    });
    const JPEG = new File([new Uint8Array(2048)], 'cut.jpg', {
      type: 'image/jpeg',
    });

    function pick(host: HTMLElement, file: File): void {
      const picker = byTestId<HTMLInputElement>(host, 'services-cover-input');
      Object.defineProperty(picker, 'files', { value: [file] });
      picker.dispatchEvent(new Event('change'));
    }

    beforeEach(() => {
      // The browser's own picture reading, which jsdom has none of.
      vi.stubGlobal('createImageBitmap', async () => ({
        width: 1600,
        height: 900,
        close: () => undefined,
      }));
    });

    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it('sets one from the sheet: staged under the signed-in account, named to SET_SERVICE_COVER, the sheet left open', async () => {
      const { fixture, host } = await configure();
      byTestId(host, 'services-row-svc-cut').click();
      await settle(fixture);
      expect(textOf(host, 'services-cover-pick')).toBe('Добави снимка');

      pick(host, JPEG);
      await settle(fixture);

      expect(calls.staged).toEqual(['u-editor/operation-0123456789-1']);
      expect(calls.sent).toEqual([
        {
          catalogEdit: CatalogEdit.SetServiceCover,
          serviceId: CUT.id,
          stagedName: 'operation-0123456789-1',
          mediaWidth: 1600,
          mediaHeight: 900,
          operationId: 'operation-0123456789-2',
        },
      ]);
      expect(sheetOpen(fixture)).toBe(true);
    });

    it('shows a stored one, and «Премахни снимката» sends REMOVE_SERVICE_COVER', async () => {
      const { fixture, host } = await configure([COVERED, FADE, SHAVE]);
      byTestId(host, 'services-row-svc-cut').click();
      await settle(fixture);

      expect(
        byTestId(host, 'services-cover')
          .querySelector('img')
          ?.getAttribute('src'),
      ).toBe(`https://media.test/${COVER_PATH}`);
      expect(textOf(host, 'services-cover-change')).toBe('Промени снимката');

      byTestId(host, 'services-cover-change').click();
      await settle(fixture);
      byTestId(host, 'services-cover-remove').click();
      await settle(fixture);

      expect(calls.sent.at(-1)).toMatchObject({
        catalogEdit: CatalogEdit.RemoveServiceCover,
        serviceId: CUT.id,
      });
      expect(sheetOpen(fixture)).toBe(true);
    });

    it('refuses a picture the browser cannot measure in the shop’s words, and uploads nothing', async () => {
      vi.stubGlobal('createImageBitmap', async () => {
        throw new Error('unreadable');
      });
      const { fixture, host } = await configure();
      byTestId(host, 'services-row-svc-cut').click();
      await settle(fixture);

      pick(host, JPEG);
      await settle(fixture);

      expect(calls.staged).toEqual([]);
      expect(calls.sent).toEqual([]);
      expect(textOf(host, 'services-save-error')).toBe(
        'Тази снимка не става. Избери изображение до 5 MB.',
      );
    });
  });

  describe('a service’s gallery, in its sheet', () => {
    const WAITING_PATH = 'appointmentPhotos/apt-1/photo-visit-1';
    /** A photo of the cut's gallery at `sortOrder`. */
    const photoAt = (id: string, sortOrder: number): ServicePhoto =>
      servicePhotoFixture({
        id: ServicePhotoId.of(id),
        serviceId: CUT.id,
        sortOrder,
      });
    /** Two uploads and, between them, a visit's photo waiting for its client. */
    const GALLERY: readonly ServicePhoto[] = [
      photoAt('p-a', 0),
      servicePhotoFixture({
        id: ServicePhotoId.of('p-waiting'),
        serviceId: CUT.id,
        sortOrder: 1,
        photoMediaPath: WAITING_PATH,
        ...ServicePhotoLifecycle.awaitingConsent(FIXTURE_NOW_UTC_MS),
      }),
      photoAt('p-c', 2),
    ];
    const JPEG = new File([new Uint8Array(2048)], 'cut.jpg', {
      type: 'image/jpeg',
    });

    /** The services page with the cut's sheet open over `photos`. */
    async function openCut(photos: readonly ServicePhoto[] = GALLERY): Promise<{
      fixture: ComponentFixture<AdminServices>;
      host: HTMLElement;
    }> {
      const opened = await configure(
        [CUT, FADE, SHAVE],
        undefined,
        undefined,
        photos,
      );
      byTestId(opened.host, 'services-row-svc-cut').click();
      await settle(opened.fixture);
      await settle(opened.fixture);
      return opened;
    }

    function pick(host: HTMLElement, files: readonly File[]): void {
      const picker = byTestId<HTMLInputElement>(host, 'services-gallery-input');
      Object.defineProperty(picker, 'files', { value: files });
      picker.dispatchEvent(new Event('change'));
    }

    beforeEach(() => {
      // The browser's own picture reading, which jsdom has none of.
      vi.stubGlobal('createImageBitmap', async () => ({
        width: 1200,
        height: 1500,
        close: () => undefined,
      }));
    });

    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it('shows its photos in their order under the card, a visit’s photo marked as waiting for its client', async () => {
      const { host } = await openCut();
      const gallery = byTestId(host, 'services-gallery');
      expect(gallery.querySelector('h3')?.textContent?.trim()).toBe('Галерия');
      const tiles = Array.from(
        byTestId(host, 'services-gallery-grid').querySelectorAll<HTMLElement>(
          '[data-testid^="services-gallery-photo-"]',
        ),
      );
      expect(tiles.map((tile) => tile.getAttribute('aria-label'))).toEqual([
        'Снимка 1 от 3',
        'Снимка 2 от 3, чака съгласие на клиента',
        'Снимка 3 от 3',
      ]);
      expect(
        byTestId(host, 'services-gallery-photo-p-a')
          .querySelector('img')
          ?.getAttribute('src'),
      ).toBe(`https://media.test/media/services/${CUT.id}/gallery/p-a`);
      expect(textOf(host, 'services-gallery-waiting-p-waiting')).toBe(
        'Чака съгласие',
      );
      expect(textOf(host, 'services-gallery-footer')).toContain(
        'До 12 снимки.',
      );
      // The gallery stands right after the card it belongs under.
      expect(
        byTestId(host, 'services-cover')
          .closest('section')
          ?.nextElementSibling?.querySelector(
            '[data-testid="services-gallery"]',
          ),
      ).not.toBeNull();
    });

    it('adds several pictures from «Добави снимки», one ADD_UPLOAD each, staged under the signed-in account', async () => {
      const { fixture, host } = await openCut([]);
      expect(textOf(host, 'services-gallery-add')).toBe('Добави снимки');

      pick(host, [JPEG, JPEG]);
      await settle(fixture);

      expect(calls.staged).toEqual([
        'u-editor/operation-0123456789-1',
        'u-editor/operation-0123456789-3',
      ]);
      expect(calls.gallery).toEqual([
        {
          serviceGalleryEdit: ServiceGalleryEdit.AddUpload,
          serviceId: CUT.id,
          stagedName: 'operation-0123456789-1',
          mediaWidth: 1200,
          mediaHeight: 1500,
          operationId: 'operation-0123456789-2',
        },
        {
          serviceGalleryEdit: ServiceGalleryEdit.AddUpload,
          serviceId: CUT.id,
          stagedName: 'operation-0123456789-3',
          mediaWidth: 1200,
          mediaHeight: 1500,
          operationId: 'operation-0123456789-4',
        },
      ]);
      expect(sheetOpen(fixture)).toBe(true);
    });

    it('words a refused picture in the shop’s words', async () => {
      calls.refusal = PipelineError.of(
        PipelineErrorCode.InvalidRequest,
        CatalogErrorCode.ServicePhotoLimit,
        null,
        null,
      );
      const { fixture, host } = await openCut([]);

      pick(host, [JPEG]);
      await settle(fixture);

      expect(textOf(host, 'services-gallery-error')).toBe(
        'Галерията вече има 12 снимки. Премахни някоя, за да добавиш нова.',
      );
    });

    it('takes a photo out from its menu as REMOVE_PHOTO', async () => {
      const { fixture, host } = await openCut();
      byTestId(host, 'services-gallery-photo-p-waiting').click();
      await settle(fixture);
      expect(textOf(host, 'services-gallery-remove-p-waiting')).toBe(
        'Премахни от галерията',
      );
      byTestId(host, 'services-gallery-remove-p-waiting').click();
      await settle(fixture);

      expect(calls.gallery).toEqual([
        {
          serviceGalleryEdit: ServiceGalleryEdit.RemovePhoto,
          servicePhotoId: 'p-waiting',
          operationId: 'operation-0123456789-1',
        },
      ]);
    });

    it('sends a photo to the start from its menu: ORDER_PHOTOS naming every photo in the new order', async () => {
      const { fixture, host } = await openCut();
      byTestId(host, 'services-gallery-photo-p-c').click();
      await settle(fixture);
      byTestId(host, 'services-gallery-first-p-c').click();
      await settle(fixture);

      expect(calls.gallery).toEqual([
        {
          serviceGalleryEdit: ServiceGalleryEdit.OrderPhotos,
          serviceId: CUT.id,
          servicePhotoIds: ['p-c', 'p-a', 'p-waiting'],
          operationId: 'operation-0123456789-1',
        },
      ]);
    });

    it('offers no picker once the gallery holds twelve, and says why', async () => {
      const { host } = await openCut(
        Array.from({ length: 12 }, (_, index) => photoAt(`p-${index}`, index)),
      );
      expect(host.querySelector('[data-testid="services-gallery-add"]')).toBe(
        null,
      );
      expect(textOf(host, 'services-gallery-footer')).toBe(
        'Галерията е пълна: 12 снимки. Премахни една, за да добавиш друга.',
      );
    });

    it('has no gallery on a service not yet stored', async () => {
      const { fixture, host } = await configure();
      byTestId(host, 'services-add').click();
      await settle(fixture);
      byTestId(host, 'services-add-service').click();
      await settle(fixture);
      expect(sheetOpen(fixture)).toBe(true);
      expect(host.querySelector('[data-testid="services-gallery"]')).toBe(null);
    });
  });

  it('says why a category is not deleted, in the shop words, and keeps its sheet open', async () => {
    calls.refusal = PipelineError.of(
      PipelineErrorCode.InvalidRequest,
      CatalogErrorCode.CategoryInUse,
      null,
      null,
    );
    const { fixture, host } = await configure();
    byTestId(host, 'services-category-edit-hair').click();
    await settle(fixture);
    byTestId(host, 'services-category-remove').click();
    await settle(fixture);
    expect(calls.sent.at(-1)).toMatchObject({
      catalogEdit: CatalogEdit.RemoveCategory,
      serviceCategoryId: HAIR.id,
    });
    expect(textOf(host, 'services-category-error')).toBe(
      'В тази категория още има услуги, и архивирани. Първо ги премести в друга категория.',
    );
    expect(sheetOpen(fixture)).toBe(true);
  });

  it('arranges: a service moved down its category is sent as the category’s new order', async () => {
    const { fixture, host } = await configure();
    byTestId(host, 'services-order-start').click();
    await settle(fixture);
    byTestId(host, 'services-order-place-svc-cut').click();
    await settle(fixture);
    const down = Array.from(
      byTestId(
        host,
        'services-order-row-svc-cut',
      ).querySelectorAll<HTMLButtonElement>('[uiMenuItem]'),
    ).find((item) => item.textContent?.trim() === 'Надолу');
    down?.click();
    await settle(fixture);
    expect(calls.sent.at(-1)).toMatchObject({
      catalogEdit: CatalogEdit.OrderServices,
      serviceIds: [FADE.id, CUT.id],
    });
  });

  describe('a service’s variants, in its sheet', () => {
    it('pushes a variant as a page of the sheet, the visit sheet’s way: ‹ in the bar, its own act in the dock, back on its row', async () => {
      const { fixture, host } = await openLengths();
      // The add row leads with its plus, as every add row of the sheet.
      expect(
        byTestId(host, 'services-variant-add').querySelector(
          'ui-icon[data-name="action.add"]',
        ),
      ).not.toBeNull();

      const row = byTestId(host, 'services-variant-long');
      row.click();
      await settle(fixture);
      expect(variantPageOpen(host)).toBe(true);
      // One sheet: the page stands in the form's place, no sheet over it.
      expect(
        byTestId(host, 'services-service-sheet').querySelectorAll(
          'ui-modal-sheet',
        ).length,
      ).toBe(0);
      expect(
        byTestId(host, 'services-variant-page')
          .querySelector('h2')
          ?.textContent?.trim(),
      ).toBe('Дълга коса');
      const back = byTestId(host, 'services-service-back');
      expect(back.dataset['uiContext']).toBe('topBar');
      expect(back.hasAttribute('data-icon-only')).toBe(true);
      // The dock carries the variant's act alone, not the service's.
      expect(textOf(host, 'services-variant-save')).toBe('Запази варианта');
      expect(
        host.querySelector('[data-testid="services-service-save"]'),
      ).toBeNull();
      // The service's own price piece, the same field and footer kind.
      expect(
        byTestId(host, 'services-variant-price').closest('ui-amount-field'),
      ).not.toBeNull();

      // ‹ leaves without what was typed, back on the row that pushed it.
      commit(host, 'services-variant-price', '99,00');
      await settle(fixture);
      const focused = vi.spyOn(
        byTestId(host, 'services-variant-long'),
        'focus',
      );
      back.click();
      await settle(fixture);
      expect(variantPageOpen(host)).toBe(false);
      expect(focused).toHaveBeenCalledWith({ preventScroll: true });
      expect(byTestId(host, 'services-service-save')).toBeTruthy();
      expect(calls.sent).toEqual([]);
    });

    it('words a new variant’s page and act as an addition', async () => {
      const { fixture, host } = await openLengths();
      byTestId(host, 'services-variant-add').click();
      await settle(fixture);
      expect(
        byTestId(host, 'services-variant-page')
          .querySelector('h2')
          ?.textContent?.trim(),
      ).toBe('Нов вариант');
      expect(textOf(host, 'services-variant-save')).toBe('Добави варианта');
      expect(
        host.querySelector('[data-testid="services-variant-remove"]'),
      ).toBeNull();
    });

    it('lists each with its own terms, and sends a repriced one as CHANGE_VARIANT from its page', async () => {
      const { fixture, host } = await openLengths();
      expect(textOf(host, 'services-variant-terms-short')).toBe(
        '30 мин · 28,00 €',
      );
      expect(textOf(host, 'services-variant-terms-long')).toBe(
        '45 мин · 34,00 €',
      );
      // A variant with an icon leads its row with it; one without, nothing.
      expect(
        byTestId(host, 'services-variant-glyph-long').getAttribute('data-name'),
      ).toBe('service.variant.length');
      expect(
        host.querySelector('[data-testid="services-variant-glyph-short"]'),
      ).toBeNull();
      byTestId(host, 'services-variant-long').click();
      await settle(fixture);
      expect(variantPageOpen(host)).toBe(true);
      // Its icon stands at the name's leading edge, named with it.
      expect(
        byTestId(host, 'services-variant-icon').getAttribute('data-glyph'),
      ).toBe('service.variant.length');
      expect(textOf(host, 'services-variant-icon')).toBe('Икона: Дължина');

      commit(host, 'services-variant-price', '35,00');
      await settle(fixture);
      byTestId(host, 'services-variant-save').click();
      await settle(fixture);

      expect(calls.sent).toEqual([
        {
          catalogEdit: CatalogEdit.ChangeVariant,
          serviceId: LENGTHS.id,
          variantId: LONG,
          variantName: { en: 'Long hair', bg: 'Дълга коса' },
          variantIcon: VariantIcon.Length,
          priceCents: 3500,
          currency: 'EUR',
          durationMinutes: 45,
          setupMinutes: 0,
          cleanupMinutes: 0,
          operationId: expect.stringMatching(/^operation-0123456789/),
        },
      ]);
      // Saved: back on the service, its sheet still up.
      expect(variantPageOpen(host)).toBe(false);
      expect(sheetOpen(fixture)).toBe(true);
    });

    it('adds one at the service’s own terms, its name in each language, as ADD_VARIANT', async () => {
      const { fixture, host } = await openLengths();
      byTestId(host, 'services-variant-add').click();
      await settle(fixture);
      type(host, 'services-variant-name-bg', 'Средна коса');
      await translate(fixture, host, 'services-variant', 'name', 'Medium hair');
      commit(host, 'services-variant-duration', '40');
      await settle(fixture);
      // A new variant has no icon: its tile asks for one with the plus,
      // and opens the grid, «Без икона» chosen across its top.
      const tile = byTestId(host, 'services-variant-icon');
      expect(tile.getAttribute('data-glyph')).toBe('action.add');
      expect(tile.getAttribute('aria-haspopup')).toBe('dialog');
      tile.click();
      await settle(fixture);
      expect(tile.getAttribute('aria-expanded')).toBe('true');
      const none = byTestId(host, 'services-variant-icon-none');
      expect(none.getAttribute('aria-checked')).toBe('true');
      expect(none.getAttribute('data-size')).toBe('wide');
      // The arrows move the choice as through any radio group, and the grid
      // stays up for the next.
      none.focus();
      none.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }),
      );
      await settle(fixture);
      expect(tile.getAttribute('data-glyph')).toBe('service.variant.length');
      expect(tile.getAttribute('aria-expanded')).toBe('true');
      const scissors = byTestId(host, 'services-variant-icon-SCISSORS');
      expect(
        scissors
          .querySelector('.ui-choice-tile__glyph')
          ?.getAttribute('data-name'),
      ).toBe('service.variant.scissors');
      scissors.click();
      await settle(fixture);
      // The pick is the tile's now, the grid is down, the keyboard back on it.
      expect(tile.getAttribute('data-glyph')).toBe('service.variant.scissors');
      expect(textOf(host, 'services-variant-icon')).toBe('Икона: Ножица');
      expect(tile.getAttribute('aria-expanded')).toBe('false');
      expect(document.activeElement).toBe(tile);
      byTestId(host, 'services-variant-save').click();
      await settle(fixture);

      expect(calls.sent).toEqual([
        {
          catalogEdit: CatalogEdit.AddVariant,
          serviceId: LENGTHS.id,
          variantName: { bg: 'Средна коса', en: 'Medium hair' },
          variantIcon: VariantIcon.Scissors,
          priceCents: 2800,
          currency: 'EUR',
          durationMinutes: 40,
          setupMinutes: 0,
          cleanupMinutes: 0,
          operationId: expect.stringMatching(/^operation-0123456789/),
        },
      ]);
    });

    it('folds its preparation and clean-up away, as the service’s', async () => {
      const { fixture, host } = await openLengths();
      byTestId(host, 'services-variant-long').click();
      await settle(fixture);

      expect(textOf(host, 'services-variant-chair-value')).toBe('Няма');
      expect(
        byTestId(host, 'services-variant-chair').getAttribute('aria-expanded'),
      ).toBe('false');
      byTestId(host, 'services-variant-chair').click();
      await settle(fixture);
      commit(host, 'services-variant-cleanup', '10');
      await settle(fixture);

      expect(textOf(host, 'services-variant-chair-value')).toBe('10 мин след');
      byTestId(host, 'services-variant-save').click();
      await settle(fixture);
      expect(calls.sent.at(-1)).toMatchObject({
        catalogEdit: CatalogEdit.ChangeVariant,
        cleanupMinutes: 10,
      });
    });

    it('asks before it removes one, naming the barbers who lose their own price for it, and sends REMOVE_VARIANT only on «Премахни»', async () => {
      const { fixture, host } = await openLengths();
      byTestId(host, 'services-variant-long').click();
      await settle(fixture);
      byTestId(host, 'services-variant-remove').click();
      await settle(fixture);
      expect(calls.sent).toEqual([]);
      expect(textOf(host, 'services-variant-remove-question')).toContain(
        'Премахни „Дълга коса“?',
      );
      expect(textOf(host, 'services-variant-remove-question')).toContain(
        '2 барбъри губят своите цени за него.',
      );

      pressInDocument('services-variant-remove-keep');
      await settle(fixture);
      expect(calls.sent).toEqual([]);
      expect(variantPageOpen(host)).toBe(true);

      byTestId(host, 'services-variant-remove').click();
      await settle(fixture);
      pressInDocument('services-variant-remove-confirm');
      await settle(fixture);
      expect(calls.sent).toEqual([
        {
          catalogEdit: CatalogEdit.RemoveVariant,
          serviceId: LENGTHS.id,
          variantId: LONG,
          operationId: expect.stringMatching(/^operation-0123456789/),
        },
      ]);
    });

    it('arranges them in place: a variant sent to the top is saved as ORDER_VARIANTS', async () => {
      const { fixture, host } = await openLengths();
      byTestId(host, 'services-variants-arrange').click();
      await settle(fixture);
      byTestId(host, 'services-variant-place-long').click();
      await settle(fixture);
      const top = Array.from(
        byTestId(
          host,
          'services-variant-order-row-long',
        ).querySelectorAll<HTMLButtonElement>('[uiMenuItem]'),
      ).find((item) => item.textContent?.trim() === 'Най-горе');
      top?.click();
      await settle(fixture);
      expect(calls.sent.at(-1)).toMatchObject({
        catalogEdit: CatalogEdit.OrderVariants,
        serviceId: LENGTHS.id,
        variantIds: [LONG, SHORT],
      });
    });

    it('has no variants section on a service not yet stored', async () => {
      const { fixture, host } = await configure();
      byTestId(host, 'services-add').click();
      await settle(fixture);
      byTestId(host, 'services-add-service').click();
      await settle(fixture);
      expect(host.querySelector('[data-testid="services-variants"]')).toBe(
        null,
      );
    });
  });

  describe('drafts and scheduled changes', () => {
    /** The cut, repriced at 32,00 € in a private draft. */
    const DRAFT: ServiceDraftRecord = {
      id: CUT.id,
      name: CUT.name,
      description: CUT.description,
      categoryId: CUT.categoryId,
      ...termsFixture(3200, 30),
      draftedByUserId: UserId.of('u-editor'),
      draftedAtUtcMs: FIXTURE_NOW_UTC_MS,
    };
    /** The cut at 32,00 € from 1 October. */
    const SCHEDULED: Service = {
      ...CUT,
      ...ServiceSchedule.of(localDate('2026-10-01'), {
        ...CUT,
        priceCents: cents(3200),
      }),
    };
    const CUT_FIELDS = {
      name: CUT.name,
      description: CUT.description,
      categoryId: HAIR.id,
      priceCents: 3200,
      currency: 'EUR',
      durationMinutes: 30,
      setupMinutes: 0,
      cleanupMinutes: 0,
    };

    /** The cut's sheet open, its price typed up to 32,00 €. */
    async function repriceCut(): Promise<{
      fixture: ComponentFixture<AdminServices>;
      host: HTMLElement;
    }> {
      const opened = await configure();
      byTestId(opened.host, 'services-row-svc-cut').click();
      await settle(opened.fixture);
      commit(opened.host, 'services-service-price', '32,00');
      await settle(opened.fixture);
      byTestId(opened.host, 'services-service-later').click();
      await settle(opened.fixture);
      return opened;
    }

    it('keeps «Запази» the one answer, and saves the fields as a private draft from the menu beside it, as SAVE_SERVICE_DRAFT', async () => {
      const { fixture, host } = await repriceCut();
      byTestId(host, 'services-service-save-draft').click();
      await settle(fixture);
      expect(calls.sent).toEqual([
        {
          catalogEdit: CatalogEdit.SaveServiceDraft,
          serviceId: CUT.id,
          ...CUT_FIELDS,
          operationId: expect.stringMatching(/^operation-0123456789/),
        },
      ]);
      expect(sheetOpen(fixture)).toBe(false);
    });

    it('marks a drafted service in the list, opens it on its draft, and «Откажи черновата» sends DISCARD_SERVICE_DRAFT', async () => {
      const { fixture, host } = await configure(
        undefined,
        undefined,
        memoryCatalogEditorReadPorts({
          services: [CUT, FADE, SHAVE],
          drafts: [DRAFT],
        }),
      );
      expect(textOf(host, 'services-row-pending-svc-cut')).toBe('Чернова');
      byTestId(host, 'services-row-svc-cut').click();
      await settle(fixture);
      expect(textOf(host, 'services-draft-notice')).toContain(
        'Само екипът я вижда.',
      );
      expect(
        byTestId<HTMLInputElement>(host, 'services-service-price').value,
      ).toContain('32');

      byTestId(host, 'services-draft-discard').click();
      await settle(fixture);
      expect(calls.sent).toEqual([
        {
          catalogEdit: CatalogEdit.DiscardServiceDraft,
          serviceId: CUT.id,
          operationId: expect.stringMatching(/^operation-0123456789/),
        },
      ]);
    });

    it('schedules the fields from the day after the shop’s today, from a sheet stacked on the service’s, as SCHEDULE_SERVICE_CHANGE', async () => {
      const { fixture, host } = await repriceCut();
      byTestId(host, 'services-service-schedule').click();
      await settle(fixture);
      expect(textOf(host, 'services-schedule-footer')).toContain(
        'Вече записаните пазят цената си.',
      );
      byTestId(host, 'services-schedule-confirm').click();
      await settle(fixture);
      expect(calls.sent).toEqual([
        {
          catalogEdit: CatalogEdit.ScheduleServiceChange,
          serviceId: CUT.id,
          fromLocalDate: '2026-09-29',
          ...CUT_FIELDS,
          operationId: expect.stringMatching(/^operation-0123456789/),
        },
      ]);
      expect(sheetOpen(fixture)).toBe(false);
    });

    it('says a refused schedule in the shop’s words, and keeps the sheet open', async () => {
      calls.refusal = PipelineError.of(
        PipelineErrorCode.InvalidRequest,
        CatalogErrorCode.ScheduleNotAfterToday,
        null,
        null,
      );
      const { fixture, host } = await repriceCut();
      byTestId(host, 'services-service-schedule').click();
      await settle(fixture);
      byTestId(host, 'services-schedule-confirm').click();
      await settle(fixture);
      expect(textOf(host, 'services-schedule-error')).toBe(
        'Насрочи промяната за ден след днешния. Промяна от днес се запазва с «Запази».',
      );
    });

    it('marks a scheduled change in the list, says from when and what, and «Откажи промяната» sends CANCEL_SERVICE_CHANGE', async () => {
      const { fixture, host } = await configure([SCHEDULED, FADE, SHAVE]);
      expect(textOf(host, 'services-row-pending-svc-cut')).toBe(
        'Промяна от 1 октомври',
      );
      byTestId(host, 'services-row-svc-cut').click();
      await settle(fixture);
      expect(textOf(host, 'services-change-title')).toBe(
        'От 1 октомври: 32,00 €',
      );
      byTestId(host, 'services-change-cancel').click();
      await settle(fixture);
      expect(calls.sent).toEqual([
        {
          catalogEdit: CatalogEdit.CancelServiceChange,
          serviceId: CUT.id,
          operationId: expect.stringMatching(/^operation-0123456789/),
        },
      ]);
    });
  });

  // A new service before it is published (2026-12-18 ADR): kept as a
  // draft, or launched on a later day — staff-only until then.
  describe('a new service before it is published', () => {
    /** A new kids' cut, kept back as a draft. */
    const KEPT: Service = serviceFixture({
      id: ServiceId.of('svc-kids'),
      name: textFixture('Kids cut', 'Детско подстригване'),
      categoryId: HAIR.id,
      ...termsFixture(2000, 25),
      sortOrder: 3,
      ...ServiceLifecycle.draft(),
    });
    /** The same, listed from 1 October. */
    const SOON: Service = {
      ...KEPT,
      ...ServiceLifecycle.upcoming(localDate('2026-10-01')),
    };
    const KIDS_FIELDS = {
      name: KEPT.name,
      description: KEPT.description,
      categoryId: HAIR.id,
      priceCents: 2000,
      currency: 'EUR',
      durationMinutes: 25,
      setupMinutes: 0,
      cleanupMinutes: 0,
    };

    /** A new service's sheet, its words typed in both languages, the menu beside «Запази» open. */
    async function newKidsCut(): Promise<{
      fixture: ComponentFixture<AdminServices>;
      host: HTMLElement;
    }> {
      const opened = await configure();
      byTestId(opened.host, 'services-add').click();
      await settle(opened.fixture);
      byTestId(opened.host, 'services-add-service').click();
      await settle(opened.fixture);
      type(opened.host, 'services-service-name-bg', 'Детско подстригване');
      await settle(opened.fixture);
      await translate(
        opened.fixture,
        opened.host,
        'services-service',
        'name',
        'Kids cut',
      );
      commit(opened.host, 'services-service-price', '20,00');
      commit(opened.host, 'services-service-duration', '25');
      await settle(opened.fixture);
      byTestId(opened.host, 'services-service-later').click();
      await settle(opened.fixture);
      return opened;
    }

    it('keeps a new service back as a draft from the menu beside «Запази», as ADD_SERVICE in DRAFT', async () => {
      const { fixture, host } = await newKidsCut();
      byTestId(host, 'services-service-save-draft').click();
      await settle(fixture);
      expect(calls.sent).toEqual([
        {
          catalogEdit: CatalogEdit.AddService,
          ...KIDS_FIELDS,
          ...ServiceAddOn.none(),
          name: { bg: 'Детско подстригване', en: 'Kids cut' },
          description: { bg: '', en: '' },
          serviceStatus: ServiceStatus.Draft,
          operationId: expect.stringMatching(/^operation-0123456789/),
        },
      ]);
      expect(sheetOpen(fixture)).toBe(false);
    });

    it('launches a new service on a later day from the stacked sheet, as ADD_SERVICE in UPCOMING', async () => {
      const { fixture, host } = await newKidsCut();
      byTestId(host, 'services-service-schedule').click();
      await settle(fixture);
      expect(textOf(host, 'services-schedule-lede')).toBe(
        'Клиентите виждат и записват услугата от избрания ден.',
      );
      expect(
        host.querySelector('[data-testid="services-schedule-footer"]'),
      ).toBe(null);
      byTestId(host, 'services-schedule-confirm').click();
      await settle(fixture);
      expect(calls.sent).toEqual([
        {
          catalogEdit: CatalogEdit.AddService,
          ...KIDS_FIELDS,
          ...ServiceAddOn.none(),
          name: { bg: 'Детско подстригване', en: 'Kids cut' },
          description: { bg: '', en: '' },
          serviceStatus: ServiceStatus.Upcoming,
          launchLocalDate: '2026-09-29',
          operationId: expect.stringMatching(/^operation-0123456789/),
        },
      ]);
      expect(sheetOpen(fixture)).toBe(false);
    });

    it('marks a draft in the list; its sheet says only the team sees it, has no gallery, and «Публикувай» sends LAUNCH_SERVICE', async () => {
      const { fixture, host } = await configure([CUT, FADE, SHAVE, KEPT]);
      expect(textOf(host, 'services-row-pending-svc-kids')).toBe('Чернова');
      byTestId(host, 'services-row-svc-kids').click();
      await settle(fixture);
      expect(textOf(host, 'services-kept-notice')).toContain(
        'Клиентите ще я видят, когато я публикуваш.',
      );
      expect(host.querySelector('[data-testid="services-gallery"]')).toBe(null);
      expect(
        host.querySelector('[data-testid="services-service-status"]'),
      ).toBe(null);
      expect(textOf(host, 'services-service-save')).toBe('Публикувай');
      byTestId(host, 'services-service-save').click();
      await settle(fixture);
      expect(calls.sent).toEqual([
        {
          catalogEdit: CatalogEdit.LaunchService,
          serviceId: KEPT.id,
          ...KIDS_FIELDS,
          ...ServiceAddOn.none(),
          serviceStatus: ServiceStatus.Active,
          operationId: expect.stringMatching(/^operation-0123456789/),
        },
      ]);
    });

    /** A stored service's sheet open from its row, the menu beside its answer open. */
    async function openWithMenu(service: Service): Promise<{
      fixture: ComponentFixture<AdminServices>;
      host: HTMLElement;
    }> {
      const opened = await configure([CUT, FADE, SHAVE, service]);
      byTestId(opened.host, 'services-row-svc-kids').click();
      await settle(opened.fixture);
      byTestId(opened.host, 'services-service-later').click();
      await settle(opened.fixture);
      return opened;
    }

    it('saves a draft again as a draft, as CHANGE_SERVICE', async () => {
      const { fixture, host } = await openWithMenu(KEPT);
      byTestId(host, 'services-service-save-draft').click();
      await settle(fixture);
      expect(calls.sent).toEqual([
        {
          catalogEdit: CatalogEdit.ChangeService,
          serviceId: KEPT.id,
          ...KIDS_FIELDS,
          ...ServiceAddOn.none(),
          operationId: expect.stringMatching(/^operation-0123456789/),
        },
      ]);
    });

    it('schedules a draft’s launch from the stacked sheet, as LAUNCH_SERVICE in UPCOMING', async () => {
      const { fixture, host } = await openWithMenu(KEPT);
      byTestId(host, 'services-service-schedule').click();
      await settle(fixture);
      byTestId(host, 'services-schedule-confirm').click();
      await settle(fixture);
      expect(calls.sent.at(-1)).toEqual({
        catalogEdit: CatalogEdit.LaunchService,
        serviceId: KEPT.id,
        ...KIDS_FIELDS,
        ...ServiceAddOn.none(),
        serviceStatus: ServiceStatus.Upcoming,
        launchLocalDate: '2026-09-29',
        operationId: expect.stringMatching(/^operation-0123456789/),
      });
    });

    it('marks an upcoming service with its day, and «Откажи пускането» sends CANCEL_SERVICE_LAUNCH', async () => {
      const { fixture, host } = await configure([CUT, FADE, SHAVE, SOON]);
      expect(textOf(host, 'services-row-pending-svc-kids')).toBe(
        'Нова от 1 октомври',
      );
      byTestId(host, 'services-row-svc-kids').click();
      await settle(fixture);
      expect(textOf(host, 'services-launch-title')).toBe('Нова от 1 октомври');
      expect(textOf(host, 'services-service-save')).toBe('Запази');
      byTestId(host, 'services-launch-cancel').click();
      await settle(fixture);
      expect(calls.sent).toEqual([
        {
          catalogEdit: CatalogEdit.CancelServiceLaunch,
          serviceId: KEPT.id,
          operationId: expect.stringMatching(/^operation-0123456789/),
        },
      ]);
    });

    it('publishes an upcoming service now from its menu, as LAUNCH_SERVICE in ACTIVE', async () => {
      const { fixture, host } = await openWithMenu(SOON);
      expect(
        host.querySelector('[data-testid="services-service-save-draft"]'),
      ).toBe(null);
      byTestId(host, 'services-service-publish-now').click();
      await settle(fixture);
      expect(calls.sent.at(-1)).toEqual({
        catalogEdit: CatalogEdit.LaunchService,
        serviceId: KEPT.id,
        ...KIDS_FIELDS,
        ...ServiceAddOn.none(),
        serviceStatus: ServiceStatus.Active,
        operationId: expect.stringMatching(/^operation-0123456789/),
      });
    });

    it('deletes a service not published yet only after the question, as DISCARD_SERVICE', async () => {
      const { fixture, host } = await configure([CUT, FADE, SHAVE, SOON]);
      byTestId(host, 'services-row-svc-kids').click();
      await settle(fixture);
      expect(textOf(host, 'services-service-discard')).toBe('Изтрий услугата');
      byTestId(host, 'services-service-discard').click();
      await settle(fixture);
      byTestId(host, 'services-discard-keep').click();
      await settle(fixture);
      expect(calls.sent).toEqual([]);
      byTestId(host, 'services-service-discard').click();
      await settle(fixture);
      byTestId(host, 'services-discard-confirm').click();
      await settle(fixture);
      expect(calls.sent).toEqual([
        {
          catalogEdit: CatalogEdit.DiscardService,
          serviceId: KEPT.id,
          operationId: expect.stringMatching(/^operation-0123456789/),
        },
      ]);
      expect(sheetOpen(fixture)).toBe(false);
    });
  });

  describe('add-ons', () => {
    /** Styling with pomade: sold only beside the classic cut. */
    const POMADE = serviceFixture({
      id: ServiceId.of('svc-pomade'),
      name: textFixture('Styling with pomade', 'Стайлинг с помада'),
      categoryId: HAIR.id,
      ...termsFixture(800, 10),
      ...ServiceAddOn.with([CUT.id]),
      sortOrder: 3,
    });
    const checked = (host: HTMLElement, testId: string) =>
      byTestId(host, testId).getAttribute('aria-checked');

    it('says «Добавка» on an add-on’s row', async () => {
      const { host } = await configure([CUT, FADE, SHAVE, POMADE]);
      expect(textOf(host, 'services-row-pending-svc-pomade')).toBe('Добавка');
    });

    it('makes a service an add-on, offered with every service until its page narrows it, sent with «Запази»', async () => {
      const { fixture, host } = await configure([CUT, FADE, SHAVE, LENGTHS]);
      byTestId(host, 'services-row-svc-fade').click();
      await settle(fixture);
      expect(
        host.querySelector('[data-testid="services-service-offered-with"]'),
      ).toBeNull();

      byTestId(host, 'services-service-add-on').click();
      await settle(fixture);
      expect(textOf(host, 'services-service-offered-with-value')).toBe(
        'Всички услуги',
      );
      byTestId(host, 'services-service-save').click();
      await settle(fixture);
      expect(calls.sent.at(-1)).toMatchObject({
        catalogEdit: CatalogEdit.ChangeService,
        serviceId: FADE.id,
        upsellOnly: true,
        offeredWith: [],
      });
    });

    it('narrows it on «Предлага се с», a page of the sheet: «Всички услуги» at its head, ‹ in the bar, ✓ in the dock', async () => {
      const { fixture, host } = await configure([
        CUT,
        FADE,
        SHAVE,
        LENGTHS,
        POMADE,
      ]);
      byTestId(host, 'services-row-svc-pomade').click();
      await settle(fixture);
      expect(textOf(host, 'services-service-offered-with-value')).toBe(
        '1 услуга',
      );

      byTestId(host, 'services-service-offered-with').click();
      await settle(fixture);
      expect(byTestId(host, 'services-offering-page')).toBeTruthy();
      expect(byTestId(host, 'services-service-back')).toBeTruthy();
      expect(
        byTestId(host, 'services-offering-apply').getAttribute('title'),
      ).toBe('Запази избора');
      expect(
        host.querySelector('[data-testid="services-service-save"]'),
      ).toBeNull();
      // Every service sold on its own: not the add-on, not the archived.
      expect(textOf(host, 'services-offering-all')).toBe('Всички услуги');
      expect(checked(host, 'services-offering-all')).toBe('mixed');
      expect(checked(host, 'services-offering-svc-cut')).toBe('true');
      expect(checked(host, 'services-offering-svc-fade')).toBe('false');
      expect(byTestId(host, 'services-offering-svc-lengths')).toBeTruthy();
      expect(
        host.querySelector('[data-testid="services-offering-svc-shave"]'),
      ).toBeNull();
      expect(
        host.querySelector('[data-testid="services-offering-svc-pomade"]'),
      ).toBeNull();

      // Nothing ticked: the ✓ stays, and says what is owed.
      byTestId(host, 'services-offering-svc-cut').click();
      await settle(fixture);
      byTestId(host, 'services-offering-apply').click();
      await settle(fixture);
      expect(textOf(host, 'services-offering-owed')).toBe(
        'Избери поне една услуга.',
      );
      expect(byTestId(host, 'services-offering-page')).toBeTruthy();

      byTestId(host, 'services-offering-svc-cut').click();
      await settle(fixture);
      byTestId(host, 'services-offering-svc-fade').click();
      await settle(fixture);
      expect(
        host.querySelector('[data-testid="services-offering-owed"]'),
      ).toBeNull();
      byTestId(host, 'services-offering-apply').click();
      await settle(fixture);
      expect(
        host.querySelector('[data-testid="services-offering-page"]'),
      ).toBeNull();
      expect(textOf(host, 'services-service-offered-with-value')).toBe(
        '2 услуги',
      );
      expect(calls.sent).toEqual([]);

      byTestId(host, 'services-service-save').click();
      await settle(fixture);
      expect(calls.sent.at(-1)).toMatchObject({
        catalogEdit: CatalogEdit.ChangeService,
        serviceId: POMADE.id,
        upsellOnly: true,
        offeredWith: [CUT.id, FADE.id],
      });
    });

    it('stores every service ticked as none named, so one added later offers it too', async () => {
      const { fixture, host } = await configure([
        CUT,
        FADE,
        SHAVE,
        LENGTHS,
        POMADE,
      ]);
      byTestId(host, 'services-row-svc-pomade').click();
      await settle(fixture);
      byTestId(host, 'services-service-offered-with').click();
      await settle(fixture);
      byTestId(host, 'services-offering-all').click();
      await settle(fixture);
      expect(checked(host, 'services-offering-all')).toBe('true');
      byTestId(host, 'services-offering-apply').click();
      await settle(fixture);
      expect(textOf(host, 'services-service-offered-with-value')).toBe(
        'Всички услуги',
      );
      byTestId(host, 'services-service-save').click();
      await settle(fixture);
      expect(calls.sent.at(-1)).toMatchObject({ offeredWith: [] });
    });

    it('leaves the add-on out of drafts and scheduled changes: changed, both wait, and the footer says why', async () => {
      const { fixture, host } = await configure([CUT, FADE, SHAVE, LENGTHS]);
      byTestId(host, 'services-row-svc-fade').click();
      await settle(fixture);
      expect(textOf(host, 'services-service-add-on-footer')).not.toContain(
        '«Запази»',
      );
      byTestId(host, 'services-service-add-on').click();
      await settle(fixture);
      expect(textOf(host, 'services-service-add-on-footer')).toContain(
        'Добавката се записва само със «Запази»',
      );
      byTestId(host, 'services-service-later').click();
      await settle(fixture);
      expect(
        byTestId<HTMLButtonElement>(host, 'services-service-save-draft')
          .disabled,
      ).toBe(true);
      expect(
        byTestId<HTMLButtonElement>(host, 'services-service-schedule').disabled,
      ).toBe(true);

      // Turned back as stored, both are open again.
      byTestId(host, 'services-service-add-on').click();
      await settle(fixture);
      expect(
        byTestId<HTMLButtonElement>(host, 'services-service-save-draft')
          .disabled,
      ).toBe(false);
    });

    it('adds a new service as an add-on, launched with the rest of its fields', async () => {
      const { fixture, host } = await configure([CUT, FADE, SHAVE, LENGTHS]);
      byTestId(host, 'services-add').click();
      await settle(fixture);
      byTestId(host, 'services-add-service').click();
      await settle(fixture);
      type(host, 'services-service-name-bg', 'Вежди');
      await settle(fixture);
      await translate(fixture, host, 'services-service', 'name', 'Eyebrows');
      byTestId(host, 'services-service-add-on').click();
      await settle(fixture);
      // A new service may wait: the add-on goes with it.
      byTestId(host, 'services-service-later').click();
      await settle(fixture);
      byTestId(host, 'services-service-save-draft').click();
      await settle(fixture);
      expect(calls.sent.at(-1)).toMatchObject({
        catalogEdit: CatalogEdit.AddService,
        upsellOnly: true,
        offeredWith: [],
        serviceStatus: ServiceStatus.Draft,
      });
    });
  });

  it('says so when the list did not load, with «Опитай пак»', async () => {
    const { host } = await configure(undefined, undefined, {
      ...memoryCatalogEditorReadPorts(),
      observeEveryService: () =>
        of(Result.err(RepositoryError.readFailed('services', 'unavailable'))),
    });
    expect(textOf(host, 'services-failed')).toContain(
      'Услугите не се заредиха.',
    );
    expect(byTestId(host, 'services-retry')).toBeTruthy();
  });

  it('says where the first one comes from when nothing is stored', async () => {
    const { host } = await configure([], []);
    expect(textOf(host, 'services-empty')).toContain('Още няма услуги');
  });
});
