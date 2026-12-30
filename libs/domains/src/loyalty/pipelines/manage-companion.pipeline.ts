import { FlagName } from '@creativo/domains/contracts/components';
import { Collections } from '@creativo/domains/contracts/entities';
import {
  PipelineError,
  PipelineErrorCode,
  type RepositoryError,
} from '@creativo/domains/contracts/errors';
import type {
  ClockPorts,
  CommitPorts,
  FlagsPorts,
} from '@creativo/domains/contracts/ports';
import type { Customer } from '@creativo/domains/customers/entities';
import {
  CompanionRevisionId,
  Result,
} from '@creativo/domains/foundation/primitives';
import type { User } from '@creativo/domains/identity/entities';
import {
  CompanionAction,
  type CompanionCall,
} from '@creativo/domains/loyalty/components';
import type {
  CompanionRevision,
  LoyaltyAccount,
} from '@creativo/domains/loyalty/entities';
import {
  CompanionSystem,
  type CompanionCommand,
  RewardSettlementSystem,
} from '@creativo/domains/loyalty/systems';

type Snapshot = {
  readonly account: LoyaltyAccount | null;
  readonly head: CompanionRevision | null;
};

/** Read the verified account and shop rule in one snapshot. No account is ever written. */
export const manageCompanion =
  (ports: CommitPorts & ClockPorts & FlagsPorts) =>
  async (
    cmd: CompanionCommand,
  ): Promise<Result<CompanionCall.Answer, PipelineError | RepositoryError>> => {
    if (
      !ports.flagOn(FlagName.LoyaltyPoints) ||
      (cmd.companionAction === CompanionAction.Current &&
        !ports.flagOn(FlagName.LoyaltySelfView))
    )
      return Result.err(PipelineError.bare(PipelineErrorCode.Unavailable));
    const now = ports.nowUtcMs();
    return ports.commit<Snapshot | null, CompanionCall.Answer, PipelineError>(
      async (tx) => {
        const caller = await tx.get<User>([
          Collections.Users,
          cmd.callerUserId,
        ]);
        let account: LoyaltyAccount | null = null;
        if (cmd.companionAction === CompanionAction.Current) {
          const [customer, record] = await Promise.all([
            tx.get<Customer>([Collections.Customers, cmd.customerId]),
            tx.get<LoyaltyAccount>([
              Collections.LoyaltyAccounts,
              cmd.customerId,
            ]),
          ]);
          if (
            !RewardSettlementSystem.ownsWallet(
              cmd.customerId,
              cmd.callerUserId,
              customer,
              caller,
              record,
              now,
            )
          )
            return null;
          account = record;
        } else if (!CompanionSystem.canManage(cmd, caller, now)) return null;
        const head = await tx.get<CompanionRevision>([
          Collections.LoyaltyPolicies,
          CompanionRevisionId.HEAD,
        ]);
        return { account, head };
      },
      (read) =>
        read === null
          ? Result.err(PipelineError.bare(PipelineErrorCode.Unauthenticated))
          : CompanionSystem.decide(cmd, now, read.head, read.account),
    );
  };
