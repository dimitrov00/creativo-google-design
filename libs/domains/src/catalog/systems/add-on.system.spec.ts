import { describe, expect, it } from 'vitest';
import {
  ServiceAddOn,
  ServiceLifecycle,
  ServiceStatus,
} from '@creativo/domains/catalog/components';
import { ServiceId } from '@creativo/domains/foundation/primitives';
import { deepFreeze } from '@creativo/domains/contracts/testing';
import { serviceFixture } from '@creativo/domains/booking/testing';
import { AddOnSystem } from './add-on.system';

/*
 * Which add-ons a service offers: the link lives on the add-on, an empty
 * list is every service sold on its own, and only a listed add-on is
 * offered.
 */

const CUT = serviceFixture({ id: ServiceId.of('cut'), sortOrder: 0 });
const BEARD = serviceFixture({ id: ServiceId.of('beard'), sortOrder: 1 });
const POMADE = serviceFixture({
  id: ServiceId.of('pomade'),
  sortOrder: 2,
  ...ServiceAddOn.with([CUT.id]),
});
const MASSAGE = serviceFixture({
  id: ServiceId.of('massage'),
  sortOrder: 3,
  ...ServiceAddOn.withEvery(),
});
const EARS = serviceFixture({
  id: ServiceId.of('ears'),
  sortOrder: 4,
  ...ServiceAddOn.withEvery(),
  serviceStatus: ServiceStatus.Archived,
});
const BROWS = serviceFixture({
  id: ServiceId.of('brows'),
  sortOrder: 5,
  ...ServiceAddOn.withEvery(),
  ...ServiceLifecycle.draft(),
});
const CATALOG = [CUT, BEARD, POMADE, MASSAGE, EARS, BROWS];

describe('AddOnSystem', () => {
  describe('offeredWith', () => {
    it('offers the add-ons that name the service and those offered with every one, in catalogue order', () => {
      expect(AddOnSystem.offeredWith(CUT, CATALOG)).toEqual([POMADE, MASSAGE]);
    });

    it('offers a service another add-on does not name only those offered with every one', () => {
      expect(AddOnSystem.offeredWith(BEARD, CATALOG)).toEqual([MASSAGE]);
    });

    it('offers no add-on that is archived or not published yet', () => {
      const offered = AddOnSystem.offeredWith(CUT, CATALOG);
      expect(offered).not.toContain(EARS);
      expect(offered).not.toContain(BROWS);
    });

    it('offers nothing beside an add-on', () => {
      expect(AddOnSystem.offeredWith(MASSAGE, CATALOG)).toEqual([]);
    });

    it('offers nothing from a catalogue with no add-on', () => {
      expect(AddOnSystem.offeredWith(CUT, [CUT, BEARD])).toEqual([]);
    });
  });

  describe('isOfferedWith', () => {
    it('is false for a service sold on its own', () => {
      expect(AddOnSystem.isOfferedWith(BEARD, CUT.id)).toBe(false);
    });

    it('is false for an add-on beside itself', () => {
      expect(AddOnSystem.isOfferedWith(MASSAGE, MASSAGE.id)).toBe(false);
    });

    it('is false for an add-on that names other services', () => {
      expect(AddOnSystem.isOfferedWith(POMADE, BEARD.id)).toBe(false);
    });
  });

  describe('mainServices', () => {
    it('lists every service sold on its own, archived ones left out', () => {
      const archivedCut = { ...CUT, serviceStatus: ServiceStatus.Archived };
      expect(
        AddOnSystem.mainServices(POMADE.id, [archivedCut, BEARD, POMADE]),
      ).toEqual([BEARD]);
    });

    it('leaves the add-on itself out while it is still being made', () => {
      const becoming = { ...BEARD, upsellOnly: false };
      expect(AddOnSystem.mainServices(BEARD.id, [CUT, becoming])).toEqual([
        CUT,
      ]);
      expect(AddOnSystem.mainServices(null, [CUT, BEARD])).toEqual([
        CUT,
        BEARD,
      ]);
    });
  });

  describe('withEveryMain', () => {
    it('is true for an empty list and for one naming every main service', () => {
      expect(AddOnSystem.withEveryMain([], [CUT, BEARD])).toBe(true);
      expect(AddOnSystem.withEveryMain([BEARD.id, CUT.id], [CUT, BEARD])).toBe(
        true,
      );
    });

    it('is false while one main service is left out', () => {
      expect(AddOnSystem.withEveryMain([CUT.id], [CUT, BEARD])).toBe(false);
    });
  });

  it('is pure: same input → same output, inputs untouched', () => {
    const catalog = deepFreeze([...CATALOG]);
    const once = AddOnSystem.offeredWith(CUT, catalog);
    const twice = AddOnSystem.offeredWith(CUT, catalog);
    expect(twice).toEqual(once);
  });
});
