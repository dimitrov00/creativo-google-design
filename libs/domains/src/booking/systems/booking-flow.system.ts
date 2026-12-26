import {
  type BookingPolicy,
  BookingFlowState,
  BookingFlowStep,
  type BookingFlowEvent,
  BookingFlowEventKind,
  BookingCart,
  SeatKey,
  Party,
} from '@creativo/domains/booking/components';
import { FlexibleWhen } from '@creativo/domains/waitlist/components';
import { Result } from '@creativo/domains/foundation/primitives';
import { BookingFlowError } from '@creativo/domains/booking/errors';
import {
  SchedulingError,
  SchedulingErrorCode,
} from '@creativo/domains/scheduling/errors';
import { BookingCartSystem } from './booking-cart.system';
import {
  CartAddOnSystem,
  type OfferedAddOnService,
} from './cart-add-on.system';

const E = BookingFlowEventKind;

/** The two policy numbers the wizard enforces — a whole `BookingPolicy` passes straight in. */
export type BookingFlowLimits = Pick<
  BookingPolicy,
  'maxPartySize' | 'maxFlexibleDays'
>;

type Assembling =
  | BookingFlowState.Location
  | BookingFlowState.Services
  | BookingFlowState.AddOns;
type FlowResult = Result<BookingFlowState, BookingFlowError>;

/** A label the party refused, as the flow reports it: somebody else's label in its OWN words. */
function guestLabelRefusal(error: SchedulingError): BookingFlowError {
  return error.errorCode === SchedulingErrorCode.PartyDuplicateLabel
    ? error
    : BookingFlowError.invalidGuest(error.errorCode);
}

/**
 * Guest edits, legal from `location` AND `services` — the person scope on the
 * services step adds someone forgotten without losing the bag. `null` when
 * the event is not a party edit.
 */
function advanceParty(
  state: Assembling,
  event: BookingFlowEvent,
  limits: BookingFlowLimits,
): FlowResult | null {
  switch (event.bookingFlowEventKind) {
    case E.AddGuest: {
      // Every member is one seat — the booker included.
      if (state.party.members.length >= limits.maxPartySize) {
        return Result.err(BookingFlowError.partyFull(limits.maxPartySize));
      }
      const added = Party.addGuest(state.party, event.label);
      if (!added.ok) return Result.err(guestLabelRefusal(added.error));
      return Result.ok({ ...state, party: added.value });
    }
    case E.RemoveGuest: {
      const removed = Party.removeGuest(state.party, event.guestId);
      if (!removed.ok) {
        return Result.err(BookingFlowError.guestNotFound(event.guestId));
      }
      // The guest's lines leave with them — a line pointing at a seat nobody
      // occupies would otherwise survive to the confirm write.
      return Result.ok({
        ...state,
        party: removed.value,
        cart: BookingCart.dropSeat(
          state.cart,
          SeatKey.text(SeatKey.guest(event.guestId)),
        ),
      });
    }
    case E.RenameGuest: {
      const renamed = Party.renameGuest(
        state.party,
        event.guestId,
        event.label,
      );
      if (!renamed.ok) {
        return Result.err(
          renamed.error.errorCode === SchedulingErrorCode.PartyGuestNotFound
            ? BookingFlowError.guestNotFound(event.guestId)
            : guestLabelRefusal(renamed.error),
        );
      }
      return Result.ok({ ...state, party: renamed.value });
    }
    default:
      return null;
  }
}

function withCart(
  state: Assembling,
  cart: Result<BookingCart, SchedulingError>,
): FlowResult {
  if (!cart.ok) {
    return Result.err(
      BookingFlowError.invalidCartOperation(cart.error.errorCode),
    );
  }
  return Result.ok({ ...state, cart: cart.value });
}

/** Cart edits, legal wherever the cart is still being assembled; `null` otherwise. */
function advanceCart(
  state: Assembling,
  event: BookingFlowEvent,
): FlowResult | null {
  switch (event.bookingFlowEventKind) {
    case E.AddLine:
      // A duplicate is a REFUSAL, not a silently appended second haircut.
      return withCart(
        state,
        BookingCart.addLine(state.cart, event.seatKey, event.line),
      );
    case E.RemoveLine:
      return withCart(
        state,
        BookingCart.removeLine(state.cart, event.seatKey, event.lineId),
      );
    case E.SetLineVariant:
      return withCart(
        state,
        BookingCart.setVariant(
          state.cart,
          event.seatKey,
          event.lineId,
          event.variantId,
        ),
      );
    case E.SetLineBarber:
      return withCart(
        state,
        BookingCart.setBarber(
          state.cart,
          event.seatKey,
          event.lineId,
          event.barberId,
        ),
      );
    default:
      return null;
  }
}

/**
 * Why the bag cannot go on to a time yet, or `null` when it can: an empty
 * bag, someone coming who books nothing, or two guests under one label.
 */
function scheduleRefusal(
  state: BookingFlowState.Services | BookingFlowState.AddOns,
): BookingFlowError | null {
  // An empty bag first: «pick a service» is the truer message than naming
  // the booker as the one holding nothing.
  if (BookingCart.isEmpty(state.cart)) return BookingFlowError.emptyCart();
  // Everyone coming has to be booking something — a seat with no line
  // reappears nowhere: not on the schedule, not in the commit.
  const bare = BookingCartSystem.firstSeatWithoutService(
    state.party,
    state.cart,
  );
  if (bare !== null) return BookingFlowError.seatWithoutService(bare);
  // One label, one guest: only a restored draft can still hold a shared
  // one, and one rename, here, is the fix.
  const shared = Party.sharedLabel(state.party);
  if (shared !== null) return SchedulingError.partyDuplicateLabel(shared);
  return null;
}

/** The schedule step, a single-day pick, for a bag ready for it. */
function scheduleOf(
  state: BookingFlowState.Services | BookingFlowState.AddOns,
): BookingFlowState.Schedule {
  return {
    bookingFlowStep: BookingFlowStep.Schedule,
    party: state.party,
    cart: state.cart,
    locationId: state.locationId,
    when: FlexibleWhen.empty(),
  };
}

function invalid(state: BookingFlowState, event: BookingFlowEvent): FlowResult {
  return Result.err(
    BookingFlowError.invalidTransition(
      state.bookingFlowStep,
      event.bookingFlowEventKind,
    ),
  );
}

/**
 * The booking wizard as a total function over tagged unions (the legacy
 * booking `booking-flow.ts`, deleted in Phase 4b; ledger
 * `docs/architecture/flips/phase-4b-delete.md` §11.1):
 * `LOCATION → SERVICES → ADD_ONS → SCHEDULE → REVIEW → CONFIRMED`, with
 * `WAITLISTED` as the schedule step's other, equally terminal exit. Never
 * performs I/O — `CONFIRMED` and `WAITLISTED` are events the wrapping store
 * dispatches once the server has answered. The catalogue (`services`, as
 * the client reads it) decides one thing: whether `ADD_ONS` stands between
 * services and schedule — it does when the bag's services offer an add-on
 * (`CartAddOnSystem.offersAny`), both ways.
 */
export const BookingFlowSystem = {
  /**
   * One step of the wizard: the next state, or the refusal. An event the
   * current step has no arm for is `BOOKING_FLOW_INVALID_TRANSITION`;
   * terminal states take none.
   */
  next(
    state: BookingFlowState,
    event: BookingFlowEvent,
    limits: BookingFlowLimits,
    services: readonly OfferedAddOnService[],
  ): FlowResult {
    switch (state.bookingFlowStep) {
      case BookingFlowStep.Location: {
        const party = advanceParty(state, event, limits);
        if (party !== null) return party;
        if (event.bookingFlowEventKind === E.SelectLocation) {
          return Result.ok({ ...state, locationId: event.locationId });
        }
        // No precondition: `null` already means "any shop".
        if (event.bookingFlowEventKind === E.Next) {
          return Result.ok({
            bookingFlowStep: BookingFlowStep.Services,
            party: state.party,
            cart: state.cart,
            locationId: state.locationId,
          });
        }
        return invalid(state, event);
      }

      case BookingFlowStep.Services: {
        const party = advanceParty(state, event, limits);
        if (party !== null) return party;
        const cart = advanceCart(state, event);
        if (cart !== null) return cart;
        if (event.bookingFlowEventKind === E.Back) {
          return Result.ok({
            bookingFlowStep: BookingFlowStep.Location,
            party: state.party,
            cart: state.cart,
            locationId: state.locationId,
          });
        }
        if (event.bookingFlowEventKind === E.Next) {
          const refusal = scheduleRefusal(state);
          if (refusal !== null) return Result.err(refusal);
          if (CartAddOnSystem.offersAny(state.cart, services)) {
            return Result.ok({
              bookingFlowStep: BookingFlowStep.AddOns,
              party: state.party,
              cart: state.cart,
              locationId: state.locationId,
            });
          }
          return Result.ok(scheduleOf(state));
        }
        return invalid(state, event);
      }

      case BookingFlowStep.AddOns: {
        // Ticking and unticking are cart writes like any other.
        const cart = advanceCart(state, event);
        if (cart !== null) return cart;
        if (event.bookingFlowEventKind === E.Back) {
          return Result.ok({
            bookingFlowStep: BookingFlowStep.Services,
            party: state.party,
            cart: state.cart,
            locationId: state.locationId,
          });
        }
        // Skipped or with extras, the same move on.
        if (event.bookingFlowEventKind === E.Next) {
          const refusal = scheduleRefusal(state);
          if (refusal !== null) return Result.err(refusal);
          return Result.ok(scheduleOf(state));
        }
        return invalid(state, event);
      }

      case BookingFlowStep.Schedule: {
        switch (event.bookingFlowEventKind) {
          case E.SelectLocation:
            return Result.ok({ ...state, locationId: event.locationId });
          case E.SelectSchedule:
            return Result.ok({
              bookingFlowStep: BookingFlowStep.Review,
              party: state.party,
              cart: state.cart,
              selection: event.selection,
            });
          case E.SetFlexibleDays: {
            const when = FlexibleWhen.of(event.flexibleDays);
            if (FlexibleWhen.isEmpty(when))
              return Result.err(BookingFlowError.noFlexibleDays());
            if (when.flexibleDays.length > limits.maxFlexibleDays) {
              return Result.err(
                BookingFlowError.flexibleDaysFull(limits.maxFlexibleDays),
              );
            }
            return Result.ok({ ...state, when });
          }
          case E.ToggleFlexibleDay: {
            if (FlexibleWhen.has(state.when, event.localDate)) {
              return Result.ok({
                ...state,
                when: FlexibleWhen.withoutDay(state.when, event.localDate),
              });
            }
            const added = FlexibleWhen.withDay(
              state.when,
              event.localDate,
              limits.maxFlexibleDays,
            );
            if (!added.ok) {
              return Result.err(
                BookingFlowError.flexibleDaysFull(limits.maxFlexibleDays),
              );
            }
            return Result.ok({ ...state, when: added.value });
          }
          case E.ClearFlexible:
            return Result.ok({ ...state, when: FlexibleWhen.empty() });
          case E.Waitlisted:
            // A request naming no days is not a request.
            if (FlexibleWhen.isEmpty(state.when)) {
              return Result.err(BookingFlowError.noFlexibleDays());
            }
            return Result.ok({
              bookingFlowStep: BookingFlowStep.Waitlisted,
              summary: {
                requestId: event.requestId,
                party: state.party,
                cart: state.cart,
                when: state.when,
                locationId: state.locationId,
              },
            });
          case E.Back:
            return Result.ok({
              bookingFlowStep: CartAddOnSystem.offersAny(state.cart, services)
                ? BookingFlowStep.AddOns
                : BookingFlowStep.Services,
              party: state.party,
              cart: state.cart,
              locationId: state.locationId,
            });
          default:
            return invalid(state, event);
        }
      }

      case BookingFlowStep.Review: {
        if (event.bookingFlowEventKind === E.Confirmed) {
          return Result.ok({
            bookingFlowStep: BookingFlowStep.Confirmed,
            confirmation: {
              appointmentId: event.appointmentId,
              party: state.party,
              cart: state.cart,
              selection: state.selection,
            },
          });
        }
        if (event.bookingFlowEventKind === E.Back) {
          // The shop survives the step back; the flexible declaration does
          // not — reaching review means something concrete was chosen.
          return Result.ok({
            bookingFlowStep: BookingFlowStep.Schedule,
            party: state.party,
            cart: state.cart,
            locationId: state.selection.locationId,
            when: FlexibleWhen.empty(),
          });
        }
        return invalid(state, event);
      }

      case BookingFlowStep.Confirmed:
      case BookingFlowStep.Waitlisted:
        // Terminal — no outgoing transitions.
        return invalid(state, event);
    }
  },

  /**
   * How many steps the stepper shows: the whole spine for a bag that
   * offers an add-on (`withAddOns`), one fewer for one that does not.
   */
  stepCount(withAddOns: boolean): number {
    return BookingFlowState.SPINE.length - (withAddOns ? 0 : 1);
  },

  /**
   * 1-based position on the steps the stepper shows
   * ({@link BookingFlowSystem.stepCount}); terminal steps report the end.
   */
  currentStep(step: BookingFlowStep, withAddOns: boolean): number {
    const index = BookingFlowState.spineIndex(step);
    if (index === -1) return BookingFlowSystem.stepCount(withAddOns);
    const walkedPast =
      !withAddOns &&
      index > BookingFlowState.spineIndex(BookingFlowStep.AddOns);
    return index + 1 - (walkedPast ? 1 : 0);
  },

  /**
   * A back control would do something: on the spine, past its first step —
   * a terminal step reports the end of the spine but has no way back.
   */
  canGoBack(step: BookingFlowStep): boolean {
    return (
      !BookingFlowState.isTerminalStep(step) &&
      BookingFlowState.spineIndex(step) > 0
    );
  },

  /** Is there room for one more person? Every member is one seat. */
  canAddGuest(party: Party, limits: BookingFlowLimits): boolean {
    return party.members.length < limits.maxPartySize;
  },

  /**
   * Move BACKWARD to `step` when the URL says the flow is behind where the
   * machine is (`rewindTo`, `booking-flow.store.ts:873-891`) — the browser-
   * Back contract. Forward jumps are ignored (every forward move has a
   * precondition a URL cannot satisfy), and so is an unknown step. Walks
   * `back` through {@link next} — the machine stays the only thing that
   * knows how to step backwards — bounded by the spine's length, stopping at
   * the first refusal, or on the step before a target the bag walks past
   * (`ADD_ONS` for a bag that offers no add-on).
   */
  rewindTo(
    state: BookingFlowState,
    step: BookingFlowStep,
    limits: BookingFlowLimits,
    services: readonly OfferedAddOnService[],
  ): BookingFlowState {
    if (step === state.bookingFlowStep) return state;
    const target = BookingFlowState.spineIndex(step);
    const here = BookingFlowState.spineIndex(state.bookingFlowStep);
    if (
      target === -1 ||
      target >= (here === -1 ? BookingFlowState.SPINE.length : here)
    ) {
      return state;
    }
    let current = state;
    for (
      let guard = 0;
      guard < BookingFlowState.SPINE.length && current.bookingFlowStep !== step;
      guard++
    ) {
      const back = BookingFlowSystem.next(
        current,
        { bookingFlowEventKind: E.Back },
        limits,
        services,
      );
      if (!back.ok) break;
      current = back.value;
      if (BookingFlowState.spineIndex(current.bookingFlowStep) < target) break;
    }
    return current;
  },
} as const;
