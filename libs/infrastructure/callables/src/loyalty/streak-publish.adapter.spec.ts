import { expect, it, vi } from 'vitest';
import { Callables } from '@creativo/domains/contracts/ports';
import { unwrapErr, unwrapOk } from '@creativo/domains/contracts/testing';
import { RepositoryErrorCode } from '@creativo/domains/contracts/errors';
import {
  PublishRequestId,
  Result,
} from '@creativo/domains/foundation/primitives';
import {
  StreakPublishCall,
  StreakPublishOutcome,
  StreakRule,
} from '@creativo/domains/loyalty/components';
import { scriptedGatewayPorts } from '@creativo/domains/scheduling/testing';
import { loyaltyCatalogMemo } from '@creativo/infrastructure/data-access';
import { streakPublishPorts } from './streak-publish.adapter';

it('keeps the catalog after a mismatched reply and invalidates once on a matching retry', async () => {
  let version = 3;
  const gateway = scriptedGatewayPorts({
    [Callables.PublishStreakDefinition]: () =>
      Result.ok({
        streakPublishOutcome: StreakPublishOutcome.Withdrawn,
        version,
      } as const),
  });
  const invalidate = vi.fn();
  const ports = streakPublishPorts(gateway, {
    ...loyaltyCatalogMemo(),
    invalidate,
  });
  const request = StreakPublishCall.withdraw(
    PublishRequestId.of('req-undo'),
    StreakRule.DEFAULT_DEFINITION_ID,
    2,
  );
  expect(unwrapErr(await ports.withdrawStreakRule(request)).errorCode).toBe(
    RepositoryErrorCode.Malformed,
  );
  expect(invalidate).not.toHaveBeenCalled();

  version = request.version;
  expect(unwrapOk(await ports.withdrawStreakRule(request))).toBeUndefined();
  expect(invalidate).toHaveBeenCalledTimes(1);
});
