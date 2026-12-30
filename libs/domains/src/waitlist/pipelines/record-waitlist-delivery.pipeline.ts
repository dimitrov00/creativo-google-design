import type { CommitPorts } from '@creativo/domains/contracts/ports';
import type { WriteOp } from '@creativo/domains/contracts/components';
import { Result, type UserId } from '@creativo/domains/foundation/primitives';
import { NotificationTopic } from '@creativo/domains/notifications/components';
import type { InboxNotification } from '@creativo/domains/notifications/entities';
import type { WaitlistOutcome } from '@creativo/domains/waitlist/entities';
import { WaitlistOutcomeSystem } from '@creativo/domains/waitlist/systems';

/** The existing non-retrying notification trigger calls this after sending.
 * No provider is called in the transaction. A late event after erasure can
 * never recreate an outcome or update a later round. */
export const recordWaitlistDelivery =
  (ports: CommitPorts) =>
  async (
    uid: UserId,
    notice: InboxNotification,
    result: {
      readonly pushed: number;
      readonly gone: number;
      readonly failed: number;
    },
  ) => {
    if (
      notice.notificationTopic !== NotificationTopic.WaitlistMatch ||
      result.pushed + result.gone + result.failed === 0
    )
      return Result.ok(undefined);
    const recorded = await ports.commit(
      (tx) =>
        tx.get<WaitlistOutcome>(
          WaitlistOutcomeSystem.path(notice.waitlistRequestId),
        ),
      (history): Result<{ readonly writes: readonly WriteOp[] }, never> =>
        Result.ok({
          writes: WaitlistOutcomeSystem.delivery(
            history,
            uid,
            notice.localDate,
            notice.sentAtUtcMs,
            result,
          ),
        }),
    );
    return recorded.ok ? Result.ok(undefined) : recorded;
  };
