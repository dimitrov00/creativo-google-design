import {
  BookingLifecycle,
  Seat,
  SeatOccupant,
  SeatOutcome,
  SubjectRelationship,
} from '@creativo/domains/booking/components';
import { E164 } from '@creativo/domains/foundation/components';
import type { Appointment } from '@creativo/domains/booking/entities';
import type {
  BarberSchedule,
  ScheduleException,
  ShopLocation,
} from '@creativo/domains/scheduling/entities';
import type { Customer } from '@creativo/domains/customers/entities';
import type { Service } from '@creativo/domains/catalog/entities';
import {
  AppointmentId,
  type BarberId,
  type DurationMinutes,
  LocalDate,
  type LocationId,
  MinuteOfDay,
  type PriceCents,
  SeatId,
  type TimeZone,
  UserId,
  type UtcEpochMs,
  defect,
} from '@creativo/domains/foundation/primitives';
import { BusyKey } from '@creativo/domains/scheduling/primitives';
import { RosterSystem } from '@creativo/domains/scheduling/systems';
import { SearchFieldsSystem } from '@creativo/domains/customers/records';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import {
  appointmentFixture,
  seatFixture,
} from '@creativo/domains/booking/testing';
import { customerFixture } from '@creativo/domains/identity/testing';
import { customerOf } from '@creativo/domains/contracts/testing';

/**
 * THE SHOP'S PAST — the months before the fixture month's story, today's
 * and tomorrow's book, and the bookings the past leaves further ahead, so
 * the shop reads like one that has been open a while: every week worked, a
 * month comparable with the one before it, regulars coming back, a few new
 * faces, and a day ahead that is mostly booked.
 *
 * Pure and deterministic: the same input gives the same visits, every
 * choice drawn from a hash of where it is made (no clock, no randomness).
 * A barber works the windows `RosterSystem.offeredWindows` gives the day
 * (their roster, the shop's hours, the day's departures), around the
 * story's visits: no history visit sits on a story chair.
 *
 * Each barber keeps their own clients. A slot goes to the client longest
 * due back (each comes every three to six weeks); with nobody due, a new
 * client takes it. One visit in twenty is a client's last, so new faces
 * keep coming. One in thirty is a no-show, a third leave a tip, and nearly
 * half end with the next visit booked at the counter: that visit is the
 * client's next in the history, or — for the last ones — a booking ahead,
 * on the day they are due, from the day after tomorrow.
 *
 * Today and tomorrow are booked the way the past was worked, a little less
 * full (a walk-in has not come in yet), around the story's chairs and the
 * chairs the showcase's acts book (`held`), so a journey still finds its
 * slot. Everything from today on is scheduled, and was booked before today:
 * nothing in the history happens after «now», 09:00 today.
 */
export type HistoryInput = {
  /** The first day of the past to fill. */
  readonly fromLocalDate: LocalDate;
  /** The story's today: the first day not worked; it and tomorrow are booked. */
  readonly untilLocalDate: LocalDate;
  readonly rosters: readonly BarberSchedule[];
  readonly departures: readonly ScheduleException[];
  /** The shops the schedule offers; a roster's day at any other shop stays empty. */
  readonly locations: readonly ShopLocation[];
  /** What clients ask for, each service as often as it is asked for. */
  readonly menu: readonly Service[];
  /** The story's visits, whose chairs the history leaves free. */
  readonly story: readonly Appointment[];
  /** Chairs something else books later (the showcase's acts), left free as well. */
  readonly held: readonly HeldChair[];
  /** The share of a barber's new clients who are women, in percent (none when absent). */
  readonly womenPercent: ReadonlyMap<BarberId, number>;
  readonly timeZone: TimeZone;
};

/** One barber's chair from `startMinutes`, for `durationMinutes`, on one day. */
export type HeldChair = {
  readonly barberId: BarberId;
  readonly localDate: LocalDate;
  readonly startMinutes: MinuteOfDay;
  readonly durationMinutes: DurationMinutes;
};

export type ShopHistory = {
  readonly visits: readonly Appointment[];
  readonly customers: readonly Customer[];
};

/** A client's last visit, as the next one needs it. */
type LastVisit = {
  readonly id: AppointmentId;
  readonly endUtcMs: UtcEpochMs;
  readonly startMinutes: number;
  readonly service: Service;
  /** Whether the client booked the next visit at the counter. */
  readonly rebooked: boolean;
};

/** One client a barber keeps: when they are due back and their last visit. */
type Regular = {
  readonly userId: UserId;
  readonly name: string;
  readonly phone: E164;
  dueDay: number;
  gone: boolean;
  lastVisitDay: number;
  last: LastVisit | null;
};

/** One booking to make: where, when, what, and how it was booked. */
type Booking = {
  readonly regular: Regular;
  readonly barberId: BarberId;
  readonly localDate: LocalDate;
  readonly locationId: LocationId;
  readonly start: number;
  readonly service: Service;
  readonly past: boolean;
};

/** The grid every start lands on. */
const STEP = 15;
/** The chance, in percent, that a free slot stays free: the shop is busy, not full. */
const IDLE = 35;
/** The same, today and tomorrow: booked ahead, before the walk-ins and the late bookings. */
const IDLE_NEAR = [40, 55] as const;
const NO_SHOW = 3;
const TIPPED = 33;
const REBOOKED = 45;
const LAST_VISIT = 5;
const GAP = 25;
const CADENCE_DAYS = [21, 28, 28, 35, 42] as const;
const TIPS = [200, 300, 300, 500] as const;
/** How many days before the visit (or before today, for a visit ahead) a client who did not rebook booked it. */
const LEAD_DAYS = [1, 2, 3, 5, 7, 10] as const;
/** Today and tomorrow: booked like the past was worked. Counter bookings ahead start after them. */
const NEAR_DAYS = 2;
/** How many days past the due day a booking ahead may move to find a free chair. */
const AHEAD_SLACK = 3;
const NOON = MinuteOfDay.ofProven(12 * 60);

const MEN = [
  'Aleksandar',
  'Anton',
  'Atanas',
  'Bozhidar',
  'Daniel',
  'Dimitar',
  'Emil',
  'Hristo',
  'Kaloyan',
  'Kiril',
  'Konstantin',
  'Krasimir',
  'Lyubomir',
  'Martin',
  'Momchil',
  'Nikolay',
  'Plamen',
  'Radoslav',
  'Simeon',
  'Stoyan',
  'Teodor',
  'Todor',
  'Valentin',
  'Vasil',
  'Viktor',
  'Yordan',
  'Zlatko',
] as const;
const WOMEN = [
  'Aneta',
  'Desislava',
  'Elena',
  'Gergana',
  'Iva',
  'Kalina',
  'Mila',
  'Nadezhda',
  'Ralitsa',
  'Silvia',
  'Tsvetelina',
  'Yana',
] as const;
/** Family names in their men's form; a woman's adds an «a». */
const FAMILIES = [
  'Angelov',
  'Atanasov',
  'Borisov',
  'Dimov',
  'Georgiev',
  'Grigorov',
  'Iliev',
  'Kostov',
  'Lazarov',
  'Marinov',
  'Mihaylov',
  'Nikolov',
  'Pavlov',
  'Petkov',
  'Popov',
  'Radev',
  'Simeonov',
  'Stanchev',
  'Stoyanov',
  'Tanev',
  'Todorov',
  'Vasilev',
  'Velikov',
  'Yankov',
] as const;

/** FNV-1a over the place a choice is made — the history's only source of variety. */
function hash(place: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < place.length; i++) {
    h ^= place.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function chance(place: string, percent: number): boolean {
  return hash(place) % 100 < percent;
}

function pick<T>(place: string, items: readonly T[]): T {
  return items[hash(place) % items.length] ?? defect('an empty choice');
}

function instant(
  localDate: LocalDate,
  minutes: number,
  zone: TimeZone,
): UtcEpochMs {
  const at = ZonedTimeSystem.toUtc(
    localDate,
    MinuteOfDay.ofProven(minutes),
    zone,
  );
  return at.ok ? at.value : defect(`no instant for ${localDate} ${minutes}`);
}

function roundUp(minutes: number): number {
  return Math.ceil(minutes / STEP) * STEP;
}

function nameOf(n: number, female: boolean): string {
  const family = FAMILIES[Math.floor(n / 7) % FAMILIES.length] as string;
  return female
    ? `${pick(`woman|${n}`, WOMEN)} ${family}a`
    : `${MEN[n % MEN.length] as string} ${family}`;
}

/** The services one barber offers at one shop, as often as each is asked for. */
function menuAt(
  menu: readonly Service[],
  barberId: BarberId,
  locationId: LocationId,
): readonly Service[] {
  return menu.filter(
    (service) =>
      service.locationIds.includes(locationId) &&
      service.offerings.some((offering) => offering.barberId === barberId),
  );
}

export function shopHistory(input: HistoryInput): ShopHistory {
  const zone = input.timeZone;
  const visits: Appointment[] = [];
  const customers: Customer[] = [];
  const regulars = new Map<BarberId, Regular[]>();
  const today = LocalDate.daysBetween(
    input.fromLocalDate,
    input.untilLocalDate,
  );
  const rosters = [...input.rosters].sort((a, b) => (a.id < b.id ? -1 : 1));

  /** Each barber's taken minutes per day: the story's chairs, then every booking made here. */
  const chairs = new Map<string, (readonly [number, number])[]>();
  const take = (
    barberId: BarberId,
    day: LocalDate,
    from: number,
    to: number,
  ) => {
    const key = `${barberId}|${day}`;
    const taken = chairs.get(key) ?? [];
    taken.push([from, to]);
    chairs.set(key, taken);
  };
  /** Where `from`–`to` would overlap a taken stretch, that stretch's end; else `null`. */
  const clash = (
    barberId: BarberId,
    day: LocalDate,
    from: number,
    to: number,
  ) => {
    for (const [start, end] of chairs.get(`${barberId}|${day}`) ?? []) {
      if (from < end && start < to) return end;
    }
    return null;
  };
  for (const visit of input.story) {
    for (const seat of visit.seats) {
      take(
        seat.barberId,
        visit.localDate,
        seat.startMinutes,
        Seat.endMinutes(seat),
      );
    }
  }
  for (const chair of input.held) {
    take(
      chair.barberId,
      chair.localDate,
      chair.startMinutes,
      chair.startMinutes + chair.durationMinutes,
    );
  }

  const windowsOf = (barberId: BarberId, localDate: LocalDate) => {
    const roster = rosters.find((candidate) => candidate.id === barberId);
    return roster === undefined
      ? []
      : RosterSystem.offeredWindows({
          barberId,
          localDate,
          versions: roster.versions,
          exceptions: input.departures.filter(
            (departure) => departure.barberId === barberId,
          ),
          shopHours: RosterSystem.shopHoursOn(input.locations, localDate),
        });
  };

  let clients = 0;
  /** A new client, on the books from their first booking (`book`). */
  const newRegular = (barberId: BarberId, day: number, female: boolean) => {
    const n = clients++;
    const userId = UserId.of(`u-regular-${String(n + 1).padStart(3, '0')}`);
    const name = nameOf(n, female);
    const phone = E164.of(
      `+359887${String(200_000 + n * 37).padStart(6, '0')}`,
    );
    const regular: Regular = {
      userId,
      name,
      phone,
      dueDay: day,
      gone: false,
      lastVisitDay: -1,
      last: null,
    };
    const own = regulars.get(barberId) ?? [];
    own.push(regular);
    regulars.set(barberId, own);
    return regular;
  };

  /** The client longest due back on `day` and not already in today; `null` when nobody is due. */
  const dueOn = (barberId: BarberId, day: number): Regular | null => {
    let due: Regular | null = null;
    for (const regular of regulars.get(barberId) ?? []) {
      if (regular.gone || regular.lastVisitDay === day) continue;
      if (regular.dueDay > day) continue;
      if (due === null || regular.dueDay < due.dueDay) due = regular;
    }
    return due;
  };

  /** Makes one booking a visit: worked or a no-show in the past, booked ahead otherwise. */
  const book = (booking: Booking): LastVisit => {
    const { regular, barberId, localDate, start, service } = booking;
    const daysAhead = Math.max(
      0,
      LocalDate.daysBetween(input.untilLocalDate, localDate),
    );
    const id = AppointmentId.of(`h-${localDate}-${barberId}-${start}`);
    const customerId = customerOf(regular.userId);
    const end = start + service.durationMinutes;
    const endUtcMs = instant(localDate, end, zone);
    const noShow = booking.past && chance(`no-show|${id}`, NO_SHOW);
    const seat = seatFixture({
      seatId: SeatId.of(`s-${id}`),
      serviceId: service.id,
      barberId,
      startMinutes: MinuteOfDay.ofProven(start),
      tipCents:
        booking.past && !noShow && chance(`tip|${id}`, TIPPED)
          ? (pick(`tip-cents|${id}`, TIPS) as PriceCents)
          : null,
      terms: Seat.termsOf(service, null),
      occupant: SeatOccupant.account(
        regular.userId,
        customerId,
        SubjectRelationship.Self,
      ),
      outcome: !booking.past
        ? SeatOutcome.scheduled()
        : noShow
          ? SeatOutcome.noShow(endUtcMs)
          : SeatOutcome.worked(endUtcMs),
    });
    const previous = regular.last;
    const fromCounter = previous !== null && previous.rebooked;
    const bookedAtUtcMs =
      fromCounter && previous !== null
        ? previous.endUtcMs
        : instant(
            LocalDate.addDays(
              localDate,
              -(pick(`lead|${id}`, LEAD_DAYS) + daysAhead),
            ),
            NOON,
            zone,
          );
    if (previous === null) {
      customers.push(
        customerFixture({
          id: customerId,
          userId: regular.userId,
          displayName: regular.name,
          phone: regular.phone,
          ...SearchFieldsSystem.searchFields(
            regular.name,
            null,
            regular.phone,
            null,
          ),
          createdAtUtcMs: bookedAtUtcMs,
        }),
      );
    }
    visits.push(
      appointmentFixture({
        id,
        locationId: booking.locationId,
        ownerUserId: regular.userId,
        subjectUserIds: [regular.userId],
        ownerCustomerId: customerId,
        subjectCustomerIds: [customerId],
        barberIds: [barberId],
        busyKeys: [BusyKey.of(barberId, localDate)],
        seats: [seat],
        localDate,
        startMinutes: seat.startMinutes,
        endMinutes: Seat.endMinutes(seat),
        utcEpochMs: instant(localDate, start, zone),
        contactName: regular.name,
        contactPhone: regular.phone,
        bookedAtUtcMs,
        bookedFromAppointmentId:
          fromCounter && previous !== null ? previous.id : null,
        lifecycle: BookingLifecycle.confirm(bookedAtUtcMs),
      }),
    );
    take(barberId, localDate, start, end);
    const gone = chance(`last|${id}`, LAST_VISIT);
    return {
      id,
      endUtcMs,
      startMinutes: start,
      service,
      rebooked: booking.past && !gone && chance(`rebooked|${id}`, REBOOKED),
    };
  };

  // The past, then today and tomorrow, day by day: each barber's windows
  // filled from their opening — worked in the past, booked from today.
  for (let day = 0; day < today + NEAR_DAYS; day++) {
    const localDate = LocalDate.addDays(input.fromLocalDate, day);
    const past = day < today;
    const idle = past ? IDLE : (IDLE_NEAR[day - today] ?? IDLE);
    for (const roster of rosters) {
      const barberId = roster.id;
      for (const window of windowsOf(barberId, localDate)) {
        const offered = menuAt(input.menu, barberId, window.locationId);
        if (offered.length === 0) continue;
        let cursor: number = window.startMinutes;
        while (cursor < window.endMinutes) {
          const place = `${barberId}|${localDate}|${cursor}`;
          if (chance(`idle|${place}`, idle)) {
            cursor += 2 * STEP;
            continue;
          }
          const service = pick(`service|${place}`, offered);
          const end = cursor + service.durationMinutes;
          if (end > window.endMinutes) break;
          const taken = clash(barberId, localDate, cursor, end);
          if (taken !== null) {
            cursor = roundUp(taken);
            continue;
          }
          const regular =
            dueOn(barberId, day) ??
            newRegular(
              barberId,
              day,
              chance(`female|${place}`, input.womenPercent.get(barberId) ?? 0),
            );
          const last = book({
            regular,
            barberId,
            localDate,
            locationId: window.locationId,
            start: cursor,
            service,
            past,
          });
          regular.lastVisitDay = day;
          regular.dueDay = day + pick(`cadence|${last.id}`, CADENCE_DAYS);
          regular.gone = chance(`last|${last.id}`, LAST_VISIT);
          regular.last = last;
          cursor = roundUp(end) + (chance(`gap|${last.id}`, GAP) ? STEP : 0);
        }
      }
    }
  }

  /** The first free chair from the client's due day on, at their usual time or after it; `false` when none. */
  const bookAhead = (
    regular: Regular,
    barberId: BarberId,
    last: LastVisit,
  ): boolean => {
    const length = last.service.durationMinutes;
    for (let slack = 0; slack <= AHEAD_SLACK; slack++) {
      const localDate = LocalDate.addDays(
        input.fromLocalDate,
        regular.dueDay + slack,
      );
      for (const window of windowsOf(barberId, localDate)) {
        const offered = menuAt(input.menu, barberId, window.locationId);
        if (!offered.includes(last.service)) continue;
        let start = Math.max(window.startMinutes, last.startMinutes);
        while (start + length <= window.endMinutes) {
          const taken = clash(barberId, localDate, start, start + length);
          if (taken === null) {
            book({
              regular,
              barberId,
              localDate,
              locationId: window.locationId,
              start,
              service: last.service,
              past: false,
            });
            return true;
          }
          start = roundUp(taken);
        }
      }
    }
    return false;
  };

  // Ahead: each client who booked the next visit at the counter.
  for (const roster of rosters) {
    for (const regular of regulars.get(roster.id) ?? []) {
      const last = regular.last;
      if (regular.gone || last === null || !last.rebooked) continue;
      if (regular.dueDay < today + NEAR_DAYS) continue;
      bookAhead(regular, roster.id, last);
    }
  }
  return { visits, customers };
}
