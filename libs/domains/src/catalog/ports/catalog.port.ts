import type { Observable } from 'rxjs';
import type { CatalogCall } from '@creativo/domains/catalog/components';
import type {
  BarberId,
  Result,
  LocationId,
  LocalDate,
  ServiceId,
} from '@creativo/domains/foundation/primitives';
import type { RepositoryError } from '@creativo/domains/contracts/errors';
import type { Callable } from '@creativo/domains/scheduling/ports';
import type { Barber } from '@creativo/domains/team/entities';
import type {
  ServiceCategory,
  Service,
  ServiceDraftRecord,
} from '@creativo/domains/catalog/entities';
import type { ShopLocation } from '@creativo/domains/scheduling/entities';

/**
 * The catalogue's read ports (blueprint §4.2) — one function per query
 * shape, the entities straight from `snap.data()` (no mapper), every one
 * naming its error: `Result<X, RepositoryError>`. Successor of the
 * application layer's `CatalogReader` (`catalog-reader.port.ts`) and the
 * functions' own catalogue reads (`request-waitlist.ts:130-170`). The web
 * streams list the WHOLE active catalogue — every reader wants all of it —
 * so no query filters on `categoryId` or `locationIds`.
 */

/** Live ACTIVE services of every category, `orderBy sortOrder` (index #2). */
export type ObserveServices = () => Observable<
  Result<readonly Service[], RepositoryError>
>;

/**
 * Live PUBLIC barbers of every shop — the ones listed and bookable online
 * (team onboarding D3) — `orderBy sortOrder` (index #4).
 */
export type ObserveBarbers = () => Observable<
  Result<readonly Barber[], RepositoryError>
>;

/**
 * Live EVERY barber record, whatever its `barberStatus` — a draft being set
 * up, a staff-only barber, a leaver — `orderBy sortOrder` (team onboarding
 * D3). Staff only: the `barbers` read rule refuses a `DRAFT` to anyone
 * else, so a client's unfiltered list would be refused whole.
 */
export type ObserveTeamBarbers = () => Observable<
  Result<readonly Barber[], RepositoryError>
>;

/**
 * Barber records by id, once each — the ones that exist and the reader may
 * read, in the order asked (a `DRAFT` is skipped for a client, as is an id
 * with no record): the names on a client's past visits with a barber who
 * is not listed any more.
 */
export type LoadBarbers = (
  ids: readonly BarberId[],
) => Promise<Result<readonly Barber[], RepositoryError>>;

/**
 * Live EVERY service, whatever its `serviceStatus` — an archived one too —
 * `orderBy sortOrder` (the automatic single-field index): the catalogue
 * editor's list (`docs/designs/catalogue-editor.md`). Public-read, like
 * the active stream.
 */
export type ObserveEveryService = () => Observable<
  Result<readonly Service[], RepositoryError>
>;

/**
 * Every saved draft of a service (`serviceDrafts/{serviceId}`, at most one
 * per service) — the catalogue editor's private drafts («Drafts and
 * scheduled changes»). Staff who write the catalogue only: clients never
 * read a draft.
 */
export type ObserveServiceDrafts = () => Observable<
  Result<readonly ServiceDraftRecord[], RepositoryError>
>;

/**
 * `editCatalog` — one act on the catalogue: a category added, renamed,
 * removed or reordered; a service added, changed, archived or restored,
 * reordered, or its cover set from a staged picture or removed
 * (`docs/designs/catalogue-editor.md`).
 */
export type EditCatalog = Callable<CatalogCall.Edit, CatalogCall.Saved>;

/** Live service categories, `orderBy sortOrder` (no status is stored). */
export type ObserveCategories = () => Observable<
  Result<readonly ServiceCategory[], RepositoryError>
>;

/** Live ACTIVE shops, the active status, `orderBy sortOrder` (index #5). */
export type ObserveLocations = () => Observable<
  Result<readonly ShopLocation[], RepositoryError>
>;

/**
 * What a request reads of the catalogue before deciding: the named
 * services, positions preserved (`services[i]` is `serviceIds[i]`, `null`
 * when absent — refused as an unknown service by the system, exactly as the
 * commit refuses it), and the named shop (`null` when none was named or it
 * is gone).
 */
export type CatalogSnapshot = {
  readonly services: readonly (Service | null)[];
  readonly location: ShopLocation | null;
};

/**
 * `loadCatalog` (§4.1 `requestWaitlist`) — one `getAll` of the cart's
 * services and one read of the named shop (`loadCartServices` /
 * `loadNamedShop`, `request-waitlist.ts:130-170`). The read bound
 * (`MAX_SERVICES_PER_PERSON`) is checked by the system BEFORE this runs.
 */
export type LoadCatalog = (
  serviceIds: readonly ServiceId[],
  locationId: LocationId | null,
) => Promise<Result<CatalogSnapshot, RepositoryError>>;

/**
 * The listed catalogue a freed day is searched with — every ACTIVE service
 * and shop and every PUBLIC barber (three single-field equality queries,
 * bodies straight from `snap.data()`).
 */
export type ListedCatalog = {
  readonly services: readonly Service[];
  readonly locations: readonly ShopLocation[];
  readonly barbers: readonly Barber[];
};
export type LoadListedCatalog = (
  day: LocalDate,
) => Promise<Result<ListedCatalog, RepositoryError>>;

/**
 * The ids of every LIVE barber record — `STAFF_ONLY` or `PUBLIC`, never a
 * `DRAFT` or `DEPARTED` (team onboarding D3) — bodies not read: the
 * population a daily job measures, beside the roster.
 */
export type ListLiveBarberIds = () => Promise<
  Result<readonly BarberId[], RepositoryError>
>;

/** `locations/{id}`, once — `null` when absent (an event save's zone, F-4). */
export type LoadLocation = (
  id: LocationId,
) => Promise<Result<ShopLocation | null, RepositoryError>>;

// ── Focused bundles (Law 9 — composed with `&`, never sliced) ─────────────

/** The catalogue's four live streams — the bundle the web's `CATALOG_PORTS` token binds. */
export type CatalogReadPorts = {
  readonly observeServices: ObserveServices;
  readonly observeBarbers: ObserveBarbers;
  readonly observeCategories: ObserveCategories;
  readonly observeLocations: ObserveLocations;
};

/** Every service, live, archived ones too, and their saved drafts — the catalogue editor's list. */
export type CatalogEditorReadPorts = {
  readonly observeEveryService: ObserveEveryService;
  readonly observeServiceDrafts: ObserveServiceDrafts;
};

/** The catalogue editor's one write — bound to the callable client. */
export type CatalogEditPorts = {
  readonly editCatalog: EditCatalog;
};

/** The whole team, live — staff surfaces only. */
export type TeamBarberReadPorts = {
  readonly observeTeamBarbers: ObserveTeamBarbers;
};

/** Barber records by id — a past visit's name. */
export type BarberLookupPorts = {
  readonly loadBarbers: LoadBarbers;
};

/**
 * Every read of barbers OFF the public list — the web's ONE
 * `TEAM_BARBER_PORTS` token and adapter factory (`teamBarberPorts`).
 */
export type TeamBarberPorts = TeamBarberReadPorts & BarberLookupPorts;

/** The cart's services and named shop in one read — the functions' `firestore-catalog.adapter.ts`. */
export type CatalogLoadPorts = {
  readonly loadCatalog: LoadCatalog;
};

/** Every listed service, shop and barber — the waitlist matcher's day read. */
export type ListedCatalogPorts = {
  readonly loadListedCatalog: LoadListedCatalog;
};

/** Every live barber's id — the lead-time sampler's population filter. */
export type LiveBarberListPorts = {
  readonly listLiveBarberIds: ListLiveBarberIds;
};

/** One shop by id — `LOCATION_LOAD_PORTS` (an event save's zone, F-4). */
export type LocationLoadPorts = {
  readonly loadLocation: LoadLocation;
};

/**
 * The deployment's main shop — configuration, not a read (F-4): a boundary
 * with no location in scope places its wall clock on this shop's zone.
 * `DEFAULT_LOCATION_PORTS`, bound from `TenantConfig.DEFAULT`.
 */
export type DefaultLocationPorts = {
  readonly defaultLocationId: LocationId;
};

/** The catalogue context's whole port suite — an intersection of its bundles. */
export type CatalogPorts = CatalogReadPorts &
  CatalogLoadPorts &
  ListedCatalogPorts;
