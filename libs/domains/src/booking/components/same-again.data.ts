import type {
  BarberId,
  ServiceId,
} from '@creativo/domains/foundation/primitives';

/**
 * How ONE seat of a past visit books again in today's public catalogue —
 * the discriminator `seatRebook` (`SameAgainSystem.reachOf`; the client's
 * «Пак същото», owner ruling Q6 of the role-aware homes brief, 2026-11-25).
 */
export const SeatRebook = {
  /** Its service, its variant and its barber, as they were. */
  Kept: 'KEPT',
  /**
   * The service is still offered, but its barber is off the public list or
   * no longer performs it: booked again with no barber chosen.
   */
  AnyBarber: 'ANY_BARBER',
  /** The service, or the variant chosen within it, is no longer offered: left out. */
  Gone: 'GONE',
} as const;
export type SeatRebook = (typeof SeatRebook)[keyof typeof SeatRebook];

/**
 * What «the same again» can book of a visit — the discriminator
 * `sameAgainReach` of {@link SameAgain}.
 */
export const SameAgainReach = {
  /** Every seat as it was. */
  Same: 'SAME',
  /** Something is booked differently: a barber is left open, or a service left out. */
  Changed: 'CHANGED',
  /** Nothing of the visit is offered any more. */
  None: 'NONE',
} as const;
export type SameAgainReach =
  (typeof SameAgainReach)[keyof typeof SameAgainReach];

/**
 * A past visit read against today's public catalogue: how each seat books
 * again, and the barbers and services that changed. The card on `/account`
 * words it; the booking flow's pre-fill rebuilds the basket from the same
 * answer, so the promise and the basket never disagree.
 */
export type SameAgain = {
  readonly sameAgainReach: SameAgainReach;
  /** One per seat, in the visit's seat order. */
  readonly seatRebooks: readonly SeatRebook[];
  /** The barbers of the `ANY_BARBER` seats, each once, in seat order. */
  readonly awayBarberIds: readonly BarberId[];
  /** The services of the `GONE` seats, each once, in seat order. */
  readonly goneServiceIds: readonly ServiceId[];
};

/**
 * Whom a person of the card is — the discriminator `rebookFor` of
 * {@link SameAgainPerson}: the person the booking flow's pre-fill seats
 * (`BookingCartSystem.prefill`, a new booking), so the card names each
 * person as the basket will.
 */
export const RebookFor = {
  /** The reader's own seat. */
  Booker: 'BOOKER',
  /**
   * Anyone else: a guest by the label the visit stored, and someone the
   * reader cannot name (a companion's account) by the placeholder the
   * pre-fill seats them under («Гост 1»).
   */
  Guest: 'GUEST',
} as const;
export type RebookFor = (typeof RebookFor)[keyof typeof RebookFor];

/**
 * Where the visit «the same again» starts from stands against "now" — the
 * discriminator `sameAgainWhen` the card words its date by: a visit had
 * («Последно посещение») or one still ahead («Предстоящо посещение»),
 * which a client books again to line several up at once.
 */
export const SameAgainWhen = {
  /** Done, or begun on its shop's wall clock. */
  Past: 'PAST',
  /** Still to come on its shop's wall clock. */
  Upcoming: 'UPCOMING',
} as const;
export type SameAgainWhen = (typeof SameAgainWhen)[keyof typeof SameAgainWhen];

/**
 * One person's seats that book again with one barber — `groupBarberId`
 * `null` where the barber is left open (`ANY_BARBER`); `groupSeatIndexes`
 * index the visit's seats, ascending.
 */
export type SameAgainGroup = {
  readonly groupBarberId: BarberId | null;
  readonly groupSeatIndexes: readonly number[];
};

/**
 * One person of «the same again» (round 10 of the client Home,
 * 2026-12-21) and their seats, grouped by barber in the order they first
 * sit.
 */
export type SameAgainPerson = SameAgainPerson.Booker | SameAgainPerson.Guest;

export namespace SameAgainPerson {
  export type Booker = {
    readonly rebookFor: typeof RebookFor.Booker;
    readonly personGroups: readonly SameAgainGroup[];
  };
  export type Guest = {
    readonly rebookFor: typeof RebookFor.Guest;
    /** The label the pre-fill seats them under. */
    readonly rebookGuestLabel: string;
    readonly personGroups: readonly SameAgainGroup[];
  };
}

/**
 * Who books again with whom: the people in the order they first sit, and
 * the two facts the card is drawn by.
 */
export type SameAgainLayout = {
  /** More than one person books again: each names whom their seats are for. */
  readonly sameAgainParty: boolean;
  /**
   * Every group books with the one barber (or every one is left open):
   * the barber is said once, under them all, never once per group.
   */
  readonly sameAgainOneBarber: boolean;
  readonly sameAgainPeople: readonly SameAgainPerson[];
};
