import type { ServiceVariantId } from '@core/primitives';

/**
 * One variant of the service sheet's list, worded: its name in the
 * language in view, and its own terms — «45 мин · 34,00 €».
 */
export type VariantRowVm = {
  readonly variantId: ServiceVariantId;
  readonly name: string;
  readonly terms: string;
};
