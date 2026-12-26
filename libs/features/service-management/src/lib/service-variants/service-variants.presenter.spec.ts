import {
  type ServiceVariant,
  VariantIcon,
} from '@creativo/domains/catalog/components';
import {
  Locale,
  ServiceVariantId,
} from '@creativo/domains/foundation/primitives';
import { deepFreeze, textFixture } from '@creativo/domains/contracts/testing';
import { termsFixture } from '@creativo/domains/booking/testing';
import { variantRowsVm } from './service-variants.presenter';

/** Two hair lengths, each at its own terms; the long one wears an icon. */
const VARIANTS: readonly ServiceVariant[] = deepFreeze([
  {
    variantId: ServiceVariantId.of('short'),
    name: textFixture('Short hair', 'Къса коса'),
    variantIcon: null,
    ...termsFixture(2800, 30),
  },
  {
    variantId: ServiceVariantId.of('long'),
    name: textFixture('Long hair', 'Дълга коса'),
    variantIcon: VariantIcon.Length,
    ...termsFixture(3450, 45),
  },
]);

// `Intl` writes Bulgarian money with a no-break space before the sign.
describe('variantRowsVm', () => {
  it('words each variant in Bulgarian as its name and its own terms, in the order it is handed', () => {
    const rows = variantRowsVm({
      variants: VARIANTS,
      locale: Locale.Bg,
      lang: 'bg-BG',
    });
    expect(rows.map((row) => [row.variantId, row.name, row.terms])).toEqual([
      ['short', 'Къса коса', '30 мин · 28,00\u00a0€'],
      ['long', 'Дълга коса', '45 мин · 34,50\u00a0€'],
    ]);
  });

  it('leads a variant with its icon’s glyph, and one without with none', () => {
    const rows = variantRowsVm({
      variants: VARIANTS,
      locale: Locale.Bg,
      lang: 'bg-BG',
    });
    expect(rows.map((row) => row.glyph)).toEqual([
      null,
      'service.variant.length',
    ]);
  });

  it('words them in English', () => {
    const rows = variantRowsVm({
      variants: VARIANTS,
      locale: Locale.En,
      lang: 'en-GB',
    });
    expect(rows.map((row) => [row.name, row.terms])).toEqual([
      ['Short hair', '30m · €28.00'],
      ['Long hair', '45m · €34.50'],
    ]);
  });

  it('words none when there are none', () => {
    expect(
      variantRowsVm({ variants: [], locale: Locale.Bg, lang: 'bg-BG' }),
    ).toEqual([]);
  });
});
