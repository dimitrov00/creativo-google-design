import {
  type Signal,
  type WritableSignal,
  computed,
  signal,
} from '@angular/core';
import {
  type AchievementsContext,
  seriesById,
} from '../achievements.presenter';
import type { ClientCardContext } from '../client-card.contracts';
import { isBirthdayToday } from '../client-card.presenter';
import type {
  ClientCardTranslate,
  ClientCardWords,
} from '../client-card.words';
import type {
  AchievementsData,
  ClientOverviewVm,
  DetailActionVm,
  RecordsPageVm,
  WalletVm,
} from '../client-pages.vm';
import { loyaltyGlanceVm, medalsGlanceVm } from '../glance.presenter';
import type { VisitNames } from '../ledger.presenter';
import { type LoyaltyFlags, ruleInForceOf } from '../loyalty.presenter';
import { detailActionOf } from '../medal-detail.presenter';
import { CHIP_ALL } from '../medals.presenter';
import { recordsPageVm } from '../records.presenter';
import { walletVm } from '../wallet.presenter';
import { Callables } from '@creativo/domains/contracts/ports';
import type { GatewayPorts } from '@creativo/domains/scheduling/ports';
import {
  TierAction,
  type TierRulesCall,
} from '@creativo/domains/loyalty/components';
import type { Appointment } from '@creativo/domains/booking/entities';
import type {
  BadgeProgress,
  GiftVoucher,
  JournalEntry,
  LoyaltyAccount,
  SeasonProgress,
  StreakDefinition,
} from '@creativo/domains/loyalty/entities';
import type { ClientStatsRecord } from '@creativo/domains/customers/entities';
import type { User } from '@creativo/domains/identity/entities';
import type {
  CouponVoucherPorts,
  LoyaltyAccountReadPorts,
  LoyaltyCatalogReadPorts,
} from '@creativo/domains/loyalty/ports';
import {
  type BadgeSeriesId,
  type CouponId,
  type CustomerId,
  type LocalDate,
  type Result,
  ServiceId,
  type TimeZone,
  type UserId,
  type UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import {
  LoyaltyCatalogSystem,
  TierRulesSystem,
  StreakRuleSystem,
  type StreakRuleSummary,
  StreakSystem,
  type ValidLoyaltyCatalog,
} from '@creativo/domains/loyalty/systems';
import { LoadSlice, LoadState } from '@creativo/shared/view-state';

const LOADING = LoadSlice.loading;
const FAILED = LoadSlice.failed;

/**
 * A reward tile's picture is «the cover of the ONE service its coupon
 * names» (§2.2.2 WF). The domain's `Coupon` names no service (its value is
 * a percentage, an amount or «free service», with no id), and the card is
 * handed no coupon catalogue, so no reward can be given a cover from here:
 * every tile draws the reward glyph, as the presenter does for a reward
 * the map does not hold. One place to fill when a coupon learns its
 * service (contract delta S1-2).
 */
const NO_COVERS: ReadonlyMap<string, string> = new Map();

/** The account and the catalogue the tier capsule reads. */
export interface TierInputs {
  readonly account: LoyaltyAccount;
  readonly catalog: ValidLoyaltyCatalog;
}

export interface ClientCardLoyaltyDeps {
  readonly gateway: GatewayPorts | null;
  readonly loyaltyPorts: LoyaltyAccountReadPorts | null;
  readonly catalogPorts: LoyaltyCatalogReadPorts | null;
  readonly vouchersReader: CouponVoucherPorts | null;
  readonly flags: LoyaltyFlags;
  readonly context: Signal<ClientCardContext | null>;
  readonly words: Signal<ClientCardWords | null>;
  readonly displayName: Signal<string | null>;
  readonly zone: Signal<TimeZone | null>;
  readonly today: Signal<LocalDate | null>;
  readonly user: Signal<User | null>;
  readonly stats: Signal<ClientStatsRecord | null>;
  readonly paused: Signal<boolean>;
  readonly profileFailed: Signal<boolean>;
  readonly gateOpen: Signal<boolean>;
  readonly online: Signal<boolean>;
  readonly visitsMs: Signal<readonly UtcEpochMs[]>;
  readonly inChairToday: Signal<boolean>;
  readonly previousVisitUtcMs: Signal<UtcEpochMs | null>;
  readonly rewardsUsable: Signal<boolean>;
  readonly translate: Signal<ClientCardTranslate | null>;
  readonly visitNames: Signal<VisitNames>;
  readonly visitBarbers: Signal<VisitNames>;
  readonly loadedVisits: Signal<readonly Appointment[]>;
  readonly historyComplete: Signal<boolean>;
  readonly activity: () => LoadSlice<readonly JournalEntry[]> | null;
  readonly timed: <T>(
    read: () => Promise<Result<T, unknown>>,
  ) => Promise<Result<T, unknown>>;
  readonly read: <T>(
    generation: number,
    target: WritableSignal<LoadSlice<T> | null>,
    fn: () => Promise<Result<T, unknown>>,
  ) => Promise<boolean>;
  readonly withRecord: (
    generation: number,
    uid: UserId,
    run: (record: CustomerId) => Promise<void>,
    none?: () => void,
    failed?: () => void,
  ) => Promise<void>;
}

export interface ClientCardLoyalty {
  readonly account: Signal<LoadSlice<LoyaltyAccount | null> | null>;
  readonly catalog: Signal<LoadSlice<ValidLoyaltyCatalog> | null>;
  readonly tierInputs: Signal<LoadSlice<TierInputs> | null>;
  readonly achievementsData: Signal<LoadSlice<AchievementsData> | null>;
  readonly achievementsContext: Signal<AchievementsContext | null>;
  readonly rhythmRule: Signal<StreakRuleSummary | null>;
  readonly wallet: Signal<LoadSlice<WalletVm> | null>;
  readonly records: Signal<LoadSlice<RecordsPageVm> | null>;
  readonly medalsChip: Signal<string>;
  readonly loyaltyGlanceSlice: (
    gate: boolean,
    heldCouponIds: readonly CouponId[],
  ) => ClientOverviewVm['loyalty'];
  readonly medalsGlanceSlice: (gate: boolean) => ClientOverviewVm['medals'];
  readonly detailAction: (seriesId: BadgeSeriesId) => DetailActionVm | null;
  readonly setMedalsChip: (id: string) => void;
  readonly reset: (accountPresent: boolean) => boolean;
  readonly loadInitial: (generation: number, uid: UserId) => void;
  readonly retryLoyalty: (generation: number, uid: UserId) => void;
  readonly retryVouchers: (generation: number, uid: UserId) => void;
}

/**
 * Loyalty account, catalogue cache, vouchers, streak rhythm, medals, wallet,
 * and records state for `ClientCardStore`.
 */
export function createClientCardLoyalty(
  deps: ClientCardLoyaltyDeps,
): ClientCardLoyalty {
  /** The catalogue, once read and validated — kept for the store's life (§5.2.1). */
  let catalogCache: ValidLoyaltyCatalog | null = null;

  const _tiers = signal<LoadSlice<TierRulesCall.Answer> | null>(null);
  const _account = signal<LoadSlice<LoyaltyAccount | null> | null>(null);
  /** The catalogue as `LoyaltyCatalogSystem.validate` answered it; a refused one is `failed`. */
  const _catalog = signal<LoadSlice<ValidLoyaltyCatalog> | null>(null);
  const _progress = signal<LoadSlice<readonly BadgeProgress[]> | null>(null);
  const _seasonProgress = signal<LoadSlice<readonly SeasonProgress[]> | null>(
    null,
  );
  /** The vouchers issued to the person, any state; `null` = not read. */
  const _vouchers = signal<LoadSlice<readonly GiftVoucher[]> | null>(null);
  /** The chip «Постижения» is open on (§2.3.3): the store's, so ‹ from a medal's detail returns to it. */
  const _medalsChip = signal<string>(CHIP_ALL);

  /** The tier capsule's inputs: `null` = no capsule, `LOADING` = not known yet. */
  const tierInputs = computed((): LoadSlice<TierInputs> | null => {
    if (!deps.flags.tiers) return null;
    const account = _account();
    const catalog = _catalog();
    if (account === null || catalog === null) return null;
    if (
      account.loadState === LoadState.Loading ||
      catalog.loadState === LoadState.Loading
    ) {
      return LOADING;
    }
    const loaded = LoadSlice.dataOf(account);
    const table = LoadSlice.dataOf(catalog);
    if (!loaded || !table) return null;
    if (!deps.gateway)
      return LoadSlice.ready({ account: loaded, catalog: table });
    const status = _tiers();
    if (status?.loadState === LoadState.Loading) return LOADING;
    const verified = LoadSlice.dataOf(status);
    const tier =
      verified && TierRulesSystem.standing(loaded, table.tiers, verified);
    return tier
      ? LoadSlice.ready({
          account: tier.account,
          catalog: { ...table, tiers: tier.tiers },
        })
      : null;
  });

  /**
   * The catalogue's rhythm (§4.1): the first head the account holds a
   * state for, else the catalogue's first (`StreakSystem.headOf`). `null`
   * before the catalogue and in a shop without a rhythm.
   */
  const rhythmHead = computed((): StreakDefinition | null => {
    const catalog = LoadSlice.dataOf(_catalog());
    if (catalog === null) return null;
    const states = LoadSlice.dataOf(_account())?.streaks ?? [];
    return StreakSystem.headOf(catalog.streaks, states);
  });

  /**
   * The rhythm the presenters judge by — the head; its rule in force and
   * the one that waits are `StreakRuleSystem.inForceOn` / `upcomingOn` on
   * the shop's today. `null` with `loyalty.streaks` off, before the
   * catalogue, and in a shop without a rhythm.
   */
  const rhythm = computed((): StreakDefinition | null =>
    deps.flags.streaks ? rhythmHead() : null,
  );

  /**
   * The rule the rhythm is judged by today; `null` as `rhythm` is, and
   * before the shop's today is known. A rule that is switched OFF is still
   * handed over: every presenter asks it.
   */
  const ruleInForce = computed(() => {
    const today = deps.today();
    return today === null ? null : ruleInForceOf(rhythm(), today);
  });

  /** The rule in force, summarised, for the medal detail's rhythm family (`rhythmRuleWords`); `null` as `ruleInForce` is. */
  const rhythmRule: Signal<StreakRuleSummary | null> = computed(() => {
    const rule = ruleInForce();
    return rule === null ? null : StreakRuleSystem.summary(rule);
  });

  /**
   * What the «Постижения» pages compute from: the catalogue, the account,
   * the family and season progress. `null` with `loyalty.achievements` off,
   * for a guest, without the readers, and for a client with no account.
   */
  const achievementsData: Signal<LoadSlice<AchievementsData> | null> = computed(
    () => {
      if (!deps.flags.achievements) return null;
      const account = _account();
      const catalog = _catalog();
      const progress = _progress();
      const seasons = _seasonProgress();
      if (
        account === null ||
        catalog === null ||
        progress === null ||
        seasons === null
      ) {
        return null;
      }
      if (deps.profileFailed()) return FAILED;
      const parts = [account, catalog, progress, seasons];
      if (parts.some((part) => part.loadState === LoadState.Failed)) {
        return account.loadState === LoadState.Ready && account.data === null
          ? null
          : FAILED;
      }
      const today = deps.today();
      if (
        !deps.gateOpen() ||
        today === null ||
        parts.some((part) => part.loadState === LoadState.Loading)
      ) {
        return LOADING;
      }
      const loadedAccount = LoadSlice.dataOf(account);
      const loadedCatalog = LoadSlice.dataOf(catalog);
      if (loadedAccount === null || loadedCatalog === null) return null;
      return LoadSlice.ready({
        catalog: loadedCatalog,
        account: loadedAccount,
        progress: new Map(
          (LoadSlice.dataOf(progress) ?? []).map((p) => [p.id, p]),
        ),
        seasonProgress: new Map(
          (LoadSlice.dataOf(seasons) ?? []).map((p) => [p.id, p]),
        ),
        today,
        previousVisitUtcMs: deps.previousVisitUtcMs(),
      });
    },
  );

  /** The presenters' context for the achievements pages; `null` until a card is open and worded. */
  const achievementsContext: Signal<AchievementsContext | null> = computed(
    () => {
      const context = deps.context();
      const words = deps.words();
      const name = deps.displayName();
      const zone = deps.zone();
      const today = deps.today();
      if (
        context === null ||
        words === null ||
        name === null ||
        zone === null ||
        today === null
      ) {
        return null;
      }
      const open = context.appointmentId !== null && !context.settled;
      return {
        words,
        catalog: context.catalog,
        subjectName: name,
        visit: open
          ? {
              legs: context.legs,
              start: context.start,
              locationId: context.locationId,
              birthdayToday: isBirthdayToday(deps.user(), today),
            }
          : null,
        zone,
      };
    },
  );

  /**
   * «Лоялност» as a wallet (§2.2) — `null` when every loyalty flag is off,
   * for a guest, without a loyalty reader, and for a client with no
   * account (the page is unreachable then: the glance draws no F). The
   * built page's gates; the vouchers' and the feed's reads ride inside
   * (each section follows its own, §2.2.4).
   */
  const wallet: Signal<LoadSlice<WalletVm> | null> = computed(() => {
    const flags = deps.flags;
    if (
      !flags.points &&
      !flags.streaks &&
      !flags.achievements &&
      !flags.tiers
    ) {
      return null;
    }
    const account = _account();
    const context = deps.context();
    const words = deps.words();
    const translate = deps.translate();
    if (
      account === null ||
      context === null ||
      words === null ||
      translate === null
    ) {
      return null;
    }
    if (deps.profileFailed()) return FAILED;
    const zone = deps.zone();
    const today = deps.today();
    if (
      !deps.gateOpen() ||
      zone === null ||
      today === null ||
      account.loadState === LoadState.Loading
    ) {
      return LOADING;
    }
    if (account.loadState === LoadState.Failed) return FAILED;
    if (account.data === null) return null;
    const usable = deps.rewardsUsable();
    const catalog = context.catalog;
    const stats = deps.stats();
    const tier = LoadSlice.dataOf(tierInputs());
    return LoadSlice.ready(
      walletVm({
        account: tier?.account ?? account.data,
        catalog: tier ? LoadSlice.ready(tier.catalog) : _catalog(),
        flags: deps.gateway && !tier ? { ...flags, tiers: false } : flags,
        paused: deps.paused(),
        usableGrants: usable ? context.grants : [],
        usableGrantsOnBill: usable ? context.grantsOnBill : [],
        visitsMs: deps.visitsMs(),
        lifetimeVisits: stats?.lifetimeVisitsCompleted ?? null,
        visitTitles: deps.visitNames(),
        visitBarbers: deps.visitBarbers(),
        inChairToday: deps.inChairToday(),
        today,
        zone,
        words,
        holder: deps.displayName(),
        sinceDay: stats?.firstVisitLocalDate ?? null,
        vouchers: _vouchers(),
        activity: deps.activity(),
        rhythm: rhythm(),
        online: deps.online(),
        isOwner: context.isOwner,
        visitGone: context.gone,
        covers: NO_COVERS,
        translate,
        // A counted service by its id; the card's catalogue names no
        // category by id, so a rule that counts categories says nothing
        // about them (V3-1: nothing breaks). The rule's id text is read as
        // a service's (`ServiceId.parse`, which every stored id passes): a
        // category's names no service, so the catalogue answers `null`.
        nameOf: (id) => {
          const service = ServiceId.parse(id);
          return service.ok ? catalog.serviceName(service.value) : null;
        },
      }),
    );
  });

  /**
   * «Рекорди» (§2.3.4) — follows `achievementsData` (`null` with
   * `loyalty.achievements` off, for a guest, without the readers, and for
   * a client with no account), computed over the history's loaded pages.
   */
  const records: Signal<LoadSlice<RecordsPageVm> | null> = computed(() => {
    const data = achievementsData();
    const ctx = achievementsContext();
    if (data === null || ctx === null) return null;
    if (data.loadState !== LoadState.Ready) return data;
    return LoadSlice.ready(
      recordsPageVm({
        data: data.data,
        ctx,
        stats: deps.stats(),
        rhythm: rhythm(),
        visits: deps.loadedVisits(),
        historyComplete: deps.historyComplete(),
      }),
    );
  });

  /**
   * F — the built tiles' gates, and two more reads the one card waits for
   * so its holdings line lands once: the vouchers (a failed read is no
   * voucher fact; the wallet says so) and, for the rhythm's fact, the
   * catalogue that holds the rule.
   */
  const loyaltyGlanceSlice = (
    gate: boolean,
    heldCouponIds: readonly CouponId[],
  ): ClientOverviewVm['loyalty'] => {
    const flags = deps.flags;
    if (!flags.points && !flags.achievements && !flags.streaks) {
      return undefined;
    }
    const account = _account();
    const words = deps.words();
    if (account === null || words === null) return undefined;
    const catalog = _catalog();
    const vouchers = _vouchers();
    const today = deps.today();
    if (!gate || today === null || account.loadState === LoadState.Loading) {
      return LOADING;
    }
    if (account.loadState === LoadState.Failed) return FAILED;
    if (account.data === null) return undefined;
    if (flags.points && catalog?.loadState === LoadState.Loading) {
      return LOADING;
    }
    if (flags.points && catalog?.loadState === LoadState.Failed) return FAILED;
    if (vouchers?.loadState === LoadState.Loading) return LOADING;
    if (flags.streaks && catalog?.loadState === LoadState.Loading) {
      return LOADING;
    }
    const vm = loyaltyGlanceVm({
      account: account.data,
      catalog: LoadSlice.dataOf(catalog),
      flags,
      visitsMs: deps.visitsMs(),
      lifetimeVisits: deps.stats()?.lifetimeVisitsCompleted ?? null,
      inChairToday: deps.inChairToday(),
      paused: deps.paused(),
      today,
      words,
      heldCouponIds,
      vouchers: LoadSlice.dataOf(vouchers),
      rhythm: rhythm(),
    });
    return vm === null ? undefined : LoadSlice.ready(vm);
  };

  /** G — the built module's gates over the medals in their rings and the records' line. */
  const medalsGlanceSlice = (gate: boolean): ClientOverviewVm['medals'] => {
    const data = achievementsData();
    const ctx = achievementsContext();
    if (data === null || ctx === null) return undefined;
    if (!gate || data.loadState === LoadState.Loading) return LOADING;
    if (data.loadState === LoadState.Failed) return FAILED;
    const vm = medalsGlanceVm(data.data, ctx);
    return vm === null ? undefined : LoadSlice.ready(vm);
  };

  /**
   * The dock's verb on a medal's page (§5.2, DV-C): «Добави фейд» while the
   * family is about a service the shop offers, the visit on screen can be
   * edited (open, online, not gone, the client not paused), this person's
   * services lack it and the family can still move. `null` otherwise: the
   * dock draws ✓ alone. Read inside the editor's `computed`.
   */
  const detailAction = (seriesId: BadgeSeriesId): DetailActionVm | null => {
    const data = LoadSlice.dataOf(achievementsData());
    const ctx = achievementsContext();
    const context = deps.context();
    if (data === null || ctx === null || context === null) return null;
    const series = seriesById(data, seriesId);
    if (series === null) return null;
    return detailActionOf(
      series,
      ctx,
      {
        online: deps.online(),
        visitGone: context.gone,
        paused: deps.paused(),
      },
      data,
    );
  };

  /**
   * The account and, by flag, the family progress and the season tracks —
   * all at once (an account that turns out absent makes the rest moot),
   * keyed by the client RECORD (D29): read through `withRecord`, so no
   * record is no account (the account `null`, the progress empty: today's
   * "no account" view) and a record that could not be read fails them all
   * (flip-3 plan F3-1 (a)); a retry resolves the record again.
   * `failedOnly` re-reads only what failed (a retry).
   */
  const loadLoyalty = (
    generation: number,
    uid: UserId,
    failedOnly: boolean,
  ): void => {
    const ports = deps.loyaltyPorts;
    if (ports === null) return;
    const due = (slice: LoadSlice<unknown> | null) =>
      slice !== null && (!failedOnly || slice.loadState === LoadState.Failed);
    const account = due(_account());
    const tiers = due(_tiers());
    const progress = due(_progress());
    const seasons = due(_seasonProgress());
    if (!account && !progress && !seasons && !tiers) return;
    // Loading at once, as a read sets it, while the record is resolved.
    const loading = <T>(target: WritableSignal<LoadSlice<T> | null>) => {
      if (target()?.loadState !== LoadState.Ready) target.set(LOADING);
    };
    if (tiers) loading(_tiers);
    if (account) loading(_account);
    if (progress) loading(_progress);
    if (seasons) loading(_seasonProgress);
    void deps.withRecord(
      generation,
      uid,
      async (customerId) => {
        const gateway = deps.gateway;
        if (tiers && gateway) {
          void deps.read(generation, _tiers, () =>
            gateway.callableClient(Callables.ManageTiers)({
              tierAction: TierAction.Progress,
              customerId,
            }),
          );
        }
        if (account) {
          void deps.read(generation, _account, () =>
            ports.loadLoyaltyAccount(customerId),
          );
        }
        if (progress) {
          void deps.read(generation, _progress, () =>
            ports.listBadgeProgress(customerId),
          );
        }
        if (seasons) {
          void deps.read(generation, _seasonProgress, () =>
            ports.listSeasonProgress(customerId),
          );
        }
      },
      // No record yet: no loyalty account either.
      () => {
        if (tiers) _tiers.set(null);
        if (account) _account.set(LoadSlice.ready(null));
        if (progress) _progress.set(LoadSlice.ready([]));
        if (seasons) _seasonProgress.set(LoadSlice.ready([]));
      },
      () => {
        const fail = <T>(target: WritableSignal<LoadSlice<T> | null>) => {
          if (target()?.loadState !== LoadState.Ready) target.set(FAILED);
        };
        if (tiers) fail(_tiers);
        if (account) fail(_account);
        if (progress) fail(_progress);
        if (seasons) fail(_seasonProgress);
      },
    );
  };

  /**
   * The catalogue, once per store: the port's answer as it is, judged
   * whole by `LoyaltyCatalogSystem.validate` (display order, `families`).
   * A good answer is kept; a failure — the read's, or a catalogue the
   * system refuses — never is, and fails the slice (F3-10).
   */
  const loadCatalog = async (): Promise<void> => {
    const ports = deps.catalogPorts;
    if (ports === null || _catalog() === null) return;
    if (catalogCache !== null) {
      _catalog.set(LoadSlice.ready(catalogCache));
      return;
    }
    _catalog.set(LOADING);
    const result = await deps.timed(() => ports.loadLoyaltyCatalog());
    const valid = result.ok
      ? LoyaltyCatalogSystem.validate(result.value)
      : null;
    if (valid !== null && valid.ok) {
      catalogCache = valid.value;
      if (_catalog() !== null) {
        _catalog.set(LoadSlice.ready(valid.value));
      }
    } else if (_catalog()?.loadState !== LoadState.Ready) {
      _catalog.set(FAILED);
    }
  };

  /**
   * The vouchers issued to the client record, whatever their state
   * (`listGiftVouchersForHolder`, D29); the wallet keeps what it shows.
   */
  const loadVouchers = async (
    generation: number,
    customerId: CustomerId,
  ): Promise<void> => {
    const reader = deps.vouchersReader;
    if (reader === null || _vouchers() === null) return;
    await deps.read(generation, _vouchers, () =>
      reader.listGiftVouchersForHolder(customerId),
    );
  };

  return {
    account: _account.asReadonly(),
    catalog: _catalog.asReadonly(),
    tierInputs,
    achievementsData,
    achievementsContext,
    rhythmRule,
    wallet,
    records,
    medalsChip: _medalsChip.asReadonly(),
    loyaltyGlanceSlice,
    medalsGlanceSlice,
    detailAction,
    setMedalsChip: (id) => {
      _medalsChip.set(id);
    },
    reset: (accountPresent) => {
      const flags = deps.flags;
      const loyalty =
        accountPresent &&
        deps.loyaltyPorts !== null &&
        (flags.points || flags.streaks || flags.achievements || flags.tiers);
      const when = <T>(flagOn: boolean): LoadSlice<T> | null =>
        flagOn ? LOADING : null;
      _tiers.set(when(loyalty && flags.tiers && deps.gateway !== null));
      _account.set(when(loyalty));
      _progress.set(when(loyalty && flags.achievements));
      _seasonProgress.set(when(loyalty && flags.achievements));
      _catalog.set(
        loyalty && deps.catalogPorts !== null
          ? catalogCache !== null
            ? LoadSlice.ready(catalogCache)
            : LOADING
          : null,
      );
      _vouchers.set(when(loyalty && deps.vouchersReader !== null));
      _medalsChip.set(CHIP_ALL);
      return loyalty;
    },
    loadInitial: (generation, uid) => {
      loadLoyalty(generation, uid, false);
      void loadCatalog();
      void deps.withRecord(
        generation,
        uid,
        (customerId) => loadVouchers(generation, customerId),
        () => {
          if (_vouchers() !== null) {
            _vouchers.set(LoadSlice.ready([]));
          }
        },
        () => {
          if (
            _vouchers()?.loadState !== LoadState.Ready &&
            _vouchers() !== null
          ) {
            _vouchers.set(FAILED);
          }
        },
      );
    },
    retryLoyalty: (generation, uid) => {
      loadLoyalty(generation, uid, true);
      if (_catalog()?.loadState === LoadState.Failed) void loadCatalog();
    },
    retryVouchers: (generation, uid) => {
      if (_vouchers()?.loadState === LoadState.Failed) {
        void deps.withRecord(generation, uid, (record) =>
          loadVouchers(generation, record),
        );
      }
    },
  };
}
