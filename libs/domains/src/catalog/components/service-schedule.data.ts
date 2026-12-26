import type {
  Currency,
  DurationMinutes,
  LocalDate,
  MinuteCount,
  PriceCents,
  ServiceCategoryId,
} from '@creativo/domains/foundation/primitives';
import type { LocalizedText } from './localized-text.data';
import type { ServiceFields } from './service-fields.data';

/**
 * A change to a service's own fields that takes effect on a shop day
 * (owner, 2026-12-17: «Drafts and a start date»,
 * `docs/designs/catalogue-editor.md` «Drafts and scheduled changes») — the
 * 1-to-1 `scheduled: { fromLocalDate } & ServiceFields | null` flattened by
 * prefix (N9, the cover's precedent): the first shop day it applies to and
 * the eight fields the service sheet edits, ALL `null` together when
 * nothing is scheduled.
 *
 * It sits on the service document itself, so every reader of services —
 * the booking page, the server's booking decision — has it with no second
 * read: a visit on or after `scheduledFromLocalDate` is priced and timed on
 * the scheduled terms (`ServiceScheduleSystem.asOf`), whenever it is
 * booked. Clients may read it: it prices visits they may book today.
 * `foldServiceChanges` writes it into the service's own fields once every
 * shop's day has reached it, and empties the slice.
 */
export type ServiceSchedule = {
  readonly scheduledFromLocalDate: LocalDate | null;
  readonly scheduledName: LocalizedText | null;
  readonly scheduledDescription: LocalizedText | null;
  readonly scheduledCategoryId: ServiceCategoryId | null;
  readonly scheduledPriceCents: PriceCents | null;
  readonly scheduledCurrency: Currency | null;
  readonly scheduledDurationMinutes: DurationMinutes | null;
  readonly scheduledSetupMinutes: MinuteCount | null;
  readonly scheduledCleanupMinutes: MinuteCount | null;
};

/**
 * A slice field with nothing in it: `null`, or absent altogether — a
 * service document written before the slice existed stores none of it,
 * and reads as nothing scheduled, never as half a change.
 */
function unset<T>(value: T | null): value is null {
  return value === null || value === undefined;
}

export const ServiceSchedule = {
  /** The slice's nine field names, ascending — what a schedule's audit row names. */
  FIELDS: [
    'scheduledCategoryId',
    'scheduledCleanupMinutes',
    'scheduledCurrency',
    'scheduledDescription',
    'scheduledDurationMinutes',
    'scheduledFromLocalDate',
    'scheduledName',
    'scheduledPriceCents',
    'scheduledSetupMinutes',
  ] as const,

  /** Nothing scheduled: every field `null`. */
  none(): ServiceSchedule {
    return {
      scheduledFromLocalDate: null,
      scheduledName: null,
      scheduledDescription: null,
      scheduledCategoryId: null,
      scheduledPriceCents: null,
      scheduledCurrency: null,
      scheduledDurationMinutes: null,
      scheduledSetupMinutes: null,
      scheduledCleanupMinutes: null,
    };
  },

  /** `fields` scheduled from `fromLocalDate` on — every field set. */
  of(fromLocalDate: LocalDate, fields: ServiceFields): ServiceSchedule {
    return {
      scheduledFromLocalDate: fromLocalDate,
      scheduledName: fields.name,
      scheduledDescription: fields.description,
      scheduledCategoryId: fields.categoryId,
      scheduledPriceCents: fields.priceCents,
      scheduledCurrency: fields.currency,
      scheduledDurationMinutes: fields.durationMinutes,
      scheduledSetupMinutes: fields.setupMinutes,
      scheduledCleanupMinutes: fields.cleanupMinutes,
    };
  },

  /**
   * THE GUARD — the change a slice holds, read only when it is WHOLE (every
   * field set); `null` when it is empty, and when it is partial: a slice
   * missing a field is no schedule, so nothing reads half a change.
   */
  changeOf(slice: ServiceSchedule): ServiceSchedule.Change | null {
    const {
      scheduledFromLocalDate,
      scheduledName,
      scheduledDescription,
      scheduledCategoryId,
      scheduledPriceCents,
      scheduledCurrency,
      scheduledDurationMinutes,
      scheduledSetupMinutes,
      scheduledCleanupMinutes,
    } = slice;
    if (
      unset(scheduledFromLocalDate) ||
      unset(scheduledName) ||
      unset(scheduledDescription) ||
      unset(scheduledCategoryId) ||
      unset(scheduledPriceCents) ||
      unset(scheduledCurrency) ||
      unset(scheduledDurationMinutes) ||
      unset(scheduledSetupMinutes) ||
      unset(scheduledCleanupMinutes)
    ) {
      return null;
    }
    return {
      fromLocalDate: scheduledFromLocalDate,
      name: scheduledName,
      description: scheduledDescription,
      categoryId: scheduledCategoryId,
      priceCents: scheduledPriceCents,
      currency: scheduledCurrency,
      durationMinutes: scheduledDurationMinutes,
      setupMinutes: scheduledSetupMinutes,
      cleanupMinutes: scheduledCleanupMinutes,
    };
  },
} as const;

export namespace ServiceSchedule {
  /** A whole scheduled change: the first shop day it applies to, and the fields. */
  export type Change = ServiceFields & {
    readonly fromLocalDate: LocalDate;
  };
}
