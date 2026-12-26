import type { BarberOffering } from '@creativo/domains/catalog/components';
import {
  type BookingCart,
  type BookingFlowEvent,
  BookingFlowEventKind,
  type CartLine,
  type CartSeatLines,
} from '@creativo/domains/booking/components';
import type {
  BarberId,
  CartLineId,
  SeatKeyText,
  ServiceId,
} from '@creativo/domains/foundation/primitives';
import type { Service } from '@creativo/domains/catalog/entities';
import {
  type AddOnService,
  AddOnSystem,
  OfferingPriceSystem,
  type PricedService,
} from '@creativo/domains/catalog/systems';
import { BarberBookabilitySystem } from '@creativo/domains/team/systems';

/** What the bag's grouping reads of a catalogue service: who it is, and whether it rides on another. */
export type CartAddOnService = Pick<Service, 'id' | 'upsellOnly'>;

/**
 * What the offer reads of a catalogue service: the add-on link
 * (`AddOnSystem`) and who performs it at which terms.
 */
export type OfferedAddOnService = AddOnService & PricedService;

/**
 * One add-on the add-ons step offers one person
 * ({@link CartAddOnSystem.stepOffer}): the service, the line it joins —
 * the LAST of the person's services that offers it, so it lands right
 * after that one on its barber — and the person's line of it once ticked.
 */
export type AddOnOffer<S extends OfferedAddOnService = OfferedAddOnService> = {
  readonly seatKey: SeatKeyText;
  readonly addOn: S;
  readonly host: CartLine;
  /** The person's line of this add-on, `null` while it is not ticked. */
  readonly held: CartLine | null;
};

/**
 * One MAIN line of a seat and the add-on lines riding right after it, in
 * seat order. A seat's first line is always a main — an add-on with nothing
 * before it to ride on (a draft the catalogue moved under) stands as its
 * own main, so every line belongs to exactly one group.
 */
export type CartLineGroup = {
  readonly main: CartLine;
  readonly addOns: readonly CartLine[];
};

/** Where one line's group sits in its seat: `[from, to)`, the main at `from`. */
type GroupBounds = {
  readonly lines: readonly CartLine[];
  readonly from: number;
  readonly to: number;
};

const NO_LINES: readonly CartLine[] = [];
const NO_EVENTS: readonly BookingFlowEvent[] = [];

function serviceOf<S extends { readonly id: ServiceId }>(
  services: readonly S[],
  serviceId: ServiceId,
): S | null {
  for (let i = 0; i < services.length; i++) {
    const service = services[i] as S;
    if (service.id === serviceId) return service;
  }
  return null;
}

/** The lines of `seatKey`, or none. */
function seatLines(
  cart: BookingCart,
  seatKey: SeatKeyText,
): readonly CartLine[] {
  for (let i = 0; i < cart.cartSeats.length; i++) {
    const seat = cart.cartSeats[i] as CartSeatLines;
    if (seat.seatKey === seatKey) return seat.lines;
  }
  return NO_LINES;
}

/** The group holding `lineId` in its seat, or `null` when the seat does not hold it. */
function boundsOf(
  cart: BookingCart,
  seatKey: SeatKeyText,
  lineId: CartLineId,
  services: readonly CartAddOnService[],
): GroupBounds | null {
  const lines = seatLines(cart, seatKey);
  let from = 0;
  let found = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] as CartLine;
    if (i > 0 && !CartAddOnSystem.isAddOnLine(line, services)) {
      if (found) return { lines, from, to: i };
      from = i;
    }
    if (line.lineId === lineId) found = true;
  }
  return found ? { lines, from, to: lines.length } : null;
}

/** A stored line as the cart's `addLine` takes it back — its own answers, a fresh id. */
function newLineOf(line: CartLine): BookingCart.NewLine {
  return {
    serviceId: line.serviceId,
    variantId: line.variantId,
    barberId: line.barberId,
    locationId: line.locationId,
  };
}

function removeLine(
  seatKey: SeatKeyText,
  lineId: CartLineId,
): BookingFlowEvent.RemoveLine {
  return {
    bookingFlowEventKind: BookingFlowEventKind.RemoveLine,
    seatKey,
    lineId,
  };
}

function addLine(
  seatKey: SeatKeyText,
  line: BookingCart.NewLine,
): BookingFlowEvent.AddLine {
  return { bookingFlowEventKind: BookingFlowEventKind.AddLine, seatKey, line };
}

/** Whether two lines ask for the same thing — service, variant and barber. */
function sameAsk(line: CartLine, wanted: BookingCart.NewLine): boolean {
  return (
    line.serviceId === wanted.serviceId &&
    line.variantId === wanted.variantId &&
    line.barberId === wanted.barberId
  );
}

/**
 * Whether someone may perform both: a service that names no performers is
 * everyone's, so it shares a performer with anything.
 */
function sharesPerformer(main: PricedService, addOn: PricedService): boolean {
  if (main.offerings.length === 0 || addOn.offerings.length === 0) return true;
  for (let i = 0; i < main.offerings.length; i++) {
    const barberId = (main.offerings[i] as BarberOffering).barberId;
    if (OfferingPriceSystem.isPerformedBy(addOn, barberId)) return true;
  }
  return false;
}

/**
 * ADD-ONS IN THE BAG (`docs/designs/catalogue-editor.md` «Add-ons») — the
 * styling, the face massage, the eyebrows sold beside a main service, in
 * the same visit, with the same barber, right after it. The cart stores no
 * link: an add-on line is one whose service is an add-on (`upsellOnly`),
 * and it belongs to the nearest line before it in its seat that is not one
 * (its MAIN). Every write that touches a main keeps that true — removing
 * it removes its add-ons, re-pointing its barber re-points theirs, saving
 * its add-ons places them right after it — and is answered as a PLAN: the
 * flow events, in order, the booking machine applies (no cart is written
 * here). Pure reads over the catalogue as the caller holds it.
 */
export const CartAddOnSystem = {
  /** Whether a line is an add-on — its service, as the catalogue knows it, rides on another. */
  isAddOnLine(line: CartLine, services: readonly CartAddOnService[]): boolean {
    const service = serviceOf(services, line.serviceId);
    return service !== null && service.upsellOnly;
  },

  /** A seat's lines as groups, in seat order: each main with the add-ons riding on it. */
  groupsOf(
    lines: readonly CartLine[],
    services: readonly CartAddOnService[],
  ): readonly CartLineGroup[] {
    const groups: CartLineGroup[] = [];
    let main: CartLine | null = null;
    let addOns: CartLine[] = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i] as CartLine;
      if (main !== null && CartAddOnSystem.isAddOnLine(line, services)) {
        addOns.push(line);
        continue;
      }
      if (main !== null) groups.push({ main, addOns });
      main = line;
      addOns = [];
    }
    if (main !== null) groups.push({ main, addOns });
    return groups;
  },

  /** The add-on lines riding on `lineId`, in seat order — none for an add-on, or a line the seat does not hold. */
  addOnsOf(
    cart: BookingCart,
    seatKey: SeatKeyText,
    lineId: CartLineId,
    services: readonly CartAddOnService[],
  ): readonly CartLine[] {
    const bounds = boundsOf(cart, seatKey, lineId, services);
    if (bounds === null) return NO_LINES;
    if ((bounds.lines[bounds.from] as CartLine).lineId !== lineId) {
      return NO_LINES;
    }
    return bounds.lines.slice(bounds.from + 1, bounds.to);
  },

  /** Every line of the cart that rides on another, by id — what a party's arrangement leaves unsaid. */
  addOnLineIds(
    cart: BookingCart,
    services: readonly CartAddOnService[],
  ): readonly CartLineId[] {
    const ids: CartLineId[] = [];
    for (let s = 0; s < cart.cartSeats.length; s++) {
      const lines = (cart.cartSeats[s] as CartSeatLines).lines;
      for (let k = 1; k < lines.length; k++) {
        const line = lines[k] as CartLine;
        if (CartAddOnSystem.isAddOnLine(line, services)) ids.push(line.lineId);
      }
    }
    return ids;
  },

  /**
   * An add-on as a new cart line beside a main: the main's barber (the
   * same chair), its first variant when it declares any (an add-on has no
   * variant question of its own), any shop.
   */
  lineFor(
    addOn: Pick<Service, 'id' | 'variants'>,
    barberId: BarberId | null,
  ): BookingCart.NewLine {
    const first = addOn.variants[0];
    return {
      serviceId: addOn.id,
      variantId: first === undefined ? null : first.variantId,
      barberId,
      locationId: null,
    };
  },

  /**
   * THE ADD-ONS STEP'S OFFER, person by person in the cart's order and, for
   * each, in the catalogue's order: every LISTED add-on offered with one of
   * the person's services ({@link AddOnSystem.offeredWith}) that somebody
   * can do with it — a named barber must perform it, and under «anyone»
   * someone who performs the service must. It joins the last of the
   * person's services that offers it ({@link AddOnOffer.host}). Empty when
   * nobody's services offer any — the flow then walks past the step.
   */
  stepOffer<S extends OfferedAddOnService>(
    cart: BookingCart,
    services: readonly S[],
  ): readonly AddOnOffer<S>[] {
    const offers: AddOnOffer<S>[] = [];
    for (let s = 0; s < cart.cartSeats.length; s++) {
      const seat = cart.cartSeats[s] as CartSeatLines;
      const hosts = new Map<ServiceId, CartLine>();
      for (let i = 0; i < seat.lines.length; i++) {
        const line = seat.lines[i] as CartLine;
        const main = serviceOf(services, line.serviceId);
        if (main === null || main.upsellOnly) continue;
        const offered = AddOnSystem.offeredWith(main, services);
        for (let k = 0; k < offered.length; k++) {
          const addOn = offered[k] as S;
          if (
            line.barberId === null
              ? sharesPerformer(main, addOn)
              : BarberBookabilitySystem.performs(addOn, line.barberId)
          ) {
            hosts.set(addOn.id, line);
          }
        }
      }
      if (hosts.size === 0) continue;
      for (let i = 0; i < services.length; i++) {
        const addOn = services[i] as S;
        const host = hosts.get(addOn.id);
        if (host === undefined) continue;
        let held: CartLine | null = null;
        for (let k = 0; k < seat.lines.length; k++) {
          const line = seat.lines[k] as CartLine;
          if (line.serviceId === addOn.id) {
            held = line;
            break;
          }
        }
        offers.push({ seatKey: seat.seatKey, addOn, host, held });
      }
    }
    return offers;
  },

  /** Whether the add-ons step has anything to offer this cart — the flow walks past it when not. */
  offersAny(
    cart: BookingCart,
    services: readonly OfferedAddOnService[],
  ): boolean {
    return CartAddOnSystem.stepOffer(cart, services).length > 0;
  },

  /**
   * Tick or untick an offered add-on. Unticked, the person's line of it
   * goes, alone. Ticked, it joins its host: right after the host and the
   * add-ons already on it, on the host's barber
   * ({@link CartAddOnSystem.addOnsPlan}).
   */
  togglePlan(
    cart: BookingCart,
    offer: AddOnOffer,
    services: readonly CartAddOnService[],
  ): readonly BookingFlowEvent[] {
    if (offer.held !== null) {
      return [removeLine(offer.seatKey, offer.held.lineId)];
    }
    const riding = CartAddOnSystem.addOnsOf(
      cart,
      offer.seatKey,
      offer.host.lineId,
      services,
    );
    const wanted: BookingCart.NewLine[] = [];
    for (let i = 0; i < riding.length; i++) {
      wanted.push(newLineOf(riding[i] as CartLine));
    }
    wanted.push(CartAddOnSystem.lineFor(offer.addOn, offer.host.barberId));
    return CartAddOnSystem.addOnsPlan(
      cart,
      offer.seatKey,
      offer.host.lineId,
      wanted,
      services,
    );
  },

  /**
   * Remove a line: a main takes its add-ons with it (they go first, last
   * to first, so no step leaves one riding on the main before); an add-on
   * goes alone. A line the seat does not hold is still asked for, so the
   * machine refuses it as it always has.
   */
  removalPlan(
    cart: BookingCart,
    seatKey: SeatKeyText,
    lineId: CartLineId,
    services: readonly CartAddOnService[],
  ): readonly BookingFlowEvent[] {
    const addOns = CartAddOnSystem.addOnsOf(cart, seatKey, lineId, services);
    const plan: BookingFlowEvent[] = [];
    for (let i = addOns.length - 1; i >= 0; i--) {
      plan.push(removeLine(seatKey, (addOns[i] as CartLine).lineId));
    }
    plan.push(removeLine(seatKey, lineId));
    return plan;
  },

  /**
   * Re-point a line's barber, or back to anyone (`null`): the whole group
   * it is in — the main and every add-on on it, one chair.
   */
  barberPlan(
    cart: BookingCart,
    seatKey: SeatKeyText,
    lineId: CartLineId,
    barberId: BarberId | null,
    services: readonly CartAddOnService[],
  ): readonly BookingFlowEvent[] {
    const bounds = boundsOf(cart, seatKey, lineId, services);
    if (bounds === null) {
      return [
        {
          bookingFlowEventKind: BookingFlowEventKind.SetLineBarber,
          seatKey,
          lineId,
          barberId,
        },
      ];
    }
    const plan: BookingFlowEvent[] = [];
    for (let i = bounds.from; i < bounds.to; i++) {
      const line = bounds.lines[i] as CartLine;
      if (line.barberId === barberId && line.lineId !== lineId) continue;
      plan.push({
        bookingFlowEventKind: BookingFlowEventKind.SetLineBarber,
        seatKey,
        lineId: line.lineId,
        barberId,
      });
    }
    return plan;
  },

  /**
   * Make `addOns` the add-ons of the main `mainLineId`, right after it, on
   * its barber. The add-ons it already has that lead the new list stay as
   * they are (their ids too); the rest of its add-ons go, and so — to make
   * room right after it — do the lines after its group, which come back
   * after the new add-ons in their order, under fresh ids. An add-on the
   * seat holds beside another main is left out (one of each per person).
   * Nothing to do — `[]` — when the list is unchanged or the seat holds no
   * such main.
   */
  addOnsPlan(
    cart: BookingCart,
    seatKey: SeatKeyText,
    mainLineId: CartLineId,
    addOns: readonly BookingCart.NewLine[],
    services: readonly CartAddOnService[],
  ): readonly BookingFlowEvent[] {
    const bounds = boundsOf(cart, seatKey, mainLineId, services);
    if (bounds === null) return NO_EVENTS;
    const lines = bounds.lines;
    const main = lines[bounds.from] as CartLine;
    if (main.lineId !== mainLineId) return NO_EVENTS;

    const wanted: BookingCart.NewLine[] = [];
    for (let i = 0; i < addOns.length; i++) {
      const addOn = addOns[i] as BookingCart.NewLine;
      let elsewhere = false;
      for (let k = 0; k < lines.length; k++) {
        if (k >= bounds.from && k < bounds.to) continue;
        if ((lines[k] as CartLine).serviceId === addOn.serviceId) {
          elsewhere = true;
          break;
        }
      }
      if (elsewhere) continue;
      wanted.push(
        addOn.barberId === main.barberId
          ? addOn
          : { ...addOn, barberId: main.barberId },
      );
    }

    const held = bounds.to - bounds.from - 1;
    let kept = 0;
    while (
      kept < held &&
      kept < wanted.length &&
      sameAsk(
        lines[bounds.from + 1 + kept] as CartLine,
        wanted[kept] as BookingCart.NewLine,
      )
    ) {
      kept++;
    }
    if (kept === held && kept === wanted.length) return NO_EVENTS;

    const plan: BookingFlowEvent[] = [];
    // Last to first: the lines after the group, then the add-ons that go.
    for (let i = lines.length - 1; i > bounds.from + kept; i--) {
      plan.push(removeLine(seatKey, (lines[i] as CartLine).lineId));
    }
    for (let i = kept; i < wanted.length; i++) {
      plan.push(addLine(seatKey, wanted[i] as BookingCart.NewLine));
    }
    for (let i = bounds.to; i < lines.length; i++) {
      plan.push(addLine(seatKey, newLineOf(lines[i] as CartLine)));
    }
    return plan;
  },
} as const;
