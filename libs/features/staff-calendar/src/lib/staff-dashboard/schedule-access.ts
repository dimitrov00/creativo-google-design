import { Injectable, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { BookingStatus } from '@creativo/domains/booking/primitives';
import { AppointmentAccessSystem } from '@creativo/domains/booking/systems';
import type { Appointment } from '@creativo/domains/booking/entities';
import { BookingCall } from '@creativo/domains/booking/components';
import { Tag } from '@creativo/domains/foundation/primitives';
import { READ_AS_SESSION_PORTS } from '@creativo/infrastructure/ports';
import type { RowVerb } from '../row-verb';
import { RouteCapabilities } from '@creativo/domains/identity/components';
import type { BarberId, SeatId } from '@creativo/domains/foundation/primitives';
import { StaffCapability } from '@creativo/domains/team/primitives';
import { StaffAccessService } from '@creativo/features/session';
import { blockKeyOf, breakKeyOf } from './grid-drop';

/** A chair on offer: anything that names its barber. */
type Chair = { readonly id: BarberId };

/**
 * WHOSE TIME THE PERSON MAY CHANGE ON THE SCHEDULE (staff permissions P8):
 * an entry point for hours or blocked time is shown on a chair the owner's
 * permissions reach, and a colleague's is read-only. Beside it, whether the
 * sheet's client search goes past the loaded visits ({@link clientele}).
 *
 * Two capabilities of the chairs, as the server asks them:
 *
 * - `TIME_OFF` — blocked time on a chair, and a day's own breaks: the
 *   `setDayExceptions` callable, whichever pen;
 * - `HOURS` — a chair's weekly hours and its roster breaks: `setRosterWeek`
 *   and `amendRosterBreaks`.
 *
 * It decides nothing itself: every answer is `StaffAccessService.mayFor`'s,
 * so a change of the owner's cells or of the person's account moves a gate
 * with no reload. Nothing here is security-bearing; each call judges the
 * stored account and the cells again.
 *
 * The members are arrow properties so a template, a `computed()` and a
 * helper can take one as a plain function.
 */
@Injectable({ providedIn: 'root' })
export class ScheduleAccess {
  private readonly access = inject(StaffAccessService);

  private readonly session = inject(READ_AS_SESSION_PORTS, { optional: true });
  private readonly readAs = this.session
    ? toSignal(this.session.observeReadAs())
    : null;

  /** An unresolved support session must never briefly expose write actions. */
  readonly directSession = (): boolean =>
    this.readAs === null || this.readAs() === null;

  private reaches(
    capability: StaffCapability,
    chairs: readonly BarberId[],
  ): boolean {
    return (
      this.directSession() &&
      chairs.length > 0 &&
      chairs.every((id) => this.access.mayFor(capability, id))
    );
  }

  /** Party-level actions include the seats hidden by a calendar filter. */
  readonly editVisit = (visit: Appointment): boolean =>
    this.reaches(
      StaffCapability.AppointmentEdit,
      visit.seats.map((seat) => seat.barberId),
    );

  readonly cancelVisit = (visit: Appointment): boolean =>
    this.reaches(
      StaffCapability.AppointmentCancel,
      visit.seats.map((seat) => seat.barberId),
    );

  readonly editChair = (chair: Chair): boolean =>
    this.reaches(StaffCapability.AppointmentEdit, [chair.id]);

  actOn(visit: Appointment, to: RowVerb, seatIds: readonly SeatId[]): boolean {
    if (!Tag.has(BookingStatus, to)) return this.editVisit(visit);
    const capabilities = AppointmentAccessSystem.forTransition(visit, to);
    return (seatIds.length > 0 ? seatIds : [null]).every((seatId) => {
      const chairs = AppointmentAccessSystem.targetChairs(visit, {
        to,
        seatId,
      });
      return capabilities.every((capability) =>
        this.reaches(capability, chairs),
      );
    });
  }

  /** Removing lines in the editor also changes the remaining chair's placement.
   * Ask about every removal drafted together so the last account seat stays protected. */
  removeSeats(visit: Appointment, seats: readonly SeatId[]): boolean {
    const commands = seats.map((seat) => BookingCall.editRemoveSeat(seat));
    const chairs = AppointmentAccessSystem.targetChairs(visit, { commands });
    return (
      this.reaches(StaffCapability.AppointmentEdit, chairs) &&
      this.reaches(StaffCapability.AppointmentCancel, chairs)
    );
  }

  /** The same seat and destination set as the callable, including mixed batches. */
  saveVisit(
    visit: Appointment,
    commands: readonly BookingCall.EditCommand[],
  ): boolean {
    const chairs = AppointmentAccessSystem.targetChairs(visit, { commands });
    return AppointmentAccessSystem.forEdit(commands).every((capability) =>
      this.reaches(capability, chairs),
    );
  }

  /** The whole clientele is theirs to search (`CLIENT_SEARCH`), as `firestore.rules` answers it. */
  readonly clientele = (): boolean =>
    this.access.opens(RouteCapabilities.Clients);

  /** Blocked time on this chair: make it, move it, change it, lift it. */
  readonly blocks = (barberId: BarberId): boolean =>
    this.directSession() &&
    this.access.mayFor(StaffCapability.TimeOff, barberId);

  /** This chair's weekly hours and its roster breaks. */
  readonly hours = (barberId: BarberId): boolean =>
    this.directSession() && this.access.mayFor(StaffCapability.Hours, barberId);

  /**
   * Whether something drawn on the schedule may be touched, by its id:
   *
   * - `block:<chair>:<day>:<start>` — blocked time: `TIME_OFF` on its chair;
   * - `break:<chair>:<day>:<start>` — a break: the day's own is `TIME_OFF`,
   *   the roster's is `HOURS`, so either one opens it (the question it asks
   *   then offers only what the person may do);
   * - anything else — a visit — is not this gate's to refuse.
   */
  readonly edits = (id: string): boolean => {
    const block = blockKeyOf(id);
    if (block !== null) return this.blocks(block.barberId);
    const pause = breakKeyOf(id);
    return (
      pause === null ||
      this.blocks(pause.barberId) ||
      this.hours(pause.barberId)
    );
  };

  /** The chairs the person may block time on, in the order given. */
  blockable<T extends Chair>(chairs: readonly T[]): readonly T[] {
    return chairs.filter((chair) => this.blocks(chair.id));
  }

  /** The chairs whose weekly hours the person may change, in the order given. */
  hourable<T extends Chair>(chairs: readonly T[]): readonly T[] {
    return chairs.filter((chair) => this.hours(chair.id));
  }

  /**
   * The all-day doors that are shut: every chair on offer the person may
   * not block — its column's blank band in the day view, its day-off chip
   * in every view — and, for someone who may block nobody, every column's
   * band as well (a date column's band would open on no chair at all).
   */
  allDayShut(
    chairs: readonly Chair[],
    columns: readonly { readonly id: string }[],
  ): ReadonlySet<string> {
    const shut = new Set<string>();
    let open = false;
    for (const chair of chairs) {
      if (this.blocks(chair.id)) open = true;
      else shut.add(chair.id);
    }
    if (!open) for (const column of columns) shut.add(column.id);
    return shut;
  }

  /**
   * The chair an act aims at, among those allowed: the one wanted when it
   * is allowed, else the first allowed, else none. A barber looking at the
   * whole shop blocks their own time from the ＋, not the first chair's.
   */
  aimed(wanted: BarberId | null, allowed: readonly Chair[]): BarberId | null {
    return allowed.some((chair) => chair.id === wanted)
      ? wanted
      : (allowed[0]?.id ?? null);
  }
}
