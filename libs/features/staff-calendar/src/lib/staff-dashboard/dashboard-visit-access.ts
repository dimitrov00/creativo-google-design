import { computed } from '@angular/core';
import type { Appointment } from '@creativo/domains/booking/entities';
import { BookingStatus } from '@creativo/domains/booking/primitives';
import { AppointmentLifecycleSystem } from '@creativo/domains/booking/systems';
import {
  Tag,
  type AppointmentId,
  type BarberId,
  type SeatId,
} from '@creativo/domains/foundation/primitives';
import type { RowVerb } from '../row-verb';
import type { StaffDayStore } from '../staff-day.store';
import { blockKeyOf, breakKeyOf } from './grid-drop';
import type { ScheduleAccess } from './schedule-access';
import { rowKey } from './staff-day.presenter';
import type { DayRowVm } from './staff-day.vm';

/** A row belongs to one chair. A note or a series change belongs to the whole visit. */
export function createVisitAccess(store: StaffDayStore, gates: ScheduleAccess) {
  const snapshot = computed(() => {
    const visits = new Map<AppointmentId, Appointment>();
    const chairs = new Map<string, BarberId>();
    for (const cell of store.dayCells()) {
      for (const lane of cell.lanes) {
        for (const visit of lane.appointments) {
          visits.set(visit.id, visit);
          chairs.set(rowKey(visit.id, lane.barberId), lane.barberId);
        }
      }
    }
    return { visits, chairs };
  });

  function find(id: AppointmentId | null): Appointment | undefined {
    return id === null ? undefined : snapshot().visits.get(id);
  }

  function edit(id: AppointmentId | null): boolean {
    const visit = find(id);
    return visit !== undefined && gates.editVisit(visit);
  }

  function cancel(
    id: AppointmentId | null,
    seats: readonly SeatId[] = [],
  ): boolean {
    const visit = find(id);
    return (
      visit !== undefined && gates.actOn(visit, BookingStatus.Cancelled, seats)
    );
  }

  function act(row: DayRowVm, to: RowVerb): boolean {
    const visit = find(row.appointmentId);
    const seats = Tag.has(BookingStatus, to)
      ? AppointmentLifecycleSystem.transitionSeats(to, row)
      : [];
    return visit !== undefined && gates.actOn(visit, to, seats);
  }

  function editRow(key: string): boolean {
    const id = snapshot().chairs.get(key);
    return id !== undefined && gates.editChair({ id });
  }

  function movable(key: string): boolean {
    return blockKeyOf(key) || breakKeyOf(key) ? gates.edits(key) : editRow(key);
  }

  return { find, edit, cancel, act, movable, editRow };
}
