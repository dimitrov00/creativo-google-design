import type {
  CompanionRevisionId,
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import type { CompanionCall } from '@creativo/domains/loyalty/components';

export type CompanionRevisionMeta = {
  readonly id: CompanionRevisionId;
  readonly publishedBy: UserId;
  readonly publishedAtUtcMs: UtcEpochMs;
};

/** One server-only publication. The head and the immutable revision share this shape. */
export type CompanionRevision = CompanionRevisionMeta & CompanionCall.Settings;
