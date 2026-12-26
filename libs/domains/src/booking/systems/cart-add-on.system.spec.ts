import { describe, expect, it } from 'vitest';
import {
  BookingCart,
  type BookingFlowEvent,
  BookingFlowEventKind,
  type BookingFlowState,
  BookingFlowStep,
  BookingPolicy,
  type CartLine,
  Party,
  SeatKey,
} from '@creativo/domains/booking/components';
import { ServiceAddOn } from '@creativo/domains/catalog/components';
import {
  BarberId,
  type CartLineId,
  SeatKeyText,
  ServiceId,
  ServiceVariantId,
} from '@creativo/domains/foundation/primitives';
import type { Service } from '@creativo/domains/catalog/entities';
import { deepFreeze, unwrapOk } from '@creativo/domains/contracts/testing';
import {
  serviceFixture,
  termsFixture,
} from '@creativo/domains/booking/testing';
import { BookingFlowSystem } from './booking-flow.system';
import { type AddOnOffer, CartAddOnSystem } from './cart-add-on.system';

/*
 * Add-ons in the bag: a line whose service is an add-on rides on the
 * nearest main before it in its seat, and every write that touches a main
 * keeps that true — answered as flow events the booking machine applies.
 */

const SELF = SeatKey.text(SeatKey.self());
const GUEST = SeatKeyText.of('guest-1');
const IVAN = BarberId.of('ivan');
const NIKO = BarberId.of('niko');

const offering = (barberId: BarberId) => ({
  barberId,
  overrides: [],
  ...termsFixture(2000, 30),
});

const CUT = serviceFixture({
  id: ServiceId.of('cut'),
  offerings: [offering(IVAN), offering(NIKO)],
});
const BEARD = serviceFixture({
  id: ServiceId.of('beard'),
  offerings: [offering(IVAN), offering(NIKO)],
});
/** Offered with every main, Ivan alone does it. */
const POMADE = serviceFixture({
  id: ServiceId.of('pomade'),
  offerings: [offering(IVAN)],
  ...ServiceAddOn.withEvery(),
});
/** Offered with the cut only, by everyone, in two variants. */
const MASSAGE = serviceFixture({
  id: ServiceId.of('massage'),
  offerings: [],
  variants: [
    {
      variantId: ServiceVariantId.of('short'),
      name: { bg: 'Кратък', en: 'Short' },
      variantIcon: null,
      ...termsFixture(1000, 10),
    },
    {
      variantId: ServiceVariantId.of('long'),
      name: { bg: 'Дълъг', en: 'Long' },
      variantIcon: null,
      ...termsFixture(1500, 20),
    },
  ],
  ...ServiceAddOn.with([ServiceId.of('cut')]),
});
const CATALOG: readonly Service[] = [CUT, BEARD, POMADE, MASSAGE];

const line = (
  service: Service,
  barberId: BarberId | null = null,
): BookingCart.NewLine => ({
  serviceId: service.id,
  variantId: null,
  barberId,
  locationId: null,
});

/** The booking machine on the services step, holding `cart`. */
function servicesState(cart: BookingCart): BookingFlowState {
  return {
    bookingFlowStep: BookingFlowStep.Services,
    party: Party.anonymous(),
    cart,
    locationId: null,
  };
}

/** A plan applied as the store applies it: each event through the machine. */
function applied(
  cart: BookingCart,
  plan: readonly BookingFlowEvent[],
): BookingCart {
  let state = servicesState(cart);
  for (const event of plan) {
    state = unwrapOk(
      BookingFlowSystem.next(state, event, BookingPolicy.DEFAULT, CATALOG),
    );
  }
  if (state.bookingFlowStep !== BookingFlowStep.Services) {
    throw new Error('the plan left the services step');
  }
  return state.cart;
}

/** A cart built by adding these lines to the booker's seat, in order. */
function cartOf(...lines: readonly BookingCart.NewLine[]): BookingCart {
  let cart = BookingCart.empty();
  for (const next of lines) {
    cart = unwrapOk(BookingCart.addLine(cart, SELF, next));
  }
  return cart;
}

const services = (cart: BookingCart, seatKey = SELF) =>
  BookingCart.linesFor(cart, seatKey).map((entry) => entry.serviceId);
const idOf = (cart: BookingCart, index: number): CartLineId =>
  (BookingCart.linesFor(cart, SELF)[index] as CartLine).lineId;

describe('CartAddOnSystem', () => {
  describe('groupsOf', () => {
    it('puts each add-on with the nearest main before it', () => {
      const cart = cartOf(line(CUT), line(POMADE), line(BEARD), line(MASSAGE));
      const groups = CartAddOnSystem.groupsOf(
        BookingCart.linesFor(cart, SELF),
        CATALOG,
      );
      expect(
        groups.map((group) => [
          group.main.serviceId,
          group.addOns.map((addOn) => addOn.serviceId),
        ]),
      ).toEqual([
        ['cut', ['pomade']],
        ['beard', ['massage']],
      ]);
    });

    it('stands an add-on with nothing before it as a main of its own', () => {
      const cart = cartOf(line(POMADE), line(MASSAGE));
      const groups = CartAddOnSystem.groupsOf(
        BookingCart.linesFor(cart, SELF),
        CATALOG,
      );
      expect(groups.map((group) => group.main.serviceId)).toEqual(['pomade']);
      expect(groups[0]?.addOns.map((addOn) => addOn.serviceId)).toEqual([
        'massage',
      ]);
    });

    it('reads a line whose service the catalogue does not know as a main', () => {
      const cart = cartOf(line(CUT), line(POMADE));
      const groups = CartAddOnSystem.groupsOf(
        BookingCart.linesFor(cart, SELF),
        [CUT],
      );
      expect(groups).toHaveLength(2);
    });
  });

  describe('addOnsOf and addOnLineIds', () => {
    const cart = cartOf(line(CUT), line(POMADE), line(MASSAGE), line(BEARD));

    it('answers the add-ons riding on a main, and none for an add-on', () => {
      expect(
        CartAddOnSystem.addOnsOf(cart, SELF, idOf(cart, 0), CATALOG).map(
          (entry) => entry.serviceId,
        ),
      ).toEqual(['pomade', 'massage']);
      expect(
        CartAddOnSystem.addOnsOf(cart, SELF, idOf(cart, 1), CATALOG),
      ).toEqual([]);
      expect(
        CartAddOnSystem.addOnsOf(cart, SELF, idOf(cart, 3), CATALOG),
      ).toEqual([]);
      expect(
        CartAddOnSystem.addOnsOf(cart, GUEST, idOf(cart, 0), CATALOG),
      ).toEqual([]);
    });

    it('lists every line that rides on another', () => {
      expect(CartAddOnSystem.addOnLineIds(cart, CATALOG)).toEqual([
        idOf(cart, 1),
        idOf(cart, 2),
      ]);
    });
  });

  describe('stepOffer — what the add-ons step offers each person', () => {
    const ids = (offers: readonly AddOnOffer[]) =>
      offers.map((offer) => `${offer.seatKey}:${offer.addOn.id}`);

    it('offers each add-on once per person, in catalogue order, and none for a bag without', () => {
      const cart = cartOf(line(CUT), line(BEARD));
      expect(ids(CartAddOnSystem.stepOffer(cart, CATALOG))).toEqual([
        'self:pomade',
        'self:massage',
      ]);
      expect(CartAddOnSystem.offersAny(cart, CATALOG)).toBe(true);
      const beardOnly = cartOf(line(BEARD));
      expect(
        ids(CartAddOnSystem.stepOffer(beardOnly, [CUT, BEARD, MASSAGE])),
      ).toEqual([]);
      expect(CartAddOnSystem.offersAny(beardOnly, [CUT, BEARD, MASSAGE])).toBe(
        false,
      );
      expect(CartAddOnSystem.offersAny(BookingCart.empty(), CATALOG)).toBe(
        false,
      );
    });

    it('joins the last of the person’s services that offers it', () => {
      const cart = cartOf(line(CUT), line(BEARD));
      const [pomade, massage] = CartAddOnSystem.stepOffer(cart, CATALOG);
      expect(pomade?.host.lineId).toBe(idOf(cart, 1));
      expect(massage?.host.lineId).toBe(idOf(cart, 0));
    });

    it('leaves out what the named barber does not do, and keeps it under «anyone»', () => {
      expect(
        ids(CartAddOnSystem.stepOffer(cartOf(line(CUT, NIKO)), CATALOG)),
      ).toEqual(['self:massage']);
      expect(
        ids(CartAddOnSystem.stepOffer(cartOf(line(CUT)), CATALOG)),
      ).toEqual(['self:pomade', 'self:massage']);
      const ownCut = serviceFixture({
        id: ServiceId.of('own-cut'),
        offerings: [offering(NIKO)],
      });
      expect(
        ids(CartAddOnSystem.stepOffer(cartOf(line(ownCut)), [ownCut, POMADE])),
      ).toEqual([]);
    });

    it('says which the person holds already, and offers each person their own', () => {
      let cart = cartOf(line(CUT), line(POMADE));
      cart = unwrapOk(BookingCart.addLine(cart, GUEST, line(BEARD)));
      const offers = CartAddOnSystem.stepOffer(cart, CATALOG);
      expect(ids(offers)).toEqual([
        'self:pomade',
        'self:massage',
        'guest-1:pomade',
      ]);
      expect(offers.map((offer) => offer.held?.lineId ?? null)).toEqual([
        idOf(cart, 1),
        null,
        null,
      ]);
    });
  });

  describe('togglePlan', () => {
    it('adds a ticked add-on right after its host and the add-ons on it, on its barber', () => {
      const before = cartOf(line(CUT, IVAN), line(POMADE, IVAN), line(BEARD));
      const massage = CartAddOnSystem.stepOffer(before, CATALOG).find(
        (offer) => offer.addOn.id === MASSAGE.id,
      );
      if (massage === undefined) throw new Error('the massage is offered');
      const after = applied(
        before,
        CartAddOnSystem.togglePlan(before, massage, CATALOG),
      );
      expect(services(after)).toEqual(['cut', 'pomade', 'massage', 'beard']);
      expect(BookingCart.linesFor(after, SELF)[2]).toMatchObject({
        barberId: IVAN,
        variantId: ServiceVariantId.of('short'),
      });
    });

    it('takes an unticked add-on out alone', () => {
      const before = cartOf(line(CUT), line(POMADE), line(BEARD));
      const [pomade] = CartAddOnSystem.stepOffer(before, CATALOG);
      if (pomade === undefined) throw new Error('the pomade is offered');
      const after = applied(
        before,
        CartAddOnSystem.togglePlan(before, pomade, CATALOG),
      );
      expect(services(after)).toEqual(['cut', 'beard']);
    });
  });

  describe('lineFor', () => {
    it('puts the add-on on the main’s barber, its first variant when it has any', () => {
      expect(CartAddOnSystem.lineFor(MASSAGE, IVAN)).toEqual({
        serviceId: MASSAGE.id,
        variantId: ServiceVariantId.of('short'),
        barberId: IVAN,
        locationId: null,
      });
      expect(CartAddOnSystem.lineFor(POMADE, null).variantId).toBeNull();
    });
  });

  describe('removalPlan', () => {
    const cart = cartOf(line(CUT), line(POMADE), line(MASSAGE), line(BEARD));

    it('removes a main with every add-on riding on it', () => {
      const after = applied(
        cart,
        CartAddOnSystem.removalPlan(cart, SELF, idOf(cart, 0), CATALOG),
      );
      expect(services(after)).toEqual(['beard']);
    });

    it('removes an add-on alone', () => {
      const after = applied(
        cart,
        CartAddOnSystem.removalPlan(cart, SELF, idOf(cart, 1), CATALOG),
      );
      expect(services(after)).toEqual(['cut', 'massage', 'beard']);
    });

    it('still asks for a line the seat does not hold, for the machine to refuse', () => {
      const plan = CartAddOnSystem.removalPlan(
        cart,
        GUEST,
        idOf(cart, 0),
        CATALOG,
      );
      expect(plan).toEqual([
        {
          bookingFlowEventKind: BookingFlowEventKind.RemoveLine,
          seatKey: GUEST,
          lineId: idOf(cart, 0),
        },
      ]);
    });
  });

  describe('barberPlan', () => {
    it('re-points the main and every add-on on it, and nothing else', () => {
      const cart = cartOf(line(CUT), line(POMADE), line(BEARD));
      const after = applied(
        cart,
        CartAddOnSystem.barberPlan(cart, SELF, idOf(cart, 0), IVAN, CATALOG),
      );
      expect(
        BookingCart.linesFor(after, SELF).map((entry) => entry.barberId),
      ).toEqual([IVAN, IVAN, null]);
    });
  });

  describe('addOnsPlan', () => {
    it('places new add-ons right after the main, the lines after it kept in order', () => {
      const cart = cartOf(line(CUT), line(BEARD), line(POMADE));
      const after = applied(
        cart,
        CartAddOnSystem.addOnsPlan(
          cart,
          SELF,
          idOf(cart, 0),
          [line(MASSAGE)],
          CATALOG,
        ),
      );
      expect(services(after)).toEqual(['cut', 'massage', 'beard', 'pomade']);
      expect(idOf(after, 0)).toBe(idOf(cart, 0));
    });

    it('keeps the add-ons that lead the new list as they are, ids too', () => {
      const cart = cartOf(line(CUT), line(POMADE));
      const after = applied(
        cart,
        CartAddOnSystem.addOnsPlan(
          cart,
          SELF,
          idOf(cart, 0),
          [line(POMADE), line(MASSAGE)],
          CATALOG,
        ),
      );
      expect(services(after)).toEqual(['cut', 'pomade', 'massage']);
      expect(idOf(after, 1)).toBe(idOf(cart, 1));
    });

    it('removes the add-ons no longer ticked', () => {
      const cart = cartOf(line(CUT), line(POMADE), line(MASSAGE), line(BEARD));
      const after = applied(
        cart,
        CartAddOnSystem.addOnsPlan(cart, SELF, idOf(cart, 0), [], CATALOG),
      );
      expect(services(after)).toEqual(['cut', 'beard']);
    });

    it('does nothing when the list is unchanged, or the main is not there', () => {
      const cart = cartOf(line(CUT), line(POMADE));
      expect(
        CartAddOnSystem.addOnsPlan(
          cart,
          SELF,
          idOf(cart, 0),
          [line(POMADE)],
          CATALOG,
        ),
      ).toEqual([]);
      expect(
        CartAddOnSystem.addOnsPlan(cart, SELF, idOf(cart, 1), [], CATALOG),
      ).toEqual([]);
    });

    it('puts every add-on on the main’s barber, and leaves out one held beside another main', () => {
      const cart = cartOf(line(CUT, IVAN), line(BEARD), line(MASSAGE));
      const after = applied(
        cart,
        CartAddOnSystem.addOnsPlan(
          cart,
          SELF,
          idOf(cart, 0),
          [line(POMADE), line(MASSAGE)],
          CATALOG,
        ),
      );
      expect(services(after)).toEqual(['cut', 'pomade', 'beard', 'massage']);
      expect(BookingCart.linesFor(after, SELF)[1]?.barberId).toBe(IVAN);
    });
  });

  it('is pure: same input → same output, inputs untouched', () => {
    const cart = deepFreeze(
      cartOf(line(CUT), line(POMADE), line(MASSAGE), line(BEARD)),
    );
    const catalog = deepFreeze([...CATALOG]);
    const main = idOf(cart, 0);
    const run = () => ({
      groups: CartAddOnSystem.groupsOf(
        BookingCart.linesFor(cart, SELF),
        catalog,
      ),
      offer: CartAddOnSystem.stepOffer(cart, catalog),
      removal: CartAddOnSystem.removalPlan(cart, SELF, main, catalog),
      barber: CartAddOnSystem.barberPlan(cart, SELF, main, NIKO, catalog),
      addOns: CartAddOnSystem.addOnsPlan(
        cart,
        SELF,
        main,
        [line(MASSAGE)],
        catalog,
      ),
    });
    expect(run()).toEqual(run());
  });
});
