import {
  ServiceAddOn,
  ServiceLifecycle,
  ServiceSchedule,
  ServiceStatus,
} from '@creativo/domains/catalog/components';
import type { ServiceCategory } from '@creativo/domains/catalog/entities';
import {
  BarberId,
  Locale,
  ServiceCategoryId,
  ServiceId,
  UserId,
} from '@creativo/domains/foundation/primitives';
import { CatalogSystem } from '@creativo/domains/catalog/systems';
import {
  FIXTURE_NOW_UTC_MS,
  localDate,
  textFixture,
} from '@creativo/domains/contracts/testing';
import {
  serviceFixture,
  termsFixture,
} from '@creativo/domains/booking/testing';
import { archivedServicesVm, servicesPageVm } from './admin-services.presenter';
import {
  BG_WORDS,
  EN_WORDS,
  TODAY,
} from './service-schedule.presenter.spec-support';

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
/** Two barbers, each at their own terms: clients see from the cheaper. */
const FADE = serviceFixture({
  id: ServiceId.of('svc-fade'),
  name: textFixture('Skin fade', 'Скин фейд'),
  categoryId: HAIR.id,
  ...termsFixture(3000, 40),
  offerings: [
    { barberId: BarberId.of('ivan'), overrides: [], ...termsFixture(3250, 45) },
    {
      barberId: BarberId.of('maria'),
      overrides: [],
      ...termsFixture(3500, 50),
    },
  ],
  sortOrder: 1,
});
/** Offered by one barber at the catalogue terms (the fixture's default). */
const CUT = serviceFixture({
  id: ServiceId.of('svc-cut'),
  categoryId: HAIR.id,
  sortOrder: 0,
});
/** Performed by nobody: clients see the service's own terms. */
const SHAVE = serviceFixture({
  id: ServiceId.of('svc-shave'),
  name: textFixture('Hot towel shave', 'Бръснене с гореща кърпа'),
  categoryId: HAIR.id,
  ...termsFixture(2200, 25),
  offerings: [],
  serviceStatus: ServiceStatus.Archived,
  sortOrder: 2,
});

const groups = CatalogSystem.byCategory([BEARD, HAIR], [FADE, SHAVE, CUT]);
const MAR_1 = localDate('2027-03-01');

// `Intl` writes Bulgarian money with a no-break space before the sign.
describe('servicesPageVm', () => {
  it('words each category and its services in Bulgarian, with the terms clients see, in the grouping it is handed', () => {
    expect(
      servicesPageVm({
        groups,
        locale: Locale.Bg,
        lang: 'bg-BG',
        fromLabel: 'от',
        addOnLabel: 'Добавка',
        today: TODAY,
        words: BG_WORDS,
        drafts: [],
      }),
    ).toEqual([
      {
        serviceCategoryId: HAIR.id,
        name: 'Коса',
        rows: [
          {
            serviceId: CUT.id,
            name: 'Класическо подстригване',
            terms: '30 мин · 28,00\u00a0€',
            pending: null,
          },
          {
            serviceId: FADE.id,
            name: 'Скин фейд',
            terms: '45 – 50 мин · от 32,50\u00a0€',
            pending: null,
          },
          {
            serviceId: SHAVE.id,
            name: 'Бръснене с гореща кърпа',
            terms: '25 мин · 22,00\u00a0€',
            pending: null,
          },
        ],
      },
      { serviceCategoryId: BEARD.id, name: 'Брада', rows: [] },
    ]);
  });

  it('words the same list in English', () => {
    const [hair] = servicesPageVm({
      groups,
      locale: Locale.En,
      lang: 'en-GB',
      fromLabel: 'from',
      addOnLabel: 'Add-on',
      today: TODAY,
      words: EN_WORDS,
      drafts: [],
    });
    expect(hair?.name).toBe('Hair');
    expect(hair?.rows.map((row) => `${row.name} — ${row.terms}`)).toEqual([
      'Classic cut — 30m · €28.00',
      'Skin fade — 45–50m · from €32.50',
      'Hot towel shave — 25m · €22.00',
    ]);
  });

  it('says, quietly under the name, a draft and a change scheduled from a day', () => {
    const scheduled = {
      ...CUT,
      ...ServiceSchedule.of(MAR_1, { ...CUT, ...termsFixture(3200, 30) }),
    };
    const draft = {
      ...CUT,
      id: FADE.id,
      draftedByUserId: UserId.of('u-editor'),
      draftedAtUtcMs: FIXTURE_NOW_UTC_MS,
    };
    const rows = (lang: 'bg' | 'en') =>
      servicesPageVm({
        groups: CatalogSystem.byCategory([HAIR], [scheduled, FADE, SHAVE]),
        locale: lang === 'bg' ? Locale.Bg : Locale.En,
        lang: lang === 'bg' ? 'bg-BG' : 'en-GB',
        fromLabel: 'от',
        addOnLabel: 'Добавка',
        today: TODAY,
        words: lang === 'bg' ? BG_WORDS : EN_WORDS,
        drafts: [draft],
      })[0]?.rows.map((row) => row.pending);
    expect(rows('bg')).toEqual(['Промяна от 1 март', 'Чернова', null]);
    expect(rows('en')).toEqual(['Change from 1 March', 'Draft', null]);
  });

  it('says a new service not published yet: a draft, or the day it launches', () => {
    const kept = { ...CUT, ...ServiceLifecycle.draft() };
    const soon = { ...FADE, ...ServiceLifecycle.upcoming(MAR_1) };
    const nextYear = {
      ...SHAVE,
      ...ServiceLifecycle.upcoming(localDate('2028-03-01')),
    };
    const rows = (lang: 'bg' | 'en') =>
      servicesPageVm({
        groups: CatalogSystem.byCategory([HAIR], [kept, soon, nextYear]),
        locale: lang === 'bg' ? Locale.Bg : Locale.En,
        lang: lang === 'bg' ? 'bg-BG' : 'en-GB',
        fromLabel: 'от',
        addOnLabel: 'Добавка',
        today: TODAY,
        words: lang === 'bg' ? BG_WORDS : EN_WORDS,
        drafts: [],
      })[0]?.rows.map((row) => row.pending);
    expect(rows('bg')).toEqual([
      'Чернова',
      'Нова от 1 март',
      'Нова от 1 март 2028 г.',
    ]);
    expect(rows('en')).toEqual([
      'Draft',
      'New from 1 March',
      'New from 1 March 2028',
    ]);
  });
  it('says an add-on first on the quiet line, before what is still to come', () => {
    const pomade = {
      ...CUT,
      ...ServiceAddOn.withEvery(),
      ...ServiceLifecycle.draft(),
    };
    const massage = { ...FADE, ...ServiceAddOn.with([CUT.id]) };
    const rows = (lang: 'bg' | 'en') =>
      servicesPageVm({
        groups: CatalogSystem.byCategory([HAIR], [pomade, massage, SHAVE]),
        locale: lang === 'bg' ? Locale.Bg : Locale.En,
        lang: lang === 'bg' ? 'bg-BG' : 'en-GB',
        fromLabel: lang === 'bg' ? 'от' : 'from',
        addOnLabel: lang === 'bg' ? 'Добавка' : 'Add-on',
        today: TODAY,
        words: lang === 'bg' ? BG_WORDS : EN_WORDS,
        drafts: [],
      })[0]?.rows.map((row) => row.pending);
    expect(rows('bg')).toEqual(['Добавка · Чернова', 'Добавка', null]);
    expect(rows('en')).toEqual(['Add-on · Draft', 'Add-on', null]);
  });
});

describe('archivedServicesVm', () => {
  it('words the archived services at the page’s foot as every row, in the order handed', () => {
    expect(
      archivedServicesVm([SHAVE], {
        locale: Locale.Bg,
        lang: 'bg-BG',
        fromLabel: 'от',
        addOnLabel: 'Добавка',
        today: TODAY,
        words: BG_WORDS,
        drafts: [],
      }),
    ).toEqual([
      {
        serviceId: SHAVE.id,
        name: 'Бръснене с гореща кърпа',
        terms: '25 мин · 22,00\u00a0€',
        pending: null,
      },
    ]);
  });
});
