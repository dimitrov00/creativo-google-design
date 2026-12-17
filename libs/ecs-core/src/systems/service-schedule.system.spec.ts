import { describe, expect, it } from 'vitest';
import {
  Actor,
  ActorRole,
  AuditAction,
  type AuditContext,
  type ServiceFields,
  ServiceSchedule,
  SystemSource,
  WriteAction,
  WriteOp,
} from '@core/components';
import {
  AuditResourceId,
  OperationId,
  ServiceCategoryId,
  ServiceId,
} from '@core/primitives';
import { CatalogErrorCode } from '@core/errors';
import { type AuditEntry, Collections, type Service } from '@core/entities';
import {
  cents,
  deepFreeze,
  FIXTURE_NOW_UTC_MS,
  fixtureHash,
  localDate,
  serviceFixture,
  textFixture,
  unwrapErr,
  unwrapOk,
} from '@core/testing';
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

const OP = OperationId.of('op-fold-0001');
const ACT = {
  operationId: OP,
  actor: Actor.system(SystemSource.ScheduledJob),
  nowUtcMs: FIXTURE_NOW_UTC_MS,
};

type CatalogRow = AuditEntry & AuditContext.Catalog;
const rowsOf = (writes: readonly WriteOp[]): readonly CatalogRow[] =>
  writes.flatMap((write) =>
    write.writeAction === WriteAction.Create &&
    write.path[0] === Collections.AuditLog
      ? [write.body as CatalogRow]
      : [],
  );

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

  describe('foldPlan', () => {
    it('folds a due change into the own fields, empties the slice, stamped, one row credited to the job', () => {
      const fold = ServiceScheduleSystem.foldPlan(
        [stored, SCHEDULED],
        [MAR_1],
        ACT,
        fixtureHash,
      );
      expect(fold.foldedServiceIds).toEqual([CUT]);
      expect(
        fold.writes.filter((write) => write.path[0] !== Collections.AuditLog),
      ).toEqual([
        WriteOp.update([Collections.Services, CUT], {
          name: NEXT.name,
          priceCents: NEXT.priceCents,
          ...ServiceSchedule.none(),
          writeOperationId: OP,
        }),
      ]);
      const rows = rowsOf(fold.writes);
      expect(rows).toHaveLength(1);
      expect(rows[0]?.auditAction).toBe(AuditAction.CatalogServiceChanged);
      expect(rows[0]?.resourceId).toBe(AuditResourceId.forService(CUT));
      expect(rows[0]).toMatchObject({
        actorRole: ActorRole.System,
        actorSystemSource: SystemSource.ScheduledJob,
      });
      expect(rows[0]?.catalogFields).toEqual(
        ['name', 'priceCents', ...ServiceSchedule.FIELDS].sort(),
      );
    });

    it('nothing due: no write at all', () => {
      expect(
        ServiceScheduleSystem.foldPlan(
          [stored, SCHEDULED],
          [FEB_28],
          ACT,
          fixtureHash,
        ),
      ).toEqual({ foldedServiceIds: [], writes: [] });
    });

    it('a second run after the fold writes nothing', () => {
      const folded = ServiceScheduleSystem.asOf(SCHEDULED, MAR_1);
      expect(
        ServiceScheduleSystem.foldPlan([folded], [MAR_2], ACT, fixtureHash)
          .writes,
      ).toEqual([]);
    });
  });

  it('is pure: same input → same output, inputs untouched', () => {
    const services = deepFreeze([stored, SCHEDULED]);
    const days = deepFreeze([MAR_1]);
    const once = ServiceScheduleSystem.foldPlan(
      services,
      days,
      ACT,
      fixtureHash,
    );
    expect(
      ServiceScheduleSystem.foldPlan(services, days, ACT, fixtureHash),
    ).toEqual(once);
    expect(ServiceScheduleSystem.asOf(services[1] as Service, MAR_1)).toEqual(
      ServiceScheduleSystem.asOf(services[1] as Service, MAR_1),
    );
    expect(services[1]).toEqual(SCHEDULED);
  });
});
