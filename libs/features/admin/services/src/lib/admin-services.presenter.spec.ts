import { ServiceStatus } from '@core/components';
import type { ServiceCategory } from '@core/entities';
import {
  BarberId,
  Locale,
  ServiceCategoryId,
  ServiceId,
} from '@core/primitives';
import { CatalogSystem } from '@core/systems';
import { serviceFixture, termsFixture, textFixture } from '@core/testing';
import { servicesPageVm } from './admin-services.presenter';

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

// `Intl` writes Bulgarian money with a no-break space before the sign.
describe('servicesPageVm', () => {
  it('words each category and its services in Bulgarian, with the terms clients see, in the grouping it is handed', () => {
    expect(
      servicesPageVm({
        groups,
        locale: Locale.Bg,
        lang: 'bg-BG',
        fromLabel: 'от',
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
            archived: false,
          },
          {
            serviceId: FADE.id,
            name: 'Скин фейд',
            terms: '45 – 50 мин · от 32,50\u00a0€',
            archived: false,
          },
          {
            serviceId: SHAVE.id,
            name: 'Бръснене с гореща кърпа',
            terms: '25 мин · 22,00\u00a0€',
            archived: true,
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
    });
    expect(hair?.name).toBe('Hair');
    expect(hair?.rows.map((row) => `${row.name} — ${row.terms}`)).toEqual([
      'Classic cut — 30m · €28.00',
      'Skin fade — 45–50m · from €32.50',
      'Hot towel shave — 25m · €22.00',
    ]);
  });
});
