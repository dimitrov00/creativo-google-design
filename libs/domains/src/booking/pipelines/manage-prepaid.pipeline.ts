import type { WriteOp } from '@creativo/domains/contracts/components';
import {
  PrepaidAction as A,
  PrepaidCall,
  PrepaidProduct,
  type TillShift,
} from '@creativo/domains/booking/components';
import type {
  Appointment,
  PrepaidMovement,
  PrepaidVoucher,
} from '@creativo/domains/booking/entities';
import { BookingError, StaffEditError } from '@creativo/domains/booking/errors';
import { PrepaidSystem as S } from '@creativo/domains/booking/systems';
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
  IdPorts,
} from '@creativo/domains/contracts/ports';
import type { Customer } from '@creativo/domains/customers/entities';
import {
  CustomerId,
  GiftVoucherId,
  Result,
  Tag,
  type UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import type { User } from '@creativo/domains/identity/entities';
import { VoucherCode } from '@creativo/domains/loyalty/components';
import type { ShopLocation } from '@creativo/domains/scheduling/entities';

export type ManagePrepaidCommand = {
  readonly input: PrepaidCall;
  readonly callerUserId: UserId;
  readonly callerRoles: readonly string[];
};
type Ports = CommitPorts & ClockPorts & HashPorts & IdPorts;
type Failure =
  | RepositoryError
  | BookingError.InvalidInput
  | ReturnType<typeof StaffEditError.forbidden>;

/** Recording an existing external sale. The paid voucher, drawer, receipt
 * digest and operation are one transaction. Raw references are never filed. */
export const managePrepaid =
  (ports: Ports) =>
  async ({
    input,
    callerUserId: uid,
    callerRoles,
  }: ManagePrepaidCommand): Promise<Result<PrepaidCall.Answer, Failure>> => {
    if (!PrepaidCall.accepts(input))
      return Result.err(BookingError.invalidInput('prepaid'));

    const digest = (ref: string) =>
      GiftVoucherId.of('pp_' + ports.hash('external-receipt:' + ref));
    const code =
      input.prepaidAction === A.Sell
        ? VoucherCode.of(
            'PP-' + ports.hash(ports.nextId()).slice(0, 20).toUpperCase(),
          )
        : null;
    const result = await ports.commit(
      async (tx) => {
        const actor = await tx.get<User>([C.Users, uid]);
        const now = ports.nowUtcMs();
        if (actor?.id !== uid || !S.authorizes(input, callerRoles, actor, now))
          return null;
        if (input.prepaidAction === A.Resolve) {
          const rows = await tx.query<PrepaidVoucher>({
            collection: [C.PrepaidVouchers],
            where: [{ field: 'code', op: QueryOp.Eq, value: input.code }],
            orderBy: [],
            limit: 2,
          });
          const row = rows[0];
          if (
            rows.length !== 1 ||
            !row?.issuedToCustomerId ||
            !row.holderUserId ||
            uid === row.holderUserId
          )
            return null;
          const [visit, customer, holder] = await Promise.all([
            tx.get<Appointment>([C.Appointments, input.appointmentId]),
            tx.get<Customer>([C.Customers, row.issuedToCustomerId]),
            tx.get<User>([C.Users, row.holderUserId]),
          ]);
          if (
            !visit ||
            !S.linked(customer, holder, row.issuedToCustomerId, now)
          )
            return null;
          return { resolve: row, seats: visit.seats, customer, now };
        }
        const customerId =
          input.customerId ?? CustomerId.forUser(uid, ports.hash);
        const customer = await tx.get<Customer>([C.Customers, customerId]);
        const self =
          input.prepaidAction === A.Wallet && input.customerId === null;
        // A registered client can open their wallet before their first visit.
        // Only a missing record qualifies. An existing one must still link.
        if (self && customer === null) return { emptyWallet: true };
        const holder = self
          ? actor
          : customer?.userId
            ? await tx.get<User>([C.Users, customer.userId])
            : null;
        if (
          !S.linked(customer, holder, customerId, now) ||
          !holder ||
          CustomerId.forUser(holder.id, ports.hash) !== customerId ||
          (!self && holder.id === uid)
        )
          return null;
        if (input.prepaidAction === A.Wallet) {
          const rows = await tx.query<PrepaidVoucher>({
            collection: [C.PrepaidVouchers],
            where: [
              {
                field: 'issuedToCustomerId',
                op: QueryOp.Eq,
                value: customerId,
              },
              {
                field: 'prepaidProduct',
                op: QueryOp.In,
                value: Tag.values(PrepaidProduct),
              },
            ],
            orderBy: [{ field: 'issuedAtUtcMs', descending: true }],
            startAfter: [
              input.afterStamp ?? UtcEpochMs.MAX,
              input.afterId ?? GiftVoucherId.of('first'),
            ],
            limit: PrepaidCall.PAGE + 1,
          });
          return { rows, customer, now, self };
        }
        const voucherId = digest(input.receipt);
        const entryId =
          input.prepaidAction === A.Sell
            ? voucherId
            : digest(input.refundReceipt);
        const [existing, sale, operation, refund] = await Promise.all([
          tx.get<PrepaidVoucher>([C.PrepaidVouchers, voucherId]),
          tx.get<PrepaidMovement>([C.PrepaidMovements, voucherId]),
          tx.get<{ readonly entryId: GiftVoucherId }>([
            C.PrepaidOperations,
            input.operationId,
          ]),
          input.prepaidAction === A.Refund
            ? tx.get<PrepaidMovement>([C.PrepaidMovements, entryId])
            : null,
        ]);
        const location =
          input.prepaidAction === A.Sell
            ? input.prepaidLocationId
            : sale?.prepaidLocationId;
        if (!location) return null;
        const [drawer, shop, service, matches, paper] = await Promise.all([
          tx.get<TillShift>(S.drawer(location)),
          input.prepaidAction === A.Sell
            ? tx.get<ShopLocation>([C.Locations, location])
            : null,
          input.prepaidAction === A.Sell && input.prepaidServiceId
            ? tx.get<Service>([C.Services, input.prepaidServiceId])
            : null,
          code && !existing
            ? tx.query<PrepaidVoucher>({
                collection: [C.PrepaidVouchers],
                where: [{ field: 'code', op: QueryOp.Eq, value: code }],
                orderBy: [],
                limit: 1,
              })
            : [],
          code && !existing
            ? tx.query<PrepaidVoucher>({
                collection: [C.GiftVouchers],
                where: [{ field: 'code', op: QueryOp.Eq, value: code }],
                orderBy: [],
                limit: 1,
              })
            : [],
        ]);
        if (matches.length || paper.length) return null;
        return {
          change: input,
          customer,
          now,
          actor: uid,
          existing,
          sale,
          operation: operation?.entryId ?? null,
          refund,
          shop,
          service,
          drawer,
          code,
          voucherId,
          entryId,
        };
      },
      (
        snapshot,
      ): Result<
        {
          readonly answer: PrepaidCall.Answer;
          readonly writes: readonly WriteOp[];
        },
        Failure
      > => {
        if (!snapshot) return Result.err(StaffEditError.forbidden());
        if (snapshot.emptyWallet !== undefined)
          return Result.ok({ answer: { items: [], more: false }, writes: [] });
        if (snapshot.resolve !== undefined)
          return S.resolve(
            snapshot.resolve,
            snapshot.customer,
            snapshot.seats,
            snapshot.now,
          );
        return snapshot.change !== undefined
          ? S.change(snapshot.change, snapshot)
          : S.wallet(
              snapshot.rows,
              snapshot.customer,
              snapshot.self,
              snapshot.now,
            );
      },
    );
    return result.ok ? Result.ok(result.value.answer) : result;
  };
