import { WriteOp } from '@creativo/domains/contracts/components';
import { Collections } from '@creativo/domains/contracts/entities';
import {
  PipelineError,
  PipelineErrorCode,
} from '@creativo/domains/contracts/errors';
import {
  CompanionRevisionId,
  Result,
  type UserId,
  type UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import {
  AccountLifecycle,
  Registration,
  Role,
} from '@creativo/domains/identity/components';
import type { User } from '@creativo/domains/identity/entities';
import {
  CompanionAction,
  type CompanionCall,
  CompanionSettings,
  CompanionMode,
  CompanionStyle,
} from '@creativo/domains/loyalty/components';
import type {
  CompanionRevision,
  LoyaltyAccountMeta,
} from '@creativo/domains/loyalty/entities';

export type CompanionCommand = CompanionCall & {
  readonly callerUserId: UserId;
  readonly callerRoles: readonly Role[];
};

type Plan = CompanionCall.Answer & { readonly writes: readonly WriteOp[] };
const initial: CompanionCall.Settings = {
  version: 0,
  companionMode: CompanionMode.Automatic,
  fixedStyle: CompanionStyle.Awake,
  awake: 1,
  styled: 100,
  dapper: 500,
  golden: 1000,
};

/** Keep only editor fields. The revision key, publisher and time stay on the server. */
function settings(
  row: CompanionRevision | CompanionCall.Publish,
): CompanionCall.Settings {
  const { version, companionMode, fixedStyle, awake, styled, dapper, golden } =
    row;
  return { version, companionMode, fixedStyle, awake, styled, dapper, golden };
}

function shopAdmin(roles: readonly Role[]): boolean {
  return roles.includes(Role.Admin) && !roles.includes(Role.Sysadmin);
}

export const CompanionSystem = {
  initial,
  canManage(
    cmd: CompanionCommand,
    caller: User | null,
    now: UtcEpochMs,
  ): boolean {
    return (
      !!caller &&
      caller.id === cmd.callerUserId &&
      Registration.isRegistered(caller) &&
      !AccountLifecycle.isBlockedAt(caller, now) &&
      shopAdmin(caller.roles) &&
      shopAdmin(cmd.callerRoles)
    );
  },

  /** Spending points leaves appearance unchanged. Off and fixed modes preserve the shop's thresholds. */
  current(
    rule: CompanionCall.Settings,
    account: Pick<LoyaltyAccountMeta, 'lifetimeEarned'>,
  ): CompanionStyle | null {
    if (rule.companionMode === CompanionMode.Off) return null;
    if (rule.companionMode === CompanionMode.Fixed) return rule.fixedStyle;
    if (account.lifetimeEarned >= rule.golden) return CompanionStyle.Golden;
    if (account.lifetimeEarned >= rule.dapper) return CompanionStyle.Dapper;
    if (account.lifetimeEarned >= rule.styled) return CompanionStyle.Styled;
    if (account.lifetimeEarned >= rule.awake) return CompanionStyle.Awake;
    return CompanionStyle.Sleeping;
  },

  decide(
    cmd: CompanionCommand,
    now: UtcEpochMs,
    head: CompanionRevision | null,
    account: Pick<LoyaltyAccountMeta, 'lifetimeEarned'> | null,
  ): Result<Plan, PipelineError> {
    const { companionAction } = cmd;
    const active = head ?? initial;
    if (companionAction === CompanionAction.Current) {
      if (!account)
        return Result.err(
          PipelineError.bare(PipelineErrorCode.Unauthenticated),
        );
      return Result.ok({
        companionAction,
        companionStyle: CompanionSystem.current(active, account),
        writes: [],
      });
    }
    const saved = head ? settings(head) : initial;
    if (companionAction === CompanionAction.Inspect)
      return Result.ok({ companionAction, ...saved, writes: [] });
    if (!CompanionSettings.is(cmd) || cmd.version >= Number.MAX_SAFE_INTEGER)
      return Result.err(PipelineError.bare(PipelineErrorCode.InvalidRequest));
    if (cmd.version !== saved.version)
      return Result.err(PipelineError.bare(PipelineErrorCode.CatalogChanged));
    const next = { ...settings(cmd), version: saved.version + 1 };
    const body = {
      ...next,
      publishedBy: cmd.callerUserId,
      publishedAtUtcMs: now,
    };
    return Result.ok({
      companionAction,
      ...next,
      writes: [
        WriteOp.create(
          [
            Collections.LoyaltyPolicies,
            CompanionRevisionId.revision(next.version),
          ],
          body,
        ),
        WriteOp.set(
          [Collections.LoyaltyPolicies, CompanionRevisionId.HEAD],
          body,
        ),
      ],
    });
  },
} as const;
