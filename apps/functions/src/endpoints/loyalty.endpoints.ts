import { onCall } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { LogEvent } from '@creativo/domains/contracts/primitives';
import {
  reverseReward as reverse,
  settleReward,
  manageCompanion as handleCompanion,
  manageTiers as handleTiers,
  loadRewardWallet as readWallet,
  sweepRewardExpiry as expire,
} from '@creativo/domains/loyalty/pipelines';
import { CRON_TIME_ZONE } from '../lib/cron-zone';
import { failOnRefusal } from '../wire/triggers.wire';
import { refusalOf } from '../wire/wire-read';
import { Callables } from '@creativo/domains/contracts/ports';
import type { StreakPublishCall } from '@creativo/domains/loyalty/components';
import { StreakPublishErrorCode } from '@creativo/domains/loyalty/errors';
import { callableEdge } from '../edge';
import {
  LOG_DIGEST_SECRETS,
  noteDigest,
  plain,
  root,
  wiredCallable,
} from '../runtime';
import {
  answerStreakPublish,
  decodeCompanion,
  decodeTierRules,
  decodeRewardWallet,
  decodeReverseReward,
  decodeRedeemReward,
} from '../wire/loyalty.wire';

export function createLoyaltyEndpoints() {
  /**
   * The rhythm's rule, published or called off: the request read in order
   * (the caller, then the envelope), the act's pipeline
   * (`publishStreakDefinition` / `withdrawStreakDefinition`) run over the
   * streak ports, its answer or refusal on the wire — `loyalty.wire.ts`.
   * Behind no feature flag of its own.
   */
  const publishStreakDefinition = onCall(
    LOG_DIGEST_SECRETS,
    callableEdge<unknown, StreakPublishCall.Answer>(
      {
        callable: Callables.PublishStreakDefinition,
        failureCode: StreakPublishErrorCode.StoreFailed,
        timeoutSeconds: null,
        traced: true,
      },
      root.edge,
      // Calls `callableEdge` directly: it notes its digest after its own decode.
      (request, _budget, trace) =>
        answerStreakPublish(
          request,
          root.streak,
          root.telemetry,
          noteDigest(trace),
        ),
    ),
  );

  const reverseReward = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.ReverseReward, null),
      root.referral,
      decodeReverseReward,
      (ports, cmd) => reverse(ports)(cmd),
      refusalOf,
    ),
  );

  const redeemReward = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.RedeemReward, null),
      root.referral,
      decodeRedeemReward,
      (ports, cmd) => settleReward(ports, cmd.terms)(cmd),
      refusalOf,
    ),
  );

  const manageCompanion = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.ManageCompanion, null),
      root.referral,
      decodeCompanion,
      (ports, cmd) => handleCompanion(ports)(cmd),
      refusalOf,
    ),
  );

  const manageTiers = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.ManageTiers, null),
      root.referral,
      decodeTierRules,
      (ports, cmd) => handleTiers(ports)(cmd),
      refusalOf,
    ),
  );

  const loadRewardWallet = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.LoadRewardWallet, null),
      root.referral,
      decodeRewardWallet,
      (ports, cmd) => readWallet(ports)(cmd),
      refusalOf,
    ),
  );

  const sweepRewardExpiry = onSchedule(
    { schedule: 'every 15 minutes', timeZone: CRON_TIME_ZONE, retryCount: 3 },
    async () => {
      const report = failOnRefusal(await expire(root.streak())());
      if (report.deferred > 0)
        root.telemetry.log('warn', LogEvent.RewardExpiryDeferred, report);
    },
  );

  return {
    manageCompanion,
    manageTiers,
    reverseReward,
    redeemReward,
    publishStreakDefinition,
    loadRewardWallet,
    sweepRewardExpiry,
  };
}
