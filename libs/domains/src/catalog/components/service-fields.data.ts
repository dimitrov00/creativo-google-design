import type { ServiceCategoryId } from '@creativo/domains/foundation/primitives';
import type { LocalizedText } from './localized-text.data';
import type { ServiceTerms } from './service-terms.data';

/**
 * A service's own fields once the editor's draft passed every guard
 * (`CatalogEditSystem.serviceFields`): its words in every language, its
 * category and its five terms — what the service sheet edits, and so what
 * a saved draft (`ServiceDraftRecord`) and a scheduled change
 * (`ServiceSchedule`) hold. Never the variants, the barbers' offerings or
 * the cover: each has its own act.
 */
export type ServiceFields = ServiceTerms & {
  readonly name: LocalizedText;
  readonly description: LocalizedText;
  readonly categoryId: ServiceCategoryId;
};
