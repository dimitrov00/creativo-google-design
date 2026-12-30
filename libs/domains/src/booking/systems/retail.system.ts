import { RetailCall } from '@creativo/domains/booking/components';
import type { Appointment } from '@creativo/domains/booking/entities';
import { StaffCapability } from '@creativo/domains/team/primitives';
import {
  PriceCents,
  type UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { TillSystem } from './till.system';

export type RetailPlan = {
  readonly stock: RetailCall.Stock;
  readonly movement: RetailCall.Movement;
  readonly unitsReturned: number | null;
};
function sameScope(a: RetailCall.Scope, b: RetailCall.Scope): boolean {
  return a.locationId === b.locationId && a.currency === b.currency;
}
function reasonFor(input: RetailCall.Change) {
  const { action, reason } = RetailCall;
  switch (input.retailAction) {
    case action.Receive:
      return reason.Supply;
    case action.Sell:
      return reason.Sale;
    case action.Return:
      return reason.Return;
    case action.Adjust:
      return input.stockReason;
    case action.Count:
      return reason.Count;
    case action.Transfer:
      return reason.Outgoing;
    case action.Levels:
      return reason.Levels;
    case action.Order:
      return reason.Order;
    case action.Deliver:
      return reason.Deliver;
    case action.CancelOrder:
      return reason.CancelOrder;
  }
}
function total(units: number, unitCents: PriceCents): PriceCents | null {
  const result = PriceCents.of(Math.abs(units) * unitCents);
  return result.ok ? result.value : null;
}
function amount(movement: RetailCall.Movement): PriceCents | null {
  return total(movement.before - movement.after, movement.unitCents);
}
/** A service bill authorizes a retail sale in the same shop and currency.
 * The product journal never changes that bill, its tender or its tax records. */
export const RetailSystem = {
  sameScope,
  /** A barber's journal omits payment activity, even when a sale changed the shelf. */
  stockMovement(row: RetailCall.Movement): boolean {
    return (
      row.retailTender === null &&
      row.saleId === null &&
      RetailSystem.capability(row.retailAction) === StaffCapability.Inventory
    );
  },
  /** The desk may sell from available stock. Looking up a sale by receipt
   * is part of the returns workflow, separate from ordinary shelf inspection. */
  capability(
    action: RetailCall['retailAction'],
    lookup = false,
    stockOnly = false,
  ): StaffCapability | null {
    if (action === RetailCall.action.Inspect) {
      if (lookup) return StaffCapability.Refunds;
      return stockOnly ? StaffCapability.Inventory : null;
    }
    if (action === RetailCall.action.Sell) return null;
    return action === RetailCall.action.Return
      ? StaffCapability.Refunds
      : StaffCapability.Inventory;
  },
  /** A suggestion is actionable only with no open order for the SKU. */
  suggested(product: RetailCall.Product): number {
    return product.onOrder === 0 &&
      product.onHand <= product.reorderAt &&
      product.targetUnits > 0
      ? product.targetUnits - product.onHand
      : 0;
  },
  replenishment(products: readonly RetailCall.Product[]) {
    const rows = [];
    for (const product of products) {
      const suggested = RetailSystem.suggested(product);
      if (suggested || product.onOrder) rows.push({ ...product, suggested });
    }
    return rows;
  },
  amount,
  total,
  empty(scope: RetailCall.Scope): RetailCall.Stock {
    return {
      locationId: scope.locationId,
      currency: scope.currency,
      products: [],
      stockRevision: 0,
    };
  },
  /** The sending and receiving journals share an operation id. Stock sent
   * to a new SKU inherits the source price. An existing shop keeps its own. */
  incoming(
    destination: RetailCall.Stock,
    sent: RetailCall.Movement,
  ): RetailPlan | null {
    if (
      sent.retailAction !== RetailCall.action.Transfer ||
      sent.stockReason !== RetailCall.reason.Outgoing ||
      !RetailCall.movement(sent) ||
      !RetailCall.stock(destination) ||
      destination.locationId !== sent.otherLocationId ||
      destination.currency !== sent.currency
    )
      return null;
    const product = destination.products.find((row) => row.code === sent.code);
    if (!product && destination.products.length >= RetailCall.cap) return null;
    const before = product?.onHand ?? 0;
    const after = before + (sent.before - sent.after);
    const stockRevision = destination.stockRevision + 1;
    const fresh = {
      code: sent.code,
      onHand: after,
      unitCents: product?.unitCents ?? sent.unitCents,
      reorderAt: product?.reorderAt ?? 0,
      targetUnits: product?.targetUnits ?? 0,
      onOrder: product?.onOrder ?? 0,
      orderId: product?.orderId ?? null,
    };
    const products = product
      ? destination.products.map((row) => (row === product ? fresh : row))
      : [...destination.products, fresh];
    const stock = {
      locationId: destination.locationId,
      currency: destination.currency,
      stockRevision,
      products,
    };
    const movement = {
      ...sent,
      stockRevision,
      locationId: destination.locationId,
      otherLocationId: sent.locationId,
      stockReason: RetailCall.reason.Incoming,
      before,
      after,
      unitCents: fresh.unitCents,
      reorderAt: fresh.reorderAt,
      targetUnits: fresh.targetUnits,
      onOrder: fresh.onOrder,
    };
    return RetailCall.stock(stock) &&
      RetailCall.movement(movement) &&
      amount(movement) !== null
      ? { stock, movement, unitsReturned: null }
      : null;
  },
  decide(
    stock: RetailCall.Stock,
    input: RetailCall.Change,
    visit: Appointment | null,
    sale: RetailCall.Movement | null,
    previousReturns: number,
    at: UtcEpochMs,
  ): RetailPlan | null {
    const { action } = RetailCall;
    if (
      !RetailCall.accepts(input) ||
      !RetailCall.stock(stock) ||
      !sameScope(stock, input) ||
      stock.stockRevision !== input.expectedRevision ||
      !Number.isSafeInteger(stock.stockRevision + 1)
    )
      return null;
    const product = stock.products.find((row) => row.code === input.code);
    const before = product?.onHand ?? 0;
    const unit =
      input.retailAction === action.Receive
        ? input.unitCents
        : product?.unitCents;
    if (!unit || (!product && stock.products.length >= RetailCall.cap))
      return null;
    let after = before + input.units;
    let reorderAt = product?.reorderAt ?? 0;
    let targetUnits = product?.targetUnits ?? 0;
    let onOrder = product?.onOrder ?? 0;
    let orderId = product?.orderId ?? null;
    let movementOrderId: RetailCall.Product['orderId'] = null;
    let movementPrice = unit;
    let retailTender: RetailCall.Tender | null = null;
    let unitsReturned: number | null = null;
    switch (input.retailAction) {
      case action.Sell: {
        const bill = visit && TillSystem.price(visit);
        if (
          !bill ||
          bill.appointmentId !== input.appointmentId ||
          bill.visitRevision !== input.visitRevision ||
          bill.visitWriteOperationId !== input.visitWriteOperationId ||
          !sameScope(bill, input)
        )
          return null;
        after = before - input.units;
        retailTender = input.retailTender;
        break;
      }
      case action.Return: {
        if (
          !sale ||
          !RetailCall.movement(sale) ||
          sale.retailAction !== action.Sell ||
          sale.operationId !== input.saleId ||
          !sameScope(sale, input) ||
          sale.code !== input.code ||
          !Number.isSafeInteger(previousReturns) ||
          previousReturns < 0 ||
          previousReturns + input.units > sale.before - sale.after
        )
          return null;
        unitsReturned = previousReturns + input.units;
        // A later delivery may have changed the selling price.
        movementPrice = sale.unitCents;
        retailTender = sale.retailTender;
        break;
      }
      case action.Transfer:
        after = before - input.units;
        break;
      case action.Count:
        after = input.units;
        break;
      case action.Levels:
        after = before;
        reorderAt = input.reorderAt;
        targetUnits = input.units;
        break;
      case action.Order:
        if (orderId || before + input.units > 99999) return null;
        after = before;
        orderId = input.operationId;
        movementOrderId = orderId;
        onOrder = input.units;
        break;
      case action.Deliver:
      case action.CancelOrder:
        if (orderId !== input.orderId || input.units > onOrder) return null;
        movementOrderId = orderId;
        if (input.retailAction === action.CancelOrder) {
          if (input.units !== onOrder) return null;
          after = before;
        }
        onOrder -= input.units;
        if (!onOrder) orderId = null;
        break;
      case action.Receive:
        if (orderId) return null;
        break;
      case action.Adjust:
        break;
    }
    if (after < 0 || after + onOrder > 99999 || !Number.isSafeInteger(after))
      return null;
    const fresh = {
      code: input.code,
      onHand: after,
      unitCents: unit,
      reorderAt,
      targetUnits,
      onOrder,
      orderId,
    };
    const products = product
      ? stock.products.map((row) => (row === product ? fresh : row))
      : [...stock.products, fresh];
    const stockRevision = stock.stockRevision + 1;
    const movement: RetailCall.Movement = {
      locationId: stock.locationId,
      currency: stock.currency,
      retailAction: input.retailAction,
      otherLocationId:
        input.retailAction === action.Transfer ? input.destinationId : null,
      operationId: input.operationId,
      stockRevision,
      code: input.code,
      unitCents: movementPrice,
      before,
      after,
      stockReason: reasonFor(input),
      orderId: movementOrderId,
      onOrder,
      reorderAt,
      targetUnits,
      saleId: input.retailAction === action.Return ? input.saleId : null,
      recordedAtUtcMs: at,
      retailTender,
    };
    if (amount(movement) === null) return null;
    return {
      stock: {
        locationId: stock.locationId,
        currency: stock.currency,
        stockRevision,
        products,
      },
      movement,
      unitsReturned,
    };
  },
} as const;
