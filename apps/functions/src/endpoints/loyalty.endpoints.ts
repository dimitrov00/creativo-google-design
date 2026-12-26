import { onCall } from 'firebase-functions/v2/https';
import { Callables } from '@creativo/domains/contracts/ports';
import type { StreakPublishCall } from '@creativo/domains/loyalty/components';
import { StreakPublishErrorCode } from '@creativo/domains/loyalty/errors';
import { callableEdge } from '../edge';
import { LOG_DIGEST_SECRETS, noteDigest, root } from '../runtime';
import { answerStreakPublish } from '../wire/loyalty.wire';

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

  return { publishStreakDefinition };
}
