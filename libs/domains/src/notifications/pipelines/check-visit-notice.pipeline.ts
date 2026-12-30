import type { Appointment } from '@creativo/domains/booking/entities';
import { BookingError, StaffEditError } from '@creativo/domains/booking/errors';
import { WriteOp } from '@creativo/domains/contracts/components';
import {
  Collections,
  QueryOp,
  Subcollections,
} from '@creativo/domains/contracts/entities';
import {
  RepositoryErrorCode,
  type RepositoryError,
} from '@creativo/domains/contracts/errors';
import type {
  ClockPorts,
  CommitPorts,
  HashPorts,
} from '@creativo/domains/contracts/ports';
import type { Customer } from '@creativo/domains/customers/entities';
import { Result, type UserId } from '@creativo/domains/foundation/primitives';
import { ErasureStatus } from '@creativo/domains/governance/components';
import type { AuditEntry } from '@creativo/domains/governance/entities';
import {
  AccountLifecycle,
  Registration,
  Roles,
} from '@creativo/domains/identity/components';
import type { User } from '@creativo/domains/identity/entities';
import type { VisitNoticeCall } from '@creativo/domains/notifications/components';
import type { InboxNotification } from '@creativo/domains/notifications/entities';
import { VisitNoticeSystem } from '@creativo/domains/notifications/systems';
import { appointmentNoticeId } from './notice-appointment-write.pipeline';

export type CheckVisitNoticeCommand = {
  readonly input: VisitNoticeCall;
  readonly callerUserId: UserId | null;
  readonly callerRoles: readonly string[];
};

type Decision = VisitNoticeCall.Answer & {
  readonly writes: readonly WriteOp[];
};

/** Recover one missing inbox row. There is deliberately no visit writer,
 * push sender or email transport in this path. An existing row (including
 * a read one) stays untouched. Creation alone wakes the delivery trigger. */
export const checkVisitNotice =
  (ports: ClockPorts & CommitPorts & HashPorts) =>
  async ({
    input,
    callerUserId,
    callerRoles,
  }: CheckVisitNoticeCommand): Promise<
    Result<
      VisitNoticeCall.Answer,
      | BookingError.InvalidInput
      | RepositoryError
      | ReturnType<typeof StaffEditError.forbidden>
    >
  > => {
    if (!callerUserId || !Roles.mayBook(callerRoles))
      return Result.err(StaffEditError.forbidden());
    const now = ports.nowUtcMs();
    const attempt = () =>
      ports.commit(
        async (tx) => {
          const caller = await tx.get<User>([Collections.Users, callerUserId]);
          if (
            !caller ||
            !Registration.isRegistered(caller) ||
            !Roles.mayBook(caller.roles) ||
            AccountLifecycle.isBlockedAt(caller, now)
          )
            return null;
          const visit = await tx.get<Appointment>([
            Collections.Appointments,
            input.appointmentId,
          ]);
          if (
            !visit?.writeOperationId ||
            !visit.ownerCustomerId ||
            !visit.ownerUserId
          )
            return null;
          const owner = visit.ownerUserId;
          const [customer, account, rows] = await Promise.all([
            tx.get<Customer>([Collections.Customers, visit.ownerCustomerId]),
            tx.get<User>([Collections.Users, owner]),
            tx.query<AuditEntry>({
              collection: [Collections.AuditLog],
              where: [
                {
                  field: 'auditOperationId',
                  op: QueryOp.Eq,
                  value: visit.writeOperationId,
                },
              ],
              orderBy: [],
              limit: 25,
            }),
          ]);
          if (
            !customer ||
            customer.userId !== owner ||
            customer.erasureStatus !== ErasureStatus.None ||
            !account ||
            !Registration.isRegistered(account) ||
            AccountLifecycle.isBlockedAt(account, now)
          )
            return null;
          const payload = VisitNoticeSystem.recover(visit, input, rows, now);
          if (!payload) return null;
          const topic = payload.notificationTopic;
          const id = appointmentNoticeId(
            VisitNoticeSystem.identity(visit, topic, visit.writeOperationId),
            owner,
            topic,
            ports.hash,
          );
          const path = [
            Collections.Users,
            owner,
            Subcollections.Notifications,
            id,
          ];
          const existing = await tx.get<InboxNotification>(path);
          if (
            existing &&
            (existing.notificationTopic !== topic ||
              !('appointmentId' in existing) ||
              existing.appointmentId !== visit.id)
          )
            return null;
          return { path, existing, payload };
        },
        (snapshot): Result<Decision, BookingError.InvalidInput> => {
          if (!snapshot) return Result.err(BookingError.invalidInput('notice'));
          const { path, existing, payload } = snapshot;
          return Result.ok({
            recorded: true,
            writes: existing
              ? []
              : [
                  WriteOp.create(path, {
                    ...payload,
                    sentAtUtcMs: now,
                    readAtUtcMs: null,
                  }),
                ],
          });
        },
      );
    // The trigger may just have created it. Verify the winner once.
    const result = await attempt();
    return !result.ok &&
      result.error.errorCode === RepositoryErrorCode.AlreadyExists
      ? attempt()
      : result;
  };
