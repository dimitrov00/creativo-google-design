import type { Firestore } from 'firebase-admin/firestore';
import {
  type AppointmentId,
  BarberId,
  Result,
} from '@creativo/domains/foundation/primitives';
import type { BusyKey } from '@creativo/domains/scheduling/primitives';
import type { RepositoryError } from '@creativo/domains/contracts/errors';
import type { Appointment } from '@creativo/domains/booking/entities';
import type {
  BarberBusyDay,
  BarberSchedule,
  ScheduleException,
} from '@creativo/domains/scheduling/entities';
import { Collections } from '@creativo/domains/contracts/entities';
import type {
  AppointmentLoadPorts,
  BarberListPorts,
  ShopDayReadPorts,
} from '@creativo/domains/scheduling/ports';
import type { Log } from '@creativo/domains/contracts/ports';
import type { StoredGuardOf } from '@creativo/domains/contracts/systems';
import { admitStored } from './firestore-tx.adapter';
import { readFailed } from './store-answer';

/**
 * The scheduling server reads outside any transaction (flip 1, blueprint
 * §4.1) — the waitlist matcher's day and the capacity sweep's population:
 *
 * - `loadSchedule` — `barberSchedules/{barberId}`;
 * - `loadBusyDay` — `barberBusy/{BusyKey}`, as stored (the caller pads it:
 *   `schedulingPortsContract`);
 * - `loadScheduleException` — `scheduleExceptions/{BusyKey}`, the same key;
 * - `loadAppointment` — `appointments/{appointmentId}`, the day writer's
 *   one read by id (staff analytics v2: the visit a follow-up was booked
 *   from), through the appointment guard like every other single read;
 * - `listBarbers` — the ROSTERED barbers: the ids of `barberSchedules`,
 *   bodies not read (`select()`).
 *
 * Bodies are spread as stored (`{ id, ...snap.data() }`), `null` when absent;
 * a read that throws answers a `RepositoryError` value whose `reason` is the
 * failure's canonical code.
 *
 * A present document of a guarded collection (`barberBusy` — the guard
 * registry the composition root passes, `StoredDocumentSystem.guardOf`)
 * passes its stored-document guard first (edge hardening D-3, a SINGLE
 * read): admitted, it is the same object as before; refused, the read
 * answers `RepositoryError.malformed(path, field)` and logs the refusal
 * once (`LogEvent.DocumentRefused` — `'malformed document refused'` —
 * `{ path, field }`). The registry
 * and the log are REQUIRED (OR-33, DEP-F24): a bare
 * `firestoreSchedulePorts(db)` does not type-check.
 */

/**
 * One document by collection and id — the entity, `null` when absent, or
 * the guard's refusal (logged once) when the collection is guarded and the
 * document malformed.
 */
async function loadOne<E>(
  db: Firestore,
  collection: string,
  id: string,
  guardOf: StoredGuardOf,
  log: Log,
): Promise<Result<E | null, RepositoryError>> {
  const path = `${collection}/${id}`;
  let snap;
  try {
    snap = await db.collection(collection).doc(id).get();
  } catch (error) {
    return Result.err(readFailed(path, error));
  }
  if (!snap.exists) return Result.ok(null);
  return admitStored<E>(
    guardOf,
    collection,
    { id: snap.id, ...snap.data() },
    log,
  );
}

export const firestoreSchedulePorts = (
  db: Firestore,
  guardOf: StoredGuardOf,
  log: Log,
): BarberListPorts & ShopDayReadPorts & AppointmentLoadPorts => ({
  loadSchedule: (barberId) =>
    loadOne<BarberSchedule>(
      db,
      Collections.BarberSchedules,
      barberId,
      guardOf,
      log,
    ),

  loadBusyDay: (key: BusyKey) =>
    loadOne<BarberBusyDay>(db, Collections.BarberBusy, key, guardOf, log),

  loadScheduleException: (key: BusyKey) =>
    loadOne<ScheduleException>(
      db,
      Collections.ScheduleExceptions,
      key,
      guardOf,
      log,
    ),

  loadAppointment: (appointmentId: AppointmentId) =>
    loadOne<Appointment>(
      db,
      Collections.Appointments,
      appointmentId,
      guardOf,
      log,
    ),

  listBarbers: async () => {
    try {
      // unbounded-ok: one document per barber
      const snap = await db
        .collection(Collections.BarberSchedules)
        .select()
        .get();
      return Result.ok(snap.docs.map((doc) => BarberId.of(doc.id)));
    } catch (error) {
      return Result.err(readFailed(Collections.BarberSchedules, error));
    }
  },
});
