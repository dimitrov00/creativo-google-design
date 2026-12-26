import { describe, expect, it } from 'vitest';
import {
  type ServiceFields,
  ServiceSchedule,
} from '@creativo/domains/catalog/components';
import {
  ServiceCategoryId,
  ServiceId,
} from '@creativo/domains/foundation/primitives';
import { CatalogErrorCode } from '@creativo/domains/catalog/errors';
import type { Service } from '@creativo/domains/catalog/entities';
import { cents, serviceFixture } from '@creativo/domains/booking/testing';
import {
  deepFreeze,
  localDate,
  textFixture,
  unwrapErr,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import { ServiceScheduleSystem } from './service-schedule.system';

/*
 * The service on a day (owner, 2026-12-17: «Drafts and a start date»): a
 * change scheduled from 1 March applies to every visit on or after it and
 * to none before; it may start only after today on every shop's clock, and
 * it is folded into the service once every shop's today has reached it.
 */

const FEB_28 = localDate('2027-02-28');
const MAR_1 = localDate('2027-03-01');
const MAR_2 = localDate('2027-03-02');

const CUT = ServiceId.of('cut');
const stored = serviceFixture({ id: CUT });

/** What the owner scheduled: a new price and name, the rest as stored. */
const NEXT: ServiceFields = {
  name: textFixture('Classic cut', 'Класическа подстрижка'),
  description: stored.description,
  categoryId: stored.categoryId,
  priceCents: cents(3200),
  currency: stored.currency,
  durationMinutes: stored.durationMinutes,
  setupMinutes: stored.setupMinutes,
  cleanupMinutes: stored.cleanupMinutes,
};
const SCHEDULED: Service = { ...stored, ...ServiceSchedule.of(MAR_1, NEXT) };

describe('ServiceScheduleSystem', () => {
  describe('asOf', () => {
    it('the day before the date: the service as stored, the same object', () => {
      expect(ServiceScheduleSystem.asOf(SCHEDULED, FEB_28)).toBe(SCHEDULED);
    });

    it('on the date itself: the new terms and words, the slice emptied', () => {
      expect(ServiceScheduleSystem.asOf(SCHEDULED, MAR_1)).toEqual({
        ...stored,
        ...NEXT,
        ...ServiceSchedule.none(),
      });
    });

    it('any day after the date: the new terms', () => {
      expect(ServiceScheduleSystem.asOf(SCHEDULED, MAR_2).priceCents).toBe(
        3200,
      );
    });

    it('nothing scheduled: the service itself on any day', () => {
      expect(ServiceScheduleSystem.asOf(stored, MAR_2)).toBe(stored);
    });

    it('half a slice is no change: the service itself', () => {
      const torn: Service = { ...SCHEDULED, scheduledPriceCents: null };
      expect(ServiceScheduleSystem.asOf(torn, MAR_2)).toBe(torn);
    });

    it('a change into another category moves the service on its day', () => {
      const moving: Service = {
        ...stored,
        ...ServiceSchedule.of(MAR_1, {
          ...NEXT,
          categoryId: ServiceCategoryId.of('beard'),
        }),
      };
      expect(ServiceScheduleSystem.asOf(moving, MAR_1).categoryId).toBe(
        'beard',
      );
    });
  });

  describe('asOfEach', () => {
    it('the same array when no change applies that day', () => {
      const services = [stored, SCHEDULED];
      expect(ServiceScheduleSystem.asOfEach(services, FEB_28)).toBe(services);
    });

    it('each service on the day, in order', () => {
      const other = serviceFixture({ id: ServiceId.of('fade') });
      const dated = ServiceScheduleSystem.asOfEach(
        [other, SCHEDULED, stored],
        MAR_1,
      );
      expect(dated.map((service) => service.priceCents)).toEqual([
        other.priceCents,
        3200,
        stored.priceCents,
      ]);
      expect(dated[0]).toBe(other);
    });
  });

  describe('startsAfterToday', () => {
    it('a day after every shop’s today is admitted', () => {
      expect(
        unwrapOk(ServiceScheduleSystem.startsAfterToday(MAR_1, [FEB_28])),
      ).toBe(MAR_1);
    });

    it('today itself is refused, naming the shop’s today', () => {
      expect(
        unwrapErr(ServiceScheduleSystem.startsAfterToday(MAR_1, [MAR_1])),
      ).toEqual({
        errorCode: CatalogErrorCode.ScheduleNotAfterToday,
        fromLocalDate: MAR_1,
        shopLocalDate: MAR_1,
      });
    });

    it('a shop already on the date holds it back, even when another is behind', () => {
      expect(
        unwrapErr(
          ServiceScheduleSystem.startsAfterToday(MAR_1, [FEB_28, MAR_1]),
        ).shopLocalDate,
      ).toBe(MAR_1);
    });

    it('no shop to read a day from: refused', () => {
      expect(
        unwrapErr(ServiceScheduleSystem.startsAfterToday(MAR_1, [])),
      ).toEqual({
        errorCode: CatalogErrorCode.ScheduleNotAfterToday,
        fromLocalDate: MAR_1,
        shopLocalDate: null,
      });
    });
  });

  describe('earliestStart', () => {
    it('is the day after the latest shop’s today, and admitted', () => {
      const earliest = ServiceScheduleSystem.earliestStart([FEB_28, MAR_1]);
      expect(earliest).toBe('2027-03-02');
      expect(
        ServiceScheduleSystem.startsAfterToday(earliest ?? MAR_1, [
          FEB_28,
          MAR_1,
        ]).ok,
      ).toBe(true);
      expect(ServiceScheduleSystem.earliestStart([FEB_28])).toBe(MAR_1);
    });

    it('no shop to read a day from: none', () => {
      expect(ServiceScheduleSystem.earliestStart([])).toBeNull();
    });
  });

  describe('isDue', () => {
    it('due once every shop has reached the date', () => {
      expect(ServiceScheduleSystem.isDue(SCHEDULED, [FEB_28])).toBe(false);
      expect(ServiceScheduleSystem.isDue(SCHEDULED, [MAR_1])).toBe(true);
      expect(ServiceScheduleSystem.isDue(SCHEDULED, [MAR_2, MAR_1])).toBe(true);
    });

    it('not while one shop is still on the day before', () => {
      expect(ServiceScheduleSystem.isDue(SCHEDULED, [MAR_1, FEB_28])).toBe(
        false,
      );
    });

    it('never with nothing scheduled or no shop', () => {
      expect(ServiceScheduleSystem.isDue(stored, [MAR_2])).toBe(false);
      expect(ServiceScheduleSystem.isDue(SCHEDULED, [])).toBe(false);
    });
  });

  it('is pure: same input → same output, inputs untouched', () => {
    const service = deepFreeze(SCHEDULED);
    const days = deepFreeze([FEB_28, MAR_1]);
    expect(ServiceScheduleSystem.asOf(service, MAR_1)).toEqual(
      ServiceScheduleSystem.asOf(service, MAR_1),
    );
    expect(ServiceScheduleSystem.isDue(service, days)).toBe(
      ServiceScheduleSystem.isDue(service, days),
    );
    expect(service).toEqual(SCHEDULED);
    expect(days).toEqual([FEB_28, MAR_1]);
  });
});
