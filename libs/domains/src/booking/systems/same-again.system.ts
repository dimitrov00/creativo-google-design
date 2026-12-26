import {
  type AppointmentId,
  type BarberId,
  type LocalDate,
  type LocationId,
  type MinuteOfDay,
  PersonKey,
  type ServiceId,
  type ServiceVariantId,
  type UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { BookingStatus } from '@creativo/domains/booking/primitives';
import {
  type AccountOccupant,
  RebookFor,
  type SameAgain,
  type SameAgainGroup,
  type SameAgainLayout,
  type SameAgainPerson,
  SameAgainReach,
  SameAgainWhen,
  Seat,
  SeatRebook,
  SeatSubject,
} from '@creativo/domains/booking/components';
import {
  type ShopNow,
  WallTime,
} from '@creativo/domains/foundation/components';
import type { PrefillSeat } from './booking-cart.system';
import { GuestLabelSystem } from './guest-label.system';
import { VisitListSystem } from '@creativo/domains/customers/records';

/** What the source pick reads of a visit. A whole `Appointment` passes. */
export type SameAgainVisit = {
  readonly id: AppointmentId;
  readonly locationId: LocationId;
  readonly bookingStatus: BookingStatus;
  readonly localDate: LocalDate;
  readonly startMinutes: MinuteOfDay;
  readonly utcEpochMs: UtcEpochMs;
};

/** What the reach reads of a seat. A whole `Seat` passes. */
export type SameAgainSeat = {
  readonly serviceId: ServiceId;
  readonly variantId: ServiceVariantId | null;
  readonly barberId: BarberId;
};

/** What the reach reads of a service. A whole `Service` passes. */
export type SameAgainService = {
  readonly id: ServiceId;
  readonly variants: readonly { readonly variantId: ServiceVariantId }[];
  readonly offerings: readonly { readonly barberId: BarberId }[];
};

/** What the reach reads of a barber record. A whole `Barber` passes. */
export type SameAgainBarber = {
  readonly id: BarberId;
};

/**
 * «THE SAME AGAIN» (owner ruling Q6 of the role-aware homes brief,
 * 2026-11-25): which visit a client books again from, and what of it
 * today's public catalogue can still book. ONE answer for both sides of
 * the promise — the card on `/account` words it, and the booking flow's
 * pre-fill (`/book?repeat=<id>`) rebuilds the basket from it — so the card
 * never names a barber the basket cannot hold.
 */
export const SameAgainSystem = {
  /**
   * Does the booking still STAND — one the person had or still has ahead:
   * completed, confirmed, or pending its confirmation, whatever its hour.
   * A cancelled visit and a no-show do not: nobody books again what they
   * called off or did not come to. (Owner, 2026-12-21: a client books the
   * same again from a visit still ahead too — to line several up at once
   * — so a visit need not have happened yet.)
   */
  stands(visit: SameAgainVisit): boolean {
    switch (visit.bookingStatus) {
      case BookingStatus.Completed:
      case BookingStatus.Confirmed:
      case BookingStatus.Pending:
        return true;
      case BookingStatus.NoShow:
      case BookingStatus.Cancelled:
        return false;
    }
  },

  /**
   * Is the visit behind the person or still ahead, on its own shop's wall
   * clock (`now`)? Completed is behind whatever its hour; anything else is
   * behind once it has begun ({@link VisitListSystem.hasStarted}) — a
   * visit nobody stamped is still a visit that happened (the owner ruled
   * every stamp optional; the nightly settle of ruling Q1 marks it done
   * later).
   */
  whenOf(visit: SameAgainVisit, now: ShopNow): SameAgainWhen {
    return visit.bookingStatus === BookingStatus.Completed ||
      VisitListSystem.hasStarted(
        WallTime.of(visit.localDate, visit.startMinutes),
        now,
      )
      ? SameAgainWhen.Past
      : SameAgainWhen.Upcoming;
  },

  /**
   * The visit «the same again» starts from: the person's LATEST booking
   * that {@link stands} — had or still ahead, so a client with a visit
   * booked can book the same again after it, and again after that. A
   * visit whose shop has no known clock (`nowOf` answers `null` — a shop
   * no longer active) is skipped: it cannot be dated, nor booked again
   * there. Latest by its start instant (stamp order, T2); on an equal
   * instant the code-unit smaller id wins, whatever the input's order.
   * One linear scan, no sort and no copy. `null` when none stands.
   */
  sourceOf<V extends SameAgainVisit>(
    visits: readonly V[],
    nowOf: (locationId: LocationId) => ShopNow | null,
  ): V | null {
    let best: V | null = null;
    for (let i = 0; i < visits.length; i++) {
      const visit = visits[i] as V;
      if (!SameAgainSystem.stands(visit) || nowOf(visit.locationId) === null) {
        continue;
      }
      if (best === null) {
        best = visit;
        continue;
      }
      const order = UtcEpochMs.compare(visit.utcEpochMs, best.utcEpochMs);
      if (order > 0 || (order === 0 && visit.id < best.id)) best = visit;
    }
    return best;
  },

  /**
   * How each seat of a visit books again in today's PUBLIC catalogue
   * (`listedBarbers`, and `services` as the public sees them —
   * `CatalogListingSystem.listedServices`):
   *
   * - `GONE` — the service is not offered, or the variant chosen within it
   *   is not;
   * - `KEPT` — the barber is listed and performs it (a service with no
   *   listed performer is everyone's);
   * - `ANY_BARBER` — otherwise: the service stays, the barber is left open.
   *
   * `SAME` when every seat is kept, `NONE` when every seat is gone (or
   * there is none), else `CHANGED`. The away barbers and the gone services
   * are each listed once, in seat order. A `Set` of the listed ids is built
   * once; the services are a shop's handful, scanned per seat.
   */
  reachOf(
    seats: readonly SameAgainSeat[],
    listedBarbers: readonly SameAgainBarber[],
    services: readonly SameAgainService[],
  ): SameAgain {
    const listed = new Set<BarberId>();
    for (let i = 0; i < listedBarbers.length; i++) {
      listed.add((listedBarbers[i] as SameAgainBarber).id);
    }
    const seatRebooks: SeatRebook[] = [];
    const awayBarberIds: BarberId[] = [];
    const goneServiceIds: ServiceId[] = [];
    let kept = 0;
    let gone = 0;
    for (let i = 0; i < seats.length; i++) {
      const seat = seats[i] as SameAgainSeat;
      const rebook = seatRebookOf(seat, listed, services);
      seatRebooks.push(rebook);
      if (rebook === SeatRebook.Kept) {
        kept++;
      } else if (rebook === SeatRebook.Gone) {
        gone++;
        if (!goneServiceIds.includes(seat.serviceId)) {
          goneServiceIds.push(seat.serviceId);
        }
      } else if (!awayBarberIds.includes(seat.barberId)) {
        awayBarberIds.push(seat.barberId);
      }
    }
    return {
      sameAgainReach:
        gone === seats.length
          ? SameAgainReach.None
          : kept === seats.length
            ? SameAgainReach.Same
            : SameAgainReach.Changed,
      seatRebooks,
      awayBarberIds,
      goneServiceIds,
    };
  },

  /**
   * Who books again with whom, by {@link reachOf}: the seats that book
   * again (a gone seat is left out), one entry per person in the order
   * each first sits, and within a person one group per barber — the
   * barber a kept seat's, `null` for an `ANY_BARBER` seat, so a person
   * whose barber left reads as one group with the barber open. Whom a
   * person is is who the booking flow's pre-fill seats (`BookingCartSystem.
   * prefill`, a new booking): the reader's own seat
   * ({@link Seat.isMovableByBooker}) is theirs, everyone else a guest — by
   * the label the visit stored, or, someone the reader cannot name (a
   * companion's account), by the pre-fill's placeholder
   * (`GuestLabelSystem.firstUnusedLabel` over `guestLabel`, stepping round
   * every stored label). `sameAgainParty` when more than one person books
   * again; `sameAgainOneBarber` when every group books with the same
   * barber (or every one is open). One scan of the seats; the people and
   * their groups are a party's handful.
   */
  layoutOf(
    seats: readonly (SameAgainSeat & AccountOccupant)[],
    reach: SameAgain,
    reader: UserId | null,
    guestLabel: (ordinal: number) => string,
  ): SameAgainLayout {
    const people: PersonKey[] = [];
    const bookers: boolean[] = [];
    const labels: (string | null)[] = [];
    const groupBarbers: (BarberId | null)[][] = [];
    const groupSeats: number[][][] = [];
    for (let i = 0; i < seats.length; i++) {
      const rebook = reach.seatRebooks[i];
      if (rebook === undefined || rebook === SeatRebook.Gone) continue;
      const seat = seats[i] as SameAgainSeat & AccountOccupant;
      const account = seat.seatSubject === SeatSubject.Account;
      const booker = account && Seat.isMovableByBooker(seat, reader);
      const person = booker
        ? PersonKey.self()
        : account
          ? PersonKey.account(seat.subjectUserId)
          : PersonKey.guest(seat.guestLabel);
      let at = people.indexOf(person);
      if (at === -1) {
        at = people.length;
        people.push(person);
        bookers.push(booker);
        labels.push(account ? null : seat.guestLabel);
        groupBarbers.push([]);
        groupSeats.push([]);
      }
      const barberId = rebook === SeatRebook.Kept ? seat.barberId : null;
      const barbers = groupBarbers[at] as (BarberId | null)[];
      const seatsOf = groupSeats[at] as number[][];
      let group = barbers.indexOf(barberId);
      if (group === -1) {
        group = barbers.length;
        barbers.push(barberId);
        seatsOf.push([]);
      }
      (seatsOf[group] as number[]).push(i);
    }

    // Stored labels first, so a placeholder steps round every one of them.
    const taken: string[] = [];
    for (let p = 0; p < labels.length; p++) {
      const label = labels[p] as string | null;
      if (label !== null && !taken.includes(label)) taken.push(label);
    }
    for (let p = 0; p < people.length; p++) {
      if (bookers[p] === true || labels[p] !== null) continue;
      const placeholder = GuestLabelSystem.firstUnusedLabel(
        taken,
        guestLabel,
        1,
      );
      taken.push(placeholder);
      labels[p] = placeholder;
    }

    const out: SameAgainPerson[] = [];
    let first: BarberId | null | undefined;
    let oneBarber = true;
    for (let p = 0; p < people.length; p++) {
      const barbers = groupBarbers[p] as (BarberId | null)[];
      const seatsOf = groupSeats[p] as number[][];
      const personGroups: SameAgainGroup[] = [];
      for (let g = 0; g < barbers.length; g++) {
        const groupBarberId = barbers[g] as BarberId | null;
        if (first === undefined) first = groupBarberId;
        else if (groupBarberId !== first) oneBarber = false;
        personGroups.push({
          groupBarberId,
          groupSeatIndexes: seatsOf[g] as number[],
        });
      }
      out.push(
        bookers[p] === true
          ? { rebookFor: RebookFor.Booker, personGroups }
          : {
              rebookFor: RebookFor.Guest,
              rebookGuestLabel: labels[p] as string,
              personGroups,
            },
      );
    }
    return {
      sameAgainParty: people.length > 1,
      sameAgainOneBarber: oneBarber,
      sameAgainPeople: out,
    };
  },

  /**
   * The seats the pre-fill rebuilds the basket from, by {@link reachOf}: a
   * kept seat as it is, an `ANY_BARBER` seat with no barber chosen, a gone
   * seat left out. Each seat keeps its occupant, so the party comes back as
   * the visit had it. A new array; a seat that changes is a new struct.
   */
  rebookSeats<S extends SameAgainSeat & PrefillSeat>(
    seats: readonly S[],
    listedBarbers: readonly SameAgainBarber[],
    services: readonly SameAgainService[],
  ): readonly PrefillSeat[] {
    const reach = SameAgainSystem.reachOf(seats, listedBarbers, services);
    const out: PrefillSeat[] = [];
    for (let i = 0; i < seats.length; i++) {
      const seat = seats[i] as S;
      switch (reach.seatRebooks[i]) {
        case SeatRebook.Kept:
          out.push(seat);
          break;
        case SeatRebook.AnyBarber: {
          const open: PrefillSeat = {
            ...(seat as PrefillSeat),
            barberId: null,
          };
          out.push(open);
          break;
        }
        default:
          break;
      }
    }
    return out;
  },
} as const;

/** One seat's {@link SeatRebook} against the listed ids and the public services. */
function seatRebookOf(
  seat: SameAgainSeat,
  listed: ReadonlySet<BarberId>,
  services: readonly SameAgainService[],
): SeatRebook {
  let service: SameAgainService | null = null;
  for (let k = 0; k < services.length && service === null; k++) {
    if ((services[k] as SameAgainService).id === seat.serviceId) {
      service = services[k] as SameAgainService;
    }
  }
  if (service === null) return SeatRebook.Gone;
  if (seat.variantId !== null) {
    let offered = false;
    for (let k = 0; k < service.variants.length && !offered; k++) {
      offered = service.variants[k]?.variantId === seat.variantId;
    }
    if (!offered) return SeatRebook.Gone;
  }
  if (!listed.has(seat.barberId)) return SeatRebook.AnyBarber;
  if (service.offerings.length === 0) return SeatRebook.Kept;
  for (let k = 0; k < service.offerings.length; k++) {
    if (service.offerings[k]?.barberId === seat.barberId)
      return SeatRebook.Kept;
  }
  return SeatRebook.AnyBarber;
}
