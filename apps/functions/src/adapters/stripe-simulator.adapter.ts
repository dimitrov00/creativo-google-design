import { Timestamp, type Firestore } from 'firebase-admin/firestore';
import {
  DepositCheckout,
  type DepositLookup,
  DepositObservation,
  DepositProvider,
  DepositProviderState as State,
  DepositSimulation as Action,
} from '@creativo/domains/booking/components';
import type { DepositProviderPorts } from '@creativo/domains/booking/ports';
import { Collections } from '@creativo/domains/contracts/entities';
import { RepositoryError } from '@creativo/domains/contracts/errors';
import {
  Currency,
  OperationId,
  PriceCents,
  Result,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';

import { localDepositConfig } from './stripe-local.adapter';

const invalid = () => Result.err(RepositoryError.malformed(null, 'deposit'));
const simulator = DepositProvider.Simulator;

function identity(terms: DepositCheckout): DepositLookup {
  const { attemptId, currency, amountCents, expiresAtUtcMs } = terms;
  return {
    attemptId,
    currency,
    amountCents,
    expiresAtUtcMs,
    depositProvider: simulator,
    sessionId: OperationId.of('sim_' + attemptId),
  };
}

/** Supplier emulator: the isolated Firestore record is shared by independent
 * local Functions workers. It has no reference to bookings or identities. */
export function simulatedDeposits(db: Firestore): DepositProviderPorts | null {
  if (localDepositConfig()?.mode !== simulator) return null;
  const transact = async (
    input: DepositCheckout,
    lookup: DepositLookup | null,
    action: Action | null,
    target: PriceCents | null,
  ): Promise<Result<DepositObservation, RepositoryError>> => {
    if (!DepositCheckout.is(input) || input.currency !== Currency.EUR)
      return invalid();
    const key = identity(input);
    if (
      lookup &&
      (lookup.depositProvider !== simulator ||
        lookup.sessionId !== key.sessionId)
    )
      return invalid();
    try {
      const ref = db
        .collection(Collections.DepositSimulator)
        .doc(key.attemptId);
      return await db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        const now = UtcEpochMs.of(Timestamp.now().toMillis());
        if (!now.ok) return invalid();
        let row: DepositObservation;
        if (!snap.exists) {
          if (lookup) return invalid();
          // A worker can lose its lease before its first supplier write.
          // Replaying the original terms must not restart that clock.
          row = {
            ...key,
            checkoutUrl: null,
            paidCents: PriceCents.ZERO,
            refundedCents: PriceCents.ZERO,
            providerState:
              UtcEpochMs.compare(now.value, key.expiresAtUtcMs) >= 0
                ? State.Expired
                : State.Open,
            paidAtUtcMs: null,
          };
          tx.create(ref, row);
          return Result.ok(row);
        }
        const stored: unknown = snap.data();
        if (
          !DepositObservation.is(stored) ||
          stored.depositProvider !== simulator ||
          stored.sessionId !== key.sessionId ||
          !DepositCheckout.matches(stored, key) ||
          stored.checkoutUrl !== null
        )
          return invalid();
        row = stored;
        if (
          row.providerState === State.Open &&
          (action === Action.Expire ||
            UtcEpochMs.compare(now.value, row.expiresAtUtcMs) >= 0)
        ) {
          row = { ...row, providerState: State.Expired };
        } else if (action === Action.Pay && row.providerState === State.Open) {
          row = {
            ...row,
            paidCents: row.amountCents,
            paidAtUtcMs: now.value,
            providerState: State.Paid,
          };
        } else if (
          action === Action.Dispute &&
          (row.providerState === State.Paid ||
            row.providerState === State.PartiallyRefunded)
        ) {
          row = { ...row, providerState: State.Disputed };
        } else if (
          action === Action.Resolve &&
          row.providerState === State.Disputed
        ) {
          // A won dispute releases the original credit. Never recapture,
          // restamp or restore money already returned to the customer.
          if (
            row.paidCents !== row.amountCents ||
            row.refundedCents >= row.paidCents
          )
            return invalid();
          row = {
            ...row,
            providerState:
              row.refundedCents === 0 ? State.Paid : State.PartiallyRefunded,
          };
        } else if (target !== null) {
          if (!PriceCents.is(target) || target <= 0 || target > row.paidCents)
            return invalid();
          if (
            target > row.refundedCents &&
            (row.providerState === State.Paid ||
              row.providerState === State.PartiallyRefunded)
          )
            row = {
              ...row,
              refundedCents: target,
              providerState:
                target === row.paidCents
                  ? State.Refunded
                  : State.PartiallyRefunded,
            };
        }
        if (row !== stored) tx.set(ref, row);
        return Result.ok(row);
      });
    } catch {
      return Result.err(RepositoryError.unavailable());
    }
  };
  return {
    depositProvider: simulator,
    createDepositCheckout: (input) => transact(input, null, null, null),
    readDepositCheckout: (input) => transact(input, input, null, null),
    expireDepositCheckout: (input) =>
      transact(input, input, Action.Expire, null),
    refundDeposit: (input, target) => transact(input, input, null, target),
    simulateDeposit: (input, action) => transact(input, input, action, null),
  };
}
