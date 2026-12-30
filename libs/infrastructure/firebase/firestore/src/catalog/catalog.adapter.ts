import {
  type Firestore,
  type QueryConstraint,
  collection,
  doc,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import type { ClockPorts } from '@creativo/domains/contracts/ports';
import { combineLatest, map } from 'rxjs';
import { LocationClosuresSystem } from '@creativo/domains/scheduling/systems';
import { BarberStatus } from '@creativo/domains/team/components';
import { LocationStatus } from '@creativo/domains/scheduling/components';
import { ServiceStatus } from '@creativo/domains/catalog/components';
import { Result } from '@creativo/domains/foundation/primitives';
import { HttpsStatus } from '@creativo/domains/contracts/errors';
import type { Barber } from '@creativo/domains/team/entities';
import { Collections } from '@creativo/domains/contracts/entities';
import type {
  Service,
  ServiceCategory,
  ServiceDraftRecord,
} from '@creativo/domains/catalog/entities';
import type {
  LocationClosure,
  ShopLocation,
} from '@creativo/domains/scheduling/entities';
import type {
  CatalogEditorReadPorts,
  CatalogReadPorts,
  LocationLoadPorts,
  TeamBarberPorts,
} from '@creativo/domains/catalog/ports';
import { observeQuery, readDoc, type ReadGuard } from '../internal/observe';

/**
 * The catalogue, live (flip 1, plan §3.4) — the successor of
 * `FirestoreCatalogReader`'s four streams. Public-read collections; each
 * query names root keys only and rides its declared index: services #2
 * (`serviceStatus`, `sortOrder`), barbers #4 (`barberStatus`, `sortOrder`),
 * locations #5 (`locationStatus`, `sortOrder`); categories carry no status
 * and order by `sortOrder` alone. Only what `/book` may list: an archived
 * service, an inactive barber and a hidden shop are filtered by the query
 * itself (a service only while `ACTIVE` — an archived one, and a new one
 * still a draft or waiting for its launch day, are not; a barber only while
 * `PUBLIC` — a draft, a staff-only and a departed barber are not), and
 * every stream lists the whole active catalogue.
 */
export const catalogReadPorts = (
  db: Firestore,
  clock: ClockPorts,
  guard: ReadGuard,
): CatalogReadPorts => {
  const ordered = (path: string, ...constraints: readonly QueryConstraint[]) =>
    // unbounded-ok: the shop's own catalogue, which staff write by hand
    query(collection(db, path), ...constraints, orderBy('sortOrder'));

  return {
    observeServices: () =>
      observeQuery<Service>(
        ordered(
          Collections.Services,
          where('serviceStatus', '==', ServiceStatus.Active),
        ),
        Collections.Services,
      ),

    observeBarbers: () =>
      observeQuery<Barber>(
        ordered(
          Collections.Barbers,
          where('barberStatus', '==', BarberStatus.Public),
        ),
        Collections.Barbers,
      ),

    observeCategories: () =>
      observeQuery<ServiceCategory>(
        ordered(Collections.ServiceCategories),
        Collections.ServiceCategories,
      ),

    observeLocations: () =>
      combineLatest([
        observeQuery<ShopLocation>(
          ordered(
            Collections.Locations,
            where('locationStatus', '==', LocationStatus.Active),
          ),
          Collections.Locations,
          guard,
        ),
        observeQuery<LocationClosure>(
          // unbounded-ok: the owner's upcoming exceptions, at most 366 per shop
          query(
            collection(db, Collections.LocationClosures),
            where(
              'utcEpochMs',
              '>=',
              LocationClosuresSystem.readFrom(clock.nowUtcMs()),
            ),
          ),
          Collections.LocationClosures,
        ),
      ]).pipe(
        map(([shops, closures]) => {
          if (!shops.ok) return shops;
          if (!closures.ok) return closures;
          return Result.ok(
            LocationClosuresSystem.withDates(shops.value, closures.value),
          );
        }),
      ),
  };
};

/**
 * The catalogue editor's list (`docs/designs/catalogue-editor.md`) — every
 * service by `sortOrder` (the field's automatic single-field index),
 * whatever its `serviceStatus`: an archived service stays on the editor's
 * page, to be restored, and a new one kept back (`DRAFT`) or waiting for
 * its launch day (`UPCOMING`) is listed in its category. Only catalogue
 * staff may run it: `firestore.rules` keeps an unpublished service from
 * everyone else. Beside it every saved draft (`serviceDrafts`), which only
 * catalogue staff may read.
 */
export const catalogEditorReadPorts = (
  db: Firestore,
): CatalogEditorReadPorts => ({
  observeEveryService: () =>
    observeQuery<Service>(
      // unbounded-ok: the shop's own catalogue, which staff write by hand
      query(collection(db, Collections.Services), orderBy('sortOrder')),
      Collections.Services,
    ),
  observeServiceDrafts: () =>
    observeQuery<ServiceDraftRecord>(
      // unbounded-ok: at most one draft per service of the shop's catalogue
      query(collection(db, Collections.ServiceDrafts)),
      Collections.ServiceDrafts,
    ),
});

/**
 * The barbers OFF the public list (team onboarding D3) — one factory for
 * the web's `TEAM_BARBER_PORTS`:
 *
 * - `observeTeamBarbers` — every barber record by `sortOrder` (the field's
 *   automatic single-field index), whatever its status. Staff only: the
 *   read rule lets staff read a `DRAFT`.
 * - `loadBarbers` — records by id, as single gets, so the read rule judges
 *   each record on its own (a client may read any barber but a `DRAFT`).
 *   An id with no record, or one the reader may not read, is left out; any
 *   other failure answers the first one.
 */
export const teamBarberPorts = (db: Firestore): TeamBarberPorts => ({
  observeTeamBarbers: () =>
    observeQuery<Barber>(
      // unbounded-ok: the shop's own staff, a handful to a few dozen
      query(collection(db, Collections.Barbers), orderBy('sortOrder')),
      Collections.Barbers,
    ),

  loadBarbers: async (ids) => {
    const answers = await Promise.all(
      ids.map((id) => readDoc<Barber>(doc(db, Collections.Barbers, id))),
    );
    const barbers: Barber[] = [];
    for (const answer of answers) {
      if (answer.ok) {
        if (answer.value !== null) barbers.push(answer.value);
      } else if (answer.error.reason !== HttpsStatus.PermissionDenied) {
        return answer;
      }
    }
    return Result.ok(barbers);
  },
});

/**
 * One shop by id, once — `null` when there is no such document (flip 4,
 * plan §3.7): the shop an event save reads its zone from (F-4), whatever
 * its `locationStatus` (a hidden shop still has a clock). The body as
 * stored, beside its id.
 */
export const locationLoadPorts = (
  db: Firestore,
  guard: ReadGuard,
): LocationLoadPorts => ({
  loadLocation: (id) =>
    readDoc<ShopLocation>(doc(db, Collections.Locations, id), guard),
});
