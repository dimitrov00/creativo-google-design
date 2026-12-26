import type { ServiceVariantId } from '@creativo/domains/foundation/primitives';
import type { UiIconName } from '@creativo/ui/foundations';

/**
 * One variant of the service sheet's list, worded: its icon's glyph
 * leading the row (`null` for a variant with none), its name in the
 * language in view, and its own terms — «45 мин · 34,00 €».
 */
export type VariantRowVm = {
  readonly variantId: ServiceVariantId;
  readonly glyph: UiIconName | null;
  readonly name: string;
  readonly terms: string;
};
