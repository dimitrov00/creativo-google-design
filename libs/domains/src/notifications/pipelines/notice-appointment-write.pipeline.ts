import {
  type BarberId,
  NotificationId,
  Result,
  type UserId,
} from '@creativo/domains/foundation/primitives';
import { LogEvent } from '@creativo/domains/contracts/primitives';
import {
  RepositoryError,
  RepositoryErrorCode,
} from '@creativo/domains/contracts/errors';
import type { Actor } from '@creativo/domains/identity/components';
import type { NotificationTopic } from '@creativo/domains/notifications/components';
import { WriteOp } from '@creativo/domains/contracts/components';
import type { Appointment } from '@creativo/domains/booking/entities';
import {
  Collections,
  Subcollections,
} from '@creativo/domains/contracts/entities';
import type { InboxNotification } from '@creativo/domains/notifications/entities';
import type { AuditOperationPorts } from '@creativo/domains/governance/ports';
import type { BarberLinkReadPorts } from '@creativo/domains/notifications/ports';
import type {
  ClockPorts,
  CommitPorts,
  HashPorts,
  LogPorts,
} from '@creativo/domains/contracts/ports';
import {
  AppointmentNoticeSystem,
  VisitNoticeSystem,
  type ChairAccount,
} from '@creativo/domains/notifications/systems';

/**
 * One appointment write as the notices read it — the trigger's event id
 * (the same on every redelivery) and the document's two sides, read-time
 * guarded at the edge.
 */
export type NoticeAppointmentWriteCommand = {
  readonly eventId: string;
  readonly before: Appointment | null;
  readonly after: Appointment | null;
};

export type NoticeAppointmentWriteAnswer = {
  /** The notices this delivery wrote (none on a replay or a write that is not news). */
  readonly written: number;
};

export type NoticeAppointmentWritePorts = CommitPorts &
  HashPorts &
  ClockPorts &
  AuditOperationPorts &
  BarberLinkReadPorts &
  LogPorts;

/**
 * The deterministic id of one recipient's notice of one write — a
 * redelivery of the same event meets its own documents.
 */
export function appointmentNoticeId(
  eventId: string,
  recipientUserId: UserId,
  topic: NotificationTopic,
  hash: (input: string) => string,
): NotificationId {
  return NotificationId.of(hash(`notice${eventId}${recipientUserId}${topic}`));
}

/**
 * `noticeAppointmentWrite` — tell everyone an appointment write concerns,
 * except whoever made it (`docs/designs/notifications.md` §2, the decision
 * is `AppointmentNoticeSystem.notices`). The trigger on `appointments/{id}`
 * runs it for every write:
 *
 * 1. **Read** — nothing at all for a write that is not news (an arrival, a
 *    tip): `chairsTouched` names no barber. Otherwise the write's actor —
 *    the audit row its operation wrote in the same commit
 *    (`auditOperationId == writeOperationId`; none: unknown) — and the
 *    account of every barber on either side (`barbers/{id}/restricted/link`).
 * 2. **Decide** — the notices, each under the deterministic id
 *    {@link appointmentNoticeId}.
 * 3. **Write** — one commit of `Create`s under `users/{uid}/notifications`.
 *    A redelivery meets its own documents (`ALREADY_EXISTS`): the replay,
 *    answered as nothing written. The delivery to devices and e-mail rides
 *    their creation (`deliverNotice`).
 *
 * A failed read is the attempt's (the trigger retries); the notices are
 * idempotent, so a retry never tells anyone twice.
 */
export const noticeAppointmentWrite =
  (ports: NoticeAppointmentWritePorts) =>
  async (
    cmd: NoticeAppointmentWriteCommand,
  ): Promise<Result<NoticeAppointmentWriteAnswer, RepositoryError>> => {
    const barberIds = AppointmentNoticeSystem.chairsTouched(
      cmd.before,
      cmd.after,
    );
    if (barberIds.length === 0) return Result.ok({ written: 0 });

    // 1. Read — the actor, then every chair's account.
    const operationId = (cmd.after ?? cmd.before)?.writeOperationId ?? null;
    let actor: Actor | null = null;
    if (operationId !== null) {
      const rows = await ports.auditRowsForOperation(operationId);
      if (!rows.ok) return rows;
      actor = rows.value[0] ?? null;
    }
    const links = await Promise.all(
      barberIds.map((barberId) => ports.loadBarberLink(barberId)),
    );
    const chairAccounts: ChairAccount[] = [];
    for (let i = 0; i < links.length; i++) {
      const link = links[i] as Awaited<(typeof links)[number]>;
      if (!link.ok) return link;
      if (link.value !== null) {
        chairAccounts.push({
          barberId: barberIds[i] as BarberId,
          linkedUserId: link.value.linkedUserId,
        });
      }
    }

    // 2. Decide.
    const nowUtcMs = ports.nowUtcMs();
    const plans = AppointmentNoticeSystem.notices({
      before: cmd.before,
      after: cmd.after,
      actor,
      chairAccounts,
      nowUtcMs,
    });
    if (plans.length === 0) return Result.ok({ written: 0 });
    const writes: WriteOp[] = [];
    let recoverable = false;
    for (const plan of plans) {
      const event = VisitNoticeSystem.identity(
        cmd.after,
        plan.payload.notificationTopic,
        cmd.eventId,
      );
      if (event !== cmd.eventId) recoverable = true;
      const notification: InboxNotification = {
        id: appointmentNoticeId(
          event,
          plan.recipientUserId,
          plan.payload.notificationTopic,
          ports.hash,
        ),
        sentAtUtcMs: nowUtcMs,
        readAtUtcMs: null,
        ...plan.payload,
      };
      const { id, ...body } = notification;
      writes.push(
        WriteOp.create(
          [
            Collections.Users,
            plan.recipientUserId,
            Subcollections.Notifications,
            id,
          ],
          body,
        ),
      );
    }

    // 3. Write.
    const committed = await ports.commit(
      async () => null,
      (): Result<{ readonly writes: readonly WriteOp[] }, never> =>
        Result.ok({ writes }),
    );
    if (!committed.ok) {
      // The desk can win a race to record just the client's message.
      // Complete the missing chair notices without touching any winner.
      if (recoverable && RepositoryError.isAlreadyExists(committed.error)) {
        const remaining = await ports.commit(
          (tx) =>
            tx.getAll<InboxNotification>(writes.map((write) => write.path)),
          (
            rows,
          ): Result<{ written: number; writes: readonly WriteOp[] }, never> => {
            const missing = writes.filter((_, i) => rows[i] === null);
            return Result.ok({ written: missing.length, writes: missing });
          },
        );
        if (!remaining.ok && RepositoryError.isAlreadyExists(remaining.error))
          return Result.ok({ written: 0 });
        return remaining;
      }
      return committed.error.errorCode === RepositoryErrorCode.AlreadyExists
        ? Result.ok({ written: 0 })
        : committed;
    }
    ports.log('info', LogEvent.NoticesWritten, {
      written: plans.length,
      topics: plans.map((plan) => plan.payload.notificationTopic),
    });
    return Result.ok({ written: plans.length });
  };
