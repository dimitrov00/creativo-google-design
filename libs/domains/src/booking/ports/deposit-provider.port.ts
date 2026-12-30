import type {
  DepositCheckout,
  DepositLookup,
  DepositObservation,
  DepositProvider,
  DepositSimulation,
} from '@creativo/domains/booking/components';
import type { RepositoryError } from '@creativo/domains/contracts/errors';
import type {
  PriceCents,
  Result,
} from '@creativo/domains/foundation/primitives';

type Response = Promise<Result<DepositObservation, RepositoryError>>;
export type CreateDepositCheckout = (input: DepositCheckout) => Response;
export type ReadDepositCheckout = (input: DepositLookup) => Response;
export type ExpireDepositCheckout = (input: DepositLookup) => Response;
/** Target total returned against this one charge, including prior refunds.
 * A fresh, explicit admin retry following a confirmed provider failure
 * supplies its immutable request revision. All other calls supply null. */
export type RefundDeposit = (
  input: DepositLookup,
  amountCents: PriceCents,
  retryRevision: number | null,
) => Response;
export type SimulateDeposit = (
  input: DepositLookup,
  action: DepositSimulation,
) => Response;

export type DepositProviderPorts = {
  readonly depositProvider: DepositProvider;
  readonly createDepositCheckout: CreateDepositCheckout;
  readonly readDepositCheckout: ReadDepositCheckout;
  readonly expireDepositCheckout: ExpireDepositCheckout;
  readonly refundDeposit: RefundDeposit;
  readonly simulateDeposit: SimulateDeposit;
};
