import { BarberId, ServiceVariantId } from '@core/primitives';
import {
  deepFreeze,
  serviceFixture,
  termsFixture,
  textFixture,
} from '@core/testing';
import {
  type ChairTimeWords,
  chairTimeValue,
  servicePreviewVm,
} from './service-preview.presenter';

const WORDS = {
  bg: { from: 'от', untitled: 'Нова услуга' },
  en: { from: 'from', untitled: 'New service' },
} as const;

/** A service nobody performs yet: it quotes its own terms. */
const ALONE = serviceFixture({ ...termsFixture(2800, 30), offerings: [] });
/** Two barbers at different prices: the card quotes «from» the cheaper. */
const SHARED = serviceFixture({
  ...termsFixture(2800, 30),
  offerings: [
    { barberId: BarberId.of('ivan'), overrides: [], ...termsFixture(3000, 30) },
    {
      barberId: BarberId.of('maria'),
      overrides: [],
      ...termsFixture(3500, 40),
    },
  ],
});

describe('servicePreviewVm', () => {
  it('words the booking card: the name, and its own price with no «from»', () => {
    expect(
      servicePreviewVm({
        priced: ALONE,
        name: 'Класическо подстригване',
        words: WORDS.bg,
        lang: 'bg-BG',
      }),
    ).toEqual({
      name: 'Класическо подстригване',
      named: true,
      meta: '28,00\u00a0€',
    });
  });

  it('quotes «from» the cheapest when the barbers charge differently', () => {
    expect(
      servicePreviewVm({
        priced: SHARED,
        name: 'Classic cut',
        words: WORDS.en,
        lang: 'en-GB',
      }).meta,
    ).toBe('from €30.00');
  });

  it('names a service with no name yet by the untitled word, quietly', () => {
    const vm = servicePreviewVm({
      priced: ALONE,
      name: '   ',
      words: WORDS.en,
      lang: 'en-GB',
    });
    expect(vm.name).toBe('New service');
    expect(vm.named).toBe(false);
  });

  it('keeps no price line while a typed figure does not parse', () => {
    expect(
      servicePreviewVm({
        priced: null,
        name: 'Fade',
        words: WORDS.en,
        lang: 'en-GB',
      }).meta,
    ).toBeNull();
  });

  it('quotes a service with variants from its cheapest variant', () => {
    const variants = serviceFixture({
      ...termsFixture(2800, 30),
      offerings: [],
      variants: [
        {
          variantId: ServiceVariantId.of('short'),
          name: textFixture('Short', 'Къса'),
          ...termsFixture(2500, 30),
        },
        {
          variantId: ServiceVariantId.of('long'),
          name: textFixture('Long', 'Дълга'),
          ...termsFixture(3500, 45),
        },
      ],
    });
    expect(
      servicePreviewVm({
        priced: variants,
        name: 'Cut',
        words: WORDS.bg,
        lang: 'bg-BG',
      }).meta,
    ).toBe('от 25,00\u00a0€');
  });

  it('is pure: the same input gives the same card, the input untouched', () => {
    const input = deepFreeze({
      priced: SHARED,
      name: 'Cut',
      words: WORDS.en,
      lang: 'en-GB',
    });
    expect(servicePreviewVm(input)).toEqual(servicePreviewVm(input));
  });
});

describe('chairTimeValue', () => {
  const words = (lang: 'bg' | 'en'): ChairTimeWords =>
    lang === 'bg'
      ? {
          none: 'Няма',
          before: (m) => `${m} мин преди`,
          after: (m) => `${m} мин след`,
          both: (b, a) => `${b} + ${a} мин`,
        }
      : {
          none: 'None',
          before: (m) => `${m} min before`,
          after: (m) => `${m} min after`,
          both: (b, a) => `${b} + ${a} min`,
        };

  it('says none when the chair is held for nothing around the service', () => {
    expect(chairTimeValue(0, 0, words('bg'))).toBe('Няма');
    expect(chairTimeValue(0, 0, words('en'))).toBe('None');
  });

  it('names the one side the chair is held on', () => {
    expect(chairTimeValue(5, 0, words('bg'))).toBe('5 мин преди');
    expect(chairTimeValue(0, 10, words('en'))).toBe('10 min after');
  });

  it('adds both sides when both are held', () => {
    expect(chairTimeValue(5, 10, words('bg'))).toBe('5 + 10 мин');
    expect(chairTimeValue(5, 10, words('en'))).toBe('5 + 10 min');
  });
});
