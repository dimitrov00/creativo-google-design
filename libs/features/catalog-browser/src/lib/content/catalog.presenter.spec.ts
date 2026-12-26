import {
  CompositionKind,
  ServiceComposition,
  type ServiceVariant,
  VariantIcon,
} from '@creativo/domains/catalog/components';
import { Money } from '@creativo/domains/foundation/components';
import type { Service } from '@creativo/domains/catalog/entities';
import {
  BarberId,
  Currency,
  MediaRefId,
  ServiceId,
  ServiceVariantId,
} from '@creativo/domains/foundation/primitives';
import {
  barberFixture,
  cents,
  duration,
  serviceFixture,
  termsFixture,
} from '@creativo/domains/booking/testing';
import {
  barberToVm,
  formatServiceMeta,
  serviceCardPrice,
  serviceDurationRange,
  serviceGalleryFrames,
  servicePriceFrom,
  serviceToVm,
  termsPrice,
  termsToVm,
} from './catalog.presenter';

const IVAN = BarberId.of('ivan');
const NIKO = BarberId.of('niko');
const LONG = ServiceVariantId.of('long');

/**
 * A cut two barbers perform: Ivan at 14,50 € / 35 min (18,50 € / 50 min for
 * long hair), Niko at 13,00 € / 30 min — every figure in `currency`.
 */
function cut(currency: Currency = Currency.EUR): Service {
  const ivan = termsFixture(1450, 35, 0, 0, currency);
  // As stored, in the service's currency (a stored BGN figure is no new
  // amount, so no edge guard reads it); its own terms are the service's,
  // which only a booking with no barber who performs it would see.
  const variants: readonly ServiceVariant[] = [
    {
      variantId: LONG,
      name: { en: 'Long hair', bg: 'Дълга коса' },
      variantIcon: VariantIcon.Length,
      ...ivan,
    },
  ];
  return serviceFixture({
    id: ServiceId.of('svc-cut'),
    ...ivan,
    variants,
    offerings: [
      {
        barberId: IVAN,
        ...ivan,
        overrides: [
          { variantId: LONG, ...termsFixture(1850, 50, 0, 0, currency) },
        ],
      },
      {
        barberId: NIKO,
        ...termsFixture(1300, 30, 0, 0, currency),
        overrides: [],
      },
    ],
  });
}

describe('catalog.presenter — the service view model carries cents, currency and brands', () => {
  it('carries the catalogue’s figures as the system answered them, in the stored currency', () => {
    const vm = serviceToVm(cut(), undefined, undefined);
    expect(vm.id).toBe(ServiceId.of('svc-cut'));
    expect(vm.currency).toBe(Currency.EUR);
    // Niko's base is the cheapest base offering.
    expect(vm.priceFromCents).toBe(cents(1300));
    // Across every bookable terms: 13,00 € up to Ivan's long cut at 18,50 €.
    expect(vm.cardPrice).toEqual({ cheapestCents: cents(1300), spread: true });
    expect(vm.minutesRange).toEqual({ min: duration(30), max: duration(50) });
    expect(vm.variants).toEqual([
      {
        id: LONG,
        name: { en: 'Long hair', bg: 'Дълга коса' },
        variantIcon: VariantIcon.Length,
      },
    ]);
    expect(vm.offerings).toEqual([
      {
        barberId: IVAN,
        base: {
          priceCents: cents(1450),
          currency: Currency.EUR,
          minutes: duration(35),
        },
      },
      {
        barberId: NIKO,
        base: {
          priceCents: cents(1300),
          currency: Currency.EUR,
          minutes: duration(30),
        },
      },
    ]);
  });

  it('lists a bundle’s members by their service ids', () => {
    const bundle = serviceFixture({
      id: ServiceId.of('svc-full-care'),
      ...ServiceComposition.bundle([
        ServiceId.of('svc-cut'),
        ServiceId.of('svc-shave'),
      ]),
    });
    const vm = serviceToVm(bundle, undefined, undefined);
    expect(vm.compositionKind).toBe(CompositionKind.Bundle);
    expect(vm.includes).toEqual([
      ServiceId.of('svc-cut'),
      ServiceId.of('svc-shave'),
    ]);
  });

  it('carries the barber’s own id', () => {
    const vm = barberToVm(barberFixture({ id: IVAN }), undefined, undefined);
    expect(vm.id).toBe(IVAN);
  });

  it('says whether a portrait is stored, apart from whether its URL has resolved yet', () => {
    const none = barberToVm(barberFixture({ id: IVAN }), undefined, undefined);
    expect(none).toMatchObject({ avatarSrc: '', hasAvatar: false });

    const stored = barberFixture({
      id: IVAN,
      avatarMediaId: MediaRefId.of('media-ivan'),
      avatarMediaPath: 'barbers/ivan.jpg',
    });
    // Still resolving: no URL yet, but a portrait is stored.
    expect(barberToVm(stored, undefined, undefined)).toMatchObject({
      avatarSrc: '',
      hasAvatar: true,
    });
    expect(
      barberToVm(stored, 'https://example.test/ivan.jpg', undefined),
    ).toMatchObject({
      avatarSrc: 'https://example.test/ivan.jpg',
      hasAvatar: true,
    });
  });

  it('takes the specialty and the gallery from art direction only, and never a rating', () => {
    const barber = barberFixture({
      id: IVAN,
      title: { en: 'Barber', bg: 'Бръснар' },
    });
    const bare = barberToVm(barber, undefined, undefined);
    // The title is the card's role line already: no stand-in specialty.
    expect(bare.specialty).toBeNull();
    expect(bare.gallery).toEqual([]);
    expect('rating' in bare).toBe(false);

    const art = {
      specialty: { en: 'Scissors', bg: 'Ножица' },
      gallery: ['https://example.test/work/cut.jpg'],
      objectPosition: '50% 40%',
    };
    const styled = barberToVm(barber, undefined, art);
    expect(styled.specialty).toBe(art.specialty);
    expect(styled.gallery).toBe(art.gallery);
    expect(styled.objectPosition).toBe('50% 40%');
  });

  it('hands every figure on as money in the service’s stored currency (DEP-19)', () => {
    const eur = serviceToVm(cut(), undefined, undefined);
    expect(servicePriceFrom(eur)).toEqual(
      Money.fromCents(cents(1300), Currency.EUR),
    );
    expect(serviceCardPrice(eur)).toEqual(
      Money.fromCents(cents(1300), Currency.EUR),
    );
    const bgn = serviceToVm(cut(Currency.BGN), undefined, undefined);
    expect(servicePriceFrom(bgn)).toEqual(
      Money.fromCents(cents(1300), Currency.BGN),
    );
    expect(serviceCardPrice(bgn)).toEqual(
      Money.fromCents(cents(1300), Currency.BGN),
    );
    expect(serviceDurationRange(eur)).toBe(eur.minutesRange);
  });

  it('quotes terms as their stored cents, currency and minutes', () => {
    const terms = termsToVm(termsFixture(1850, 50));
    expect(terms).toEqual({
      priceCents: cents(1850),
      currency: Currency.EUR,
      minutes: duration(50),
    });
    expect(termsPrice(terms)).toEqual(
      Money.fromCents(cents(1850), Currency.EUR),
    );
  });
});

describe('formatServiceMeta — the card’s second line', () => {
  it('reads «от» only when some terms cost more', () => {
    expect(
      formatServiceMeta({ price: '13,00 €', fromLabel: 'от', spread: true }),
    ).toBe('от 13,00 €');
    expect(
      formatServiceMeta({ price: '13,00 €', fromLabel: 'от', spread: false }),
    ).toBe('13,00 €');
    expect(
      formatServiceMeta({
        duration: '30–50 мин',
        price: '13,00 €',
        fromLabel: 'от',
        spread: true,
      }),
    ).toBe('30–50 мин · от 13,00 €');
  });
});

describe('serviceGalleryFrames — the sheet’s gallery', () => {
  const photos = ['https://media.test/a.jpg', 'https://media.test/b.jpg'];
  const art = ['/work/one.jpg', '/work/two.jpg'];

  it('leads with the shop’s own photos, in the order they arrive, then the art', () => {
    expect(serviceGalleryFrames(photos, art)).toEqual([
      'https://media.test/a.jpg',
      'https://media.test/b.jpg',
      '/work/one.jpg',
      '/work/two.jpg',
    ]);
  });

  it('shows a picture named by both once, where the photos put it', () => {
    expect(
      serviceGalleryFrames(['/work/two.jpg', 'https://media.test/a.jpg'], art),
    ).toEqual(['/work/two.jpg', 'https://media.test/a.jpg', '/work/one.jpg']);
  });

  it('is the art as it is without photos, and the photos alone without art', () => {
    expect(serviceGalleryFrames([], art)).toBe(art);
    expect(serviceGalleryFrames(photos, [])).toEqual(photos);
    expect(serviceGalleryFrames([], [])).toEqual([]);
  });

  it('leaves its inputs as they were', () => {
    const before = [...photos];
    serviceGalleryFrames(photos, art);
    expect(photos).toEqual(before);
  });
});
