import type { BarberId } from '@creativo/domains/foundation/primitives';
import type { BookingStatus } from '@creativo/domains/booking/primitives';
import { BOOKING_STATUS_ICONS, type StatusFilterRowVm } from './staff-day.vm';

export interface ActiveFilterChipVm {
  readonly id: string;
  readonly label: string;
}

/**
 * The status filter's rows, worded: each state in the given order with the
 * calendar's own mark for it, its word, and whether the schedule draws it.
 * Which states are hidden is the device's choice, handed in.
 */
export function statusFilterRowsVm(input: {
  readonly statuses: readonly BookingStatus[];
  readonly hidden: readonly BookingStatus[];
  /** «Отказани» — the search's word for a state. */
  readonly statusWord: (status: BookingStatus) => string;
}): readonly StatusFilterRowVm[] {
  return input.statuses.map((bookingStatus) => ({
    bookingStatus,
    glyph: BOOKING_STATUS_ICONS[bookingStatus],
    label: input.statusWord(bookingStatus),
    shown: !input.hidden.includes(bookingStatus),
  }));
}

/** Words the current barber selection and active filter chips for the toolbar and strip. */
export function scheduleFilterSummaryVm(input: {
  readonly selected: readonly BarberId[];
  readonly totalBarbers: number;
  readonly allLabel: string;
  readonly nameOf: (id: BarberId) => string;
  readonly hiddenStatusCount: number;
  readonly blocksHidden: boolean;
  readonly translate: (key: string, params?: Record<string, unknown>) => string;
}): {
  readonly scopeLabel: string;
  readonly hasActiveFilter: boolean;
  readonly chips: readonly ActiveFilterChipVm[];
} {
  const scopeLabel =
    input.selected.length === 0
      ? input.allLabel
      : input.selected.length <= 2
        ? input.selected.map(input.nameOf).join(', ')
        : input.translate('staff.day.fieldsCount', {
            count: input.selected.length,
            total: input.totalBarbers,
          });
  const chips: ActiveFilterChipVm[] = [];
  if (input.selected.length > 0) {
    chips.push({ id: 'barbers', label: scopeLabel });
  }
  if (input.hiddenStatusCount > 0) {
    chips.push({
      id: 'statuses',
      label:
        input.hiddenStatusCount === 1
          ? input.translate('staff.day.filterStatusesHiddenOne')
          : input.translate('staff.day.filterStatusesHiddenMany', {
              count: input.hiddenStatusCount,
            }),
    });
  }
  if (input.blocksHidden) {
    chips.push({
      id: 'blocks',
      label: input.translate('staff.day.filterBlocksHidden'),
    });
  }
  return { scopeLabel, hasActiveFilter: chips.length > 0, chips };
}
