import { describe, expect, it } from 'vitest';
import { ServiceVariantId } from '@creativo/domains/foundation/primitives';
import { termsFixture } from '@creativo/domains/booking/testing';
import { ServiceVariant } from './service-variant.data';
import { VariantIcon } from './variant-icon.data';

/** A variant's own starting terms as authored: 18,50 € for 50 minutes, no pads. */
const RAW_TERMS = {
  priceCents: 1850,
  currency: 'EUR',
  durationMinutes: 50,
  setupMinutes: 0,
  cleanupMinutes: 0,
} as const;

const TERMS = termsFixture(1850, 50);

describe('ServiceVariant.parse', () => {
  const name = { bg: 'Къса коса', en: 'Short hair' };

  it('accepts an author-chosen slug, trims the name and reads its own terms and icon', () => {
    expect(
      ServiceVariant.parse({
        variantId: 'short',
        variantIcon: VariantIcon.Length,
        name: { bg: ' Къса коса ', en: 'Short hair' },
        ...RAW_TERMS,
        currency: 'eur',
      }),
    ).toEqual({
      ok: true,
      value: {
        variantId: ServiceVariantId.of('short'),
        name,
        variantIcon: VariantIcon.Length,
        ...TERMS,
      },
    });
  });

  it('rejects a blank id, blank name fields and bad terms together', () => {
    const result = ServiceVariant.parse({
      variantId: '  ',
      variantIcon: null,
      name: { bg: '', en: 'Short' },
      ...RAW_TERMS,
      durationMinutes: 0,
    });
    expect(result).toEqual({
      ok: false,
      error: [
        { errorCode: 'CATALOG_ID_EMPTY', idType: 'ServiceVariantId' },
        { errorCode: 'CATALOG_LOCALIZED_TEXT_FIELD_EMPTY', locale: 'bg' },
        { errorCode: 'CATALOG_SERVICE_INVALID_DURATION', rawValue: 0 },
      ],
    });
  });

  it('reports a blank id alone when the name and terms are fine', () => {
    expect(
      ServiceVariant.parse({
        variantId: '',
        name,
        variantIcon: null,
        ...RAW_TERMS,
      }),
    ).toEqual({
      ok: false,
      error: [{ errorCode: 'CATALOG_ID_EMPTY', idType: 'ServiceVariantId' }],
    });
  });
});

describe('ServiceVariant.parseAll', () => {
  const short = {
    variantId: 'short',
    variantIcon: null,
    name: { bg: 'Къса', en: 'Short' },
    ...RAW_TERMS,
  };
  const long = {
    variantId: 'long',
    variantIcon: null,
    name: { bg: 'Дълга', en: 'Long' },
    ...RAW_TERMS,
  };

  it('keeps declaration order', () => {
    const result = ServiceVariant.parseAll([short, long]);
    expect(result.ok && result.value.map((v) => v.variantId)).toEqual([
      'short',
      'long',
    ]);
  });

  it('accepts no variants — no variant step when booking', () => {
    expect(ServiceVariant.parseAll([])).toEqual({ ok: true, value: [] });
  });

  it('rejects a duplicate variant declaration', () => {
    expect(ServiceVariant.parseAll([short, long, short])).toEqual({
      ok: false,
      error: [
        { errorCode: 'CATALOG_SERVICE_DUPLICATE_VARIANT', variantId: 'short' },
      ],
    });
  });

  it('reports each variant’s own violations beside the duplicates', () => {
    const result = ServiceVariant.parseAll([
      {
        variantId: 'x',
        variantIcon: null,
        name: { bg: 'X', en: '' },
        ...RAW_TERMS,
      },
      {
        variantId: 'x',
        variantIcon: null,
        name: { bg: 'X', en: 'X' },
        ...RAW_TERMS,
      },
    ]);
    expect(result.ok === false && result.error.map((e) => e.errorCode)).toEqual(
      [
        'CATALOG_LOCALIZED_TEXT_FIELD_EMPTY',
        'CATALOG_SERVICE_DUPLICATE_VARIANT',
      ],
    );
  });
});

describe('ServiceVariant.find', () => {
  const short = {
    variantId: ServiceVariantId.of('short'),
    variantIcon: null,
    name: { bg: 'Къса', en: 'Short' },
    ...TERMS,
  };
  const long = {
    variantId: ServiceVariantId.of('long'),
    variantIcon: null,
    name: { bg: 'Дълга', en: 'Long' },
    ...TERMS,
  };

  it('finds a declared variant, and answers null for one that is not', () => {
    expect(
      ServiceVariant.find([short, long], ServiceVariantId.of('long')),
    ).toBe(long);
    expect(
      ServiceVariant.find([short], ServiceVariantId.of('long')),
    ).toBeNull();
  });
});
