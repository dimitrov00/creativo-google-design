/**
 * The scheduling write paths' WHOLE-STORE invariants, as checks over a
 * `MemoryStore` — what must hold after every booking, move, cancel and busy
 * rebuild, whatever order they ran in. Test support only, reached through
 * `@creativo/domains/<owner>/testing`; the model-based spec beside the pipelines
 * (`pipelines/scheduling.simulation.spec.ts`) runs them after every step,
 * and `scheduling-invariants.spec.ts` proves each one can fail.
 *
 * Each check answers what is WRONG — an empty list is "holds" — so a spec
 * asserts `toEqual([])` and a failure names the document. Four checks, as
 * the code guarantees them:
 *
 * - {@link chairClashes} — no barber holds two chairs at once;
 * - {@link seatedTwiceFaults} — no person of a visit sits in two chairs at
 *   once;
 * - {@link busyProjectionFaults} — the public busy projection against what
 *   `BusySystem.rebuild` derives from the live visits;
 * - {@link appointmentMirrorFaults} — a stored visit's query mirrors and its
 *   one instant against its own seats.
 *
 * Plus {@link storeDelta}, the documents a step created, rewrote or deleted.
 */
import {
  BlockKind,
  type MinuteBlock,
  MinuteRange,
} from '@creativo/domains/foundation/components';
import { BookingLifecycle, Seat } from '@creativo/domains/booking/components';
import {
  type DocBody,
  WriteAction,
} from '@creativo/domains/contracts/components';
import type { Appointment } from '@creativo/domains/booking/entities';
import type {
  BarberBusyDay,
  BarberSchedule,
} from '@creativo/domains/scheduling/entities';
import { Collections } from '@creativo/domains/contracts/entities';
import {
  type AppointmentId,
  type BarberId,
  type LocalDate,
  MinuteCount,
  type SeatId,
  type TimeZone,
} from '@creativo/domains/foundation/primitives';
import { BusyKey } from '@creativo/domains/scheduling/primitives';
import { AppointmentIndexSystem } from '@creativo/domains/booking/indexing';
import {
  type BarberBusyDayBody,
  BusySystem,
} from '@creativo/domains/scheduling/systems';
import {
  IntervalSetSystem,
  ZonedTimeSystem,
} from '@creativo/domains/foundation/systems';
import { VisitStorySystem } from '@creativo/domains/customers/systems';
import {
  byString,
  entitiesOf,
  type MemoryStore,
} from '@creativo/domains/contracts/testing';

function spanText(range: MinuteRange): string {
  return `${range.startMinutes}–${range.endMinutes}`;
}

function blocksText(blocks: readonly MinuteRange[]): string {
  return `[${blocks.map(spanText).join(', ')}]`;
}

/* ── One barber, one chair at a time ────────────────────────────────────── */

/**
 * Two seats that need one barber in two chairs at once, on one shop day:
 * the two visits (the SAME id twice for two seats of one visit), the seats
 * and the chair time each holds.
 */
export type ChairClash = {
  readonly barberId: BarberId;
  readonly localDate: LocalDate;
  readonly appointmentId: AppointmentId;
  readonly seatId: SeatId;
  readonly chairTime: MinuteRange;
  readonly otherAppointmentId: AppointmentId;
  readonly otherSeatId: SeatId;
  readonly otherChairTime: MinuteRange;
};

/** Every stored visit, by id. */
export function storedAppointments(store: MemoryStore): readonly Appointment[] {
  return entitiesOf<Appointment>(store, Collections.Appointments);
}

/** Every stored busy day of the public projection, by id. */
export function storedBusyDays(store: MemoryStore): readonly BarberBusyDay[] {
  return entitiesOf<BarberBusyDay>(store, Collections.BarberBusy);
}

/** Every stored visit that still holds its slot (pending or confirmed), by id. */
export function liveAppointments(store: MemoryStore): readonly Appointment[] {
  return storedAppointments(store).filter((appointment) =>
    BookingLifecycle.isLive(appointment),
  );
}

/**
 * NO BARBER IN TWO CHAIRS AT ONCE — the rule exactly as the write paths
 * guard it, over every pair of seats of LIVE visits on one barber's shop
 * day:
 *
 * - seats of DIFFERENT visits: their chair times (`Seat.chairTime` — setup,
 *   service, cleanup) stay at least the barber's stored turnaround apart
 *   (`barberSchedules/{id}.turnaroundMinutes`; no roster, no turnaround) —
 *   what `AvailabilitySystem.paddedBusy` refuses a placement by;
 * - seats of ONE visit: their SOLD slots do not overlap
 *   (`Seat.collidesWith`, the aggregate's own rule) — the pads of one
 *   party's seats may touch or overlap, nobody else is in between.
 *
 * A live root holds its chairs whatever a seat's own outcome
 * (`BusySystem.chairOccupants`). Every clash is reported, each pair once.
 */
export function chairClashes(store: MemoryStore): readonly ChairClash[] {
  const turnarounds = new Map<BarberId, MinuteCount>();
  for (const schedule of entitiesOf<BarberSchedule>(
    store,
    Collections.BarberSchedules,
  )) {
    turnarounds.set(schedule.id, schedule.turnaroundMinutes);
  }
  const holds: { readonly appointment: Appointment; readonly seat: Seat }[] =
    [];
  for (const appointment of liveAppointments(store)) {
    for (const seat of appointment.seats) holds.push({ appointment, seat });
  }
  const clashes: ChairClash[] = [];
  for (const [index, a] of holds.entries()) {
    for (const b of holds.slice(index + 1)) {
      if (
        a.seat.barberId !== b.seat.barberId ||
        a.appointment.localDate !== b.appointment.localDate
      ) {
        continue;
      }
      const chairTime = Seat.chairTime(a.seat);
      const otherChairTime = Seat.chairTime(b.seat);
      const turnaround = turnarounds.get(a.seat.barberId) ?? MinuteCount.ZERO;
      const clash =
        a.appointment.id === b.appointment.id
          ? Seat.collidesWith(a.seat, b.seat)
          : MinuteRange.overlaps(
              MinuteRange.pad(chairTime, turnaround, turnaround),
              otherChairTime,
            );
      if (!clash) continue;
      clashes.push({
        barberId: a.seat.barberId,
        localDate: a.appointment.localDate,
        appointmentId: a.appointment.id,
        seatId: a.seat.seatId,
        chairTime,
        otherAppointmentId: b.appointment.id,
        otherSeatId: b.seat.seatId,
        otherChairTime,
      });
    }
  }
  return clashes;
}

/* ── One person, one chair at a time ────────────────────────────────────── */

/**
 * NO PERSON IN TWO CHAIRS AT ONCE — within one LIVE visit, two seats of one
 * person (`VisitStorySystem.personKeyOf`: an account by its id, a guest by
 * the seat's label) never overlap on the minutes they are SOLD
 * (`Seat.range`, no setup or cleanup) — the rule a booking and a move refuse
 * a new overlap by (`SeatingRuleSystem.seatsTwiceAnew`), whoever the barbers
 * are. The rule is the visit's own: one account's two visits are not judged
 * against each other. Only the write paths that never leave an overlap
 * standing are held to it — a desk edit may keep one it found.
 */
export function seatedTwiceFaults(store: MemoryStore): readonly string[] {
  const faults: string[] = [];
  for (const appointment of liveAppointments(store)) {
    for (const [index, a] of appointment.seats.entries()) {
      for (const b of appointment.seats.slice(index + 1)) {
        const person = VisitStorySystem.personKeyOf(a);
        if (
          person === VisitStorySystem.personKeyOf(b) &&
          MinuteRange.overlaps(Seat.range(a), Seat.range(b))
        ) {
          faults.push(
            `appointments/${appointment.id}: ${person} sits in two chairs at once — ${a.seatId} ${spanText(Seat.range(a))} and ${b.seatId} ${spanText(Seat.range(b))}`,
          );
        }
      }
    }
  }
  return faults;
}

/* ── The busy projection against the truth ──────────────────────────────── */

/** The same blocks in the same order — kind, start and end. */
function sameBlocks(
  stored: readonly MinuteBlock[],
  expected: readonly MinuteBlock[],
): boolean {
  const text = (blocks: readonly MinuteBlock[]) =>
    blocks.map((block) => `${block.blockKind} ${spanText(block)}`).join(', ');
  return text(stored) === text(expected);
}

/**
 * THE BUSY PROJECTION — `barberBusy/{barberId}__{localDate}` against what
 * `BusySystem.rebuild` derives from the live visits' SEATS (never from
 * their `busyKeys` mirror, so a stale mirror cannot hide a chair).
 *
 * The projection is maintained in two halves, and the check follows them:
 * a commit only ADDS its chair time onto the busy day it read
 * (`busyMergeWrites`); time a cancel or a move hands back is taken out
 * later, when the appointment trigger recomputes the day (`rebuildBusy`).
 * So, for every key a live seat or a stored busy day names:
 *
 * - ALWAYS — the stored day covers every live chair time on it (a chair
 *   the projection does not show is one the grid would offer twice), is
 *   filed under its own key, starts at its shop day's first instant on
 *   `timeZone`, and holds normalized `BUSY` blocks;
 * - UNLESS the key still awaits its rebuild (`awaitingRebuild`: a cancel
 *   or a move released time on it and its trigger has not run) — the
 *   stored day EQUALS the rebuild: the same blocks, and no document at all
 *   when nothing live is left on it.
 */
export function busyProjectionFaults(
  store: MemoryStore,
  timeZone: TimeZone,
  awaitingRebuild: ReadonlySet<BusyKey>,
): readonly string[] {
  const faults: string[] = [];
  const live = liveAppointments(store);
  const keys: BusyKey[] = [];
  for (const appointment of live) {
    for (const seat of appointment.seats) {
      const key = BusyKey.of(seat.barberId, appointment.localDate);
      if (!keys.includes(key)) keys.push(key);
    }
  }
  const storedDays = new Map<BusyKey, BarberBusyDay>();
  for (const day of storedBusyDays(store)) {
    const key = BusyKey.parse(day.id);
    if (key === null) {
      faults.push(
        `barberBusy/${day.id}: filed under an id that is no busy key`,
      );
      continue;
    }
    storedDays.set(key, day);
    if (!keys.includes(key)) keys.push(key);
  }
  keys.sort(byString);

  for (const key of keys) {
    const stored = storedDays.get(key) ?? null;
    const truth = BusySystem.rebuild(key, live, (localDate) =>
      ZonedTimeSystem.startOfLocalDay(localDate, timeZone),
    );
    const expected =
      truth !== null && truth.writeAction === WriteAction.Set
        ? (truth.body as BarberBusyDayBody)
        : null;
    const pending = awaitingRebuild.has(key);

    if (stored !== null) {
      const { barberId, localDate } = BusyKey.split(key);
      if (stored.barberId !== barberId || stored.localDate !== localDate) {
        faults.push(
          `barberBusy/${key}: names ${stored.barberId} on ${stored.localDate}`,
        );
      }
      const dayStart = ZonedTimeSystem.startOfLocalDay(localDate, timeZone);
      if (stored.utcEpochMs !== dayStart) {
        faults.push(
          `barberBusy/${key}: utcEpochMs ${stored.utcEpochMs} is not the day's first instant ${dayStart}`,
        );
      }
      const tidy =
        stored.blocks.every((block) => block.blockKind === BlockKind.Busy) &&
        blocksText(stored.blocks) ===
          blocksText(IntervalSetSystem.normalize(stored.blocks));
      if (!tidy) {
        faults.push(
          `barberBusy/${key}: blocks ${blocksText(stored.blocks)} are not normalized BUSY spans`,
        );
      }
    }

    if (expected !== null) {
      const uncovered = IntervalSetSystem.subtract(
        expected.blocks,
        stored === null ? [] : stored.blocks,
      );
      if (uncovered.length > 0) {
        faults.push(
          `barberBusy/${key}: live chair time ${blocksText(uncovered)} is not in the projection ${stored === null ? '(no document)' : blocksText(stored.blocks)}`,
        );
        continue;
      }
    }
    if (pending) continue;
    if (expected === null) {
      if (stored !== null) {
        faults.push(
          `barberBusy/${key}: holds ${blocksText(stored.blocks)} though nothing live is on it and no rebuild is awaited`,
        );
      }
      continue;
    }
    if (stored !== null && !sameBlocks(stored.blocks, expected.blocks)) {
      faults.push(
        `barberBusy/${key}: holds ${blocksText(stored.blocks)}, the rebuild derives ${blocksText(expected.blocks)} and no rebuild is awaited`,
      );
    }
  }
  return faults;
}

/* ── A stored visit against its own seats ───────────────────────────────── */

/** The same texts in the same order. */
function sameList(a: readonly string[], b: readonly string[]): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * A STORED VISIT'S MIRRORS — the seats are the truth, and every write plan
 * recomputes what is derived from them (`AppointmentIndexSystem`). For
 * every visit, live or not: it has a seat; `busyKeys` names each seat's
 * barber on the visit's ONE shop day (distinct, sorted — the busy rebuild's
 * reverse index, restated here from the seats); the account and
 * client-record mirrors and `barberIds` are what the seats derive; the
 * envelope is the earliest sold start to the latest sold end; and
 * `utcEpochMs` is that start placed on `timeZone` — the one instant,
 * computed at ingestion.
 */
export function appointmentMirrorFaults(
  store: MemoryStore,
  timeZone: TimeZone,
): readonly string[] {
  const faults: string[] = [];
  for (const appointment of storedAppointments(store)) {
    const at = `appointments/${appointment.id}`;
    if (appointment.seats.length === 0) {
      faults.push(`${at}: no seats`);
      continue;
    }
    const busyKeys: BusyKey[] = [];
    for (const seat of appointment.seats) {
      const key = BusyKey.of(seat.barberId, appointment.localDate);
      if (!busyKeys.includes(key)) busyKeys.push(key);
    }
    busyKeys.sort(byString);
    if (!sameList(appointment.busyKeys, busyKeys)) {
      faults.push(
        `${at}: busyKeys [${appointment.busyKeys.join(', ')}], its seats sit on [${busyKeys.join(', ')}]`,
      );
    }
    const keys = AppointmentIndexSystem.queryKeys(appointment);
    if (
      appointment.ownerUserId !== keys.ownerUserId ||
      appointment.ownerCustomerId !== keys.ownerCustomerId ||
      !sameList(appointment.subjectUserIds, keys.subjectUserIds) ||
      !sameList(appointment.subjectCustomerIds, keys.subjectCustomerIds) ||
      !sameList(appointment.barberIds, keys.barberIds)
    ) {
      faults.push(`${at}: the account, record or barber mirrors are stale`);
    }
    let start = (appointment.seats[0] as Seat).startMinutes;
    let end = Seat.endMinutes(appointment.seats[0] as Seat);
    for (const seat of appointment.seats) {
      if (seat.startMinutes < start) start = seat.startMinutes;
      if (Seat.endMinutes(seat) > end) end = Seat.endMinutes(seat);
    }
    if (appointment.startMinutes !== start || appointment.endMinutes !== end) {
      faults.push(
        `${at}: envelope ${appointment.startMinutes}–${appointment.endMinutes}, its seats span ${start}–${end}`,
      );
    }
    const instant = ZonedTimeSystem.toUtc(
      appointment.localDate,
      start,
      timeZone,
    );
    if (!instant.ok || appointment.utcEpochMs !== instant.value) {
      faults.push(
        `${at}: utcEpochMs ${appointment.utcEpochMs} is not ${appointment.localDate} ${start} on ${timeZone}`,
      );
    }
  }
  return faults;
}

/* ── What a step wrote ──────────────────────────────────────────────────── */

/** The documents a step created, rewrote or deleted — store keys, sorted. */
export type StoreDelta = {
  readonly created: readonly string[];
  /** Rewritten: the key holds another body object (an equal rewrite counts). */
  readonly rewritten: readonly string[];
  readonly deleted: readonly string[];
};

/**
 * What changed between a copy of the store taken before a step
 * (`new Map(store)`) and the store after it. The doubles never write into a
 * stored body — every write puts a NEW body under its key — so a body is
 * untouched exactly when the key still holds the same object: a refused
 * command leaves an EMPTY delta. A caller that leans on this freezes what
 * each step wrote (`deepFreeze`), so a write into a stored body would throw.
 */
export function storeDelta(
  before: ReadonlyMap<string, DocBody>,
  after: ReadonlyMap<string, DocBody>,
): StoreDelta {
  const created: string[] = [];
  const rewritten: string[] = [];
  const deleted: string[] = [];
  for (const [key, body] of after) {
    if (!before.has(key)) created.push(key);
    else if (before.get(key) !== body) rewritten.push(key);
  }
  for (const key of before.keys()) if (!after.has(key)) deleted.push(key);
  return {
    created: created.sort(byString),
    rewritten: rewritten.sort(byString),
    deleted: deleted.sort(byString),
  };
}
