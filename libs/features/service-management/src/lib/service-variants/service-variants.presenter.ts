import type { ServiceVariant } from '@creativo/domains/catalog/components';
import type { Locale } from '@creativo/domains/foundation/primitives';
import {
  VARIANT_ICON_GLYPHS,
  formatServiceMeta,
} from '@creativo/features/catalog-browser';
import {
  formatCents,
  formatMinutesRange,
} from '@creativo/ui/foundations/formatting';
import type { VariantRowVm } from './service-variants.vm';

/** What the service sheet's variant list is worded from. */
export type VariantRowsInput = {
  /** The service's variants, in the order clients are offered them. */
  readonly variants: readonly ServiceVariant[];
  /** The language in view: which text of each name is shown. */
  readonly locale: Locale;
  /** The `Intl` locale the figures are written in. */
  readonly lang: string;
};

/**
 * The variant list, worded (Law 10): each variant as its icon's glyph (or
 * none), its name and its OWN terms, in the catalogue line's shape (`formatServiceMeta`). Those are
 * the terms a booking with no barber who performs the service is quoted
 * (`OfferingPriceSystem.termsFor`); a barber's own price for a variant is
 * the team page's, not this list's.
 */
export function variantRowsVm(
  input: VariantRowsInput,
): readonly VariantRowVm[] {
  return input.variants.map((variant) => ({
    variantId: variant.variantId,
    glyph:
      variant.variantIcon === null
        ? null
        : VARIANT_ICON_GLYPHS[variant.variantIcon],
    name: variant.name[input.locale],
    terms: formatServiceMeta({
      duration: formatMinutesRange(
        variant.durationMinutes,
        variant.durationMinutes,
        input.lang,
      ),
      price: formatCents(variant.priceCents, variant.currency, input.lang),
      fromLabel: '',
      spread: false,
    }),
  }));
}
