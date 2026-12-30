import { inject, linkedSignal } from '@angular/core';
import { Callables } from '@creativo/domains/contracts/ports';
import {
  type AppointmentId,
  ClientOperationId,
} from '@creativo/domains/foundation/primitives';
import { GATEWAY_PORTS, ID_PORTS } from '@creativo/infrastructure/ports';
import type { StaffDayStore } from '../staff-day.store';
import type { DayRowVm } from './staff-day.vm';

type FollowUp = {
  readonly appointmentId: AppointmentId;
  readonly revision: number;
  readonly cancelled: boolean;
  readonly client: string;
  readonly time: string;
  readonly manual: boolean;
  readonly pending: boolean;
  readonly failed: boolean;
  readonly recorded: boolean;
};

/** Session-only checks for changes made from the closed-chair review.
 * The server derives every message from the visit's current audited state.
 * No callback here can save, move or cancel a visit. */
export function disruptionFollowUp(store: StaffDayStore) {
  const gateway = inject(GATEWAY_PORTS);
  const ids = inject(ID_PORTS);
  const rows = linkedSignal({
    source: store.dayKey,
    computation: (): readonly FollowUp[] => [],
  });

  function remember(row: DayRowVm, cancelled: boolean): void {
    if (store.dayKey() !== row.localDate) return;
    const visit = {
      appointmentId: row.appointmentId,
      revision: (row.revision ?? 0) + (cancelled ? 0 : 1),
      cancelled,
      client: row.clientLabel,
      time: row.startLabel,
      // Partial cancellations keep the original appointment live. There is
      // no whole-visit cancellation to announce to the booker in that case.
      manual:
        !row.ownerUserId ||
        !row.ownerCustomerId ||
        row.revision === null ||
        (cancelled && row.seatIds.length < row.partySize),
      pending: false,
      failed: false,
      recorded: false,
    };
    rows.update((current) => [
      ...current.filter((item) => item.appointmentId !== row.appointmentId),
      visit,
    ]);
  }

  async function check(row: FollowUp): Promise<void> {
    if (row.pending || row.recorded || row.manual || !rows().includes(row))
      return;
    const working = { ...row, pending: true };
    rows.update((current) =>
      current.map((item) => (item === row ? working : item)),
    );
    let recorded = false;
    try {
      const operationId = ClientOperationId.parse(ids.nextId());
      if (!operationId.ok) return;
      const result = await gateway.callableClient(Callables.CheckVisitNotice)({
        appointmentId: row.appointmentId,
        revision: row.revision,
        cancelled: row.cancelled,
        operationId: operationId.value,
      });
      recorded = result.ok && result.value.recorded;
    } finally {
      rows.update((current) =>
        current.map((item) =>
          item === working ? { ...row, recorded, failed: !recorded } : item,
        ),
      );
    }
  }

  return {
    rows: rows.asReadonly(),
    check,
    remember,
    dismiss: (row: FollowUp) =>
      rows.update((current) => current.filter((item) => item !== row)),
  };
}
