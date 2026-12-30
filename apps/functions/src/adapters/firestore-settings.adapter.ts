import type { Firestore } from 'firebase-admin/firestore';
import { Result } from '@creativo/domains/foundation/primitives';
import { BookingPolicy } from '@creativo/domains/booking/components';
import { StaffPermissions } from '@creativo/domains/team/components';
import {
  BOOKING_POLICY_DOC,
  Collections,
  STAFF_PERMISSIONS_DOC,
} from '@creativo/domains/contracts/entities';
import type { BookingPolicySettings } from '@creativo/domains/booking/entities';
import type {
  PolicyReadPorts,
  StaffPermissionsReadPorts,
} from '@creativo/domains/scheduling/ports';
import { readFailed } from './store-answer';

/**
 * `settings/bookingPolicy`, read OUTSIDE any transaction on purpose
 * (`LoadPolicy`, blueprint §4.1): policy is tuning data and never widens a
 * booking's conflict set. The document IS the flat `BookingPolicySettings`
 * entity (Law 5), spread beside its id as stored; it reaches the pipelines
 * through the component's own edge guard, `BookingPolicy.withDefaults`
 * (§9 D28), so an absent document — the normal case, not a failure — or a
 * partial one reads as the defaults field by field. Only a read that throws
 * is a failure: a `RepositoryError` value, never a rejection.
 *
 * `settings/staffPermissions` (staff permissions P5, P6) is read the same
 * way for the callables that have no transaction to read it in — the
 * analytics pair: the stored body goes through `StaffPermissions.read`, so
 * an absent document is every cell at its default, and an absent field or
 * a hand-edited value is the guard's to answer, never a failure.
 */

const POLICY_PATH = `${Collections.Settings}/${BOOKING_POLICY_DOC}`;
const PERMISSIONS_PATH = `${Collections.Settings}/${STAFF_PERMISSIONS_DOC}`;

export const firestoreSettingsPorts = (
  db: Firestore,
): PolicyReadPorts & StaffPermissionsReadPorts => ({
  loadPolicy: async () => {
    try {
      const snap = await db.doc(POLICY_PATH).get();
      const stored = snap.exists
        ? ({ id: snap.id, ...snap.data() } as BookingPolicySettings)
        : null;
      return Result.ok(BookingPolicy.withDefaults(stored));
    } catch (error) {
      return Result.err(readFailed(POLICY_PATH, error));
    }
  },
  loadStaffPermissions: async (member) => {
    try {
      const [snap, personal] = await Promise.all([
        db.doc(PERMISSIONS_PATH).get(),
        member
          ? db
              .doc(
                PERMISSIONS_PATH +
                  '/' +
                  Collections.MemberScopes +
                  '/' +
                  member,
              )
              .get()
          : null,
      ]);
      return Result.ok(
        StaffPermissions.forMember(
          StaffPermissions.read(snap.exists ? snap.data() : null),
          personal?.exists ? personal.data() : null,
        ),
      );
    } catch (error) {
      return Result.err(readFailed(PERMISSIONS_PATH, error));
    }
  },
});
