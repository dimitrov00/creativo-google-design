import type { Actor } from '@creativo/domains/identity/components';
import { AuditAction } from '@creativo/domains/governance/components';
import {
  ServiceLifecycle,
  ServiceSchedule,
} from '@creativo/domains/catalog/components';
import {
  WriteOp,
  WriteProvenance,
} from '@creativo/domains/contracts/components';
import {
  AuditResourceId,
  type LocalDate,
  type OperationId,
  type ServiceId,
  type UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { Collections } from '@creativo/domains/contracts/entities';
import type { Service } from '@creativo/domains/catalog/entities';
import {
  type AuditRowPlan,
  AuditSystem,
} from '@creativo/domains/governance/audit';
import { ServiceFieldsSystem } from './service-fields.system';
import { ServiceLaunchSystem } from './service-launch.system';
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

/** What a run of the fold comes to: the services it folds and launches, and its write plan. */
export type ServiceFold = {
  readonly foldedServiceIds: readonly ServiceId[];
  /** The upcoming services listed from today on. */
  readonly launchedServiceIds: readonly ServiceId[];
  readonly writes: readonly WriteOp[];
};

/**
 * THE NIGHTLY FOLD of scheduled changes (`docs/designs/catalogue-editor.md`
 * «Drafts and scheduled changes»): a change whose day every shop has
 * reached is written into the service's own fields, the slice emptied.
 * An upcoming service whose launch day every shop has reached is listed
 * (`ACTIVE`, its `launchLocalDate` deleted —
 * `docs/architecture/decisions/2026-12-18-a-new-service-before-it-is-published.md`).
 * Apart from `ServiceScheduleSystem` because it plans audit rows: the
 * browser reads a scheduled change through `asOf` alone.
 */
export const ServiceFoldSystem = {
  /**
   * THE FOLD's write plan: every due service (`ServiceScheduleSystem.isDue`) updated at the
   * root to what `ServiceScheduleSystem.asOf` answers on its change's day — the own fields
   * that change, the slice emptied — and every upcoming service whose
   * launch is due (`ServiceLaunchSystem.isDue`) listed, its launch day
   * deleted; each stamped with the run's operation and given ONE audit row
   * (`CATALOG_SERVICE_CHANGED`, credited to the job, naming the fields
   * written) — and which services those are. No write when nothing is due,
   * so a second run on the same day writes nothing.
   */
  foldPlan(
    services: readonly Service[],
    shopDays: readonly LocalDate[],
    act: FoldAct,
    hash: (input: string) => string,
  ): ServiceFold {
    const foldedServiceIds: ServiceId[] = [];
    const launchedServiceIds: ServiceId[] = [];
    const writes: WriteOp[] = [];
    const rows: AuditRowPlan[] = [];
    for (let i = 0; i < services.length; i++) {
      const service = services[i] as Service;
      if (ServiceLaunchSystem.isDue(service, shopDays)) {
        const move = ServiceLaunchSystem.moveOf(
          service,
          ServiceLifecycle.active(),
        );
        launchedServiceIds.push(service.id);
        writes.push(
          WriteOp.transition(
            [Collections.Services, service.id],
            { ...move.values, ...WriteProvenance.of(act.operationId) },
            move.deleteFields,
          ),
        );
        rows.push(
          AuditSystem.planCatalog(
            AuditAction.CatalogServiceChanged,
            AuditResourceId.forService(service.id),
            move.fields,
            act.actor,
            act.nowUtcMs,
            act.operationId,
          ),
        );
        continue;
      }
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
      launchedServiceIds,
      writes:
        writes.length === 0
          ? []
          : [...writes, ...AuditSystem.createsOf(rows, hash)],
    };
  },
} as const;
