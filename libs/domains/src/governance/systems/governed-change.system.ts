import type { Actor } from '@creativo/domains/identity/components';
import {
  AuditAction,
  AuditContext,
  AuditTargetRef,
  type GovernedAction,
  GovernedCollection,
  type GovernedDocCollection,
} from '@creativo/domains/governance/components';
import {
  AuditResourceId,
  BookingPolicySettingsId,
  type CustomerId,
  type LocationId,
  OperationId,
  Result,
  StaffPermissionsSettingsId,
  type StoredFields,
  type TriggerEventId,
  type UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { GovernanceError } from '@creativo/domains/governance/errors';
import type {
  AppointmentNote,
  AppointmentPhoto,
} from '@creativo/domains/customers/entities';
import { Collections } from '@creativo/domains/contracts/entities';
import type { ScheduleException } from '@creativo/domains/scheduling/entities';
import {
  AuditSystem,
  type AuditRowPlan,
  type ProfileChange,
} from './audit.system';
import { CanonicalJsonSystem } from '@creativo/domains/foundation/systems';

/**
 * A write to one of the thirteen governed collections, as the
 * document-change trigger sees it (audit-hardening WS-3, RU-40): the
 * delivery's event id (the row id's change key — a redelivery derives the
 * same row), the event's own instant, the collection, the resource
 * `<path>/<docId>` (branded at the wire edge by `AuditResourceId.parse` —
 * Law 7.4, never a raw id field), the client record for a CUSTOMERS write
 * (`CustomerId.parse` of the document id at the edge, else `null`), who
 * wrote it, both sides' existence, the changed top-level field NAMES
 * ({@link GovernedChangeSystem.changedFields}) and the operation THIS write
 * stamped ({@link GovernedChangeSystem.stampedOperationOf}).
 */
export type GovernedChange = {
  readonly governedCollection: GovernedDocCollection;
  readonly eventId: TriggerEventId;
  /** The event's instant; `null` when it did not parse — the plan's `nowUtcMs` stands in. */
  readonly eventAtUtcMs: UtcEpochMs | null;
  readonly resourceId: AuditResourceId;
  readonly targetCustomerId: CustomerId | null;
  readonly writer: Actor;
  readonly beforeExists: boolean;
  readonly afterExists: boolean;
  readonly fields: readonly string[];
  /** The call that made this write — `null` when the write stamped none (the row's `auditOperationId`). */
  readonly writeOperationId: OperationId | null;
};

/** `settings/staffPermissions` as an audit row names it — the document `setStaffPermissions` audits itself. */
const STAFF_PERMISSIONS_RESOURCE = AuditResourceId.forStaffPermissions(
  StaffPermissionsSettingsId.FIXED,
);
const BOOKING_POLICY_RESOURCE = AuditResourceId.forBookingPolicy(
  BookingPolicySettingsId.FIXED,
);

/**
 * One document write the trigger audits — narrowed with `===` on
 * `governedCollection` (RU-40): `USERS` is a {@link ProfileChange}, every
 * other member a {@link GovernedChange}.
 */
export type DocumentChange = ProfileChange | GovernedChange;

/** Code-unit order — the order a `sort()` with no comparator gives strings. */
function byCodeUnit(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** A side's top-level keys, ascending — the field list of a create or a delete. */
function keysOf(side: StoredFields): readonly string[] {
  return Object.keys(side).sort(byCodeUnit);
}

/** Every stored root key of an entity, over all its variants — its `id` is the document id, never a field. */
type StoredKey<T> = T extends unknown ? Exclude<keyof T, 'id'> : never;

/**
 * The key table of one entity: EVERY stored root key, and nothing else —
 * a renamed, added or dropped field fails to compile here.
 */
type KeyTable<T> = { readonly [K in StoredKey<T>]: true };

const NOTE_KEYS: KeyTable<AppointmentNote> = {
  authorUserId: true,
  text: true,
  writtenAtUtcMs: true,
};

const PHOTO_KEYS: KeyTable<AppointmentPhoto> = {
  appointmentId: true,
  barberId: true,
  clientCustomerId: true,
  clientLabel: true,
  height: true,
  label: true,
  path: true,
  photoOrigin: true,
  takenAtUtcMs: true,
  takenByUserId: true,
  url: true,
  width: true,
};

const EXCEPTION_KEYS: KeyTable<ScheduleException> = {
  barberId: true,
  dayBreakRanges: true,
  exceptionEffect: true,
  exceptionRanges: true,
  localDate: true,
  locationId: true,
  utcEpochMs: true,
};

/** The one name a row keeps for every field its collection does not declare (R36). */
const UNKNOWN_FIELD = '<unknown>';

/**
 * The stored keys of a collection whose field NAMES can be caller text:
 * the two the BROWSER writes (`appointmentNotes`, `appointmentPhotos` —
 * `worksTheBook()`), and `scheduleExceptions`, the browser's too until
 * team onboarding O4 put it behind the `setDayExceptions` callable — kept
 * here because the document is world-readable and "structurally
 * reason-free": a key its entity does not declare (a console write naming
 * a reason) never reaches a permanent row by name. `null` for every other
 * collection — written by the Admin SDK only, or by a rule that pins its
 * keys (`keys().hasOnly`: positions, courses, events) — whose names are the
 * schema's.
 */
function knownKeysOf(collection: GovernedDocCollection): object | null {
  switch (collection) {
    case GovernedCollection.AppointmentNotes:
      return NOTE_KEYS;
    case GovernedCollection.AppointmentPhotos:
      return PHOTO_KEYS;
    case GovernedCollection.ScheduleExceptions:
      return EXCEPTION_KEYS;
    default:
      return null;
  }
}

/**
 * The document-change trigger's pure half (audit-hardening WS-3, RU-40):
 * where each governed collection lives, which fields a write changed, its
 * verb, and the ONE row it plans — a users write through
 * `AuditSystem.planProfileChange` (unchanged behaviour), every other
 * collection as a `GOVERNED_DOC_*` row. Names only, never a value (R36).
 * Imports `AuditSystem` one way; `audit.system.ts` never imports this file.
 */
export const GovernedChangeSystem = {
  UNKNOWN_FIELD,

  /** The Firestore collection path of each governed tag — exhaustive. */
  pathOf(governedCollection: GovernedCollection): string {
    switch (governedCollection) {
      case GovernedCollection.Users:
        return Collections.Users;
      case GovernedCollection.Settings:
        return Collections.Settings;
      case GovernedCollection.Services:
        return Collections.Services;
      case GovernedCollection.Barbers:
        return Collections.Barbers;
      case GovernedCollection.Locations:
        return Collections.Locations;
      case GovernedCollection.BarberSchedules:
        return Collections.BarberSchedules;
      case GovernedCollection.ScheduleExceptions:
        return Collections.ScheduleExceptions;
      case GovernedCollection.Coupons:
        return Collections.Coupons;
      case GovernedCollection.Positions:
        return Collections.Positions;
      case GovernedCollection.Courses:
        return Collections.Courses;
      case GovernedCollection.Events:
        return Collections.Events;
      case GovernedCollection.Customers:
        return Collections.Customers;
      case GovernedCollection.AppointmentNotes:
        return Collections.AppointmentNotes;
      case GovernedCollection.AppointmentPhotos:
        return Collections.AppointmentPhotos;
    }
  },

  /**
   * The changed top-level field NAMES, ascending and each once: a create
   * lists the after-image's keys, a delete the before-image's, an update
   * every key whose value differs — compared as key-sorted JSON, so a map
   * whose keys merely reordered is no change and an emptied list is one; a
   * key present on one side only is a change.
   */
  changedFields(
    before: StoredFields | null,
    after: StoredFields | null,
  ): readonly string[] {
    if (before === null) return after === null ? [] : keysOf(after);
    if (after === null) return keysOf(before);
    const canonical = CanonicalJsonSystem.of;
    const keys = new Set<string>([
      ...Object.keys(before),
      ...Object.keys(after),
    ]);
    const changed: string[] = [];
    for (const key of keys) {
      const was = Object.prototype.hasOwnProperty.call(before, key);
      const is = Object.prototype.hasOwnProperty.call(after, key);
      if (was !== is || canonical(before[key]) !== canonical(after[key])) {
        changed.push(key);
      }
    }
    return changed.sort(byCodeUnit);
  },

  /**
   * The field names a row may keep (R36 / T5 — review round 1): on a
   * collection the browser writes with no key-set rule, a name the entity
   * declares is kept and every other one becomes the ONE
   * {@link UNKNOWN_FIELD} marker — a caller-chosen key is caller text (a
   * name, a phone) and never reaches the permanent audit row; the write is
   * still audited. Any other collection's names pass as they are.
   * Ascending, each once.
   */
  namedFields(
    collection: GovernedDocCollection,
    fields: readonly string[],
  ): readonly string[] {
    const known = knownKeysOf(collection);
    if (known === null) return fields;
    const kept = new Set<string>();
    for (let i = 0; i < fields.length; i++) {
      const name = fields[i] as string;
      kept.add(Object.hasOwn(known, name) ? name : UNKNOWN_FIELD);
    }
    return [...kept].sort(byCodeUnit);
  },

  /**
   * The operation id THIS write stamped (`WriteProvenance`, WS-4.3) — the
   * after-image's `writeOperationId` when the write set it: a create that
   * carries one, or an update that changed it. `null` for a delete, for a
   * write that left the field as it was (the id there names an EARLIER call
   * — a console edit must never be credited to it) and for anything
   * `OperationId.is` refuses. `customers`, `barbers` and `services` store
   * the slice among the governed collections today; any other reads `null`.
   */
  stampedOperationOf(
    before: StoredFields | null,
    after: StoredFields | null,
  ): OperationId | null {
    if (after === null) return null;
    const stamped = after['writeOperationId'];
    if (!OperationId.is(stamped)) return null;
    return before !== null && before['writeOperationId'] === stamped
      ? null
      : stamped;
  },

  /**
   * Whether a callable that audits its own write already wrote this
   * event's row (team onboarding D12, the `users` precedent
   * `AuditSystem.auditedByCallable`): a `barbers` or `services` write that
   * STAMPED an operation ({@link GovernedChangeSystem.stampedOperationOf})
   * is a team callable's — its `TEAM_BARBER_*` row, credited to the caller
   * (the changed fields of a record, the services of an offerings save),
   * landed in the same commit — so the trigger plans none and a write
   * never gets two rows. So is a stamped write of
   * `settings/staffPermissions`: `setStaffPermissions` wrote its
   * `TEAM_PERMISSIONS_CHANGED` row beside it (staff permissions P11);
   * a booking policy edit also writes its own governed row. Every other
   * settings document stays the trigger's. A write that
   * stamped nothing (the console, the seed, an Admin-SDK script, the
   * offerings a deleted draft leaves behind) is the trigger's to audit, as
   * is every deletion: a deleted document stamps nothing.
   */
  auditedByCallable(change: GovernedChange): boolean {
    if (change.writeOperationId === null) return false;
    return (
      change.governedCollection === GovernedCollection.Locations ||
      change.governedCollection === GovernedCollection.Barbers ||
      change.governedCollection === GovernedCollection.Services ||
      (change.governedCollection === GovernedCollection.Settings &&
        (change.resourceId === STAFF_PERMISSIONS_RESOURCE ||
          change.resourceId === BOOKING_POLICY_RESOURCE))
    );
  },

  /** A change to the weekly pattern or its holiday departures is one save. */
  locationEdit(
    locationId: LocationId,
    fields: readonly string[],
    actor: Actor,
    nowUtcMs: UtcEpochMs,
    operationId: OperationId,
  ): AuditRowPlan {
    const action = GovernedChangeSystem.action(true, true);
    const resourceId = AuditResourceId.forLocation(locationId);
    return {
      row: {
        recordedAtUtcMs: nowUtcMs,
        resourceId,
        auditOperationId: operationId,
        ...actor,
        ...AuditContext.governed(action, GovernedCollection.Locations, fields),
        ...AuditTargetRef.none(),
      },
      idBasis: AuditSystem.rowBasis(action, resourceId, null, operationId),
    };
  },

  /** Credit the verified owner in the transaction that commits the policy.
   * The public settings document carries only the operation id.
   */
  policyEdit(
    fields: readonly string[],
    existed: boolean,
    actor: Actor,
    nowUtcMs: UtcEpochMs,
    operationId: OperationId,
  ): AuditRowPlan {
    const action = GovernedChangeSystem.action(existed, true);
    return {
      row: {
        recordedAtUtcMs: nowUtcMs,
        resourceId: BOOKING_POLICY_RESOURCE,
        auditOperationId: operationId,
        ...actor,
        ...AuditContext.governed(action, GovernedCollection.Settings, fields),
        ...AuditTargetRef.none(),
      },
      idBasis: AuditSystem.rowBasis(
        action,
        BOOKING_POLICY_RESOURCE,
        null,
        operationId,
      ),
    };
  },

  /** Creation, update and deletion, named apart. */
  action(beforeExists: boolean, afterExists: boolean): GovernedAction {
    if (!beforeExists) return AuditAction.GovernedDocCreated;
    return afterExists
      ? AuditAction.GovernedDocUpdated
      : AuditAction.GovernedDocDeleted;
  },

  /**
   * The ONE row a document write plans — the single planner entry of the
   * document-change trigger. A users write is
   * `AuditSystem.planProfileChange`'s, unchanged. Any other: a write that
   * changed no field plans nothing, and neither does one a callable audited
   * in its own commit ({@link GovernedChangeSystem.auditedByCallable}); an
   * event with no id is refused rather
   * than minted one; otherwise one `GOVERNED_DOC_*` row credited to the
   * writer, stamped with the event's instant, naming the resource, targeted
   * at the client record for a CUSTOMERS write and at nobody otherwise,
   * listing the changed names {@link GovernedChangeSystem.namedFields}
   * keeps, its id basis keyed by the event id (a redelivery derives the
   * same row), naming the operation the write stamped as its
   * `auditOperationId` — the join to that call's outcome line and its own
   * rows — or `null` when it stamped none.
   */
  plan(
    change: DocumentChange,
    nowUtcMs: UtcEpochMs,
  ): Result<AuditRowPlan | null, GovernanceError.AuditEntryEmptyAction> {
    if (change.governedCollection === GovernedCollection.Users) {
      return AuditSystem.planProfileChange(change, nowUtcMs);
    }
    if (change.fields.length === 0) return Result.ok(null);
    if (GovernedChangeSystem.auditedByCallable(change)) return Result.ok(null);
    if (change.eventId.trim().length === 0) {
      return Result.err(GovernanceError.auditEntryEmptyAction());
    }
    const action = GovernedChangeSystem.action(
      change.beforeExists,
      change.afterExists,
    );
    return Result.ok({
      row: {
        recordedAtUtcMs: change.eventAtUtcMs ?? nowUtcMs,
        resourceId: change.resourceId,
        auditOperationId: change.writeOperationId,
        ...change.writer,
        ...AuditContext.governed(
          action,
          change.governedCollection,
          GovernedChangeSystem.namedFields(
            change.governedCollection,
            change.fields,
          ),
        ),
        ...(change.targetCustomerId === null
          ? AuditTargetRef.none()
          : AuditTargetRef.customer(change.targetCustomerId)),
      },
      idBasis: AuditSystem.rowBasis(
        action,
        change.resourceId,
        change.targetCustomerId,
        AuditSystem.changeKey.profile(change.eventId),
      ),
    });
  },
} as const;
