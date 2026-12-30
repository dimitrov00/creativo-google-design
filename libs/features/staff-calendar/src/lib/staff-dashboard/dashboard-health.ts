import { computed, linkedSignal, signal, type Signal } from '@angular/core';
import type {
  AppointmentId,
  BarberId,
} from '@creativo/domains/foundation/primitives';
import {
  ScheduleFilterSystem,
  type ShopHoursSource,
} from '@creativo/domains/scheduling/systems';
import type { StaffDayStore } from '../staff-day.store';
import {
  dayHealthRowsOf,
  dayHealthWordsOf,
} from '../day-health/day-health.presenter';
import type {
  DayHealthChair,
  DayHealthRowVm,
} from '../day-health/day-health.vm';
import { periodLabelsOf } from './staff-day-chrome.presenter';
import { disruptionFollowUp } from './disruption-follow-up';
import { dayRowVm, type DayRowContext } from './staff-day.presenter';
import type { DayRowVm, StaffTranslate } from './staff-day.vm';

/** Health warnings and actionable conflicts on the selected shop day. */
export function bindDashboardHealth(deps: {
  readonly store: StaffDayStore;
  readonly shops: Signal<readonly ShopHoursSource[]>;
  readonly context: Signal<DayRowContext>;
  readonly say: StaffTranslate;
  readonly sheetRow: () => string | null;
  readonly openVisit: (row: DayRowVm) => void;
}) {
  const { store, context } = deps;
  const warnings = computed<readonly DayHealthRowVm[]>(() => {
    const { names, locale } = context();
    const lanes = store.lanes();
    const chairs = new Map<BarberId, DayHealthChair>();
    for (const lane of lanes) {
      chairs.set(lane.barberId, {
        name: names.barberName(lane.barberId),
        tone: names.toneOf(lane.barberId),
      });
    }
    return dayHealthRowsOf({
      lanes,
      chairs,
      words: dayHealthWordsOf(deps.say, locale),
    });
  });

  // Use the subscribed day, including visits hidden from the agenda. A
  // cached search can be stale after a move or omit days beyond its horizon.
  const disrupted = computed(() =>
    store.settled()
      ? ScheduleFilterSystem.disrupted(store.lanes(), deps.shops())
      : [],
  );
  const reviewOpen = linkedSignal({
    source: store.dayKey,
    computation: () => false,
  });
  const reviewDate = computed(() => {
    const day = store.dayKey();
    return periodLabelsOf(day ? [day] : [], context().locale).period;
  });
  const reviewRows = computed(() => {
    const values = context();
    return disrupted().map((visit) =>
      dayRowVm(visit, visit.disruptedBarberId, values),
    );
  });

  // Reveal even a filtered visit, only while this editor is open.
  const reviewing = signal<DayRowVm | null>(null);
  const followUp = disruptionFollowUp(store);
  const kept = computed(() => {
    const review = reviewing();
    return review && review.id === deps.sheetRow()
      ? review.appointmentId
      : null;
  });
  function reviewVisit(row: DayRowVm): void {
    reviewOpen.set(false);
    reviewing.set(row);
    deps.openVisit(row);
  }

  function resolved(appointmentId: AppointmentId, cancelled: boolean): void {
    const row = reviewing();
    if (row?.appointmentId !== appointmentId) return;
    reviewing.set(null);
    followUp.remember(row, cancelled);
  }

  return {
    warnings,
    disrupted,
    reviewOpen,
    reviewDate,
    reviewRows,
    reviewVisit,
    resolved,
    followUp,
    kept,
  };
}
