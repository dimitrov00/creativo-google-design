import { BehaviorSubject, map, type Observable, of } from 'rxjs';
import { Actor } from '@creativo/domains/identity/components';
import {
  CouponStatus,
  JournalVisibility,
  StreakRule,
  type VoucherCode,
} from '@creativo/domains/loyalty/components';
import { FlagName } from '@creativo/domains/contracts/components';
import { PageStep } from '@creativo/domains/foundation/components';
import {
  type CustomerId,
  Result,
  type StreakDefinitionId,
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { GrantStatus } from '@creativo/domains/loyalty/primitives';
import { RepositoryError } from '@creativo/domains/contracts/errors';
import type { StreakPublishError } from '@creativo/domains/loyalty/errors';
import {
  Collections,
  Subcollections,
} from '@creativo/domains/contracts/entities';
import type { AuditEntry } from '@creativo/domains/governance/entities';
import type {
  BadgeProgress,
  Coupon,
  CouponGrant,
  GiftVoucher,
  InvitedFriend,
  JournalEntry,
  LoyaltyAccount,
  LoyaltyCatalogParts,
  SeasonProgress,
  StreakDefinition,
  StreakDefinitionVersion,
} from '@creativo/domains/loyalty/entities';
import type {
  ClientJournalPorts,
  CouponVoucherPorts,
  InvitedFriendsReadPorts,
  LoyaltyAccountReadPorts,
  LoyaltyCatalogReadPorts,
  StreakDefinitionPorts,
  StreakPublishGatewayPorts,
} from '@creativo/domains/loyalty/ports';
import type { NowUtcMs } from '@creativo/domains/contracts/ports';
import { DiscountSystem } from '@creativo/domains/loyalty/redemption';
import { PagingSystem } from '@creativo/domains/foundation/systems';
import type { StreakNoticePolicy } from '@creativo/domains/loyalty/systems';
import {
  type PublishStreakDefinitionPorts,
  publishStreakDefinition,
  withdrawStreakDefinition,
} from '@creativo/domains/loyalty/pipelines';
import { locationFixture } from '@creativo/domains/booking/testing';
import {
  memoryDefaultLocationPorts,
  memoryLocationLoadPorts,
} from '@creativo/domains/catalog/testing';
import {
  entitiesOf,
  fixtureHash,
  type MemoryStore,
  memoryStore,
  memoryTxPorts,
  pinnedNowUtcMs,
} from '@creativo/domains/contracts/testing';
import {
  type LoyaltyClientFixture,
  loyaltyCatalogFixture,
} from './loyalty.fixtures';
import { memoryProgramsWorld } from '@creativo/domains/marketing/testing';

// ── Coupons, grants, vouchers ────────────────────────────────────────────

/** What `memoryCouponVoucherPorts` reads; every collection empty when omitted. */
export type CouponVoucherState = {
  readonly coupons: readonly Coupon[];
  readonly grants: readonly CouponGrant[];
  readonly vouchers: readonly GiftVoucher[];
};

/**
 * `COUPON_VOUCHER_PORTS` — an ENABLED coupon by its normalised code, every
 * enabled coupon that carries a code (a grant-only one is not on offer, as
 * the adapter answers), the grants of a set of ids WHATEVER their status
 * (`loadCouponGrants`, a burned one included), a client record's ACTIVE
 * grants, a voucher by code, a record's vouchers (`issuedToCustomerId`), and
 * the coupons of a set of ids WHATEVER their status (`loadCoupons`, no
 * status filter).
 */
export function memoryCouponVoucherPorts(
  state: Partial<CouponVoucherState> = {},
): CouponVoucherPorts {
  const enabled = (coupon: Coupon): boolean =>
    coupon.couponStatus === CouponStatus.Enabled;
  return {
    findCouponByCode: async (code: VoucherCode) =>
      Result.ok(
        (state.coupons ?? []).find(
          (entry) => entry.code === code && enabled(entry),
        ) ?? null,
      ),
    // The offer rule, said once (`DiscountSystem.isOffered`): enabled and
    // carrying a code — a grant-only (code-less) coupon is not on offer.
    listOpenCoupons: async () =>
      Result.ok((state.coupons ?? []).filter(DiscountSystem.isOffered)),
    loadCouponGrants: async (ids) =>
      Result.ok((state.grants ?? []).filter((entry) => ids.includes(entry.id))),
    listUsableCouponGrants: async (customerId, holderUserId) =>
      Result.ok(
        (state.grants ?? []).filter(
          (entry) =>
            entry.customerId === customerId &&
            (holderUserId === undefined ||
              entry.holderUserId === holderUserId) &&
            entry.grantStatus === GrantStatus.Active,
        ),
      ),
    findGiftVoucherByCode: async (code) =>
      Result.ok(
        (state.vouchers ?? []).find((entry) => entry.code === code) ?? null,
      ),
    listGiftVouchersForHolder: async (customerId) =>
      Result.ok(
        (state.vouchers ?? []).filter(
          (entry) => entry.issuedToCustomerId === customerId,
        ),
      ),
    loadCoupons: async (ids) =>
      Result.ok(
        (state.coupons ?? []).filter((entry) => ids.includes(entry.id)),
      ),
  };
}

// ── Loyalty (keyed by the client record, D29) ────────────────────────────

/** One read `memoryLoyaltyAccountReadPorts` served — what a store spec asserts was (or was not) asked. */
export type LoyaltyAccountReadCall = {
  readonly port: keyof LoyaltyAccountReadPorts;
  readonly customerId: CustomerId;
};

/**
 * What `memoryLoyaltyAccountReadPorts` reads, data only: each client
 * record's `loyaltyAccounts/{customerId}` body and its two subcollections,
 * read BY REFERENCE (a spec that sets a key is read at the next call), and
 * every call served, in order (`calls`, pushed in place).
 */
export type LoyaltyWorld = {
  readonly accounts: Map<CustomerId, LoyaltyAccount>;
  readonly badgeProgress: Map<CustomerId, readonly BadgeProgress[]>;
  readonly seasonProgress: Map<CustomerId, readonly SeasonProgress[]>;
  readonly calls: LoyaltyAccountReadCall[];
};

/** A world holding the given account holders' loyalty (`loyaltyAccountFixtures.georgi` …), none when omitted. */
export function memoryLoyaltyWorld(
  holders: readonly LoyaltyClientFixture[] = [],
): LoyaltyWorld {
  const world: LoyaltyWorld = {
    accounts: new Map(),
    badgeProgress: new Map(),
    seasonProgress: new Map(),
    calls: [],
  };
  for (const holder of holders) {
    world.accounts.set(holder.customerId, holder.account);
    world.badgeProgress.set(holder.customerId, holder.badgeProgress);
    world.seasonProgress.set(holder.customerId, holder.seasonProgress);
  }
  return world;
}

/**
 * `LOYALTY_ACCOUNT_READ_PORTS` over a {@link LoyaltyWorld}: a client
 * record's account (`null` when it has none) and its whole badge and season
 * progress (`[]` when none), every body as stored; each call recorded.
 */
export function memoryLoyaltyAccountReadPorts(
  world: LoyaltyWorld,
): LoyaltyAccountReadPorts {
  return {
    loadLoyaltyAccount: async (customerId) => {
      world.calls.push({ port: 'loadLoyaltyAccount', customerId });
      return Result.ok(world.accounts.get(customerId) ?? null);
    },
    listBadgeProgress: async (customerId) => {
      world.calls.push({ port: 'listBadgeProgress', customerId });
      return Result.ok(world.badgeProgress.get(customerId) ?? []);
    },
    listSeasonProgress: async (customerId) => {
      world.calls.push({ port: 'listSeasonProgress', customerId });
      return Result.ok(world.seasonProgress.get(customerId) ?? []);
    },
  };
}

/** How {@link memoryLoyaltyCatalogReadPorts} answers. */
export type LoyaltyCatalogDoubleOptions = {
  /** Every read fails with `RepositoryError.unavailable()` — the catalogue slice's failed state. */
  readonly failing: boolean;
};

/**
 * `LOYALTY_CATALOG_READ_PORTS` — the published catalogue under the system's
 * part names: `loyaltyCatalogFixture()` (the dev shop's, in Firestore's id
 * order) unless one is given; with `failing`, a `RepositoryError`.
 */
export function memoryLoyaltyCatalogReadPorts(
  catalog: LoyaltyCatalogParts = loyaltyCatalogFixture(),
  options: Partial<LoyaltyCatalogDoubleOptions> = {},
): LoyaltyCatalogReadPorts {
  return {
    loadLoyaltyCatalog: async () =>
      options.failing === true
        ? Result.err(RepositoryError.unavailable())
        : Result.ok(catalog),
  };
}

/**
 * `CLIENT_JOURNAL_PORTS` over `entries` (read BY REFERENCE): the adapter's
 * contract — `customerId ==`, `journalVisibility == CLIENT`, `journalEffect
 * in effects`, `seq <` the cursor when given, `seq` desc, `limit + 1` rows
 * read and trimmed by `PagingSystem` (`seq` is unique per record, so a page
 * never ends inside a tie); `nextBeforeSeq` the page's oldest `seq` while
 * anything older is left.
 */
export function memoryClientJournalPorts(
  entries: readonly JournalEntry[],
): ClientJournalPorts {
  return {
    pageClientJournal: async (customerId, effects, beforeSeq, limit) => {
      const size = PagingSystem.pageSize(limit);
      const read = entries
        .filter(
          (entry) =>
            entry.customerId === customerId &&
            entry.journalVisibility === JournalVisibility.Client &&
            effects.includes(entry.journalEffect) &&
            (beforeSeq === null || entry.seq < beforeSeq),
        )
        .sort((a, b) => b.seq - a.seq)
        .slice(0, size + 1);
      const step = PagingSystem.nextCursor(read, size, (entry) => entry.seq);
      const page =
        step.pageStep === PageStep.Page ? step.rows : read.slice(0, size);
      const oldest = page.at(-1);
      return Result.ok({
        entries: page,
        nextBeforeSeq:
          read.length > size && oldest !== undefined ? oldest.seq : null,
      });
    },
  };
}

// ── The rhythm's rule ────────────────────────────────────────────────────

/** A published version and the head it was published under. */
export type StreakVersionSeed = {
  readonly streakId: StreakDefinitionId;
  readonly version: StreakDefinitionVersion;
};

/** What a {@link StreakWorld} starts with — every part empty when omitted. */
export type StreakWorldSeed = {
  readonly heads?: readonly StreakDefinition[];
  readonly versions?: readonly StreakVersionSeed[];
  readonly audit?: readonly AuditEntry[];
};

/**
 * The ONE state the rhythm fakes share: the document table — the heads
 * (`streakDefinitions/{id}`), their versions
 * (`streakDefinitions/{id}/versions/{version:06}`) and the audit rows
 * (`auditLog/{id}`), each the entity minus `id` at its flat path — the SAME
 * store a spec hands `memoryTxPorts`, so the publish pipeline's commit lands
 * where the head stream reads. `changed()` tells every live head stream the
 * store moved (the publish-gateway fake calls it after a commit);
 * `revisions` is that signal as a stream, starting at 0.
 */
export type StreakWorld = {
  readonly store: MemoryStore;
  readonly changed: () => void;
  readonly revisions: Observable<number>;
};

/** The path of a rhythm's head. */
function headPath(id: StreakDefinitionId): string {
  return `${Collections.StreakDefinitions}/${id}`;
}

/** A world seeded with heads, versions and audit rows. */
export function memoryStreakWorld(seed: StreakWorldSeed = {}): StreakWorld {
  const store = memoryStore();
  for (const { id, ...body } of seed.heads ?? []) {
    store.set(headPath(id), body);
  }
  for (const { streakId, version } of seed.versions ?? []) {
    const { id, ...body } = version;
    store.set(`${headPath(streakId)}/${Subcollections.Versions}/${id}`, body);
  }
  for (const { id, ...body } of seed.audit ?? []) {
    store.set(`${Collections.AuditLog}/${id}`, body);
  }
  const revision = new BehaviorSubject(0);
  return {
    store,
    changed: () => revision.next(revision.value + 1),
    revisions: revision.asObservable(),
  };
}

/**
 * `STREAK_DEFINITION_PORTS` over a {@link StreakWorld}: the head, live —
 * emitted at subscription and again on every `world.changed()` (`null`
 * while absent; the stream never completes, as `onSnapshot`); the newest
 * `limit` versions (at least one), `version` desc.
 */
export function memoryStreakDefinitionPorts(
  world: StreakWorld,
): StreakDefinitionPorts {
  const headOf = (id: StreakDefinitionId): StreakDefinition | null => {
    const body = world.store.get(headPath(id));
    return body === undefined ? null : ({ id, ...body } as StreakDefinition);
  };
  return {
    observeStreakDefinitionHead: (id) =>
      world.revisions.pipe(map(() => Result.ok(headOf(id)))),
    listStreakDefinitionVersions: async (id, limit) =>
      Result.ok(
        [
          ...entitiesOf<StreakDefinitionVersion>(
            world.store,
            `${headPath(id)}/${Subcollections.Versions}`,
          ),
        ]
          .sort((a, b) => b.version - a.version)
          .slice(0, Math.max(1, Math.floor(limit))),
      ),
  };
}

/** The admin who sends every call the gateway fake carries — the dev shop's owner. */
export const GATEWAY_ADMIN: UserId = UserId.of('dev-staff-ivan');

/** How a {@link memoryStreakPublishGatewayPorts} answers — every part optional. */
export type StreakPublishGatewayOptions = {
  /** The server's clock (default: the fixtures' pinned instant). */
  readonly nowUtcMs?: NowUtcMs;
  /**
   * Whether clients see the rhythm — the `loyalty.selfView` flag the server
   * reads (default: they do not). The notice itself is the server's one
   * constant, `StreakRule.RULE_CHANGE_NOTICE_DAYS`.
   */
  readonly policy?: StreakNoticePolicy;
  /** Every call is refused in these words, and nothing is written. */
  readonly refuse?: StreakPublishError | null;
  /** Every call fails as a request that got no answer, and nothing is written. */
  readonly fail?: RepositoryError | null;
};

/**
 * `STREAK_PUBLISH_PORTS` over a {@link StreakWorld} — the admin page's
 * gateway, run over the REAL `publishStreakDefinition` /
 * `withdrawStreakDefinition` of `@creativo/domains/<owner>/pipelines` (the callable's own
 * decision order: the page's specs exercise what the server decides), on
 * the in-memory commit over the world's store (`memoryTxPorts`, the
 * fixtures' hash), the fixture shop as the default location (its zone the
 * shop day's, F-4) and the flag the policy names. A THIN
 * closure: it translates a `StreakPublishCall` into the command an admin's
 * request decodes to — the rule as the draft, its own day as the day asked
 * — and the pipeline's answer back, then tells the head streams the store
 * moved (`world.changed()`, after a call that answered). It decides nothing
 * of its own; `refuse`/`fail` script a refusal or a failure instead.
 */
export function memoryStreakPublishGatewayPorts(
  world: StreakWorld,
  options: StreakPublishGatewayOptions = {},
): StreakPublishGatewayPorts {
  const policy = options.policy ?? {
    clientsSeeRhythm: false,
    noticeDays: StreakRule.RULE_CHANGE_NOTICE_DAYS,
  };
  if (policy.noticeDays !== StreakRule.RULE_CHANGE_NOTICE_DAYS) {
    throw new Error(
      `the server's notice is ${StreakRule.RULE_CHANGE_NOTICE_DAYS} days, not ${policy.noticeDays}`,
    );
  }
  const tx = memoryTxPorts(world.store, {
    nowUtcMs: options.nowUtcMs ?? pinnedNowUtcMs(),
    hash: fixtureHash,
  });
  const ports: PublishStreakDefinitionPorts = {
    commit: tx.commit,
    nowUtcMs: tx.nowUtcMs,
    hash: tx.hash,
    flagOn: (key) =>
      key === FlagName.LoyaltySelfView && policy.clientsSeeRhythm,
    ...memoryLocationLoadPorts(
      memoryProgramsWorld({ locations: [locationFixture()] }),
    ),
    ...memoryDefaultLocationPorts(),
  };
  const caller = {
    callerUserId: GATEWAY_ADMIN,
    callerIsAdmin: true,
    callerActor: Actor.forCaller(GATEWAY_ADMIN, ['admin']),
  } as const;
  const scripted = (): Result<
    never,
    StreakPublishError | RepositoryError
  > | null => {
    if (options.fail !== undefined && options.fail !== null) {
      return Result.err(options.fail);
    }
    if (options.refuse !== undefined && options.refuse !== null) {
      return Result.err(options.refuse);
    }
    return null;
  };
  return {
    publishStreakRule: async (call) => {
      const script = scripted();
      if (script !== null) return script;
      const answered = await publishStreakDefinition(ports)({
        ...caller,
        requestId: call.requestId,
        streakId: call.streakId,
        baseVersion: call.baseVersion,
        draft: Result.ok(call.rule),
        effectiveFrom: call.rule.effectiveFromLocalDate,
        streakTransition: call.streakTransition,
        previewHash: call.previewHash,
      });
      if (answered.ok) world.changed();
      return answered;
    },
    withdrawStreakRule: async (call) => {
      const script = scripted();
      if (script !== null) return script;
      const answered = await withdrawStreakDefinition(ports)({
        ...caller,
        requestId: call.requestId,
        streakId: call.streakId,
        version: call.version,
      });
      if (!answered.ok) return answered;
      world.changed();
      return Result.ok(undefined);
    },
  };
}

// ── Refer a friend ───────────────────────────────────────────────────────

/** `INVITED_FRIENDS_PORTS`' read bound (`limit 20`). */
const INVITED_FRIENDS_LIMIT = 20;

/** `INVITED_FRIENDS_PORTS` — each account's invited friends, read once: the latest twenty to accept, newest first. */
export function memoryInvitedFriendsPorts(
  friends: ReadonlyMap<UserId, readonly InvitedFriend[]>,
): InvitedFriendsReadPorts {
  return {
    observeInvitedFriends: (userId) =>
      of(
        Result.ok(
          [...(friends.get(userId) ?? [])]
            .sort((a, b) =>
              UtcEpochMs.compare(b.friendJoinedAtUtcMs, a.friendJoinedAtUtcMs),
            )
            .slice(0, INVITED_FRIENDS_LIMIT),
        ),
      ),
  };
}
