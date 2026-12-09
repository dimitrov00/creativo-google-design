import { BehaviorSubject, map, type Observable } from 'rxjs';
import {
  CouponStatus,
  JournalVisibility,
  PageStep,
  PhotoOrigin,
  type VoucherCode,
} from '@core/components';
import {
  type CustomerId,
  GrantStatus,
  Result,
  type StreakDefinitionId,
  type UserId,
  UtcEpochMs,
} from '@core/primitives';
import { RepositoryError } from '@core/errors';
import {
  Collections,
  Subcollections,
  type AppointmentPhoto,
  type AuditEntry,
  type BadgeProgress,
  type Coupon,
  type CouponGrant,
  type GiftVoucher,
  type InboxNotification,
  type JournalEntry,
  type LoyaltyAccount,
  type LoyaltyCatalogParts,
  type SeasonProgress,
  type StreakDefinition,
  type StreakDefinitionVersion,
} from '@core/entities';
import type {
  AppointmentPhotoPorts,
  ClientJournalPorts,
  CouponVoucherPorts,
  InboxPorts,
  LoyaltyAccountReadPorts,
  LoyaltyCatalogReadPorts,
  StreakDefinitionPorts,
} from '@core/ports';
import { DiscountSystem, PagingSystem } from '@core/systems';
import {
  type LoyaltyClientFixture,
  loyaltyCatalogFixture,
} from './loyalty.fixtures';
import { byString, entitiesOf, stream } from './port-double-helpers';
import { type MemoryStore, memoryStore } from './test-support';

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
    listUsableCouponGrants: async (customerId) =>
      Result.ok(
        (state.grants ?? []).filter(
          (entry) =>
            entry.customerId === customerId &&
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

// ── The inbox ────────────────────────────────────────────────────────────

/** The newest this many — `orderBy sentAtUtcMs desc limit 50`. */
const INBOX_LIMIT = 50;

/**
 * `INBOX_PORTS` — each account's inbox (`users/{uid}/notifications`) in
 * `inboxes`, written IN PLACE: the newest 50 by `sentAtUtcMs`; the read
 * receipt — one stamp on each named notification still unread, a stamped
 * one keeping its own (the stamp is one-shot), an unknown id skipped.
 */
export function memoryInboxPorts(
  inboxes: Map<UserId, InboxNotification[]>,
): InboxPorts {
  const inboxOf = (userId: UserId): InboxNotification[] => {
    const inbox = inboxes.get(userId);
    if (inbox !== undefined) return inbox;
    const created: InboxNotification[] = [];
    inboxes.set(userId, created);
    return created;
  };
  return {
    observeInbox: (userId) =>
      stream(() =>
        [...(inboxes.get(userId) ?? [])]
          .sort(
            (a, b) =>
              UtcEpochMs.compare(b.sentAtUtcMs, a.sentAtUtcMs) ||
              byString(b.id, a.id),
          )
          .slice(0, INBOX_LIMIT),
      ),
    markNotificationsRead: async (userId, ids, readAtUtcMs) => {
      const inbox = inboxOf(userId);
      inbox.forEach((entry, at) => {
        if (entry.readAtUtcMs === null && ids.includes(entry.id)) {
          inbox.splice(at, 1, { ...entry, readAtUtcMs });
        }
      });
      return Result.ok(undefined);
    },
  };
}

// ── Photos ───────────────────────────────────────────────────────────────

/**
 * `APPOINTMENT_PHOTO_PORTS` — `appointmentPhotos` in `photos`, written IN
 * PLACE: a visit's photos (every origin, ascending by `takenAtUtcMs`, stably
 * — the adapter's order), a save (by id), a delete, a
 * client record's newest `limit` SHOTS (`photoOrigin == SHOT`,
 * `takenAtUtcMs desc`, ties by id desc as Firestore breaks them; nothing
 * for a `limit` under one — index #22's query), the shots per visit — and
 * the upload, which stores nothing and answers today's object path
 * `appointmentPhotos/{appointmentId}/{id}` and a `memory://` URL of it.
 * Library pictures adopted onto a visit are stored like any photo and
 * answered exactly where the adapter answers them
 * (`PhotoOrigin.countsForClient`), so a fixture never sets them aside by
 * hand.
 */
export function memoryAppointmentPhotoPorts(
  photos: AppointmentPhoto[],
): AppointmentPhotoPorts {
  const isShot = (entry: AppointmentPhoto): boolean =>
    PhotoOrigin.countsForClient(entry.photoOrigin);
  return {
    // Ascending by the instant taken, stably — the adapter's `byTaken` order.
    observeAppointmentPhotos: (appointmentId) =>
      stream(() =>
        photos
          .filter((entry) => entry.appointmentId === appointmentId)
          .sort((a, b) => UtcEpochMs.compare(a.takenAtUtcMs, b.takenAtUtcMs)),
      ),
    saveAppointmentPhoto: async (photo) => {
      const at = photos.findIndex((entry) => entry.id === photo.id);
      if (at >= 0) photos.splice(at, 1, photo);
      else photos.push(photo);
      return Result.ok(undefined);
    },
    deleteAppointmentPhoto: async (photo) => {
      const at = photos.findIndex((entry) => entry.id === photo.id);
      if (at >= 0) photos.splice(at, 1);
      return Result.ok(undefined);
    },
    listClientPhotos: async (clientCustomerId, limit) =>
      Result.ok(
        limit >= 1
          ? photos
              .filter(
                (entry) =>
                  entry.clientCustomerId === clientCustomerId && isShot(entry),
              )
              .sort(
                (a, b) =>
                  UtcEpochMs.compare(b.takenAtUtcMs, a.takenAtUtcMs) ||
                  byString(b.id, a.id),
              )
              .slice(0, PagingSystem.pageSize(limit))
          : [],
      ),
    countPhotosByAppointment: async (appointmentIds) =>
      Result.ok(
        appointmentIds.map(
          (appointmentId) =>
            photos.filter(
              (entry) => entry.appointmentId === appointmentId && isShot(entry),
            ).length,
        ),
      ),
    uploadPhotoBytes: async (photo) => {
      const path = `appointmentPhotos/${photo.appointmentId}/${photo.id}`;
      return Result.ok({ path, url: `memory://${path}` });
    },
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
 * The ONE state the rhythm doubles share: the document table — the heads
 * (`streakDefinitions/{id}`), their versions
 * (`streakDefinitions/{id}/versions/{version:06}`) and the audit rows
 * (`auditLog/{id}`), each the entity minus `id` at its flat path — the SAME
 * store a spec hands `memoryTxPorts`, so the publish pipeline's commit lands
 * where the head stream reads. `changed()` tells every live head stream the
 * store moved (the publish-gateway double calls it after a commit);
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
