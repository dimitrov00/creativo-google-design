import { describe, expect, it } from 'vitest';
import {
  Actor,
  ActorRole,
  SystemSource,
} from '@creativo/domains/identity/components';
import {
  AuditAction,
  type AuditContext,
} from '@creativo/domains/governance/components';
import {
  type ServiceFields,
  ServiceLifecycle,
  ServiceSchedule,
  ServiceStatus,
} from '@creativo/domains/catalog/components';
import { WriteAction, WriteOp } from '@creativo/domains/contracts/components';
import {
  AuditResourceId,
  OperationId,
  ServiceId,
} from '@creativo/domains/foundation/primitives';
import type { AuditEntry } from '@creativo/domains/governance/entities';
import { Collections } from '@creativo/domains/contracts/entities';
import type { Service } from '@creativo/domains/catalog/entities';
import { cents, serviceFixture } from '@creativo/domains/booking/testing';
import {
  deepFreeze,
  FIXTURE_NOW_UTC_MS,
  fixtureHash,
  localDate,
  textFixture,
} from '@creativo/domains/contracts/testing';
import { ServiceFoldSystem } from './service-fold.system';
import { ServiceScheduleSystem } from './service-schedule.system';

/*
 * The nightly fold: a change scheduled from 1 March is written into the
 * service once every shop's today has reached it, audited and stamped,
 * and never twice.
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

describe('ServiceFoldSystem', () => {
  describe('foldPlan', () => {
    it('folds a due change into the own fields, empties the slice, stamped, one row credited to the job', () => {
      const fold = ServiceFoldSystem.foldPlan(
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
        ServiceFoldSystem.foldPlan(
          [stored, SCHEDULED],
          [FEB_28],
          ACT,
          fixtureHash,
        ),
      ).toEqual({ foldedServiceIds: [], launchedServiceIds: [], writes: [] });
    });

    it('lists an upcoming service once every shop has reached its day: its launch day deleted, one row', () => {
      const NEW = ServiceId.of('new');
      const upcoming = serviceFixture({
        id: NEW,
        ...ServiceLifecycle.upcoming(MAR_1),
      });
      // A shop still on 28 February keeps it hidden everywhere.
      expect(
        ServiceFoldSystem.foldPlan(
          [upcoming],
          [MAR_1, FEB_28],
          ACT,
          fixtureHash,
        ).writes,
      ).toEqual([]);
      const fold = ServiceFoldSystem.foldPlan(
        [stored, upcoming, SCHEDULED],
        [MAR_1, MAR_2],
        ACT,
        fixtureHash,
      );
      expect(fold.launchedServiceIds).toEqual([NEW]);
      expect(fold.foldedServiceIds).toEqual([CUT]);
      expect(
        fold.writes.filter((write) => write.path[0] !== Collections.AuditLog),
      ).toEqual([
        WriteOp.transition(
          [Collections.Services, NEW],
          { serviceStatus: ServiceStatus.Active, writeOperationId: OP },
          ['launchLocalDate'],
        ),
        WriteOp.update([Collections.Services, CUT], {
          name: NEXT.name,
          priceCents: NEXT.priceCents,
          ...ServiceSchedule.none(),
          writeOperationId: OP,
        }),
      ]);
      expect(rowsOf(fold.writes)[0]).toMatchObject({
        auditAction: AuditAction.CatalogServiceChanged,
        resourceId: AuditResourceId.forService(NEW),
        catalogFields: ['launchLocalDate', 'serviceStatus'],
        actorSystemSource: SystemSource.ScheduledJob,
      });
      // A draft waits for a person: the fold never lists it.
      expect(
        ServiceFoldSystem.foldPlan(
          [serviceFixture({ id: NEW, ...ServiceLifecycle.draft() })],
          [MAR_2],
          ACT,
          fixtureHash,
        ).writes,
      ).toEqual([]);
    });

    it('a second run after the fold writes nothing', () => {
      const folded = ServiceScheduleSystem.asOf(SCHEDULED, MAR_1);
      expect(
        ServiceFoldSystem.foldPlan([folded], [MAR_2], ACT, fixtureHash).writes,
      ).toEqual([]);
    });
  });

  it('is pure: same input → same output, inputs untouched', () => {
    const services = deepFreeze([stored, SCHEDULED]);
    const days = deepFreeze([MAR_1]);
    const once = ServiceFoldSystem.foldPlan(services, days, ACT, fixtureHash);
    expect(
      ServiceFoldSystem.foldPlan(services, days, ACT, fixtureHash),
    ).toEqual(once);
    expect(ServiceScheduleSystem.asOf(services[1] as Service, MAR_1)).toEqual(
      ServiceScheduleSystem.asOf(services[1] as Service, MAR_1),
    );
    expect(services[1]).toEqual(SCHEDULED);
  });
});
