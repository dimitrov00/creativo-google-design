import type {
  LocalDate,
  LocationClosureId,
  LocationId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import type { WriteProvenance } from '@creativo/domains/contracts/components';

/** One exception to a shop's published week. No individual roster is overwritten. */
export type LocationClosureMeta = {
  readonly id: LocationClosureId;
  readonly locationId: LocationId;
  readonly localDate: LocalDate;
  /** Midnight at the location. The local date alone governs placement. */
  readonly utcEpochMs: UtcEpochMs;
};

export type LocationClosure = LocationClosureMeta & WriteProvenance;
