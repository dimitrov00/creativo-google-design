import { ServiceLifecycle } from '@creativo/domains/catalog/components';
import { WriteOp } from '@creativo/domains/contracts/components';
import { LocalDate } from '@creativo/domains/foundation/primitives';

/**
 * A lifecycle move as the root writes it: the fields to set, the stale
 * fields of the old variant to delete, and the names of every field the
 * move touches, ascending — what its audit row names. All empty when the
 * service already stands where the move leads.
 */
export type LifecycleMove = {
  readonly values: { readonly [field: string]: unknown };
  readonly deleteFields: readonly string[];
  readonly fields: readonly string[];
};

const NO_MOVE: LifecycleMove = { values: {}, deleteFields: [], fields: [] };

/**
 * A NEW SERVICE BEFORE IT IS PUBLISHED
 * (`docs/architecture/decisions/2026-12-18-a-new-service-before-it-is-published.md`)
 * — the rules of its lifecycle (`ServiceLifecycle`) that are math on its
 * days and fields. When an `UPCOMING` service is listed, and how a move
 * from one state to the next is written so the stored document is exactly
 * one variant (Law 6). Whether a launch day may be set at all is the
 * scheduled change's own rule (`ServiceScheduleSystem.startsAfterToday`):
 * after today on every shop's wall clock.
 */
export const ServiceLaunchSystem = {
  /**
   * Is the upcoming service due to be listed? Once EVERY shop's today
   * (`shopDays`) has reached its launch day: the listing is one stored tag,
   * so a launch waits for the last shop and is never early anywhere. Never
   * with no shop to read a day from, and never for a service in any other
   * state.
   */
  isDue(lifecycle: ServiceLifecycle, shopDays: readonly LocalDate[]): boolean {
    const launch = ServiceLifecycle.launchOf(lifecycle);
    if (launch === null || shopDays.length === 0) return false;
    for (let i = 0; i < shopDays.length; i++) {
      if (LocalDate.compare(shopDays[i] as LocalDate, launch) < 0) {
        return false;
      }
    }
    return true;
  },

  /**
   * The move from `stored` to `next` (`LifecycleMove`): `serviceStatus` when
   * it changes, `launchLocalDate` when it is set or moved, and deleted —
   * never left behind — when the service stops being upcoming
   * (`WriteOp.variantFieldsToDelete`). Nothing when `next` is where it
   * stands.
   */
  moveOf(stored: ServiceLifecycle, next: ServiceLifecycle): LifecycleMove {
    const before = ServiceLifecycle.of(stored);
    const values: { [field: string]: unknown } = {};
    const fields: string[] = [];
    if (before.serviceStatus !== next.serviceStatus) {
      values['serviceStatus'] = next.serviceStatus;
      fields.push('serviceStatus');
    }
    const launch = ServiceLifecycle.launchOf(next);
    if (launch !== null && launch !== ServiceLifecycle.launchOf(before)) {
      values['launchLocalDate'] = launch;
      fields.push('launchLocalDate');
    }
    const deleteFields = WriteOp.variantFieldsToDelete(before, next);
    for (const field of deleteFields) fields.push(field);
    if (fields.length === 0) return NO_MOVE;
    fields.sort();
    return { values, deleteFields, fields };
  },
} as const;
