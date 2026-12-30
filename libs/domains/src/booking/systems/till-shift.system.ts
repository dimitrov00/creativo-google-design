import {
  ShiftReason,
  TillAction,
  TillShift,
  TillCall,
} from '@creativo/domains/booking/components';
import {
  PriceCents,
  UtcEpochMs,
  type UserId,
} from '@creativo/domains/foundation/primitives';
import { TillSystem } from './till.system';

function empty(scope: TillShift.Scope, openedAtUtcMs: UtcEpochMs): TillShift {
  return {
    locationId: scope.locationId,
    currency: scope.currency,
    revision: 0,
    changes: 0,
    lastCloseId: null,
    openedAtUtcMs,
    cashMovements: [],
    cashCents: PriceCents.ZERO,
    cardCents: PriceCents.ZERO,
    cashReceiptsCents: [],
    cardReceiptsCents: [],
    discountCents: PriceCents.ZERO,
    tipsCents: PriceCents.ZERO,
    redeemedCents: PriceCents.ZERO,
  };
}

function record(
  shift: TillShift,
  tender: typeof TillAction.Cash | typeof TillAction.Card,
  amount: PriceCents,
  refund: boolean,
) {
  const net = refund ? PriceCents.sub(PriceCents.ZERO, amount) : amount;
  const cash = tender === TillAction.Cash;
  return {
    cashCents: cash ? PriceCents.add(shift.cashCents, net) : shift.cashCents,
    cardCents: cash ? shift.cardCents : PriceCents.add(shift.cardCents, net),
    cashReceiptsCents: cash
      ? [...shift.cashReceiptsCents, net]
      : shift.cashReceiptsCents,
    cardReceiptsCents: cash
      ? shift.cardReceiptsCents
      : [...shift.cardReceiptsCents, net],
  };
}

function matches(scope: TillShift.Scope, row: TillShift.Scope): boolean {
  return row.locationId === scope.locationId && row.currency === scope.currency;
}

/** Sales remain separate from the physical count, including after close. */
function expectedCash(shift: TillShift): PriceCents {
  let total = shift.cashCents;
  for (const entry of shift.cashMovements) {
    total =
      entry.cashReason === TillShift.movement.Safe ||
      entry.cashReason === TillShift.movement.Expense
        ? PriceCents.sub(total, entry.amountCents)
        : PriceCents.add(total, entry.amountCents);
    if (!Number.isSafeInteger(total)) return total;
  }
  return total;
}
function usable(shift: TillShift): boolean {
  return TillShift.is(shift) && Number.isSafeInteger(expectedCash(shift));
}

function compare(
  shift: TillShift,
  actual: TillShift.Counts,
): TillShift.Comparison | null {
  if (
    !usable(shift) ||
    (shift.cashMovements.length && actual.countedCashCents < 0)
  )
    return null;
  const cashDifferenceCents = PriceCents.sub(
    actual.countedCashCents,
    expectedCash(shift),
  );
  const cardDifferenceCents = PriceCents.sub(
    actual.countedCardCents,
    shift.cardCents,
  );
  return Number.isSafeInteger(cashDifferenceCents) &&
    Number.isSafeInteger(cardDifferenceCents)
    ? { cashDifferenceCents, cardDifferenceCents }
    : null;
}

export const TillShiftSystem = {
  compare,
  expectedCash,
  cashOptions(shift: TillShift | null) {
    const { Float, Add, Safe, Expense } = TillShift.movement;
    if (shift && shift.cashMovements.length >= TillShift.movementLimit)
      return [];
    if (!shift?.changes) return [Float, Add];
    return expectedCash(shift) > 0 ? [Add, Safe, Expense] : [Add];
  },
  canMove(
    shift: TillShift | null,
    reason: TillShift.MovementReason,
    amount: PriceCents,
  ): boolean {
    return (
      amount > 0 &&
      TillShiftSystem.cashOptions(shift).some((option) => option === reason) &&
      ((reason !== TillShift.movement.Safe &&
        reason !== TillShift.movement.Expense) ||
        (shift !== null && amount <= expectedCash(shift)))
    );
  },
  move(
    current: TillShift | null,
    cmd: TillCall.Move,
    caller: UserId,
    now: UtcEpochMs,
  ) {
    const shift = current ?? empty(cmd, now);
    if (
      !TillCall.accepts(cmd) ||
      !usable(shift) ||
      !matches(shift, cmd) ||
      UtcEpochMs.compare(now, shift.openedAtUtcMs) < 0
    )
      return null;
    const prior = shift.cashMovements.find(
      (row) => row.operationId === cmd.operationId,
    );
    if (prior) {
      return prior.recordedBy === caller &&
        prior.amountCents === cmd.amountCents &&
        prior.cashReason === cmd.cashReason &&
        prior.revision === cmd.revision + 1
        ? { shift, replay: true }
        : null;
    }
    if (
      cmd.revision !== shift.revision ||
      !TillShiftSystem.canMove(shift, cmd.cashReason, cmd.amountCents)
    )
      return null;
    const revision = shift.revision + 1;
    const entry: TillShift.Movement = {
      operationId: cmd.operationId,
      revision,
      amountCents: cmd.amountCents,
      cashReason: cmd.cashReason,
      recordedBy: caller,
      recordedAtUtcMs: now,
    };
    const next = {
      ...shift,
      revision,
      changes: shift.changes + 1,
      openedAtUtcMs: shift.changes ? shift.openedAtUtcMs : now,
      cashMovements: [...shift.cashMovements, entry],
    };
    return usable(next) ? { shift: next, replay: false } : null;
  },
  /** Retail and prepaid movements change only their original external
   * tender. They do not generate or settle a service bill. */
  externalTender(
    current: TillShift | null,
    scope: TillShift.Scope,
    tender: typeof TillAction.Cash | typeof TillAction.Card,
    amount: PriceCents,
    refund: boolean,
    now: UtcEpochMs,
  ): TillShift | null {
    if (
      current &&
      (!TillShift.is(current) ||
        !matches(scope, current) ||
        UtcEpochMs.compare(now, current.openedAtUtcMs) < 0)
    )
      return null;
    const shift = current ?? empty(scope, now);
    if (!PriceCents.is(amount) || !amount) return null;
    const next = {
      locationId: scope.locationId,
      currency: scope.currency,
      openedAtUtcMs: shift.changes === 0 ? now : shift.openedAtUtcMs,
      revision: shift.revision + 1,
      changes: shift.changes + 1,
      lastCloseId: shift.lastCloseId,
      cashMovements: shift.cashMovements,
      ...record(shift, tender, amount, refund),
      tipsCents: shift.tipsCents,
      discountCents: shift.discountCents,
      redeemedCents: shift.redeemedCents,
    };
    return usable(next) ? next : null;
  },
  matches,
  /** A reversal belongs to the current register period even if its sale
   * happened last week. It always debits the original tender. */
  apply(
    current: TillShift | null,
    previous: TillCall.Entry | null,
    mark: TillCall.Entry,
  ): TillShift | null {
    if (current && (!TillShift.is(current) || !matches(mark, current)))
      return null;
    // The empty post-close drawer retains the close timestamp. A mark that
    // lost that race must be reviewed again against the current register.
    if (
      current &&
      UtcEpochMs.compare(mark.utcEpochMs, current.openedAtUtcMs) < 0
    )
      return null;
    const shift = current ?? empty(mark, mark.utcEpochMs);
    const sale = TillSystem.paid(mark);
    const paid = sale ? mark : previous;
    if (!TillSystem.paid(paid) || !matches(paid, mark)) return null;
    const adjust = sale ? PriceCents.add : PriceCents.sub;
    const amount = TillSystem.amount(mark);
    const next = {
      locationId: mark.locationId,
      currency: mark.currency,
      openedAtUtcMs:
        shift.changes === 0 ? mark.utcEpochMs : shift.openedAtUtcMs,
      revision: shift.revision + 1,
      changes: shift.changes + 1,
      lastCloseId: shift.lastCloseId,
      cashMovements: shift.cashMovements,
      ...record(shift, paid.tillAction, amount, !sale),
      discountCents: adjust(shift.discountCents, mark.discountCents),
      tipsCents: adjust(shift.tipsCents, mark.tipsCents),
      redeemedCents: adjust(shift.redeemedCents, mark.redeemedCents),
    };
    return usable(next) ? next : null;
  },
  balanced(delta: TillShift.Comparison): boolean {
    return delta.cashDifferenceCents === 0 && delta.cardDifferenceCents === 0;
  },
  isReplay(
    closed: TillShift.Closed,
    command: TillCall.Close,
    caller: UserId,
  ): boolean {
    return (
      closed.operationId === command.operationId &&
      closed.closedBy === caller &&
      closed.revision === command.revision &&
      matches(closed, command) &&
      closed.countedCashCents === command.countedCashCents &&
      closed.countedCardCents === command.countedCardCents &&
      closed.shiftReason === command.shiftReason
    );
  },
  close(
    current: TillShift,
    cmd: TillCall.Close,
    closedBy: UserId,
    closedAtUtcMs: UtcEpochMs,
  ): { readonly closed: TillShift.Closed; readonly next: TillShift } | null {
    if (
      !matches(current, cmd) ||
      !current.changes ||
      current.revision !== cmd.revision ||
      !Number.isSafeInteger(current.revision + 1) ||
      UtcEpochMs.compare(closedAtUtcMs, current.openedAtUtcMs) < 0
    )
      return null;
    const delta = compare(current, cmd);
    if (
      !delta ||
      TillShiftSystem.balanced(delta) !==
        (cmd.shiftReason === ShiftReason.Matched)
    )
      return null;
    const closed = {
      ...current,
      ...delta,
      closedBy,
      closedAtUtcMs,
      operationId: cmd.operationId,
      shiftReason: cmd.shiftReason,
      countedCashCents: cmd.countedCashCents,
      countedCardCents: cmd.countedCardCents,
    };
    return {
      closed,
      next: {
        ...empty(current, closedAtUtcMs),
        revision: current.revision + 1,
        lastCloseId: cmd.operationId,
      },
    };
  },
} as const;
