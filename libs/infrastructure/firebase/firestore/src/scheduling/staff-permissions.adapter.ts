import { type Firestore, doc } from 'firebase/firestore';
import { combineLatest, map, of } from 'rxjs';
import {
  StaffPermissions,
  type StaffPolicy,
} from '@creativo/domains/team/components';
import { Result } from '@creativo/domains/foundation/primitives';
import {
  Collections,
  STAFF_PERMISSIONS_DOC,
} from '@creativo/domains/contracts/entities';
import type { StaffPermissionsSettings } from '@creativo/domains/team/entities';
import type { StaffPermissionsStreamPorts } from '@creativo/domains/scheduling/ports';
import { observeDoc } from '../internal/observe';

/**
 * What each staff level may do, live (staff permissions P8) —
 * `settings/staffPermissions`, one document, read by staff sessions only
 * (the rules refuse it to everyone else).
 *
 * The body reaches the reader through the component's reading guard,
 * `StaffPermissions.read`, as the server's copy does: no document is every
 * default, an absent cell follows its default, and a value nobody can read
 * grants nothing. A refused read is the port's `RepositoryError`, handed on
 * as it is: what the reader does without the cells is the reader's rule.
 *
 * Reads only. The cells change through the `setStaffPermissions` callable.
 */
export const staffPermissionsStreamPorts = (
  db: Firestore,
): StaffPermissionsStreamPorts => ({
  observeStaffDirectory: () =>
    observeDoc<StaffPolicy>(
      doc(
        db,
        Collections.Settings,
        STAFF_PERMISSIONS_DOC,
        Collections.StaffPolicy,
        'current',
      ),
    ),
  observeStaffPermissions: (member) =>
    combineLatest([
      observeDoc<StaffPermissionsSettings>(
        doc(db, Collections.Settings, STAFF_PERMISSIONS_DOC),
      ),
      member
        ? observeDoc<StaffPermissions>(
            doc(
              db,
              Collections.Settings,
              STAFF_PERMISSIONS_DOC,
              Collections.MemberScopes,
              member,
            ),
          )
        : of(Result.ok(null)),
    ]).pipe(
      map(([base, personal]) => {
        if (!base.ok) return base;
        if (!personal.ok) return personal;
        return Result.ok(
          StaffPermissions.forMember(
            StaffPermissions.read(base.value),
            personal.value,
          ),
        );
      }),
    ),
});
