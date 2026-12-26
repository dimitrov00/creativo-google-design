import { type DocBody, StaffPermissions } from '@core/components';
import {
  type Appointment,
  type AppointmentPhoto,
  type AuditEntry,
  type Barber,
  type BarberBusyDay,
  type BarberSchedule,
  type CapacityMonth,
  Collections,
  BARBER_LINK_DOC,
  Subcollections,
  type Customer,
  type ScheduleException,
  type Service,
  type ServiceCategory,
  type ServicePhoto,
  type ServiceDraftRecord,
  type ShopLocation,
  STAFF_PERMISSIONS_DOC,
  type StaffPermissionsSettings,
  type User,
  type WaitlistRequest,
} from '@core/entities';
import { type MemoryStore, bodyOf, memoryStore } from '@core/testing';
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

/** The owner's cells as the store holds them: every cell at its default when there is no document. */
export function permissionsIn(store: MemoryStore): StaffPermissions {
  const body = store.get(`${Collections.Settings}/${STAFF_PERMISSIONS_DOC}`);
  return StaffPermissions.read(body ?? null);
}
