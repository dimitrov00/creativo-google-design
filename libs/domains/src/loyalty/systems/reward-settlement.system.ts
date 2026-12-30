import { WriteOp } from '@creativo/domains/contracts/components';
import { Collections } from '@creativo/domains/contracts/entities';
import {
  PipelineError,
  PipelineErrorCode,
  RepositoryError,
} from '@creativo/domains/contracts/errors';
import type { Customer } from '@creativo/domains/customers/entities';
import {
  AdjustmentId,
  CorrelationId,
  CouponGrantId,
  CouponId,
  CustomerId,
  JournalEntryId,
  RedemptionId,
  Result,
  RewardId,
  type UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { ErasureStatus } from '@creativo/domains/governance/components';
import {
  AccountLifecycle,
  Actor,
  Registration,
  Role,
  SystemSource,
} from '@creativo/domains/identity/components';
import type { User } from '@creativo/domains/identity/entities';
import {
  CouponExpiry,
  CouponStatus,
  CouponValue,
  DiscountMethod,
  GrantCapacity,
  GrantCapacityTerms,
  GrantExpiry,
  GrantExpiryTerms,
  GrantLifecycle,
  GrantRefFields,
  JournalEffect,
  JournalEffectRecord,
  JournalSourceRecord,
  JournalSource,
  JournalSystemJob,
  JournalVisibility,
  LabelCode,
  Points,
  RedeemProblem,
  RedemptionOp,
  RedemptionRecord,
  RewardGrant,
  RewardRef,
  type RewardWalletCall,
} from '@creativo/domains/loyalty/components';
import type {
  Coupon,
  CouponGrant,
  ExpiringCouponPurchase,
  PurchasedCouponGrant,
  JournalEntry,
  LoyaltyAccount,
  RewardCatalogItem,
} from '@creativo/domains/loyalty/entities';
import { PointsError } from '@creativo/domains/loyalty/errors';
import { GrantStatus } from '@creativo/domains/loyalty/primitives';
import { CouponGrantSystem } from './coupon-grant.system';
import type { AwardMoment } from './points-award.system';
import { RewardSystem } from './reward.system';

/**
 * One purchase intent, retained across retries and its eventual disposition.
 * beforeSeq is the account sequence the offer was displayed against. The two
 * immutable receipts occupy the following two slots. A second device seeing
 * that same offer cannot debit a different pair after a transaction retry.
 */
export type RewardOrder = {
  readonly customerId: CustomerId;
  readonly rewardId: RewardId;
  readonly couponId: CouponId;
  readonly redemptionId: RedemptionId;
  readonly beforeSeq: number;
  readonly cost: Points;
};

export type RewardRequest = RewardOrder &
  (
    | {
        readonly redemptionOp: typeof RedemptionOp.Redeemed;
        readonly callerUserId: UserId;
      }
    | {
        readonly redemptionOp: typeof RedemptionOp.Reversed;
        readonly callerUserId: UserId;
        readonly callerRoles: readonly Role[];
      }
    | { readonly redemptionOp: typeof RedemptionOp.Expired }
  );

export type RewardReads = {
  readonly customer: Customer | null;
  readonly caller: User | null;
  readonly account: LoyaltyAccount | null;
  readonly reward: RewardCatalogItem | null;
  readonly coupon: Coupon | null;
  readonly grant: CouponGrant | null;
  readonly debit: JournalEntry | null;
  readonly receipt: JournalEntry | null;
  readonly history: readonly JournalEntry[];
};

export type RewardResult = {
  readonly grantId: CouponGrantId;
  readonly grantStatus: GrantStatus;
  readonly balance: number;
  readonly replay: boolean;
};

export type RewardFailure = PipelineError | PointsError | RepositoryError;
type Decision = Result<
  RewardResult & { readonly writes: readonly WriteOp[] },
  RewardFailure
>;

function refuse(
  code: PipelineErrorCode = PipelineErrorCode.InvalidRequest,
): Decision {
  return Result.err(PipelineError.bare(code));
}

function integer(n: number): boolean {
  return Number.isSafeInteger(n) && n >= 0;
}

function sound(account: LoyaltyAccount, customerId: CustomerId): boolean {
  return (
    account.id === customerId &&
    account.customerId === customerId &&
    integer(account.seq) &&
    integer(account.seq + 2) &&
    integer(account.version) &&
    integer(account.version + 1) &&
    integer(account.lifetimeEarned) &&
    integer(account.lifetimeSpent) &&
    Number.isSafeInteger(account.lifetimeAdjusted) &&
    Number.isSafeInteger(account.balance) &&
    account.balance ===
      account.lifetimeEarned + account.lifetimeAdjusted - account.lifetimeSpent
  );
}

function paidCouponTerms(
  coupon: Coupon,
  now: UtcEpochMs,
): GrantExpiryTerms | null {
  if (
    coupon.code !== null ||
    coupon.couponStatus !== CouponStatus.Enabled ||
    (coupon.usageLimit !== null && coupon.usageLimit !== 1)
  )
    return null;
  switch (coupon.discountMethod) {
    case DiscountMethod.PercentOff:
      if (
        !CouponValue.percentOff(coupon.discountPercent).ok ||
        coupon.discountPercent <= 0
      )
        return null;
      break;
    case DiscountMethod.FixedAmount:
      if (!integer(coupon.discountAmountCents) || !coupon.discountAmountCents)
        return null;
      break;
    // A grant currently discounts the entire bill. A free service needs a seat.
    case DiscountMethod.FreeService:
    default:
      return null;
  }
  let expiry: GrantExpiryTerms;
  switch (coupon.couponExpiry) {
    case CouponExpiry.Days:
      if (!integer(coupon.expiryDays) || !coupon.expiryDays) return null;
      expiry = GrantExpiryTerms.at(UtcEpochMs.plusDays(now, coupon.expiryDays));
      if (!Number.isSafeInteger(expiry.grantExpiresAtUtcMs)) return null;
      break;
    case CouponExpiry.FixedDate:
      if (
        !Number.isSafeInteger(coupon.expiresAtUtcMs) ||
        UtcEpochMs.compare(now, coupon.expiresAtUtcMs) > 0
      )
        return null;
      expiry = GrantExpiryTerms.at(coupon.expiresAtUtcMs);
      break;
    case CouponExpiry.Never:
      expiry = GrantExpiryTerms.none();
      break;
    default:
      return null;
  }
  return expiry;
}

function validLimits(reward: RewardCatalogItem): boolean {
  return (
    integer(reward.redeemedCount) &&
    integer(reward.redeemedCount + 1) &&
    [
      reward.perClientLimitCount,
      reward.perClientLimitWindowDays,
      reward.totalLimit,
    ].every((limit) => limit === null || (integer(limit) && limit > 0)) &&
    (reward.perClientLimitCount === null) ===
      (reward.perClientLimitWindowDays === null)
  );
}

/** One coupon, one use. A partially used multi-use grant has no agreed refund price. */
function issue(
  order: RewardOrder,
  coupon: Coupon,
  holderUserId: UserId,
  grantId: CouponGrantId,
  now: UtcEpochMs,
): PurchasedCouponGrant | null {
  const expiry = paidCouponTerms(coupon, now);
  if (!expiry || coupon.id !== order.couponId) return null;
  return {
    id: grantId,
    couponId: coupon.id,
    customerId: order.customerId,
    holderUserId,
    grantedAtUtcMs: now,
    rewardReceiptId: JournalEntryId.forEntry(
      order.customerId,
      order.beforeSeq + 2,
    ),
    ...(expiry.grantExpiry === GrantExpiry.ExpiresAt
      ? { rewardCheckAtUtcMs: expiry.grantExpiresAtUtcMs }
      : {}),
    ...CouponValue.sliceOf(coupon),
    ...GrantLifecycle.active(GrantCapacityTerms.singleUse(), expiry),
  };
}

function recent(entries: readonly JournalEntry[]): readonly RedemptionRecord[] {
  const purchases = new Map<RedemptionId, RedemptionRecord>();
  const voided = new Set<RedemptionId>();
  for (const row of entries) {
    if (row.journalEffect !== JournalEffect.Redemption) continue;
    if (row.redemptionOp === RedemptionOp.Redeemed) {
      purchases.set(
        row.redemptionId,
        RedemptionRecord.of(row.redeemedRewardId, row.localDate),
      );
    } else if (
      row.redemptionOp === RedemptionOp.Reversed &&
      row.reverses !== null
    ) {
      voided.add(row.redemptionId);
    }
  }
  for (const id of voided) purchases.delete(id);
  return [...purchases.values()];
}

/** Both halves must describe this exact issue, including its original price. */
function matchesOrder(
  order: RewardOrder,
  read: RewardReads,
  grant: CouponGrant,
): boolean {
  const { debit, receipt } = read;
  return (
    !!debit &&
    !!receipt &&
    grant.customerId === order.customerId &&
    grant.couponId === order.couponId &&
    debit.customerId === order.customerId &&
    receipt.customerId === order.customerId &&
    debit.seq === order.beforeSeq + 1 &&
    receipt.seq === order.beforeSeq + 2 &&
    debit.id === JournalEntryId.forEntry(order.customerId, debit.seq) &&
    receipt.id === JournalEntryId.forEntry(order.customerId, receipt.seq) &&
    'rewardReceiptId' in grant &&
    grant.rewardReceiptId === receipt.id &&
    receipt.journalSource === JournalSource.Redemption &&
    receipt.sourceRedemptionId === order.redemptionId &&
    receipt.journalVisibility === JournalVisibility.Client &&
    debit.journalVisibility === JournalVisibility.Client &&
    UtcEpochMs.compare(grant.grantedAtUtcMs, receipt.utcEpochMs) === 0 &&
    UtcEpochMs.compare(debit.utcEpochMs, receipt.utcEpochMs) === 0 &&
    debit.journalSource === JournalSource.Redemption &&
    debit.sourceRedemptionId === order.redemptionId &&
    debit.journalEffect === JournalEffect.Points &&
    debit.pointsDelta === -order.cost &&
    receipt.journalEffect === JournalEffect.Redemption &&
    receipt.redemptionOp === RedemptionOp.Redeemed &&
    receipt.redemptionId === order.redemptionId &&
    receipt.redeemedRewardId === order.rewardId &&
    receipt.redemptionCost === order.cost &&
    receipt.grantRef === RewardRef.CouponGrant &&
    receipt.grantCouponGrantId === grant.id &&
    receipt.correlationId === debit.correlationId &&
    debit.reverses === null &&
    receipt.reverses === null
  );
}

function append(row: JournalEntry): WriteOp {
  const { id, ...body } = row;
  return WriteOp.create([Collections.ClientJournal, id], body);
}

/** Only POINTS rows move money-equivalent points. Receipts explain the grant.
 * A refund compensates both original rows. Grant expiry never moves points. */
function settle(
  cmd: RewardRequest,
  account: LoyaltyAccount,
  grantId: CouponGrantId,
  grantStatus: GrantStatus,
  grantWrite: WriteOp,
  count: number | null,
  moment: AwardMoment,
): Decision {
  const { customerId, redemptionId, redemptionOp, cost } = cmd;
  const expiry = redemptionOp === RedemptionOp.Expired;
  const reverse = redemptionOp === RedemptionOp.Reversed;
  const spend = expiry ? 0 : reverse ? -cost : cost;
  const balance = account.balance - spend;
  const lifetimeSpent = account.lifetimeSpent + spend;
  if (!integer(lifetimeSpent) || !Number.isSafeInteger(balance))
    return refuse();
  const key = 'coupon:' + grantId + ':' + redemptionOp;
  const event = {
    customerId,
    utcEpochMs: moment.nowUtcMs,
    localDate: moment.localDate,
    correlationId: CorrelationId.of(key),
    journalVisibility: JournalVisibility.Client,
    labelParams: [],
    balanceAfter: balance,
    appointmentId: null,
    ...(expiry
      ? Actor.system(SystemSource.LoyaltyEngine)
      : reverse
        ? Actor.admin(cmd.callerUserId)
        : Actor.user(cmd.callerUserId)),
    ...(expiry
      ? JournalSourceRecord.system(JournalSystemJob.RewardExpiry)
      : reverse
        ? JournalSourceRecord.correction(AdjustmentId.of(key))
        : JournalSourceRecord.redemption(redemptionId)),
  };
  const writes: WriteOp[] = [];
  let seq = account.seq;
  if (!expiry) {
    seq++;
    writes.push(
      append({
        ...event,
        seq,
        id: JournalEntryId.forEntry(customerId, seq),
        idempotencyKey: key + ':points',
        labelCode: reverse
          ? LabelCode.PointsRedemptionReversed
          : LabelCode.PointsRedeemed,
        labelParams: [{ name: 'points', value: cost }],
        reverses: reverse
          ? JournalEntryId.forEntry(customerId, cmd.beforeSeq + 1)
          : null,
        ...JournalEffectRecord.points(-spend),
      }),
    );
  }
  seq++;
  writes.push(
    append({
      ...event,
      seq,
      id: JournalEntryId.forEntry(customerId, seq),
      idempotencyKey: key + ':receipt',
      labelCode: LabelCode.RedemptionChanged,
      labelParams: [
        { name: 'op', value: redemptionOp.toLowerCase() },
        { name: 'reward', value: cmd.rewardId },
      ],
      reverses: reverse
        ? JournalEntryId.forEntry(customerId, cmd.beforeSeq + 2)
        : null,
      journalEffect: JournalEffect.Redemption,
      redemptionOp,
      redemptionId,
      redeemedRewardId: cmd.rewardId,
      redemptionCost: cost,
      ...GrantRefFields.couponGrant(grantId),
    }),
  );
  writes.push(
    WriteOp.update([Collections.LoyaltyAccounts, customerId], {
      seq,
      version: account.version + 1,
      balance,
      lifetimeSpent,
      updatedAtUtcMs: moment.nowUtcMs,
    }),
  );
  if (count !== null)
    writes.push(
      WriteOp.update([Collections.RewardsCatalog, cmd.rewardId], {
        redeemedCount: count,
      }),
    );
  writes.push(grantWrite);
  return Result.ok({ grantId, grantStatus, balance, replay: false, writes });
}

export const RewardSettlementSystem = {
  HISTORY_LIMIT: 200,
  EXPIRY_BATCH: 20,

  /** Display only original coupon receipts with no later disposition in
   * the loaded journal. Grant use is checked again inside settlement. */
  correctionCandidates(
    roles: readonly Role[],
    customerId: CustomerId,
    entries: readonly JournalEntry[],
  ) {
    if (!roles.includes(Role.Admin)) return [];
    const resolved = new Set<RedemptionId>();
    for (const entry of entries) {
      if (
        entry.customerId === customerId &&
        entry.journalEffect === JournalEffect.Redemption &&
        entry.redemptionOp !== RedemptionOp.Redeemed
      ) {
        resolved.add(entry.redemptionId);
      }
    }
    const candidates = [];
    for (const entry of entries) {
      if (
        entry.customerId === customerId &&
        entry.journalEffect === JournalEffect.Redemption &&
        entry.redemptionOp === RedemptionOp.Redeemed &&
        !resolved.has(entry.redemptionId) &&
        entry.grantRef === RewardRef.CouponGrant &&
        entry.redemptionCost > 0
      ) {
        candidates.push({
          customerId,
          grantId: entry.grantCouponGrantId,
          receiptId: entry.id,
          seq: entry.seq,
          cost: entry.redemptionCost,
        });
      }
    }
    return candidates;
  },

  /** Reconstruct only from a linked original purchase, never a catalogue's current price. */
  expiryRequest(
    grant: ExpiringCouponPurchase,
    receipt: JournalEntry | null,
    now: UtcEpochMs,
    hash: (text: string) => string,
  ): RewardRequest | null {
    const expires = CouponGrantSystem.expiresAtUtcMs(grant);
    if (
      !UtcEpochMs.is(expires) ||
      UtcEpochMs.compare(now, expires) <= 0 ||
      !UtcEpochMs.is(grant.rewardCheckAtUtcMs) ||
      UtcEpochMs.compare(now, grant.rewardCheckAtUtcMs) <= 0 ||
      grant.grantStatus !== GrantStatus.Active
    )
      return null;
    const order = RewardSettlementSystem.purchaseOrder(grant, receipt, hash);
    return order ? { ...order, redemptionOp: RedemptionOp.Expired } : null;
  },

  purchaseOrder(
    grant: PurchasedCouponGrant,
    receipt: JournalEntry | null,
    hash: (text: string) => string,
  ): RewardOrder | null {
    if (
      !CustomerId.is(grant.customerId) ||
      !CouponId.is(grant.couponId) ||
      !receipt ||
      !integer(receipt.seq) ||
      receipt.seq < 2 ||
      receipt.id !== grant.rewardReceiptId ||
      receipt.customerId !== grant.customerId ||
      receipt.id !== JournalEntryId.forEntry(grant.customerId, receipt.seq) ||
      receipt.journalEffect !== JournalEffect.Redemption ||
      receipt.redemptionOp !== RedemptionOp.Redeemed ||
      receipt.grantRef !== RewardRef.CouponGrant ||
      receipt.grantCouponGrantId !== grant.id ||
      !RewardId.is(receipt.redeemedRewardId) ||
      !RedemptionId.is(receipt.redemptionId) ||
      !integer(receipt.redemptionCost) ||
      receipt.redemptionCost === 0
    )
      return null;
    const request: RewardOrder = {
      customerId: grant.customerId,
      couponId: grant.couponId,
      rewardId: receipt.redeemedRewardId,
      redemptionId: receipt.redemptionId,
      cost: Points.of(receipt.redemptionCost),
      beforeSeq: receipt.seq - 2,
    };
    return RewardSettlementSystem.grantId(request, hash) === grant.id
      ? request
      : null;
  },

  /** Move an unresolved order behind other work. An intervening use,
   * correction, expiry or another worker's retry always wins. */
  retryExpiryWrites(
    listed: ExpiringCouponPurchase,
    fresh: ExpiringCouponPurchase | null,
    now: UtcEpochMs,
  ): readonly WriteOp[] {
    if (
      !fresh ||
      fresh.id !== listed.id ||
      fresh.customerId !== listed.customerId ||
      fresh.grantStatus !== GrantStatus.Active ||
      fresh.rewardReceiptId !== listed.rewardReceiptId ||
      fresh.rewardCheckAtUtcMs !== listed.rewardCheckAtUtcMs ||
      !UtcEpochMs.is(fresh.rewardCheckAtUtcMs) ||
      UtcEpochMs.compare(fresh.rewardCheckAtUtcMs, now) >= 0
    )
      return [];
    return [
      WriteOp.update([Collections.CouponGrants, fresh.id], {
        rewardCheckAtUtcMs: UtcEpochMs.plusDays(now, 1),
      }),
    ];
  },

  ownsWallet(
    customerId: CustomerId,
    callerUserId: UserId,
    customer: Customer | null,
    caller: User | null,
    account: LoyaltyAccount | null,
    now: UtcEpochMs,
  ): account is LoyaltyAccount {
    return (
      !!customer &&
      customer.id === customerId &&
      customer.userId === callerUserId &&
      customer.erasureStatus === ErasureStatus.None &&
      !!caller &&
      caller.id === callerUserId &&
      Registration.isRegistered(caller) &&
      !AccountLifecycle.isBlockedAt(caller, now) &&
      !!account &&
      sound(account, customerId)
    );
  },

  /** Safe for the account holder. The query puts the newest receipts first. */
  wallet(
    account: LoyaltyAccount,
    history: readonly JournalEntry[],
    pointsPerVisit: Points | null,
  ): RewardWalletCall.Answer {
    const activity: RewardWalletCall.Activity[] = [];
    let complete = history.length <= RewardSettlementSystem.HISTORY_LIMIT;
    for (const row of history) {
      if (
        row.customerId !== account.customerId ||
        row.journalVisibility !== JournalVisibility.Client ||
        row.journalEffect !== JournalEffect.Redemption ||
        row.seq > account.seq
      ) {
        complete = false;
        continue;
      }
      if (activity.length < 10)
        activity.push({
          rewardId: row.redeemedRewardId,
          localDate: row.localDate,
          redemptionOp: row.redemptionOp,
          cost: Points.of(row.redemptionCost),
          balanceAfter: row.balanceAfter,
        });
    }
    return {
      seq: account.seq,
      pointsPerVisit,
      activity,
      purchases: complete ? recent(history) : null,
    };
  },

  /** A goal has no purchase terms. Check the same availability, expiry,
   * coupon and personal limits as an offer, even below the points cost.
   * Settlement always rechecks the real balance and limits atomically. */
  preview(
    account: LoyaltyAccount,
    catalog: readonly RewardCatalogItem[],
    coupons: readonly Coupon[],
    moment: AwardMoment,
    purchases: readonly RedemptionRecord[] | null = null,
  ) {
    const offers: {
      reward: RewardCatalogItem;
      coupon: Coupon;
      terms: string;
    }[] = [];
    let goal: {
      reward: RewardCatalogItem;
      short: number;
      progress: number;
    } | null = null;
    if (
      !sound(account, account.customerId) ||
      (account.pointsExpireOn !== null &&
        moment.localDate > account.pointsExpireOn)
    )
      return { offers, goal };
    for (const reward of catalog) {
      if (
        reward.rewardGrant !== RewardGrant.Coupon ||
        !integer(reward.cost) ||
        !reward.cost ||
        !validLimits(reward) ||
        (reward.perClientLimitCount !== null && purchases === null) ||
        RewardSystem.problem(reward, {
          // Check all non-balance gates, including the personal limit
          // that follows the balance check in RewardSystem.problem.
          balance: Math.max(account.balance, reward.cost),
          today: moment.localDate,
          paused: false,
          recent: purchases ?? [],
        }) !== null
      )
        continue;
      const coupon = coupons.find((item) => item.id === reward.grantCouponId);
      if (!coupon || !paidCouponTerms(coupon, moment.nowUtcMs)) continue;
      if (account.balance < reward.cost) {
        const reach = RewardSystem.affordable(
          reward,
          account.balance,
          moment.localDate,
        );
        if (
          reach?.progress != null &&
          (!goal ||
            reward.cost < goal.reward.cost ||
            (reward.cost === goal.reward.cost &&
              reward.order < goal.reward.order))
        ) {
          goal = { reward, short: reach.short, progress: reach.progress };
        }
        continue;
      }
      offers.push({
        reward,
        coupon,
        terms: RewardSettlementSystem.terms(reward, coupon),
      });
    }
    offers.sort((a, b) => a.reward.order - b.reward.order);
    return { offers, goal };
  },

  offers(
    account: LoyaltyAccount,
    catalog: readonly RewardCatalogItem[],
    coupons: readonly Coupon[],
    moment: AwardMoment,
    purchases: readonly RedemptionRecord[] | null = null,
  ) {
    return RewardSettlementSystem.preview(
      account,
      catalog,
      coupons,
      moment,
      purchases,
    ).offers;
  },

  /** A change to what the client saw requires new consent. Use a fixed
   * field order across the client SDK and Admin SDK. This is a comparison,
   * never authority to grant anything. */
  terms(reward: RewardCatalogItem, coupon: Coupon): string {
    return JSON.stringify([
      reward.id,
      reward.name.bg,
      reward.name.en,
      reward.cost,
      coupon.id,
      coupon.name,
      CouponValue.sliceOf(coupon),
      coupon.couponExpiry,
      coupon.couponExpiry === CouponExpiry.Days
        ? coupon.expiryDays
        : coupon.couponExpiry === CouponExpiry.FixedDate
          ? coupon.expiresAtUtcMs
          : null,
      coupon.combinability,
      coupon.usageLimit,
      reward.perClientLimitCount,
      reward.perClientLimitWindowDays,
    ]);
  },

  grantId(order: RewardOrder, hash: (text: string) => string): CouponGrantId {
    return CouponGrantId.of(
      'reward_' + hash(JSON.stringify([order.customerId, order.redemptionId])),
    );
  },

  decide(
    cmd: RewardRequest,
    grantId: CouponGrantId,
    read: RewardReads,
    moment: AwardMoment,
    acceptedTerms: string | null = null,
  ): Decision {
    const { account, caller, customer, reward, coupon, grant } = read;
    if (
      !customer ||
      customer.id !== cmd.customerId ||
      customer.erasureStatus !== ErasureStatus.None ||
      !account ||
      !integer(cmd.beforeSeq) ||
      !integer(cmd.cost) ||
      cmd.cost === 0
    )
      return refuse();
    if (cmd.redemptionOp !== RedemptionOp.Expired) {
      if (
        !caller ||
        caller.id !== cmd.callerUserId ||
        !Registration.isRegistered(caller) ||
        AccountLifecycle.isBlockedAt(caller, moment.nowUtcMs)
      )
        return refuse(PipelineErrorCode.Unauthenticated);
      if (cmd.redemptionOp === RedemptionOp.Redeemed) {
        if (customer.userId !== caller.id)
          return refuse(PipelineErrorCode.Unauthenticated);
      } else if (
        !cmd.callerRoles.includes(Role.Admin) ||
        !caller.roles.includes(Role.Admin)
      ) {
        return refuse(PipelineErrorCode.Unauthenticated);
      }
    }
    if (!sound(account, cmd.customerId)) {
      return Result.err(
        RepositoryError.malformed(Collections.LoyaltyAccounts, 'balance'),
      );
    }
    if (grant) {
      if (
        grant.id !== grantId ||
        grant.holderUserId !== customer.userId ||
        account.seq < cmd.beforeSeq + 2 ||
        !matchesOrder(cmd, read, grant)
      )
        return refuse();
      if (
        cmd.redemptionOp === RedemptionOp.Redeemed ||
        (cmd.redemptionOp === RedemptionOp.Reversed &&
          grant.grantStatus === GrantStatus.Revoked) ||
        (cmd.redemptionOp === RedemptionOp.Expired &&
          grant.grantStatus === GrantStatus.Expired)
      ) {
        return Result.ok({
          grantId,
          grantStatus: grant.grantStatus,
          balance: account.balance,
          replay: true,
          writes: [],
        });
      }
      if (
        !GrantLifecycle.isActive(grant) ||
        grant.grantCapacity !== GrantCapacity.SingleUse
      )
        return refuse();
      if (cmd.redemptionOp === RedemptionOp.Expired) {
        const at = CouponGrantSystem.expiresAtUtcMs(grant);
        if (at === null || UtcEpochMs.compare(moment.nowUtcMs, at) <= 0)
          return refuse();
        const expired = {
          ...grant,
          ...GrantLifecycle.expired(moment.nowUtcMs, at),
        };
        return settle(
          cmd,
          account,
          grantId,
          GrantStatus.Expired,
          CouponGrantSystem.transitionWrite(grant, expired),
          null,
          moment,
        );
      }
      if (
        !reward ||
        reward.id !== cmd.rewardId ||
        !integer(reward.redeemedCount) ||
        !reward.redeemedCount ||
        !CouponGrantSystem.isUsable(grant, moment.nowUtcMs)
      )
        return refuse();
      const revoked = {
        ...grant,
        ...GrantLifecycle.revoked(
          moment.nowUtcMs,
          // The actor is already in the staff journal. Holders can read the grant.
          null,
          LabelCode.PointsRedemptionReversed,
        ),
      };
      return settle(
        cmd,
        account,
        grantId,
        GrantStatus.Revoked,
        CouponGrantSystem.transitionWrite(grant, revoked),
        reward.redeemedCount - 1,
        moment,
      );
    }
    if (
      cmd.redemptionOp !== RedemptionOp.Redeemed ||
      cmd.beforeSeq !== account.seq ||
      read.debit ||
      read.receipt ||
      !reward ||
      reward.id !== cmd.rewardId ||
      reward.rewardGrant !== RewardGrant.Coupon ||
      reward.grantCouponId !== cmd.couponId ||
      reward.cost !== cmd.cost ||
      !coupon ||
      (acceptedTerms !== null &&
        acceptedTerms !== RewardSettlementSystem.terms(reward, coupon)) ||
      !validLimits(reward) ||
      (account.pointsExpireOn !== null &&
        moment.localDate > account.pointsExpireOn)
    ) {
      return refuse(PipelineErrorCode.CatalogChanged);
    }
    if (read.history.length > RewardSettlementSystem.HISTORY_LIMIT) {
      return Result.err(
        RepositoryError.readFailed(
          Collections.ClientJournal,
          'resource-exhausted',
        ),
      );
    }
    const problem = RewardSystem.problem(reward, {
      balance: account.balance,
      today: moment.localDate,
      paused: false,
      recent: recent(read.history),
    });
    if (problem === RedeemProblem.InsufficientPoints)
      return Result.err(PointsError.insufficient(cmd.cost, account.balance));
    if (problem !== null) return refuse(PipelineErrorCode.CatalogChanged);
    const issued = issue(
      cmd,
      coupon,
      cmd.callerUserId,
      grantId,
      moment.nowUtcMs,
    );
    if (!issued) return refuse(PipelineErrorCode.CatalogChanged);
    const { id, ...body } = issued;
    return settle(
      cmd,
      account,
      id,
      GrantStatus.Active,
      WriteOp.create([Collections.CouponGrants, id], body),
      reward.redeemedCount + 1,
      moment,
    );
  },
} as const;
