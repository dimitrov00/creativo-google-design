import {
  type Actor,
  AuditAction,
  ServiceSchedule,
  WriteOp,
  WriteProvenance,
} from '@core/components';
import {
  AuditResourceId,
  type LocalDate,
  type OperationId,
  type ServiceId,
  type UtcEpochMs,
} from '@core/primitives';
import { Collections, type Service } from '@core/entities';
import { type AuditRowPlan, AuditSystem } from './audit.system';
import { ServiceFieldsSystem } from './service-fields.system';
import { ServiceScheduleSystem } from './service-schedule.system';

/**
 * A run of the daily fold: who it is credited to (the scheduled job), when
 * it runs and the name its writes and rows carry.
 */
export type FoldAct = {
  readonly operationId: OperationId;
  readonly actor: Actor;
  readonly nowUtcMs: UtcEpochMs;
};

/** What a run of the fold comes to: the services it folds, and its write plan. */
export type ServiceFold = {
  readonly foldedServiceIds: readonly ServiceId[];
  readonly writes: readonly WriteOp[];
};

/**
 * THE NIGHTLY FOLD of scheduled changes (`docs/designs/catalogue-editor.md`
 * «Drafts and scheduled changes»): a change whose day every shop has
 * reached is written into the service's own fields, the slice emptied.
 * Apart from `ServiceScheduleSystem` because it plans audit rows: the
 * browser reads a scheduled change through `asOf` alone.
 */
export const ServiceFoldSystem = {
  /**
   * THE FOLD's write plan: every due service (`ServiceScheduleSystem.isDue`) updated at the
   * root to what `ServiceScheduleSystem.asOf` answers on its change's day — the own fields
   * that change, the slice emptied — stamped with the run's operation, and
   * ONE audit row each (`CATALOG_SERVICE_CHANGED`, credited to the job,
   * naming the fields written) — and which services those are. No write
   * when nothing is due, so a second run on the same day writes nothing.
   */
  foldPlan(
    services: readonly Service[],
    shopDays: readonly LocalDate[],
    act: FoldAct,
    hash: (input: string) => string,
  ): ServiceFold {
    const foldedServiceIds: ServiceId[] = [];
    const writes: WriteOp[] = [];
    const rows: AuditRowPlan[] = [];
    for (let i = 0; i < services.length; i++) {
      const service = services[i] as Service;
      if (!ServiceScheduleSystem.isDue(service, shopDays)) continue;
      const change = ServiceSchedule.changeOf(service);
      if (change === null) continue;
      foldedServiceIds.push(service.id);
      const folded = ServiceScheduleSystem.asOf(service, change.fromLocalDate);
      const changed = ServiceFieldsSystem.changedOf(service, folded);
      writes.push(
        WriteOp.update([Collections.Services, service.id], {
          ...ServiceFieldsSystem.valuesOf(folded, changed),
          ...ServiceSchedule.none(),
          ...WriteProvenance.of(act.operationId),
        }),
      );
      rows.push(
        AuditSystem.planCatalog(
          AuditAction.CatalogServiceChanged,
          AuditResourceId.forService(service.id),
          [...changed, ...ServiceSchedule.FIELDS].sort(),
          act.actor,
          act.nowUtcMs,
          act.operationId,
        ),
      );
    }
    return {
      foldedServiceIds,
      writes:
        writes.length === 0
          ? []
          : [...writes, ...AuditSystem.createsOf(rows, hash)],
    };
  },
} as const;
