import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  BarberId,
  ServiceVariantId,
} from '@creativo/domains/foundation/primitives';
import { deepFreeze, textFixture } from '@creativo/domains/contracts/testing';
import {
  serviceFixture,
  termsFixture,
} from '@creativo/domains/booking/testing';
import { OfferingPriceSystem } from './offering-price.system';

/*
 * The `Service terms matrix` cases of the legacy catalog `service.spec.ts` (6;
 * deleted in Phase 4b, ledger `docs/architecture/flips/phase-4b-delete.md`
 * §11.1), COPIED over the flat `Service` matrix — `byVariant` is the
 * `overrides` array, and every terms struct (the service's, an offering's, an
 * override's) sits at its owner's root.
 */

const terms = (priceCents: number, durationMinutes: number) =>
  termsFixture(priceCents, durationMinutes);
const ivan = BarberId.of('ivan');
const niko = BarberId.of('niko');
const short = ServiceVariantId.of('short');
const long = ServiceVariantId.of('long');

/** Ivan prices long hair higher; Niko charges one rate for both. */
function withMatrix() {
  return serviceFixture({
    ...terms(1500, 30),
    variants: [
      {
        variantId: short,
        variantIcon: null,
        name: textFixture('Short hair', 'Къса коса'),
        ...terms(1500, 30),
      },
      {
        variantId: long,
        variantIcon: null,
        name: textFixture('Long hair', 'Дълга коса'),
        ...terms(1500, 30),
      },
    ],
    offerings: [
      {
        barberId: ivan,
        ...terms(1450, 35),
        overrides: [
          { variantId: short, ...terms(1450, 35) },
          { variantId: long, ...terms(1850, 50) },
        ],
      },
      { barberId: niko, ...terms(1300, 30), overrides: [] },
    ],
  });
}

const S = OfferingPriceSystem;

describe('the service terms matrix', () => {
  it('resolves a barber + variant to that barber’s override', () => {
    const resolved = S.termsFor(withMatrix(), ivan, long);
    expect(resolved.priceCents).toBe(1850);
    expect(resolved.durationMinutes).toBe(50);
  });

  it('falls back to the barber’s base when they don’t price that variant', () => {
    // Niko stores no overrides at all — sparse by design, not backfilled.
    expect(S.termsFor(withMatrix(), niko, long).priceCents).toBe(1300);
  });

  it('falls back to the service’s base terms for an unknown or absent barber', () => {
    const service = withMatrix();
    const stranger = BarberId.of('not-a-performer');
    expect(S.termsFor(service, stranger, null).priceCents).toBe(1500);
    expect(S.termsFor(service, null, long).priceCents).toBe(1500);
    expect(S.termsFor(service, null, null).priceCents).toBe(1500);
  });

  it('charges a variant’s own terms only where no barber who performs it is asked — never over a barber’s own', () => {
    const matrix = withMatrix();
    const longOwn = {
      variantId: long,
      variantIcon: null,
      name: textFixture('Long hair', 'Дълга коса'),
      ...terms(2000, 55),
    };
    const service = {
      ...matrix,
      variants: [
        matrix.variants[0] as (typeof matrix.variants)[number],
        longOwn,
      ],
    };
    const stranger = BarberId.of('not-a-performer');
    expect(S.termsFor(service, null, long)).toBe(longOwn);
    expect(S.termsFor(service, stranger, long)).toBe(longOwn);
    expect(S.termsFor(service, null, null).priceCents).toBe(1500);
    // A variant the service does not declare falls to the service's own.
    expect(
      S.termsFor(service, null, ServiceVariantId.of('gone')).priceCents,
    ).toBe(1500);
    // A barber who performs it keeps their own: Ivan's override, Niko's base.
    expect(S.termsFor(service, ivan, long).priceCents).toBe(1850);
    expect(S.termsFor(service, niko, long).priceCents).toBe(1300);
    expect(S.priceRange(service)).toEqual({ min: 1300, max: 2000 });
  });

  it('folds the whole matrix into a price and duration range', () => {
    // base 15,00 · ivan 14,50/18,50 · niko 13,00
    expect(S.priceRange(withMatrix())).toEqual({ min: 1300, max: 1850 });
    expect(S.durationRange(withMatrix())).toEqual({ min: 30, max: 50 });
  });

  it('reports who performs it', () => {
    expect(S.performerIds(withMatrix())).toEqual(['ivan', 'niko']);
    expect(S.isPerformedBy(withMatrix(), ivan)).toBe(true);
    expect(S.isPerformedBy(withMatrix(), BarberId.of('nobody'))).toBe(false);
  });

  it('still ranges over a service nobody is priced for yet', () => {
    const service = serviceFixture({
      ...terms(1500, 30),
      offerings: [],
    });
    expect(S.priceRange(service)).toEqual({ min: 1500, max: 1500 });
    expect(S.durationRange(service)).toEqual({ min: 30, max: 30 });
  });
});

describe('OfferingPriceSystem — algebra and purity', () => {
  it('resolves inside the matrix’s own range, whoever and whatever is asked (property)', () => {
    fc.assert(
      fc.property(
        fc.constantFrom<BarberId | null>(ivan, niko, BarberId.of('x'), null),
        fc.constantFrom<ServiceVariantId | null>(short, long, null),
        (barber, variant) => {
          const service = withMatrix();
          const resolved = S.termsFor(service, barber, variant);
          const prices = S.priceRange(service);
          expect(resolved.priceCents).toBeGreaterThanOrEqual(prices.min);
          expect(resolved.priceCents).toBeLessThanOrEqual(prices.max);
        },
      ),
    );
  });

  it('is pure: same input → same output, inputs untouched', () => {
    const service = deepFreeze(withMatrix());
    const run = () => ({
      terms: S.termsFor(service, ivan, long),
      range: S.priceRange(service),
      all: S.everyTerms(service),
    });
    expect(run()).toEqual(run());
    expect(service).toEqual(withMatrix());
  });
});

describe('OfferingPriceSystem.offersOf — what a chair’s menu holds', () => {
  it('offers a service without variants once, bare', () => {
    const service = serviceFixture({
      ...terms(1500, 30),
      variants: [],
      offerings: [{ barberId: niko, ...terms(1300, 30), overrides: [] }],
    });
    expect(S.offersOf(service, niko)).toEqual([
      { variant: null, terms: S.termsFor(service, niko, null) },
    ]);
    expect(S.offersOf(service, niko)[0]?.terms.priceCents).toBe(1300);
  });

  it('offers a service with variants per variant, in order, never bare', () => {
    const service = withMatrix();
    const offers = S.offersOf(service, ivan);
    expect(offers.map((offer) => offer.variant?.variantId)).toEqual([
      short,
      long,
    ]);
    expect(offers.map((offer) => offer.terms.priceCents)).toEqual([1450, 1850]);
  });

  it('gives a chair that does not perform it the service’s own terms', () => {
    const service = withMatrix();
    for (const offer of S.offersOf(service, BarberId.of('stranger'))) {
      expect(offer.terms.priceCents).toBe(1500);
      expect(offer.terms.durationMinutes).toBe(30);
    }
  });

  it('falls an unpriced variant to the chair’s base', () => {
    const offers = S.offersOf(withMatrix(), niko);
    expect(offers.map((offer) => offer.terms.priceCents)).toEqual([1300, 1300]);
  });

  it('is pure: same input → same output, inputs untouched', () => {
    const service = deepFreeze(withMatrix());
    expect(S.offersOf(service, ivan)).toEqual(S.offersOf(service, ivan));
  });
});

describe('OfferingPriceSystem.performedCount — how many services a barber performs', () => {
  it('counts the services that list the barber, each once', () => {
    const both = withMatrix();
    const ivanOnly = serviceFixture({
      ...terms(900, 15),
      offerings: [{ barberId: ivan, ...terms(900, 15), overrides: [] }],
    });
    const nobody = serviceFixture({ ...terms(700, 10), offerings: [] });
    const services = deepFreeze([both, ivanOnly, nobody]);
    expect(S.performedCount(services, ivan)).toBe(2);
    expect(S.performedCount(services, niko)).toBe(1);
    expect(S.performedCount(services, BarberId.of('nobody'))).toBe(0);
    expect(S.performedCount([], ivan)).toBe(0);
  });
});
