import type {
  TierRevisionId,
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import type { TierRulesCall } from '@creativo/domains/loyalty/components';

/** One immutable decision in loyaltyPolicies. Author details stay server-only. */
export type TierRevision = TierRulesCall.Rule & {
  readonly id: TierRevisionId;
  readonly publishedBy: UserId;
  readonly publishedAtUtcMs: UtcEpochMs;
};
