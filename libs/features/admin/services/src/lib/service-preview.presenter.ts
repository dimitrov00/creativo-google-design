import { CatalogPricingSystem, type CatalogPriced } from '@core/systems';
import { formatServiceMeta } from '@creativo/features/shared/catalog';
import { formatCents } from '@creativo/ui/wall-clock';
import type { ServicePreviewVm } from './admin-services.vm';

/** What the service sheet's preview is drawn from. */
export type ServicePreviewInput = {
  /**
   * The service as the sheet holds it now: the terms typed so far over the
   * stored variants and barbers' offerings (none for a new service). `null`
   * while a typed figure does not parse — the card then keeps its last line.
   */
  readonly priced: CatalogPriced | null;
  /** The name in the language in view, as typed. */
  readonly name: string;
  readonly words: {
    /** «от» / «from», the booking card's own prefix. */
    readonly from: string;
    /** What a service with no name yet is called on its card. */
    readonly untitled: string;
  };
  /** The `Intl` locale figures are written in. */
  readonly lang: string;
};

/**
 * THE SERVICE AS CLIENTS SEE IT: the booking card's two lines — the name
 * and the price tag — worded from what the sheet holds now, so the card
 * changes as the owner types. The tag is the booking card's own:
 * `CatalogPricingSystem.cardPrice` decides the cheapest bookable price and
 * whether anyone charges more («от …»), over every barber's terms and
 * every variant, and `formatServiceMeta` words it, as booking does.
 */
export function servicePreviewVm(input: ServicePreviewInput): ServicePreviewVm {
  const name = input.name.trim();
  return {
    name: name === '' ? input.words.untitled : name,
    named: name !== '',
    meta: input.priced === null ? null : metaOf(input.priced, input),
  };
}

function metaOf(priced: CatalogPriced, input: ServicePreviewInput): string {
  const tag = CatalogPricingSystem.cardPrice(priced);
  return formatServiceMeta({
    price: formatCents(tag.cheapestCents, priced.currency, input.lang),
    fromLabel: input.words.from,
    spread: tag.spread,
  });
}

/** The words the preparation and clean-up fold reads in. */
export type ChairTimeWords = {
  readonly none: string;
  readonly before: (minutes: number) => string;
  readonly after: (minutes: number) => string;
  readonly both: (before: number, after: number) => string;
};

/**
 * The fold's value while it is closed: what the chair is held for around
 * the service — «Няма», «5 мин преди», «10 мин след», «5 + 10 мин».
 */
export function chairTimeValue(
  setupMinutes: number,
  cleanupMinutes: number,
  words: ChairTimeWords,
): string {
  if (setupMinutes === 0 && cleanupMinutes === 0) return words.none;
  if (cleanupMinutes === 0) return words.before(setupMinutes);
  if (setupMinutes === 0) return words.after(cleanupMinutes);
  return words.both(setupMinutes, cleanupMinutes);
}
