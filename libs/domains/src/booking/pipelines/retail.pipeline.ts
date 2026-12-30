import {
  RetailCall,
  type TillShift,
} from '@creativo/domains/booking/components';
import { BookingError, StaffEditError } from '@creativo/domains/booking/errors';
import {
  RetailSystem,
  TillShiftSystem,
} from '@creativo/domains/booking/systems';
import { WriteOp } from '@creativo/domains/contracts/components';
import {
  Collections,
  Subcollections,
} from '@creativo/domains/contracts/entities';
import type {
  CommitPorts,
  ClockPorts,
  HashPorts,
} from '@creativo/domains/contracts/ports';
import {
  Result,
  type ClientOperationId,
  type Currency,
  type UserId,
} from '@creativo/domains/foundation/primitives';
import { Roles } from '@creativo/domains/identity/components';
import type { ShopLocation } from '@creativo/domains/scheduling/entities';
import { LocationStatus } from '@creativo/domains/scheduling/components';
import { readAppointment } from './booking-read-set.pipeline';
import { readTillAccess } from './till-access.pipeline';

export type ManageRetailCommand = {
  readonly input: RetailCall;
  readonly callerUserId: UserId | null;
  readonly callerRoles: readonly string[];
};
type Receipt = RetailCall.Movement & {
  readonly id: ClientOperationId;
  readonly intentDigest: string;
  readonly drawerRevision: number | null;
};
type Stock = RetailCall.Stock & { readonly id: Currency };
type Balance = {
  readonly id: ClientOperationId;
  readonly unitsReturned: number;
};
type Decision = RetailCall.Answer & { readonly writes: readonly WriteOp[] };
type Refusal =
  ReturnType<typeof StaffEditError.forbidden> | BookingError.InvalidInput;

function publicReceipt(entry: Receipt): RetailCall.Movement {
  const {
    id: _id,
    intentDigest: _digest,
    drawerRevision: _drawer,
    ...movement
  } = entry;
  return movement;
}
function valid(entry: Receipt, scope: RetailCall.Scope) {
  return (
    entry.id === entry.operationId &&
    RetailCall.movement(entry) &&
    RetailSystem.sameScope(entry, scope) &&
    typeof entry.intentDigest === 'string' &&
    (entry.retailTender === null
      ? entry.drawerRevision === null
      : entry.drawerRevision !== null &&
        Number.isSafeInteger(entry.drawerRevision) &&
        entry.drawerRevision > 0) &&
    Object.keys(publicReceipt(entry)).length === 18
  );
}

/** One bounded stock list per location and currency. Every movement and
 * its idempotency digest are immutable. No visit or staff identifiers are
 * copied to the journal. Return balances are in the same transaction. */
export const manageRetail =
  (ports: CommitPorts & ClockPorts & HashPorts) =>
  async ({ input, callerUserId, callerRoles }: ManageRetailCommand) => {
    const { action } = RetailCall;
    const stockOnly = Roles.stockOnly(callerRoles);
    if (!callerUserId || (!stockOnly && !Roles.mayReconcile(callerRoles)))
      return Result.err(StaffEditError.forbidden());
    if (!RetailCall.accepts(input))
      return Result.err(BookingError.invalidInput('retail'));
    const { locationId, currency, operationId, retailAction } = input;
    const stockPath = [
      Collections.TillShifts,
      locationId,
      Subcollections.RetailStock,
      currency,
    ];
    const movements = [...stockPath, Subcollections.RetailMovements];
    const balances = [...stockPath, Subcollections.RetailReturns];
    const drawerPath = [
      Collections.TillShifts,
      locationId,
      Subcollections.TillDrawers,
      currency,
    ];
    const destinationId =
      input.retailAction === action.Transfer ? input.destinationId : null;
    const destinationPath = destinationId
      ? [
          Collections.TillShifts,
          destinationId,
          Subcollections.RetailStock,
          currency,
        ]
      : null;
    const saleId =
      input.retailAction === action.Return ||
      input.retailAction === action.Inspect
        ? input.saleId
        : null;
    const at = ports.nowUtcMs();
    const digest = ports.hash(
      JSON.stringify([
        callerUserId,
        ...Object.entries(input).sort(([a], [b]) =>
          a < b ? -1 : a > b ? 1 : 0,
        ),
      ]),
    );
    const committed = await ports.commit(
      async (tx) => {
        const capability = RetailSystem.capability(
          retailAction,
          saleId !== null,
          stockOnly,
        );
        if (
          !(await readTillAccess(
            tx,
            callerUserId,
            ports.nowUtcMs(),
            capability,
            stockOnly,
          ))
        )
          return null;
        const [shop, stock, prior, recent, visit, sale, balance, drawer] =
          await Promise.all([
            tx.get<ShopLocation>([Collections.Locations, locationId]),
            tx.get<Stock>(stockPath),
            retailAction !== action.Inspect
              ? tx.get<Receipt>([...movements, operationId])
              : null,
            tx.query<Receipt>({
              collection: movements,
              where: [],
              orderBy: [{ field: 'stockRevision', descending: true }],
              limit: RetailCall.recent,
            }),
            input.retailAction === action.Sell
              ? readAppointment(tx, input.appointmentId)
              : null,
            saleId ? tx.get<Receipt>([...movements, saleId]) : null,
            input.retailAction === action.Return
              ? tx.get<Balance>([...balances, input.saleId])
              : null,
            retailAction === action.Sell || retailAction === action.Return
              ? tx.get<TillShift>(drawerPath)
              : null,
          ]);
        const destination =
          destinationPath && destinationId && !prior
            ? await Promise.all([
                tx.get<ShopLocation>([Collections.Locations, destinationId]),
                tx.get<Stock>(destinationPath),
                tx.query<Receipt>({
                  collection: [
                    ...destinationPath,
                    Subcollections.RetailMovements,
                  ],
                  where: [],
                  orderBy: [{ field: 'stockRevision', descending: true }],
                  limit: 1,
                }),
              ])
            : null;
        return {
          shop,
          stock,
          prior,
          recent,
          visit,
          sale,
          balance,
          drawer,
          destination,
        };
      },
      (snapshot): Result<Decision, Refusal> => {
        if (!snapshot) return Result.err(StaffEditError.forbidden());
        const invalid = Result.err(BookingError.invalidInput('retail'));
        const { shop, stock, prior, recent, visit, sale, balance, drawer } =
          snapshot;
        if (
          !shop ||
          shop.locationStatus !== LocationStatus.Active ||
          (stock &&
            (!RetailCall.stock(stock) ||
              stock.id !== currency ||
              !RetailSystem.sameScope(stock, input)))
        )
          return invalid;
        const { stockRevision, products } = stock ?? RetailSystem.empty(input);
        if (
          recent.length !== Math.min(stockRevision, RetailCall.recent) ||
          recent.some(
            (entry, i) =>
              !valid(entry, input) || entry.stockRevision !== stockRevision - i,
          )
        )
          return invalid;
        const rows = recent.map(publicReceipt);
        if (input.retailAction === action.Inspect && saleId) {
          if (
            !sale ||
            !valid(sale, input) ||
            sale.retailAction !== action.Sell ||
            sale.operationId !== saleId ||
            sale.stockRevision > stockRevision
          )
            return invalid;
          return Result.ok({
            locationId,
            currency,
            stockRevision,
            products,
            movements: [publicReceipt(sale)],
            writes: [],
          });
        }
        if (
          prior &&
          (!valid(prior, input) ||
            prior.intentDigest !== digest ||
            prior.stockRevision > stockRevision)
        )
          return invalid;
        if (input.retailAction === action.Inspect || prior)
          return Result.ok({
            locationId,
            currency,
            stockRevision,
            products,
            movements: rows,
            writes: [],
          });
        if (
          input.retailAction === action.Return &&
          (!balance ||
            balance.id !== input.saleId ||
            !sale ||
            !valid(sale, input))
        )
          return invalid;
        const result = RetailSystem.decide(
          { locationId, currency, stockRevision, products },
          input,
          visit,
          sale,
          balance?.unitsReturned ?? 0,
          at,
        );
        if (!result) return invalid;
        const writes: WriteOp[] = [WriteOp.set(stockPath, result.stock)];
        if (input.retailAction === action.Transfer) {
          if (!snapshot.destination || !destinationPath) return invalid;
          const [to, shelf, latest] = snapshot.destination;
          if (
            !to ||
            to.id !== input.destinationId ||
            to.locationStatus !== LocationStatus.Active
          )
            return invalid;
          const receiving =
            shelf ?? RetailSystem.empty({ locationId: to.id, currency });
          const head = latest[0];
          if (
            (shelf && shelf.id !== currency) ||
            (head
              ? !valid(head, receiving) ||
                head.stockRevision !== receiving.stockRevision
              : receiving.stockRevision !== 0)
          )
            return invalid;
          const incoming = RetailSystem.incoming(receiving, result.movement);
          if (!incoming) return invalid;
          writes.push(
            WriteOp.set(destinationPath, incoming.stock),
            WriteOp.create(
              [...destinationPath, Subcollections.RetailMovements, operationId],
              {
                ...incoming.movement,
                intentDigest: digest,
                drawerRevision: null,
              },
            ),
          );
        }
        let drawerRevision: number | null = null;
        if (
          input.retailAction === action.Sell ||
          input.retailAction === action.Return
        ) {
          const { retailTender } = result.movement;
          const amount = RetailSystem.amount(result.movement);
          if (!retailTender || !amount) return invalid;
          const shift = TillShiftSystem.externalTender(
            drawer,
            input,
            retailTender,
            amount,
            input.retailAction === action.Return,
            at,
          );
          if (!shift) return invalid;
          drawerRevision = shift.revision;
          writes.push(WriteOp.set(drawerPath, shift));
        }
        writes.push(
          WriteOp.create([...movements, operationId], {
            ...result.movement,
            intentDigest: digest,
            drawerRevision,
          }),
        );
        if (input.retailAction === action.Sell)
          writes.push(
            WriteOp.create([...balances, operationId], { unitsReturned: 0 }),
          );
        if (input.retailAction === action.Return)
          writes.push(
            WriteOp.set([...balances, input.saleId], {
              unitsReturned: result.unitsReturned,
            }),
          );
        return Result.ok({
          ...result.stock,
          movements: [result.movement, ...rows].slice(0, RetailCall.recent),
          writes,
        });
      },
    );
    if (!committed.ok) return committed;
    const { stockRevision, products, movements: rows } = committed.value;
    return Result.ok({
      locationId,
      currency,
      stockRevision,
      products,
      movements: stockOnly ? rows.filter(RetailSystem.stockMovement) : rows,
    });
  };
