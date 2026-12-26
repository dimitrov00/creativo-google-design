import {
  ServiceVariantId,
  Result,
} from '@creativo/domains/foundation/primitives';
import { CatalogError } from '@creativo/domains/catalog/errors';
import { LocalizedText } from './localized-text.data';
import { ServiceTerms } from './service-terms.data';
import type { ServiceTermsInput } from './service-terms-input.data';
import type { VariantIcon } from './variant-icon.data';

/**
 * A choice WITHIN a service that can move its terms — "short hair" vs "long
 * hair" on a haircut (`service-terms.ts:151`), an element of
 * `Service.variants`. Flat (Law 6): its own id (`variantId`, N10), its name
 * and its OWN five `ServiceTerms` fields — the variant's starting terms
 * (`docs/designs/catalogue-editor.md` «Variants»), in its service's
 * currency. They are what a booking of the variant is charged while nobody
 * performs the service; a barber who performs it charges THEIR override for
 * it, else their own base (`barber-offering.data.ts`), because the same
 * variant costs different amounts depending on who performs it.
 *
 * `variantIcon` is the mark it wears where it is chosen — one of the curated
 * set, or `null` for none (`variant-icon.data.ts`).
 */
export type ServiceVariant = {
  readonly variantId: ServiceVariantId;
  readonly name: LocalizedText;
  readonly variantIcon: VariantIcon | null;
} & ServiceTerms;

export const ServiceVariant = {
  /**
   * The edge guard for one variant, every violation at once: a blank id
   * (`CATALOG_ID_EMPTY`), each blank locale of the name and the terms' own
   * violations (`ServiceTerms.parse`). The id is kept exactly as given; the
   * name is trimmed; the icon is carried as given (its type is the closed
   * set — the wire reads untrusted input into it).
   */
  parse(
    raw: ServiceVariant.Input,
  ): Result<ServiceVariant, readonly CatalogError.Terms[]> {
    const errors: CatalogError.Terms[] = [];
    if (raw.variantId.trim().length === 0) {
      errors.push(CatalogError.idEmpty('ServiceVariantId'));
    }
    const name = LocalizedText.parse(raw.name);
    if (!name.ok) errors.push(...name.error);
    const terms = ServiceTerms.parse(raw);
    if (!terms.ok) errors.push(...terms.error);
    if (!name.ok || !terms.ok || errors.length > 0) return Result.err(errors);
    return Result.ok({
      variantId: ServiceVariantId.of(raw.variantId),
      name: name.value,
      variantIcon: raw.variantIcon,
      ...terms.value,
    });
  },

  /**
   * A service's declared variants, in order: an id declared a second time is
   * `CATALOG_SERVICE_DUPLICATE_VARIANT` (the repeat is skipped, not parsed),
   * and every variant's own violations are reported too.
   */
  parseAll(
    raws: readonly ServiceVariant.Input[],
  ): Result<readonly ServiceVariant[], readonly CatalogError.Terms[]> {
    const errors: CatalogError.Terms[] = [];
    const variants: ServiceVariant[] = [];
    for (let i = 0; i < raws.length; i++) {
      const raw = raws[i] as ServiceVariant.Input;
      if (declaredBefore(raws, i)) {
        errors.push(CatalogError.serviceDuplicateVariant(raw.variantId));
        continue;
      }
      const parsed = ServiceVariant.parse(raw);
      if (parsed.ok) variants.push(parsed.value);
      else errors.push(...parsed.error);
    }
    return errors.length > 0 ? Result.err(errors) : Result.ok(variants);
  },

  /**
   * The declared variant `variantId` names, or `null` — a linear scan;
   * variant lists are a handful long.
   */
  find(
    variants: readonly ServiceVariant[],
    variantId: ServiceVariantId,
  ): ServiceVariant | null {
    for (let i = 0; i < variants.length; i++) {
      const variant = variants[i] as ServiceVariant;
      if (variant.variantId === variantId) return variant;
    }
    return null;
  },
} as const;

/** An earlier entry declares the same raw id — a linear scan; variant lists are a handful long. */
function declaredBefore(
  raws: readonly ServiceVariant.Input[],
  index: number,
): boolean {
  const id = (raws[index] as ServiceVariant.Input).variantId;
  for (let j = 0; j < index; j++) {
    if ((raws[j] as ServiceVariant.Input).variantId === id) return true;
  }
  return false;
}

export namespace ServiceVariant {
  /** A variant as authored, before its edge guard. */
  export type Input = {
    readonly variantId: string;
    readonly name: LocalizedText;
    readonly variantIcon: VariantIcon | null;
  } & ServiceTermsInput;
}
