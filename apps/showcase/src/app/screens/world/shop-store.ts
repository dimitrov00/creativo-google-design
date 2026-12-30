import type { DocBody } from '@creativo/domains/contracts/components';
import {
  StaffPermissions,
  StaffPolicy,
} from '@creativo/domains/team/components';
import { Result, type UserId } from '@creativo/domains/foundation/primitives';
import { RepositoryError } from '@creativo/domains/contracts/errors';
import type { Appointment } from '@creativo/domains/booking/entities';
import type {
  AppointmentPhoto,
  Customer,
} from '@creativo/domains/customers/entities';
import type { AuditEntry } from '@creativo/domains/governance/entities';
import type {
  Barber,
  StaffPermissionsSettings,
} from '@creativo/domains/team/entities';
import type {
  BarberBusyDay,
  BarberSchedule,
  CapacityMonth,
  ScheduleException,
  ShopLocation,
} from '@creativo/domains/scheduling/entities';
import {
  Collections,
  BARBER_LINK_DOC,
  Subcollections,
  STAFF_PERMISSIONS_DOC,
} from '@creativo/domains/contracts/entities';
import type {
  Service,
  ServiceCategory,
  ServicePhoto,
  ServiceDraftRecord,
} from '@creativo/domains/catalog/entities';
import type { User } from '@creativo/domains/identity/entities';
import type { WaitlistRequest } from '@creativo/domains/waitlist/entities';
import {
  type MemoryStore,
  bodyOf,
  customerOf,
  memoryStore,
} from '@creativo/domains/contracts/testing';
import { loyaltyAccountFixtures } from '@creativo/domains/loyalty/testing';
import { PEOPLE } from './people';
import { onShowcaseDay } from './showcase-clock';
import type { Shop } from './shop';

/**
 * THE SHOP AS ITS DATABASE — the shop's entities as the documents the
 * server's pipelines read and write (`collection/id` → the entity minus its
 * id, Law 5), in the same in-memory store their own specs run on. An act
 * the app sends (`shop-server.ts`) changes this store; the tables the
 * screens read are refilled from it after every act, so a booking made on
 * one screen is on the next one.
 */

/**
 * The rows the screens read — the store's collections as arrays, kept in
 * step with it by {@link refillTables}. The in-memory read ports hold these
 * very arrays and read them when asked, so a refill is all a read needs.
 */
export type ShopTables = {
  readonly locations: ShopLocation[];
  readonly barbers: Barber[];
  readonly categories: ServiceCategory[];
  readonly services: Service[];
  /** The catalogue editor's private drafts — none in the starting shop. */
  readonly serviceDrafts: ServiceDraftRecord[];
  readonly schedules: BarberSchedule[];
  readonly exceptions: ScheduleException[];
  readonly busyDays: BarberBusyDay[];
  readonly visits: Appointment[];
  readonly audit: AuditEntry[];
  readonly waitlist: WaitlistRequest[];
  readonly customers: Customer[];
  readonly users: User[];
  /** The services' galleries, and the visits' photos (staff-written in production). */
  readonly servicePhotos: ServicePhoto[];
  readonly appointmentPhotos: AppointmentPhoto[];
  /**
   * The `capacity/{YYYY-MM}` months Book's calendar reads for every day
   * but today. Nothing in the starting shop: the server's sweep writes them
   * (`sweepCapacity`), as production's 03:00 sweep and write triggers do.
   */
  readonly capacityMonths: CapacityMonth[];
};

/** Which collection each table is the rows of. */
const TABLE_COLLECTIONS: Readonly<Record<keyof ShopTables, string>> = {
  locations: Collections.Locations,
  barbers: Collections.Barbers,
  categories: Collections.ServiceCategories,
  services: Collections.Services,
  serviceDrafts: Collections.ServiceDrafts,
  schedules: Collections.BarberSchedules,
  exceptions: Collections.ScheduleExceptions,
  busyDays: Collections.BarberBusy,
  visits: Collections.Appointments,
  audit: Collections.AuditLog,
  waitlist: Collections.WaitlistRequests,
  customers: Collections.Customers,
  users: Collections.Users,
  servicePhotos: Collections.ServicePhotos,
  appointmentPhotos: Collections.AppointmentPhotos,
  capacityMonths: Collections.Capacity,
};

const TABLES = Object.keys(TABLE_COLLECTIONS) as (keyof ShopTables)[];

/** The page and the server share one account for the signed-in client. */
export function loyaltyOf(shop: Shop) {
  const client = PEOPLE.client.user;
  if (!client) return null;
  const customerId = customerOf(client.id);
  if (
    !shop.customers.some((c) => c.id === customerId && c.userId === client.id)
  )
    return null;
  const template = loyaltyAccountFixtures.georgi;
  return onShowcaseDay({
    ...template,
    uid: client.id,
    customerId,
    account: { ...template.account, id: customerId, customerId },
  });
}

/**
 * The store the shop starts from: its entities, the people's accounts, and
 * the owner's permission cells — none when every cell is at its default,
 * as a shop whose owner never opened «Права» stores none.
 */
export function storeOf(
  shop: Shop,
  users: readonly User[],
  permissions: StaffPermissions,
): MemoryStore {
  const rows: Readonly<Record<keyof ShopTables, readonly { id: string }[]>> = {
    ...shop,
    users,
    serviceDrafts: [],
    audit: [],
    waitlist: [],
    capacityMonths: [],
  };
  const documents = TABLES.flatMap((table) =>
    rows[table].map((entity) => ({
      path: [TABLE_COLLECTIONS[table], entity.id],
      body: bodyOf(entity),
    })),
  );
  const holder = loyaltyOf(shop);
  if (holder)
    documents.push({
      path: [Collections.LoyaltyAccounts, holder.customerId],
      body: bodyOf(holder.account),
    });
  for (const user of users) {
    if (user.linkedBarberId)
      documents.push({
        path: [
          Collections.Barbers,
          user.linkedBarberId,
          Subcollections.Restricted,
          BARBER_LINK_DOC,
        ],
        body: { linkedUserId: user.id },
      });
  }
  const unset = StaffPermissions.LEVELS.every((level) =>
    StaffPermissions.CAPABILITIES.every(
      (capability) =>
        permissions[StaffPermissions.fieldOf(level, capability)] === null,
    ),
  );
  if (!unset) {
    const settings: Omit<StaffPermissionsSettings, 'id'> = {
      ...permissions,
      writeOperationId: null,
    };
    documents.push({
      path: [Collections.Settings, STAFF_PERMISSIONS_DOC],
      body: settings as DocBody,
    });
  }
  return memoryStore(documents);
}

/** Every document of one collection, as its entity, by id. */
export function rowsOf<E>(store: MemoryStore, collection: string): E[] {
  const prefix = `${collection}/`;
  const rows: E[] = [];
  for (const [key, body] of store) {
    if (!key.startsWith(prefix)) continue;
    const id = key.slice(prefix.length);
    if (id.includes('/')) continue;
    rows.push({ id, ...body } as E);
  }
  return rows;
}

/** Fresh tables over `store`. */
export function tablesOf(store: MemoryStore): ShopTables {
  const tables = {} as Record<keyof ShopTables, unknown[]>;
  for (const table of TABLES) {
    tables[table] = rowsOf(store, TABLE_COLLECTIONS[table]);
  }
  return tables as ShopTables;
}

/** Refills every table from `store`, in place — the arrays the read ports hold stay the same arrays. */
export function refillTables(tables: ShopTables, store: MemoryStore): void {
  for (const table of TABLES) {
    const rows = tables[table] as unknown[];
    rows.splice(0, rows.length, ...rowsOf(store, TABLE_COLLECTIONS[table]));
  }
}

const PERMISSIONS_PATH = `${Collections.Settings}/${STAFF_PERMISSIONS_DOC}`;
const DIRECTORY_PATH = `${PERMISSIONS_PATH}/${Collections.StaffPolicy}/current`;

/** Level settings alone for the editor, or the effective settings for one account. */
export function permissionsIn(
  store: MemoryStore,
  member: UserId | null,
): StaffPermissions {
  const base = StaffPermissions.read(store.get(PERMISSIONS_PATH));
  if (member === null) return base;
  const overlay = store.get(
    `${PERMISSIONS_PATH}/${Collections.MemberScopes}/${member}`,
  );
  return StaffPermissions.forMember(base, overlay);
}

/** A malformed directory must never look like an empty one to the editor. */
export function directoryIn(
  store: MemoryStore,
): Result<StaffPolicy | null, RepositoryError> {
  const body = store.get(DIRECTORY_PATH);
  if (body === undefined) return Result.ok(null);
  const directory = StaffPolicy.read(body);
  return directory === null
    ? Result.err(
        RepositoryError.readFailed(DIRECTORY_PATH, 'invalid-directory'),
      )
    : Result.ok(directory);
}
