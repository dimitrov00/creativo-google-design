import type {
  LocalDate,
  LocationId,
  ResourceDayId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import type { SharedResource } from '@creativo/domains/scheduling/components';

/** Public occupancy only. The revision ties numeric pool indices to the
 * configured list. Never publish a client, appointment, barber or service. */
export type ResourceDay = {
  readonly id: ResourceDayId;
  readonly locationId: LocationId;
  readonly localDate: LocalDate;
  readonly utcEpochMs: UtcEpochMs;
  readonly resourceRevision: number;
  readonly blocks: readonly SharedResource.Block[];
};
