import {
  BarberOffering,
  ServiceVariant,
  ServiceTerms,
} from '@creativo/domains/catalog/components';
import type { Money } from '@creativo/domains/foundation/components';
import type { Service } from '@creativo/domains/catalog/entities';
import type {
  DurationMinutes,
  BarberId,
  ServiceVariantId,
  PriceCents,
} from '@creativo/domains/foundation/primitives';

/**
 * What the terms matrix reads of a service — its own `ServiceTerms` fields
 * (the catalogue terms, at the root), the variants it declares (each with
 * its own starting terms) and its offerings. A whole `Service` passes
 * straight in (Law 3: zero inbound mapping).
 */
export type PricedService = ServiceTerms &
  Pick<Service, 'offerings' | 'variants'>;

/** One thing a chair's menu sells: the variant, or `null` for a service that declares none, at its terms. */
export type ServiceOffer = {
  readonly variant: ServiceVariant | null;
  readonly terms: ServiceTerms;
};

/** A closed `[min, max]` of cents or minutes. */
export type OfferingRange<T extends number = number> = {
  readonly min: T;
  readonly max: T;
};

/**
 * OfferingPriceSystem — the service terms matrix (`service.ts:360-412`): which
 * `ServiceTerms` a booking of (service, barber, variant) is charged at, who
 * performs it, and the range the whole matrix spans. The one resolution the
 * server's commit, the bag, the review and the catalogue all read, so a
 * summary can never quote a price the server will not charge.
 */
export const OfferingPriceSystem = {
  /** This barber's offering, or `null` when they do not perform the service. */
  offeringFor(
    service: PricedService,
    barberId: BarberId,
  ): BarberOffering | null {
    for (let i = 0; i < service.offerings.length; i++) {
      const offering = service.offerings[i] as BarberOffering;
      if (offering.barberId === barberId) return offering;
    }
    return null;
  },

  /**
   * The one `ServiceTerms` that applies. Falls back down the axes it cannot
   * resolve: a barber who performs it charges their override for the
   * variant, else their own base — the variant's own terms never reprice a
   * barber; no barber (or one who does not perform it) yields the variant's
   * own starting terms when a declared variant is asked, else the service's
   * own (`docs/designs/catalogue-editor.md` «Variants»). There is always an
   * answer — a struct the caller already holds, never a copy.
   */
  termsFor(
    service: PricedService,
    barberId: BarberId | null,
    variantId: ServiceVariantId | null,
  ): ServiceTerms {
    const offering =
      barberId === null
        ? null
        : OfferingPriceSystem.offeringFor(service, barberId);
    if (offering !== null) return BarberOffering.termsFor(offering, variantId);
    if (variantId === null) return service;
    return ServiceVariant.find(service.variants, variantId) ?? service;
  },

  /** The price of {@link termsFor} as `Money` — what the review and the bag quote. */
  price(
    service: PricedService,
    barberId: BarberId | null,
    variantId: ServiceVariantId | null,
  ): Money {
    return ServiceTerms.price(
      OfferingPriceSystem.termsFor(service, barberId, variantId),
    );
  },

  /**
   * What a chair's menu holds of this service, each at {@link termsFor}'s
   * terms. A service WITH variants is offered per variant, in declared order,
   * and never bare: the server refuses a seat whose price the variant would
   * move. A service without variants is one bare offer.
   */
  offersOf(
    service: PricedService,
    barberId: BarberId,
  ): readonly ServiceOffer[] {
    if (service.variants.length === 0) {
      return [
        {
          variant: null,
          terms: OfferingPriceSystem.termsFor(service, barberId, null),
        },
      ];
    }
    const offers: ServiceOffer[] = [];
    for (let i = 0; i < service.variants.length; i++) {
      const variant = service.variants[i] as ServiceVariant;
      offers.push({
        variant,
        terms: OfferingPriceSystem.termsFor(
          service,
          barberId,
          variant.variantId,
        ),
      });
    }
    return offers;
  },

  /** Who performs the service, in declaration order. */
  performerIds(service: PricedService): readonly BarberId[] {
    const ids: BarberId[] = [];
    for (let i = 0; i < service.offerings.length; i++) {
      ids.push((service.offerings[i] as BarberOffering).barberId);
    }
    return ids;
  },

  isPerformedBy(service: PricedService, barberId: BarberId): boolean {
    return OfferingPriceSystem.offeringFor(service, barberId) !== null;
  },

  /** How many of `services` the barber performs — «12 услуги» on their page. */
  performedCount(
    services: readonly PricedService[],
    barberId: BarberId,
  ): number {
    let count = 0;
    for (let i = 0; i < services.length; i++) {
      if (
        OfferingPriceSystem.isPerformedBy(
          services[i] as PricedService,
          barberId,
        )
      ) {
        count++;
      }
    }
    return count;
  },

  /**
   * Every terms a booking could land on — the service's, each variant's
   * own, then each offering's base and overrides.
   */
  everyTerms(service: PricedService): readonly ServiceTerms[] {
    const all: ServiceTerms[] = [service];
    for (let i = 0; i < service.variants.length; i++) {
      all.push(service.variants[i] as ServiceVariant);
    }
    for (let i = 0; i < service.offerings.length; i++) {
      const offering = service.offerings[i] as BarberOffering;
      const own = BarberOffering.allTerms(offering);
      for (let k = 0; k < own.length; k++) all.push(own[k] as ServiceTerms);
    }
    return all;
  },

  /**
   * Cheapest and dearest the service can be, in cents — the matrix is
   * single-currency (an invariant of the service), so cents compare
   * directly.
   */
  priceRange(service: PricedService): OfferingRange<PriceCents> {
    const all = OfferingPriceSystem.everyTerms(service);
    let min = service.priceCents;
    let max = min;
    for (let i = 1; i < all.length; i++) {
      const price = (all[i] as ServiceTerms).priceCents;
      if (price < min) min = price;
      if (price > max) max = price;
    }
    return { min, max };
  },

  /** Shortest and longest sold duration across the whole matrix. */
  durationRange(service: PricedService): OfferingRange<DurationMinutes> {
    const all = OfferingPriceSystem.everyTerms(service);
    let min = service.durationMinutes;
    let max = min;
    for (let i = 1; i < all.length; i++) {
      const minutes = (all[i] as ServiceTerms).durationMinutes;
      if (minutes < min) min = minutes;
      if (minutes > max) max = minutes;
    }
    return { min, max };
  },
} as const;
