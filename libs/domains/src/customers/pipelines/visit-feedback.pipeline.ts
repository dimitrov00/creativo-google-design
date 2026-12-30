import type { Appointment } from '@creativo/domains/booking/entities';
import { ServiceStatus } from '@creativo/domains/catalog/components';
import type { Service } from '@creativo/domains/catalog/entities';
import {
  Collections as C,
  QueryOp,
} from '@creativo/domains/contracts/entities';
import type { RepositoryError } from '@creativo/domains/contracts/errors';
import type {
  ClockPorts,
  CommitPorts,
  HashPorts,
  ReadTx,
} from '@creativo/domains/contracts/ports';
import {
  FeedbackAction as A,
  FeedbackCall,
  FeedbackStatus,
} from '@creativo/domains/customers/components';
import type {
  Customer,
  FeedbackLead,
  VisitFeedback,
} from '@creativo/domains/customers/entities';
import {
  type FeedbackEvidence,
  VisitFeedbackSystem as F,
} from '@creativo/domains/customers/systems';
import {
  CustomerId,
  FeedbackId,
  Result,
  type UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import type { PrivacyError } from '@creativo/domains/governance/errors';
import type { Role } from '@creativo/domains/identity/components';
import type { User } from '@creativo/domains/identity/entities';
import { BarberStatus } from '@creativo/domains/team/components';
import type { Barber } from '@creativo/domains/team/entities';

type Ports = CommitPorts & ClockPorts & HashPorts;
export type VisitFeedbackCommand = FeedbackCall & {
  readonly callerUserId: UserId;
  readonly callerRoles: readonly Role[];
};

async function evidence(
  tx: ReadTx,
  rows: readonly VisitFeedback[],
): Promise<readonly FeedbackEvidence[]> {
  if (!rows.length) return [];
  const [customers, visits] = await Promise.all([
    tx.getAll<Customer>(
      [...new Set(rows.map((f) => f.subjectCustomerId))].map((id) => [
        C.Customers,
        id,
      ]),
    ),
    tx.getAll<Appointment>(
      [...new Set(rows.map((f) => f.appointmentId))].map((id) => [
        C.Appointments,
        id,
      ]),
    ),
  ]);
  return rows.map((feedback) => ({
    feedback,
    record: customers.find((r) => r?.id === feedback.subjectCustomerId) ?? null,
    visit: visits.find((v) => v?.id === feedback.appointmentId) ?? null,
  }));
}
async function inbox(
  tx: ReadTx,
  cmd: FeedbackCall.Lead,
  userId: UserId,
): Promise<readonly FeedbackEvidence[]> {
  if (cmd.feedbackAction === A.Review) {
    const row = await tx.get<VisitFeedback>(F.path(cmd.id));
    return row?.leadUserId === userId ? evidence(tx, [row]) : [];
  }
  if (cmd.feedbackAction !== A.Inbox) return [];
  const rows = await tx.query<VisitFeedback>({
    collection: [C.VisitFeedback],
    where: [{ field: 'leadUserId', op: QueryOp.Eq, value: userId }],
    orderBy: [{ field: 'updatedAtUtcMs', descending: true }],
    startAfter: [
      cmd.afterStamp ?? UtcEpochMs.MAX,
      cmd.afterId ?? FeedbackId.of('start'),
    ],
    limit: FeedbackCall.PAGE + 1,
  });
  return evidence(tx, rows);
}

/** No recipient supplied by clients. The hash of the current lead is a
 * compare-and-set token only. Handover never transfers private threads. */
export const visitFeedback =
  (ports: Ports) =>
  async (
    cmd: VisitFeedbackCommand,
  ): Promise<Result<FeedbackCall.Panel, RepositoryError | PrivacyError>> => {
    const { callerUserId: uid, callerRoles } = cmd;
    const session = async (tx: ReadTx) => {
      const [caller, link] = await Promise.all([
        tx.get<User>([C.Users, uid]),
        tx.get<FeedbackLead>(F.leadPath),
      ]);
      const lead = !link
        ? null
        : link.leadUserId === uid
          ? caller
          : await tx.get<User>([C.Users, link.leadUserId]);
      const recipient = lead
        ? FeedbackId.of(
            ports.hash(
              JSON.stringify([
                'recipient',
                lead.id,
                lead.firstName,
                lead.lastName,
              ]),
            ),
          )
        : null;
      return { caller, callerRoles, lead, recipient, now: ports.nowUtcMs() };
    };
    if ('appointmentId' in cmd) {
      const id = FeedbackId.of(
        ports.hash(JSON.stringify(['feedback', uid, cmd.appointmentId])),
      );
      const customerId = CustomerId.forUser(uid, ports.hash);
      const saved = await ports.commit(
        async (tx) => {
          const [context, record, visit, previous] = await Promise.all([
            session(tx),
            tx.get<Customer>([C.Customers, customerId]),
            tx.get<Appointment>([C.Appointments, cmd.appointmentId]),
            tx.get<VisitFeedback>(F.path(id)),
          ]);
          return { ...context, id, customerId, record, visit, previous };
        },
        (snapshot) => F.client(cmd, snapshot),
      );
      return saved.ok ? Result.ok(saved.value.panel) : saved;
    }
    const saved = await ports.commit(
      async (tx) => {
        const context = await session(tx);
        return {
          context,
          rows: F.assigned(context) ? await inbox(tx, cmd, uid) : [],
        };
      },
      ({ context, rows }) => F.lead(cmd, context, rows),
    );
    return saved.ok ? Result.ok(saved.value.panel) : saved;
  };

/** One bounded window of approved scores, filtered again at read time.
 * The catalogue gets five counters and the latest shop month only. */
export const readServiceRatings =
  (ports: CommitPorts) =>
  async (
    scope: FeedbackCall.Scope,
  ): Promise<Result<FeedbackCall.Ratings, RepositoryError>> =>
    ports.commit(
      async (tx) => {
        const service = await tx.get<Service>([C.Services, scope.serviceId]);
        if (service?.serviceStatus !== ServiceStatus.Active) return [];
        if (scope.barberId !== null) {
          const barber = await tx.get<Barber>([C.Barbers, scope.barberId]);
          if (barber?.barberStatus !== BarberStatus.Public) return [];
        }
        const rows = await tx.query<VisitFeedback>({
          collection: [C.VisitFeedback],
          where: [
            { field: 'serviceId', op: QueryOp.Eq, value: scope.serviceId },
            {
              field: 'feedbackStatus',
              op: QueryOp.Eq,
              value: FeedbackStatus.Published,
            },
            ...(scope.barberId === null
              ? []
              : [{ field: 'barberId', op: QueryOp.Eq, value: scope.barberId }]),
          ],
          orderBy: [{ field: 'workedAtUtcMs', descending: true }],
          limit: FeedbackCall.WINDOW,
        });
        return evidence(tx, rows);
      },
      (
        rows,
      ): Result<
        FeedbackCall.Ratings & { readonly writes: readonly never[] },
        never
      > => Result.ok({ ...F.ratings(scope, rows), writes: [] }),
    );
