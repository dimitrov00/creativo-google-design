import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  BarberPreference,
  BarberPref,
  BookingFlowState,
  BookingFlowStep,
  BookingPolicy,
  BookingCart,
  type CartLine,
  SeatKey,
  Party,
  PartyMember,
  SeatLabel,
  type BookingFlowEvent,
  BookingFlowEventKind as E,
} from '@creativo/domains/booking/components';
import { DayWindows } from '@creativo/domains/scheduling/components';
import { FlexibleWhen } from '@creativo/domains/waitlist/components';
import { ServiceAddOn } from '@creativo/domains/catalog/components';
import {
  Result,
  AppointmentId,
  BarberId,
  GuestId,
  LocationId,
  SeatKeyText,
  ServiceId,
  UserId,
  WaitlistRequestId,
  type LocalDate,
} from '@creativo/domains/foundation/primitives';
import { BookingFlowErrorCode } from '@creativo/domains/booking/errors';
import { SchedulingErrorCode } from '@creativo/domains/scheduling/errors';
import {
  deepFreeze,
  endMinute,
  localDate,
  minute,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import { serviceFixture } from '@creativo/domains/booking/testing';

import { BookingFlowSystem } from './booking-flow.system';
import type { OfferedAddOnService } from './cart-add-on.system';

const LIMITS = BookingPolicy.DEFAULT;
/** A catalogue with no add-ons — the flow walks past the add-ons step. */
const PLAIN: readonly OfferedAddOnService[] = [];
/** How many people one booking can seat (the legacy `MAX_PARTY_SIZE`). */
const MAX_PARTY_SIZE = LIMITS.maxPartySize;

/** The booker's seat key — `'self'`. */
const SELF = SeatKey.text(SeatKey.self());
/** A guest's seat key — the guest's own id, as text. */
const seatOf = (guestId: GuestId): SeatKeyText =>
  SeatKey.text(SeatKey.guest(guestId));
/** A selection with no assignments — the step machine reads only its shop. */
const selectionAt = (locationId: LocationId) => ({
  locationId,
  localDate: localDate('2026-09-28'),
  startMinutes: minute(0),
  endMinutes: endMinute(30),
  assignments: [],
});

function next(
  state: BookingFlowState,
  event: BookingFlowEvent,
): Result<BookingFlowState, { readonly errorCode: string }> {
  return BookingFlowSystem.next(state, event, LIMITS, PLAIN);
}

function newParty(): Party {
  return Party.owned(UserId.of('owner_1'));
}

/** The services step, reached the way a person reaches it: through WHERE. */
function guestsState(): BookingFlowState.Services {
  const advanced = next(BookingFlowState.initial(newParty()), {
    bookingFlowEventKind: E.Next,
  });
  if (
    !advanced.ok ||
    advanced.value.bookingFlowStep !== BookingFlowStep.Services
  ) {
    throw new Error('unexpected');
  }
  return advanced.value;
}

const CUT: BookingCart.NewLine = {
  serviceId: ServiceId.of('service_1'),
  variantId: null,
  barberId: null,
  locationId: null,
};

/** Walks to `services` with one line in the bag for `self`. */
function servicesStateWithOneLine(): BookingFlowState.Services {
  const withLine = next(guestsState(), {
    bookingFlowEventKind: E.AddLine,
    seatKey: SELF,
    line: CUT,
  });
  if (
    !withLine.ok ||
    withLine.value.bookingFlowStep !== BookingFlowStep.Services
  ) {
    throw new Error('unexpected');
  }
  return withLine.value;
}

function services(
  result: Result<BookingFlowState, unknown>,
): BookingFlowState.Services {
  if (!result.ok || result.value.bookingFlowStep !== BookingFlowStep.Services) {
    throw new Error('unexpected');
  }
  return result.value;
}

const guests = (party: Party) => Party.guests(party);

/*
 * Copied (not moved) from the legacy booking application lib's
 * `booking-flow.spec.ts` (deleted in Phase 4b; ledger
 * `docs/architecture/flips/phase-4b-delete.md` §11.1) — all 23 cases,
 * re-targeted from `advanceBookingFlow(state, { type })` to
 * `BookingFlowSystem.next(state, { bookingFlowEventKind }, policy)` over the
 * ECS bags (`Party`, `BookingCart`, seat keys as `SeatKeyText`), `isSuccess()`
 * → `.ok` and `error.params.x` → `error.x`.
 */
describe('BookingFlowSystem.next', () => {
  it('starts on WHERE, with any shop, an empty party and an empty cart', () => {
    const state = BookingFlowState.initial(newParty());
    expect(state.bookingFlowStep).toBe(BookingFlowStep.Location);
    expect(state.locationId).toBeNull();
    expect(guests(state.party)).toHaveLength(0);
    expect(BookingCart.isEmpty(state.cart)).toBe(true);
  });

  it('advances off WHERE without a shop — "any shop" IS the answer', () => {
    const advanced = next(BookingFlowState.initial(newParty()), {
      bookingFlowEventKind: E.Next,
    });
    expect(advanced.ok).toBe(true);
    if (
      advanced.ok &&
      advanced.value.bookingFlowStep === BookingFlowStep.Services
    ) {
      expect(advanced.value.locationId).toBeNull();
    }
  });

  it('carries the chosen shop all the way to the schedule', () => {
    const locationId = LocationId.of('loc-center');
    let state: BookingFlowState = BookingFlowState.initial(newParty());

    const events: readonly BookingFlowEvent[] = [
      { bookingFlowEventKind: E.SelectLocation, locationId },
      { bookingFlowEventKind: E.Next },
      { bookingFlowEventKind: E.AddLine, seatKey: SELF, line: CUT },
      { bookingFlowEventKind: E.Next },
    ];
    for (const event of events) state = unwrapOk(next(state, event));

    expect(state.bookingFlowStep).toBe(BookingFlowStep.Schedule);
    if (state.bookingFlowStep === BookingFlowStep.Schedule) {
      expect(state.locationId).toBe(locationId);
    }
  });

  it('starts anonymous when no party is supplied', () => {
    const state = BookingFlowState.initial(Party.anonymous());
    expect(state.bookingFlowStep).toBe(BookingFlowStep.Location);
    expect(Party.isClaimed(state.party)).toBe(false);
  });

  it('adds a guest and stays on the services step', () => {
    const result = next(guestsState(), {
      bookingFlowEventKind: E.AddGuest,
      label: 'Alex',
    });
    expect(result.ok).toBe(true);
    const state = services(result);
    expect(guests(state.party)).toHaveLength(1);
    expect(guests(state.party)[0]?.guestId).toBe('guest-0');
  });

  it('renames a guest without changing their identity', () => {
    const added = services(
      next(guestsState(), {
        bookingFlowEventKind: E.AddGuest,
        label: 'Guest 2',
      }),
    );
    const guestId = (guests(added.party)[0] as PartyMember.Guest).guestId;

    const renamed = next(added, {
      bookingFlowEventKind: E.RenameGuest,
      guestId,
      label: 'Maria',
    });
    expect(renamed.ok).toBe(true);
    const state = services(renamed);
    expect(guests(state.party)[0]?.guestLabel).toBe('Maria');
    expect(guests(state.party)[0]?.guestId).toBe(guestId);
  });

  it('rejects a blank rename with a translatable code', () => {
    const added = services(
      next(guestsState(), {
        bookingFlowEventKind: E.AddGuest,
        label: 'Guest 2',
      }),
    );
    const result = next(added, {
      bookingFlowEventKind: E.RenameGuest,
      guestId: (guests(added.party)[0] as PartyMember.Guest).guestId,
      label: '   ',
    });
    expect(!result.ok && result.error.errorCode).toBe(
      BookingFlowErrorCode.InvalidGuest,
    );
  });

  it('refuses another guest’s label in its OWN words — not «enter a name» to someone who just did', () => {
    let state: BookingFlowState = guestsState();
    for (const label of ['Maria', 'Guest 2']) {
      state = services(
        next(state, { bookingFlowEventKind: E.AddGuest, label }),
      );
    }
    const second =
      state.bookingFlowStep === BookingFlowStep.Services
        ? guests(state.party)[1]
        : null;
    if (!second) throw new Error('unexpected');

    const renamed = next(state, {
      bookingFlowEventKind: E.RenameGuest,
      guestId: second.guestId,
      label: 'Maria',
    });
    const added = next(state, {
      bookingFlowEventKind: E.AddGuest,
      label: 'Maria',
    });

    for (const result of [renamed, added]) {
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error).toEqual({
          errorCode: SchedulingErrorCode.PartyDuplicateLabel,
          label: 'Maria',
        });
      }
    }
  });

  it('never reuses a removed guest id (§7.7 regression)', () => {
    let state = guestsState();

    state = services(
      next(state, { bookingFlowEventKind: E.AddGuest, label: 'Guest A' }),
    );
    const guestA = guests(state.party)[0] as PartyMember.Guest;
    expect(guestA.guestId).toBe('guest-0');

    state = services(
      next(state, { bookingFlowEventKind: E.AddGuest, label: 'Guest B' }),
    );
    state = services(
      next(state, {
        bookingFlowEventKind: E.RemoveGuest,
        guestId: guestA.guestId,
      }),
    );
    expect(guests(state.party)).toHaveLength(1);

    state = services(
      next(state, { bookingFlowEventKind: E.AddGuest, label: 'Guest C' }),
    );

    const ids = guests(state.party).map((g) => g.guestId);
    expect(ids).toContain('guest-1'); // Guest B, unaffected by the removal
    expect(ids).toContain('guest-2'); // Guest C — NOT "guest-0"
    expect(ids).not.toContain(guestA.guestId);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('refuses a guest past the party cap — the rule lives here, not in a template', () => {
    let state: BookingFlowState = guestsState();
    // The booker occupies one seat, so MAX - 1 guests fill the party.
    for (let i = 0; i < MAX_PARTY_SIZE - 1; i++) {
      state = unwrapOk(
        next(state, { bookingFlowEventKind: E.AddGuest, label: `Guest ${i}` }),
      );
    }

    const overflow = next(state, {
      bookingFlowEventKind: E.AddGuest,
      label: 'One too many',
    });
    expect(overflow.ok).toBe(false);
    if (!overflow.ok) {
      expect(overflow.error).toEqual({
        errorCode: BookingFlowErrorCode.PartyFull,
        max: MAX_PARTY_SIZE,
      });
    }
  });

  it('removing an unknown guest id fails without mutating the party', () => {
    const result = next(guestsState(), {
      bookingFlowEventKind: E.RemoveGuest,
      guestId: GuestId.of('guest-999'),
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toEqual({
        errorCode: BookingFlowErrorCode.GuestNotFound,
        guestId: 'guest-999',
      });
    }
  });

  it('drops a departing guest’s cart lines with them', () => {
    const added = services(
      next(servicesStateWithOneLine(), {
        bookingFlowEventKind: E.AddGuest,
        label: 'Maria',
      }),
    );
    const guestId = (guests(added.party)[0] as PartyMember.Guest).guestId;

    const withGuestLine = services(
      next(added, {
        bookingFlowEventKind: E.AddLine,
        seatKey: seatOf(guestId),
        line: CUT,
      }),
    );
    expect(BookingCart.lineCount(withGuestLine.cart)).toBe(2);

    const removed = services(
      next(withGuestLine, { bookingFlowEventKind: E.RemoveGuest, guestId }),
    );
    // The booker's own line survives; the guest's leaves with the guest.
    expect(BookingCart.lineCount(removed.cart)).toBe(1);
    expect(BookingCart.linesFor(removed.cart, SELF)).toHaveLength(1);
  });

  it('lets a guest be added from the SERVICES step without losing the bag', () => {
    const result = next(servicesStateWithOneLine(), {
      bookingFlowEventKind: E.AddGuest,
      label: 'Maria',
    });
    expect(result.ok).toBe(true);
    const state = services(result);
    expect(guests(state.party)).toHaveLength(1);
    expect(BookingCart.lineCount(state.cart)).toBe(1);
  });

  it('re-points a line’s variant and barber preference', () => {
    const state = servicesStateWithOneLine();
    const lineId = (BookingCart.linesFor(state.cart, SELF)[0] as CartLine)
      .lineId;

    const pinned = next(state, {
      bookingFlowEventKind: E.SetLineBarber,
      seatKey: SELF,
      lineId,
      barberId: BarberId.of('ivan'),
    });
    expect(pinned.ok).toBe(true);
    const line = BookingCart.linesFor(services(pinned).cart, SELF)[0];
    expect(
      BarberPref.fromBarberId(line?.barberId ?? null).barberPreference,
    ).toBe(BarberPreference.Specific);
  });

  it('rejects advancing past services with an empty bag', () => {
    const result = next(guestsState(), { bookingFlowEventKind: E.Next });
    expect(!result.ok && result.error.errorCode).toBe(
      BookingFlowErrorCode.EmptyCart,
    );
  });

  it('refuses to leave services while a guest is booking nothing', () => {
    const withGuest = next(servicesStateWithOneLine(), {
      bookingFlowEventKind: E.AddGuest,
      label: 'Maria',
    });
    const result = next(unwrapOk(withGuest), { bookingFlowEventKind: E.Next });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      // It NAMES the seat.
      expect(result.error).toEqual({
        errorCode: BookingFlowErrorCode.SeatWithoutService,
        seatKey: 'guest-0',
      });
    }
  });

  it('refuses when the BOOKER is the empty one, guest or not', () => {
    const withGuest = services(
      next(guestsState(), { bookingFlowEventKind: E.AddGuest, label: 'Maria' }),
    );
    const guestOnly = next(withGuest, {
      bookingFlowEventKind: E.AddLine,
      seatKey: seatOf(
        (guests(withGuest.party)[0] as PartyMember.Guest).guestId,
      ),
      line: CUT,
    });

    const result = next(unwrapOk(guestOnly), { bookingFlowEventKind: E.Next });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toEqual({
        errorCode: BookingFlowErrorCode.SeatWithoutService,
        seatKey: SELF,
      });
    }
  });

  it('advances once every seat holds something', () => {
    const withGuest = services(
      next(servicesStateWithOneLine(), {
        bookingFlowEventKind: E.AddGuest,
        label: 'Maria',
      }),
    );
    // The SAME service on another seat is legal.
    const both = next(withGuest, {
      bookingFlowEventKind: E.AddLine,
      seatKey: seatOf(
        (guests(withGuest.party)[0] as PartyMember.Guest).guestId,
      ),
      line: CUT,
    });

    const result = next(unwrapOk(both), { bookingFlowEventKind: E.Next });
    expect(result.ok && result.value.bookingFlowStep).toBe(
      BookingFlowStep.Schedule,
    );
  });

  it('keeps a restored party with two guests under one label here, naming the label', () => {
    // Only a restored draft can hold one (a draft saved before the rule).
    const restored: Party = {
      ownerUserId: UserId.of('owner_1'),
      members: [
        PartyMember.owner(),
        PartyMember.guest(GuestId.of('guest-0'), SeatLabel.of('Гост 1')),
        PartyMember.guest(GuestId.of('guest-1'), SeatLabel.of('Гост 1')),
      ],
      nextGuestSequence: 2,
    };
    let state: BookingFlowState = {
      ...servicesStateWithOneLine(),
      party: restored,
    };
    for (const guest of guests(restored)) {
      state = unwrapOk(
        next(state, {
          bookingFlowEventKind: E.AddLine,
          seatKey: seatOf(guest.guestId),
          line: CUT,
        }),
      );
    }

    const refused = next(state, { bookingFlowEventKind: E.Next });
    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(refused.error).toEqual({
        errorCode: SchedulingErrorCode.PartyDuplicateLabel,
        label: 'Гост 1',
      });
    }

    // One rename, and the party moves on.
    const renamed = unwrapOk(
      next(state, {
        bookingFlowEventKind: E.RenameGuest,
        guestId: GuestId.of('guest-1'),
        label: 'Мария',
      }),
    );
    const moved = next(renamed, { bookingFlowEventKind: E.Next });
    expect(moved.ok && moved.value.bookingFlowStep).toBe(
      BookingFlowStep.Schedule,
    );
  });

  it('unblocks when the empty guest leaves the party', () => {
    const withGuest = services(
      next(servicesStateWithOneLine(), {
        bookingFlowEventKind: E.AddGuest,
        label: 'Maria',
      }),
    );
    const guestId = (guests(withGuest.party)[0] as PartyMember.Guest).guestId;

    const removed = next(withGuest, {
      bookingFlowEventKind: E.RemoveGuest,
      guestId,
    });
    const result = next(unwrapOk(removed), { bookingFlowEventKind: E.Next });
    expect(result.ok && result.value.bookingFlowStep).toBe(
      BookingFlowStep.Schedule,
    );
  });

  it('walks location -> services -> schedule -> review, carrying the cart', () => {
    const locationId = LocationId.of('location_1');
    const toSchedule = unwrapOk(
      next(servicesStateWithOneLine(), { bookingFlowEventKind: E.Next }),
    );
    if (toSchedule.bookingFlowStep !== BookingFlowStep.Schedule) {
      throw new Error('unexpected');
    }
    expect(BookingCart.lineCount(toSchedule.cart)).toBe(1);

    const toReview = next(toSchedule, {
      bookingFlowEventKind: E.SelectSchedule,
      selection: selectionAt(locationId),
    });
    expect(toReview.ok).toBe(true);
    if (
      toReview.ok &&
      toReview.value.bookingFlowStep === BookingFlowStep.Review
    ) {
      expect(BookingCart.lineCount(toReview.value.cart)).toBe(1);
      expect(toReview.value.selection.locationId).toBe(locationId);
    }
  });

  it('keeps the chosen location when stepping back from review', () => {
    const locationId = LocationId.of('location_1');
    const toSchedule = unwrapOk(
      next(servicesStateWithOneLine(), { bookingFlowEventKind: E.Next }),
    );
    const toReview = unwrapOk(
      next(toSchedule, {
        bookingFlowEventKind: E.SelectSchedule,
        selection: selectionAt(locationId),
      }),
    );

    const back = next(toReview, { bookingFlowEventKind: E.Back });
    expect(back.ok).toBe(true);
    if (back.ok && back.value.bookingFlowStep === BookingFlowStep.Schedule) {
      expect(back.value.locationId).toBe(locationId);
    }
  });

  it('rejects an event illegal for the current state', () => {
    const result = next(guestsState(), {
      bookingFlowEventKind: E.SelectLocation,
      locationId: LocationId.of('location_1'),
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toMatchObject({
        errorCode: BookingFlowErrorCode.InvalidTransition,
        from: 'SERVICES',
        event: 'SELECT_LOCATION',
      });
    }
  });
});

/* ── The schedule step's flexible declaration and the two terminal exits ── */

function scheduleState(): BookingFlowState.Schedule {
  const state = unwrapOk(
    next(servicesStateWithOneLine(), { bookingFlowEventKind: E.Next }),
  );
  if (state.bookingFlowStep !== BookingFlowStep.Schedule)
    throw new Error('unexpected');
  return state;
}

describe('BookingFlowSystem.next — the schedule step', () => {
  const day = (raw: string): LocalDate => localDate(raw);

  it('sets the complete request atomically and refuses an empty or excessive date list', () => {
    const state = scheduleState();
    const set = (length: number) =>
      next(state, {
        bookingFlowEventKind: E.SetFlexibleDays,
        flexibleDays: Array.from({ length }, (_, i) => ({
          localDate: day('2026-09-' + String(i + 1).padStart(2, '0')),
          windows: [],
        })),
      });
    expect(set(0).ok).toBe(false);
    expect(set(LIMITS.maxFlexibleDays + 1).ok).toBe(false);
    expect(set(2)).toEqual(set(2));
    expect(set(2).ok).toBe(true);
    expect(state.when.flexibleDays).toEqual([]);
  });

  it('toggles a day in and out, and refuses past the policy’s day cap', () => {
    let state: BookingFlowState = scheduleState();
    for (let d = 1; d <= LIMITS.maxFlexibleDays; d++) {
      state = unwrapOk(
        next(state, {
          bookingFlowEventKind: E.ToggleFlexibleDay,
          localDate: day(`2026-09-${String(d).padStart(2, '0')}`),
        }),
      );
    }
    const full = next(state, {
      bookingFlowEventKind: E.ToggleFlexibleDay,
      localDate: day('2026-09-28'),
    });
    expect(!full.ok && full.error).toEqual({
      errorCode: BookingFlowErrorCode.FlexibleDaysFull,
      max: LIMITS.maxFlexibleDays,
    });
    const off = unwrapOk(
      next(state, {
        bookingFlowEventKind: E.ToggleFlexibleDay,
        localDate: day('2026-09-01'),
      }),
    );
    expect(
      off.bookingFlowStep === BookingFlowStep.Schedule &&
        off.when.flexibleDays.length,
    ).toBe(LIMITS.maxFlexibleDays - 1);
  });

  it('watches a selected day whole, and clears the declaration', () => {
    const state: BookingFlowState = unwrapOk(
      next(scheduleState(), {
        bookingFlowEventKind: E.ToggleFlexibleDay,
        localDate: day('2026-09-10'),
      }),
    );
    if (state.bookingFlowStep !== BookingFlowStep.Schedule)
      throw new Error('unexpected');
    // Selecting a date alone still defaults to any time.
    expect(state.when).toEqual(
      FlexibleWhen.of([DayWindows.wholeDay(day('2026-09-10'))]),
    );
    const cleared = unwrapOk(
      next(state, { bookingFlowEventKind: E.ClearFlexible }),
    );
    expect(
      cleared.bookingFlowStep === BookingFlowStep.Schedule && cleared.when,
    ).toEqual(FlexibleWhen.empty());
  });

  it('refuses a waitlist naming no day, and ends on `waitlisted` with the receipt', () => {
    const none = next(scheduleState(), {
      bookingFlowEventKind: E.Waitlisted,
      requestId: WaitlistRequestId.of('wl-1'),
    });
    expect(!none.ok && none.error.errorCode).toBe(
      BookingFlowErrorCode.NoFlexibleDays,
    );

    const watched = unwrapOk(
      next(scheduleState(), {
        bookingFlowEventKind: E.ToggleFlexibleDay,
        localDate: day('2026-09-10'),
      }),
    );
    const waitlisted = unwrapOk(
      next(watched, {
        bookingFlowEventKind: E.Waitlisted,
        requestId: WaitlistRequestId.of('wl-1'),
      }),
    );
    expect(waitlisted.bookingFlowStep).toBe(BookingFlowStep.Waitlisted);
    expect(BookingFlowState.isTerminalStep(waitlisted.bookingFlowStep)).toBe(
      true,
    );
    expect(next(waitlisted, { bookingFlowEventKind: E.Back }).ok).toBe(false);
  });

  it('confirms from review with the server’s receipt, and the flow is over', () => {
    const review = unwrapOk(
      next(scheduleState(), {
        bookingFlowEventKind: E.SelectSchedule,
        selection: selectionAt(LocationId.of('loc-center')),
      }),
    );
    const confirmed = unwrapOk(
      next(review, {
        bookingFlowEventKind: E.Confirmed,
        appointmentId: AppointmentId.of('appt-1'),
      }),
    );
    expect(
      confirmed.bookingFlowStep === BookingFlowStep.Confirmed &&
        confirmed.confirmation.appointmentId,
    ).toBe('appt-1');
    expect(
      BookingFlowSystem.currentStep(confirmed.bookingFlowStep, false),
    ).toBe(4);
    expect(BookingFlowSystem.canGoBack(confirmed.bookingFlowStep)).toBe(false);
  });
});

describe('BookingFlowSystem — the spine', () => {
  it('numbers the steps 1…4 and lets back work only past the first', () => {
    const location = BookingFlowState.initial(newParty());
    expect(BookingFlowSystem.currentStep(location.bookingFlowStep, false)).toBe(
      1,
    );
    expect(BookingFlowSystem.canGoBack(location.bookingFlowStep)).toBe(false);
    const schedule = scheduleState();
    expect(BookingFlowSystem.currentStep(schedule.bookingFlowStep, false)).toBe(
      3,
    );
    expect(BookingFlowSystem.stepCount(false)).toBe(4);
    expect(BookingFlowSystem.canGoBack(schedule.bookingFlowStep)).toBe(true);
  });

  it('rewinds BACKWARD to a step the URL names, and never forward', () => {
    const schedule = scheduleState();
    const rewound = BookingFlowSystem.rewindTo(
      schedule,
      BookingFlowStep.Location,
      LIMITS,
      PLAIN,
    );
    expect(rewound.bookingFlowStep).toBe(BookingFlowStep.Location);
    // The bag survives the walk back.
    expect(
      rewound.bookingFlowStep === BookingFlowStep.Location &&
        BookingCart.lineCount(rewound.cart),
    ).toBe(1);
    expect(
      BookingFlowSystem.rewindTo(
        schedule,
        BookingFlowStep.Review,
        LIMITS,
        PLAIN,
      ),
    ).toBe(schedule);
    expect(
      BookingFlowSystem.rewindTo(
        schedule,
        BookingFlowStep.Schedule,
        LIMITS,
        PLAIN,
      ),
    ).toBe(schedule);
  });

  it('asks the ONE terminal rule (`BookingFlowState.isTerminalStep`) and agrees with the spine on all six steps', () => {
    for (const step of Object.values(BookingFlowStep)) {
      // Off the spine is terminal.
      expect(BookingFlowState.isTerminalStep(step)).toBe(
        BookingFlowState.spineIndex(step) === -1,
      );
    }
    expect(
      Object.values(BookingFlowStep).filter((step) =>
        BookingFlowState.isTerminalStep(step),
      ),
    ).toEqual([BookingFlowStep.Confirmed, BookingFlowStep.Waitlisted]);
    const location = BookingFlowState.initial(newParty());
    expect(BookingFlowState.isTerminal(location)).toBe(
      BookingFlowState.isTerminalStep(location.bookingFlowStep),
    );
    const schedule = scheduleState();
    expect(BookingFlowState.isTerminal(schedule)).toBe(
      BookingFlowState.isTerminalStep(schedule.bookingFlowStep),
    );
    // A back control never shows on a terminal step.
    expect(BookingFlowSystem.canGoBack(BookingFlowStep.Waitlisted)).toBe(false);
  });

  it('counts the party’s free seats against the policy', () => {
    let party = newParty();
    for (let i = 1; i < MAX_PARTY_SIZE; i++) {
      expect(BookingFlowSystem.canAddGuest(party, LIMITS)).toBe(true);
      party = unwrapOk(Party.addGuest(party, `Guest ${i}`));
    }
    expect(BookingFlowSystem.canAddGuest(party, LIMITS)).toBe(false);
  });
});

/* ── The add-ons step: only for a bag whose services offer one ── */

/** The cut the specs book, as the catalogue lists it, and pomade beside every service. */
const ADD_ON_CATALOG: readonly OfferedAddOnService[] = [
  serviceFixture({ id: CUT.serviceId }),
  serviceFixture({ id: ServiceId.of('pomade'), ...ServiceAddOn.withEvery() }),
];

function withAddOns(
  state: BookingFlowState,
  event: BookingFlowEvent,
): Result<BookingFlowState, { readonly errorCode: string }> {
  return BookingFlowSystem.next(state, event, LIMITS, ADD_ON_CATALOG);
}

function addOnsState(): BookingFlowState.AddOns {
  const state = unwrapOk(
    withAddOns(servicesStateWithOneLine(), { bookingFlowEventKind: E.Next }),
  );
  if (state.bookingFlowStep !== BookingFlowStep.AddOns) {
    throw new Error('unexpected');
  }
  return state;
}

describe('BookingFlowSystem.next — the add-ons step', () => {
  const POMADE: BookingCart.NewLine = {
    ...CUT,
    serviceId: ServiceId.of('pomade'),
  };

  it('stands between services and schedule when the bag offers an add-on, both ways', () => {
    const addOns = addOnsState();
    expect(addOns.cart).toEqual(servicesStateWithOneLine().cart);
    expect(
      unwrapOk(withAddOns(addOns, { bookingFlowEventKind: E.Back }))
        .bookingFlowStep,
    ).toBe(BookingFlowStep.Services);
    const schedule = unwrapOk(
      withAddOns(addOns, { bookingFlowEventKind: E.Next }),
    );
    expect(schedule).toMatchObject({
      bookingFlowStep: BookingFlowStep.Schedule,
      when: FlexibleWhen.empty(),
    });
    expect(
      unwrapOk(withAddOns(schedule, { bookingFlowEventKind: E.Back }))
        .bookingFlowStep,
    ).toBe(BookingFlowStep.AddOns);
  });

  it('is walked past, both ways, when nothing in the bag offers one', () => {
    const schedule = scheduleState();
    expect(schedule.bookingFlowStep).toBe(BookingFlowStep.Schedule);
    expect(
      unwrapOk(next(schedule, { bookingFlowEventKind: E.Back }))
        .bookingFlowStep,
    ).toBe(BookingFlowStep.Services);
  });

  it('takes the add-on a person ticks, and one unticked away again', () => {
    const ticked = unwrapOk(
      withAddOns(addOnsState(), {
        bookingFlowEventKind: E.AddLine,
        seatKey: SELF,
        line: POMADE,
      }),
    );
    if (ticked.bookingFlowStep !== BookingFlowStep.AddOns) {
      throw new Error('unexpected');
    }
    expect(BookingCart.lineCount(ticked.cart)).toBe(2);
    const pomade = BookingCart.linesFor(ticked.cart, SELF)[1] as CartLine;
    const unticked = unwrapOk(
      withAddOns(ticked, {
        bookingFlowEventKind: E.RemoveLine,
        seatKey: SELF,
        lineId: pomade.lineId,
      }),
    );
    expect(
      unticked.bookingFlowStep === BookingFlowStep.AddOns &&
        BookingCart.lineCount(unticked.cart),
    ).toBe(1);
  });

  it('refuses a party edit there — the party is the services step’s', () => {
    const refused = withAddOns(addOnsState(), {
      bookingFlowEventKind: E.AddGuest,
      label: 'Maria',
    });
    expect(!refused.ok && refused.error.errorCode).toBe(
      BookingFlowErrorCode.InvalidTransition,
    );
  });

  it('counts the step only for a bag that offers one', () => {
    expect(BookingFlowSystem.stepCount(true)).toBe(5);
    expect(BookingFlowSystem.currentStep(BookingFlowStep.AddOns, true)).toBe(3);
    expect(BookingFlowSystem.currentStep(BookingFlowStep.Schedule, true)).toBe(
      4,
    );
    expect(BookingFlowSystem.currentStep(BookingFlowStep.Review, false)).toBe(
      4,
    );
    expect(BookingFlowSystem.currentStep(BookingFlowStep.Confirmed, true)).toBe(
      5,
    );
    expect(BookingFlowSystem.canGoBack(BookingFlowStep.AddOns)).toBe(true);
  });

  it('rewinds to it, or to services when the bag walks past it', () => {
    const review = unwrapOk(
      withAddOns(
        unwrapOk(withAddOns(addOnsState(), { bookingFlowEventKind: E.Next })),
        {
          bookingFlowEventKind: E.SelectSchedule,
          selection: selectionAt(LocationId.of('loc-center')),
        },
      ),
    );
    expect(
      BookingFlowSystem.rewindTo(
        review,
        BookingFlowStep.AddOns,
        LIMITS,
        ADD_ON_CATALOG,
      ).bookingFlowStep,
    ).toBe(BookingFlowStep.AddOns);
    expect(
      BookingFlowSystem.rewindTo(review, BookingFlowStep.AddOns, LIMITS, PLAIN)
        .bookingFlowStep,
    ).toBe(BookingFlowStep.Services);
  });

  it('is restored from a draft like the services step', () => {
    expect(BookingFlowState.is(JSON.parse(JSON.stringify(addOnsState())))).toBe(
      true,
    );
  });
});

describe('BookingFlowSystem — purity and properties', () => {
  it('is pure: same input → same output, inputs untouched', () => {
    const state = deepFreeze(servicesStateWithOneLine());
    const event = deepFreeze<BookingFlowEvent>({
      bookingFlowEventKind: E.AddGuest,
      label: 'Maria',
    });
    const before = JSON.stringify(state);
    const once = BookingFlowSystem.next(state, event, LIMITS, ADD_ON_CATALOG);
    expect(
      BookingFlowSystem.next(state, event, LIMITS, ADD_ON_CATALOG),
    ).toEqual(once);
    expect(JSON.stringify(state)).toBe(before);
  });

  it('is total: any event sequence yields a well-formed state or a coded refusal', () => {
    const event = fc.oneof(
      fc.constant<BookingFlowEvent>({ bookingFlowEventKind: E.Next }),
      fc.constant<BookingFlowEvent>({ bookingFlowEventKind: E.Back }),
      fc
        .constantFrom('Maria', 'Ani', ' ', 'Maria')
        .map((label): BookingFlowEvent => ({
          bookingFlowEventKind: E.AddGuest,
          label,
        })),
      fc
        .constantFrom('guest-0', 'guest-1', 'guest-9')
        .map((guestId): BookingFlowEvent => ({
          bookingFlowEventKind: E.RemoveGuest,
          guestId: GuestId.of(guestId),
        })),
      fc
        .constantFrom('self', 'guest-0', 'guest-1')
        .map((seatKey): BookingFlowEvent => ({
          bookingFlowEventKind: E.AddLine,
          seatKey: SeatKeyText.of(seatKey),
          line: CUT,
        })),
      fc.integer({ min: 1, max: 9 }).map((d): BookingFlowEvent => ({
        bookingFlowEventKind: E.ToggleFlexibleDay,
        localDate: localDate(`2026-09-0${d}`),
      })),
      fc.constant<BookingFlowEvent>({ bookingFlowEventKind: E.ClearFlexible }),
    );
    fc.assert(
      fc.property(fc.array(event, { maxLength: 25 }), (events) => {
        let state: BookingFlowState = BookingFlowState.initial(newParty());
        for (const e of events) {
          const result = BookingFlowSystem.next(
            state,
            e,
            LIMITS,
            ADD_ON_CATALOG,
          );
          if (result.ok) {
            state = result.value;
            expect(BookingFlowState.is(JSON.parse(JSON.stringify(state)))).toBe(
              true,
            );
            expect(
              state.bookingFlowStep === BookingFlowStep.Location ||
                state.bookingFlowStep === BookingFlowStep.Services ||
                state.bookingFlowStep === BookingFlowStep.AddOns ||
                state.bookingFlowStep === BookingFlowStep.Schedule,
            ).toBe(true);
            if ('party' in state) {
              expect(state.party.members.length).toBeLessThanOrEqual(
                MAX_PARTY_SIZE,
              );
            }
          } else {
            expect(typeof result.error.errorCode).toBe('string');
          }
        }
      }),
    );
  });
});

describe('BookingFlowSystem.next — the rest of the arms', () => {
  it('re-points a line’s variant, removes a line, and refuses a line the seat does not hold', () => {
    const state = servicesStateWithOneLine();
    const lineId = (BookingCart.linesFor(state.cart, SELF)[0] as CartLine)
      .lineId;
    const varied = services(
      next(state, {
        bookingFlowEventKind: E.SetLineVariant,
        seatKey: SELF,
        lineId,
        variantId: null,
      }),
    );
    expect(BookingCart.lineCount(varied.cart)).toBe(1);
    const removed = services(
      next(varied, {
        bookingFlowEventKind: E.RemoveLine,
        seatKey: SELF,
        lineId,
      }),
    );
    expect(BookingCart.isEmpty(removed.cart)).toBe(true);
    const missing = next(removed, {
      bookingFlowEventKind: E.RemoveLine,
      seatKey: SELF,
      lineId,
    });
    expect(!missing.ok && missing.error).toEqual({
      errorCode: BookingFlowErrorCode.InvalidCartOperation,
      reasonCode: SchedulingErrorCode.CartLineNotFound,
    });
  });

  it('changes the shop on the schedule step, and refuses what neither step has an arm for', () => {
    const state = scheduleState();
    const moved = unwrapOk(
      next(state, {
        bookingFlowEventKind: E.SelectLocation,
        locationId: LocationId.of('loc-x'),
      }),
    );
    expect(
      moved.bookingFlowStep === BookingFlowStep.Schedule && moved.locationId,
    ).toBe('loc-x');
    const confirmedEarly = next(state, {
      bookingFlowEventKind: E.Confirmed,
      appointmentId: AppointmentId.of('appt-1'),
    });
    expect(!confirmedEarly.ok && confirmedEarly.error.errorCode).toBe(
      BookingFlowErrorCode.InvalidTransition,
    );
    const review = unwrapOk(
      next(state, {
        bookingFlowEventKind: E.SelectSchedule,
        selection: selectionAt(LocationId.of('loc-center')),
      }),
    );
    const skipped = next(review, { bookingFlowEventKind: E.Next });
    expect(!skipped.ok && skipped.error).toMatchObject({
      errorCode: BookingFlowErrorCode.InvalidTransition,
      from: 'REVIEW',
      event: 'NEXT',
    });
  });
});
