import type { ServiceCategory } from '@creativo/domains/catalog/entities';
import type { Result } from '@creativo/domains/foundation/primitives';
import type {
  CatalogContentService,
  CatalogWording,
  TeamCatalogService,
} from '@creativo/features/catalog-browser';
import type { ClientCardCatalog } from './client-card.contracts';

/** What a host reads the card's catalogue from. */
export interface ClientCardCatalogSources {
  readonly catalog: CatalogContentService;
  readonly team: TeamCatalogService;
  readonly content: CatalogWording;
  /**
   * The service categories as they stand (`null` until read) — asked when a
   * name is, so their arrival re-words the card without a new catalogue,
   * which the card would read the whole person again for.
   */
  readonly categories: () => Result<readonly ServiceCategory[], unknown> | null;
  readonly locationCount: number;
}

/**
 * The shop's catalogue as the card needs it, over the two shared catalogue
 * services: the dashboard's visit sheet and the client list hand the card
 * the same one.
 */
export function clientCardCatalogOf(
  sources: ClientCardCatalogSources,
): ClientCardCatalog {
  const { catalog, team, content, categories, locationCount } = sources;
  return {
    serviceName: (id) => {
      const service = catalog.findAnyService(id);
      return service === undefined ? null : content.text(service.name);
    },
    serviceCoverSrc: (id) => catalog.coverUrl(id) ?? null,
    serviceCategory: (id) => {
      const service = catalog.findAnyService(id);
      const read = categories();
      if (service === undefined || read === null || !read.ok) return null;
      const category = read.value.find(
        (entry) => entry.id === service.categoryId,
      );
      return category === undefined
        ? null
        : { id: category.id, name: content.text(category.name) };
    },
    barberName: (id) => {
      const barber = team.findTeamBarber(id);
      return barber === undefined ? null : content.text(barber.name);
    },
    barberAvatarSrc: (id) => team.findTeamBarberVm(id)?.avatarSrc ?? null,
    barberIds: () => team.currentBarbers().map((entry) => entry.id),
    locationName: (id) => {
      const location = catalog.locations().find((entry) => entry.id === id);
      return location === undefined
        ? null
        : content.text(location.shortName ?? location.name);
    },
    locationCoverSrc: () => null,
    locationCount,
    locationTimeZone: (id) =>
      catalog.locations().find((entry) => entry.id === id)?.timeZone ?? null,
  };
}
