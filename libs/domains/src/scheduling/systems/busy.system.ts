import { BookingLifecycle, Seat } from '@creativo/domains/booking/components';
import {
  BlockKind,
  MinuteBlock,
  type MinuteRange,
} from '@creativo/domains/foundation/components';
import { WriteOp } from '@creativo/domains/contracts/components';
import type { Appointment } from '@creativo/domains/booking/entities';
import type { BarberBusyDay } from '@creativo/domains/scheduling/entities';
import { Collections } from '@creativo/domains/contracts/entities';
import { BusyKey } from '@creativo/domains/scheduling/primitives';
import {
  defect,
  type AppointmentId,
  type BarberId,
  type LocalDate,
  EndMinute,
  MinuteOfDay,
  type UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { AppointmentIndexSystem } from '@creativo/domains/booking/indexing';
import { IntervalSetSystem } from '@creativo/domains/foundation/systems';

/**
 * One (barber, shop day) projection document's share of an appointment
 * (the legacy `appointment-document.ts:1172-1195`, deleted in Phase 4b;
 * ledger `docs/architecture/flips/phase-4b-delete.md` §11.1): the chair time
 * of every seat the barber holds — setup + service + cleanup around each
 * SOLD slot, the same envelope the commit writes, clipped to the shop day
 * (T7) — on the appointment's `localDate`, in seat order (unnormalized: the
 * merge is the projection's). No zone, no instant (Law 7.3).
 */
export type BusyContribution = {
  readonly id: BusyKey;
  readonly barberId: BarberId;
  readonly localDate: LocalDate;
  readonly spans: readonly MinuteRange[];
};

/**
 * One seat that holds a chair beside a placement, with the appointment it
 * belongs to ({@link BusySystem.chairOccupants}) — the appointment and the
 * seat as they are.
 */
export type ChairOccupant = {
  readonly appointment: Appointment;
  readonly seat: Seat;
};

/** The `barberBusy` document body — the entity minus `id`. */
export type BarberBusyDayBody = Omit<BarberBusyDay, 'id'>;

/**
 * The first instant of a shop day, as the pipeline computed it from the
 * location's zone (`ZonedTimeSystem.startOfLocalDay`) — handed in so the
 * projection's `utcEpochMs` is stamped without this system ever touching a
 * zone (Law 7.3, flatten-spec §2.5).
 */
export type DayStartUtcMs = (localDate: LocalDate) => UtcEpochMs;

function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** The keys a written appointment occupies: its mirror when present, else re-derived from its seats. */
function keysOf(
  appointment: Pick<Appointment, 'busyKeys' | 'localDate' | 'seats'> | null,
): readonly BusyKey[] {
  if (appointment === null) return [];
  if (appointment.busyKeys.length > 0) return appointment.busyKeys;
  return AppointmentIndexSystem.queryKeys(appointment).busyKeys;
}

/**
 * Spans → the stored blocks of a shop day: normalized (touching spans
 * merged — density, never count), each a `BUSY` block on the wall clock.
 * The busy projection's ONE rendering of chair time (was `blocksOf`; the
 * blocks ARE minute ranges now, so there is no instant to clip).
 */
function blocksFrom(spans: readonly MinuteRange[]): readonly MinuteBlock[] {
  const merged = IntervalSetSystem.normalize(spans);
  const blocks: MinuteBlock[] = [];
  for (let i = 0; i < merged.length; i++) {
    const span = merged[i] as MinuteRange;
    const start = MinuteOfDay.of(span.startMinutes);
    const end = EndMinute.of(span.endMinutes);
    // The algebra never leaves the shop day it was handed.
    if (!start.ok || !end.ok) return defect('busy: a block off the clock');
    blocks.push(MinuteBlock.of(start.value, end.value, BlockKind.Busy));
  }
  return blocks;
}

/**
 * BusySystem — the PUBLIC busy projection, `barberBusy/{barberId}__{localDate}`
 * (the retired functions trigger `rebuild-busy.ts:105-116`, deleted in flip 1
 * — its successor is `rebuild-busy.pipeline.ts` — and the legacy booking
 * library's `busyContributionsOf`/`mergeBusy`, deleted in Phase 4b).
 * Geometry and nothing else — no client, no service, no price, no reason —
 * stored UNPADDED (the reader applies the barber's turnaround) and NORMALIZED
 * (touching spans merged, so a visitor learns density, never client count).
 *
 * Why a rebuild, not a subtraction: merged geometry is lossy on purpose and
 * cannot be subtracted from, so a change RECOMPUTES each affected
 * (barber, day) from every live appointment that touches it
 * ({@link affectedKeys}, then {@link rebuild} per key) — idempotent, and it
 * repairs any drift, whatever wrote it.
 *
 * Time-zone-blind (Law 7.3): a seat is placed by the appointment's
 * `localDate` and its own `startMinutes` (one shop day per appointment,
 * T7), chair time is `Seat.chairTime` clipped to `[0, 1440]`, and the one
 * instant a busy day stores — its first, `utcEpochMs` — comes from the
 * pipeline's {@link DayStartUtcMs}.
 */
export const BusySystem = {
  /**
   * What an appointment occupies, per busy document, sorted by key: one
   * contribution per barber on the appointment's shop day.
   */
  contributionsOf(
    appointment: Pick<Appointment, 'seats' | 'localDate'>,
  ): readonly BusyContribution[] {
    const ids: BusyKey[] = [];
    const spans: MinuteRange[][] = [];
    const barbers: BarberId[] = [];
    const seats = appointment.seats;
    for (let i = 0; i < seats.length; i++) {
      const seat = seats[i] as Seat;
      const id = BusyKey.of(seat.barberId, appointment.localDate);
      let at = ids.indexOf(id);
      if (at < 0) {
        at = ids.length;
        ids.push(id);
        spans.push([]);
        barbers.push(seat.barberId);
      }
      (spans[at] as MinuteRange[]).push(Seat.chairTime(seat));
    }
    const contributions: BusyContribution[] = [];
    for (let i = 0; i < ids.length; i++) {
      contributions.push({
        id: ids[i] as BusyKey,
        barberId: barbers[i] as BarberId,
        localDate: appointment.localDate,
        spans: spans[i] as MinuteRange[],
      });
    }
    return contributions.sort((a, b) => compareStrings(a.id, b.id));
  },

  /**
   * A busy day's spans with `add` merged in and `remove` taken out —
   * normalized, so two back-to-back seats become one span (density, never
   * count). `remove` is `[]` on every commit; the legacy merge had none.
   */
  mergeBusy(
    day: readonly MinuteRange[],
    add: readonly MinuteRange[],
    remove: readonly MinuteRange[],
  ): readonly MinuteRange[] {
    return IntervalSetSystem.subtract(
      IntervalSetSystem.union(day, add),
      remove,
    );
  },

  /**
   * The busy documents a write touched, from BOTH sides — a reschedule to
   * another day must free the old document and fill the new one. Each side
   * reads its mirror (`busyKeys`) when present, else re-derives it from its
   * seats — and `salvaged` adds the keys a REFUSED side still names (a
   * malformed stored document's well-formed `busyKeys`, edge-hardening
   * D-3): safe, because each key only says WHICH day to recompute, and the
   * rebuild re-reads that day's live appointments. Distinct, sorted.
   */
  affectedKeys(
    before: Pick<Appointment, 'busyKeys' | 'localDate' | 'seats'> | null,
    after: Pick<Appointment, 'busyKeys' | 'localDate' | 'seats'> | null,
    salvaged: readonly BusyKey[] = [],
  ): readonly BusyKey[] {
    const keys: BusyKey[] = [];
    const sides = [keysOf(before), keysOf(after), salvaged];
    for (let s = 0; s < sides.length; s++) {
      const side = sides[s] as readonly BusyKey[];
      for (let i = 0; i < side.length; i++) {
        const key = side[i] as BusyKey;
        if (!keys.includes(key)) keys.push(key);
      }
    }
    return keys.sort(compareStrings);
  },

  /**
   * WHAT OCCUPIES A CHAIR for a placement beside the visit being edited —
   * the server's collision rule, as {@link rebuild} projects it: every seat
   * the barber holds on an appointment whose ROOT is live (pending or
   * confirmed, `BookingLifecycle.isLive`), whatever that seat's own outcome
   * (a split party's chair whose seats were cancelled inside a live root
   * still holds it — the busy projection counts it), other than the
   * appointment `excludeId` names (the one on the sheet; `null` for a new
   * one). The caller hands ONE shop day's appointments (a lane's, a probed
   * day's). In appointment order, then seat order.
   */
  chairOccupants(
    appointments: readonly Appointment[],
    barberId: BarberId,
    excludeId: AppointmentId | null,
  ): readonly ChairOccupant[] {
    const out: ChairOccupant[] = [];
    for (let i = 0; i < appointments.length; i++) {
      const appointment = appointments[i] as Appointment;
      if (appointment.id === excludeId) continue;
      if (!BookingLifecycle.isLive(appointment)) continue;
      const seats = appointment.seats;
      for (let k = 0; k < seats.length; k++) {
        const seat = seats[k] as Seat;
        if (seat.barberId === barberId) out.push({ appointment, seat });
      }
    }
    return out;
  },

  /**
   * ONE busy document recomputed from the truth (the retired trigger's
   * `rebuild-busy.ts:85-123`; now `rebuild-busy.pipeline.ts`):
   * the chair time of every seat of every LIVE (pending or confirmed)
   * appointment in `live` on the key's barber and shop day, merged. Nothing
   * live occupies it → a `Delete` (readers treat a deleted and an empty
   * document alike, and a deleted one is one the anonymous surface cannot
   * even enumerate). `null` — no write at all — when the key does not
   * parse.
   */
  rebuild(
    key: BusyKey,
    live: readonly Appointment[],
    dayStartUtcMs: DayStartUtcMs,
    holds?: BarberBusyDay['holds'],
  ): WriteOp | null {
    const parsed = BusyKey.parse(key);
    if (parsed === null) return null;
    const { barberId, localDate } = BusyKey.split(parsed);
    const path = [Collections.BarberBusy, key];

    // The seats are walked directly: a seat contributes to this key exactly
    // when its barber is the key's and its appointment sits on the key's day
    // (what `contributionsOf` keys it by) — no contribution list, no key
    // strings, no sort per appointment; `blocksFrom` normalizes the spans.
    let occupied = false;
    const spans: MinuteRange[] = [];
    for (let i = 0; i < live.length; i++) {
      const appointment = live[i] as Appointment;
      if (!BookingLifecycle.isLive(appointment)) continue;
      if (appointment.localDate !== localDate) continue;
      const seats = appointment.seats;
      for (let k = 0; k < seats.length; k++) {
        const seat = seats[k] as Seat;
        if (seat.barberId === barberId) {
          occupied = true;
          spans.push(Seat.chairTime(seat));
        }
      }
    }
    if (!occupied && !holds?.length) return WriteOp.remove(path);
    const body: BarberBusyDayBody = {
      barberId,
      localDate,
      utcEpochMs: dayStartUtcMs(localDate),
      blocks: blocksFrom(spans),
      holds: holds ?? [],
    };
    return WriteOp.set(path, body);
  },
} as const;
