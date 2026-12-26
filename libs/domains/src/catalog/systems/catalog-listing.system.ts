import {
  type BarberOffering,
  ServiceStatus,
} from '@creativo/domains/catalog/components';
import type {
  BarberId,
  LocationId,
} from '@creativo/domains/foundation/primitives';
import {
  type LocationScoped,
  LocationScopeSystem,
} from '@creativo/domains/foundation/systems';

/** What the listing reads of a service: where it is in its life, and who performs it. A whole `Service` passes. */
export type ListableService = {
  readonly serviceStatus: ServiceStatus;
  readonly offerings: readonly BarberOffering[];
};

/** What the listing reads of a barber record. A whole `Barber` passes. */
export type ListedBarber = {
  readonly id: BarberId;
};

/**
 * CatalogListingSystem — the catalogue as the public sees it (team
 * onboarding D3): a service's prices, «от» figures, «anyone» spans and
 * performer lists count only barbers who are LISTED (the public barber
 * list), never a draft's or a staff-only barber's offering — and only an
 * `ACTIVE` service is listed at all: a draft, one upcoming from a launch
 * day and an archived one never reach booking, whichever read brought them
 * (`docs/architecture/decisions/2026-12-18-a-new-service-before-it-is-published.md`).
 */
export const CatalogListingSystem = {
  /** Scope both sides of an offering before quoting a price or a duration. */
  atLocation<S extends ListableService & LocationScoped>(
    services: readonly S[],
    barbers: readonly (ListedBarber & LocationScoped)[],
    locationId: LocationId,
  ): readonly S[] {
    const here = (item: LocationScoped) =>
      LocationScopeSystem.servesLocation(item, locationId);
    return CatalogListingSystem.listedServices(
      services.filter(here),
      barbers.filter(here),
    );
  },

  /**
   * Every service as the public sees it, in the given order:
   *
   * - a service that is not `ACTIVE` — dropped: nobody books it;
   * - a service that lists no performer is everyone's, at its own terms —
   *   kept as it is;
   * - a service whose performers are all listed — kept as it is (the same
   *   object, no copy);
   * - a service some unlisted barber performs — a copy whose `offerings`
   *   keep the listed performers only;
   * - a service ONLY unlisted barbers perform — dropped: an empty
   *   `offerings` would read as "everyone performs it", which the commit
   *   would refuse.
   *
   * One pass over each service's handful of offerings; a `Set` of the
   * listed ids is built once per call.
   */
  listedServices<S extends ListableService>(
    services: readonly S[],
    listedBarbers: readonly ListedBarber[],
  ): readonly S[] {
    const listed = new Set<BarberId>();
    for (let i = 0; i < listedBarbers.length; i++) {
      listed.add((listedBarbers[i] as ListedBarber).id);
    }
    const out: S[] = [];
    for (let i = 0; i < services.length; i++) {
      const service = services[i] as S;
      if (service.serviceStatus !== ServiceStatus.Active) continue;
      const offerings = service.offerings;
      if (offerings.length === 0) {
        out.push(service);
        continue;
      }
      let kept: BarberOffering[] | null = null;
      for (let k = 0; k < offerings.length; k++) {
        const offering = offerings[k] as BarberOffering;
        if (listed.has(offering.barberId)) {
          kept?.push(offering);
        } else if (kept === null) {
          kept = offerings.slice(0, k) as BarberOffering[];
        }
      }
      if (kept === null) out.push(service);
      else if (kept.length > 0) out.push({ ...service, offerings: kept });
    }
    return out;
  },
} as const;
