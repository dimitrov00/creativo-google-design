import { BarberStatus } from '@creativo/domains/team/components';
import { LocationStatus } from '@creativo/domains/scheduling/components';
import { ServiceStatus } from '@creativo/domains/catalog/components';
import { TenantConfig } from '@creativo/domains/contracts/components';
import {
  type LocationId,
  Result,
} from '@creativo/domains/foundation/primitives';
import type { Barber } from '@creativo/domains/team/entities';
import type {
  Service,
  ServiceCategory,
  ServiceDraftRecord,
} from '@creativo/domains/catalog/entities';
import type { ShopLocation } from '@creativo/domains/scheduling/entities';
import type {
  CatalogEditorReadPorts,
  CatalogReadPorts,
  DefaultLocationPorts,
  LocationLoadPorts,
} from '@creativo/domains/catalog/ports';
import { bySortOrder, stream } from '@creativo/domains/contracts/testing';

/** What `memoryCatalogReadPorts` reads; every collection empty when omitted. */
export type CatalogReadState = {
  readonly services: readonly Service[];
  readonly barbers: readonly Barber[];
  readonly categories: readonly ServiceCategory[];
  readonly locations: readonly ShopLocation[];
};

/**
 * `CATALOG_PORTS` — the four live streams: ACTIVE services, PUBLIC barbers,
 * every category, ACTIVE shops — each by `sortOrder`.
 */
export function memoryCatalogReadPorts(
  state: Partial<CatalogReadState> = {},
): CatalogReadPorts {
  return {
    observeServices: () =>
      stream(() =>
        (state.services ?? [])
          .filter((entry) => entry.serviceStatus === ServiceStatus.Active)
          .sort(bySortOrder),
      ),
    observeBarbers: () =>
      stream(() =>
        (state.barbers ?? [])
          .filter((entry) => entry.barberStatus === BarberStatus.Public)
          .sort(bySortOrder),
      ),
    observeCategories: () =>
      stream(() => [...(state.categories ?? [])].sort(bySortOrder)),
    observeLocations: () =>
      stream(() =>
        (state.locations ?? [])
          .filter((entry) => entry.locationStatus === LocationStatus.Active)
          .sort(bySortOrder),
      ),
  };
}

/** `CATALOG_EDITOR_READ_PORTS` — every service, archived ones too, by `sortOrder`, and the saved drafts. */
export function memoryCatalogEditorReadPorts(
  state: {
    readonly services?: readonly Service[];
    readonly drafts?: readonly ServiceDraftRecord[];
  } = {},
): CatalogEditorReadPorts {
  return {
    observeEveryService: () =>
      stream(() => [...(state.services ?? [])].sort(bySortOrder)),
    observeServiceDrafts: () => stream(() => [...(state.drafts ?? [])]),
  };
}

/** `LOCATION_LOAD_PORTS` — a shop of `world` (e.g. a `ProgramsWorld`) by id, `null` when absent. */
export function memoryLocationLoadPorts(world: {
  readonly locations: ReadonlyMap<LocationId, ShopLocation>;
}): LocationLoadPorts {
  return {
    loadLocation: async (id) => Result.ok(world.locations.get(id) ?? null),
  };
}

/** `DEFAULT_LOCATION_PORTS` — the deployment's main shop, `TenantConfig.DEFAULT`'s unless given. */
export function memoryDefaultLocationPorts(
  defaultLocationId: LocationId = TenantConfig.DEFAULT.defaultLocationId,
): DefaultLocationPorts {
  return { defaultLocationId };
}
