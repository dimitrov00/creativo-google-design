import { DOCUMENT } from '@angular/common';
import {
  DestroyRef,
  Injectable,
  type Signal,
  type WritableSignal,
  computed,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslocoService } from '@jsverse/transloco';
import { of, type Subscription } from 'rxjs';
import type { Appointment } from '@creativo/domains/booking/entities';
import type {
  AppointmentPhoto,
  ClientMoneyRecord,
  ClientStatsRecord,
} from '@creativo/domains/customers/entities';
import type { User } from '@creativo/domains/identity/entities';
import type { WaitlistRequest } from '@creativo/domains/waitlist/entities';
import {
  AppointmentPhotoId,
  type BadgeSeriesId,
  type BarberId,
  type CustomerId,
  type LocalDate,
  Result,
  type TimeZone,
  UtcEpochMs,
  type UserId,
} from '@creativo/domains/foundation/primitives';
import { RepositoryError } from '@creativo/domains/contracts/errors';
import type { ClientPrivacyCall } from '@creativo/domains/governance/components';
import { FlagName } from '@creativo/domains/contracts/components';
import { JournalFeed } from '@creativo/domains/loyalty/components';
import {
  Registration,
  Role,
  Roles,
} from '@creativo/domains/identity/components';
import type { ShopNow } from '@creativo/domains/foundation/components';
import { VisitFilter } from '@creativo/domains/customers/components';
import { ClientStatsSystem } from '@creativo/domains/customers/statistics';
import {
  type StreakRuleSummary,
  WalletSystem,
} from '@creativo/domains/loyalty/systems';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import {
  APPOINTMENT_PHOTO_PORTS,
  APPOINTMENT_READ_PORTS,
  AVATAR_PORTS,
  CLIENT_JOURNAL_PORTS,
  CLIENT_PRIVACY_PORTS,
  CLIENT_STATS_READ_PORTS,
  CLOCK_PORTS,
  COUPON_VOUCHER_PORTS,
  CUSTOMER_PORTS,
  FLAGS_PORTS,
  ID_PORTS,
  LOYALTY_ACCOUNT_READ_PORTS,
  LOYALTY_CATALOG_READ_PORTS,
  PHOTO_CONSENT_PORTS,
  PROFILE_PORTS,
  READ_AS_SESSION_PORTS,
  ROLES_ADMIN_PORTS,
  WAITLIST_READ_PORTS,
} from '@creativo/infrastructure/ports';
import { ShopZoneService } from '@creativo/features/shop-time';
import type { AchievementsContext } from './achievements.presenter';
import { barTitleOf } from './bar-title.presenter';
import {
  type ClientCardContext,
  ClientCardPage,
  ClientCardRegion,
  type ClientCardSubject,
  hasRecordKey,
} from './client-card.contracts';
import {
  clientPhotoVm,
  displayNameOf,
  isInChairToday,
  pauseOf,
  photoRailVm,
  quickActionsVm,
} from './client-card.presenter';
import {
  type AchievementsData,
  type BirthdayVm,
  type ClientErasureVm,
  type ClientHeroVm,
  type ClientOverviewVm,
  type ClientPhotoVm,
  type ClientPrivacyVm,
  type ClientRolesVm,
  type DetailActionVm,
  type LedgerPageVm,
  type RecordsPageVm,
  type VisitCardsVm,
  type VisitsPageVm,
  type WalletVm,
} from './client-pages.vm';
import { LoadSlice, LoadState, timedRead } from '@creativo/shared/view-state';
import {
  type ClientCardTranslate,
  type ClientCardWords,
  clientCardWordsOf,
} from './client-card.words';
import {
  birthdayVm,
  clientHeroVm,
  grantsBesideBirthday,
  overviewCapsulesVm,
  visitCardsVm,
} from './glance.presenter';
import type { HistoryRowsInput } from './history.presenter';
import { glanceReward, type LoyaltyFlags } from './loyalty.presenter';
import { PendingRevokesStore } from './pending-revokes.store';
import { createClientCardHistory } from './store/client-card-history';
import { createClientCardLedger } from './store/client-card-ledger';
import { createClientCardLoyalty } from './store/client-card-loyalty';
import { createClientCardPrivacy } from './store/client-card-privacy';
import { createClientCardConsent } from './store/client-card-consent';
import { createClientCardRoles } from './store/client-card-roles';
import { loadedLanguage } from '@creativo/infrastructure/i18n/angular';
import type { TranslateCode } from '@creativo/features/wording';

/** Every read settles within this, or counts as failed (§5.2.1). */
export const CLIENT_CARD_READ_TIMEOUT_MS = 10_000;

/** The past cuts one read asks for; the rail shows six of them (§3.1 I1). */
const PHOTOS_LIMIT = 12;

/** A read's answer as the store settles it — the ports' plain `Result`. */
type ReadAnswer<T> = Result<T, unknown>;

/** A read that did not answer in time (`CLIENT_CARD_READ_TIMEOUT_MS`), or threw — `timedRead`'s two failure answers. */
const READ_FAILURES = {
  timedOut: Result.err(RepositoryError.readFailed(null, 'timeout')),
  threw: Result.err(RepositoryError.readFailed(null, 'threw')),
} as const;

const EMPTY_HERO: ClientHeroVm = {
  name: '',
  line: null,
  tier: null,
  avatarSrc: null,
  initialsFrom: '',
  paused: false,
};

const EMPTY_OVERVIEW: ClientOverviewVm = {
  actions: [],
  canRemove: false,
  failed: [],
};

const LOADING = LoadSlice.loading;
const FAILED = LoadSlice.failed;

function loadStateOf(slice: LoadSlice<unknown> | null): LoadState | null {
  return slice?.loadState ?? null;
}

/**
 * `users/{uid}` as the card reads it: `PROFILE_PORTS.loadProfile` answers
 * the STORED body, and a `PROVISIONED` stub (an account that signed in
 * but never registered) is no profile — the card names no stub and dials
 * no stub's number, as before the identity flip (flip-2 plan §3.5).
 */
function registeredOnly(user: User | null): User | null {
  return user !== null && Registration.isRegistered(user) ? user : null;
}

/** A known client record as the read answers it: `READY` with the id, `EMPTY` for none. */
function recordSliceOf(
  record: CustomerId | null,
): LoadSlice.WithEmpty<CustomerId> {
  return record === null ? LoadSlice.empty : LoadSlice.ready(record);
}

/**
 * THE CLIENT CARD'S DATA (client-card-redesign §5.2.1) — everything the
 * visit sheet's client stack shows about one person: their profile, their
 * visits and photos, their loyalty. Provided by the visit editor and
 * resolved lazily, so nothing constructs it until a card opens. Every read
 * of the record's — stats, history, photos, vouchers, and the loyalty
 * (account, progress, journal: keyed by the client RECORD, D29) — waits on
 * the record the card resolves (`withRecord`).
 *
 * Every read port is optional (a missing port is an absent slice) — the
 * clock (`CLOCK_PORTS`) and the shop's zone (`ShopZoneService`, the default
 * location's: no location is in the card's scope, Law 7.2) are required —
 * and every read is a `Result` with a 10 s timeout that settles as failed.
 * The zone is folded into the card's loading state: until it resolves the
 * head is the seat's snapshot and the gate stays shut. `users/{uid}`
 * is read first — the D-9 gate: nothing under the head paints before the
 * profile says whether the client is paused — then the rest in parallel.
 * The flags are read once; a flag off never reads its data. A re-open of
 * the same person refreshes without skeletons (the answers so far stay on
 * screen, and a refresh that fails keeps them); another person starts
 * over. The loyalty catalogue is read once for the store's life.
 *
 * The store holds data; the pure presenters word it. The pages that draw
 * the achievements compute their own VM from `achievementsData` and
 * `achievementsContext` (`medalsPageVm`, `medalScopeVm`,
 * `medalDetailVm`), so nothing here is re-created per change detection.
 */
@Injectable()
export class ClientCardStore {
  private readonly profiles = inject(PROFILE_PORTS, { optional: true });
  private readonly avatars = inject(AVATAR_PORTS, { optional: true });
  /**
   * The client RECORD of the account (D29) — read once per person; stats,
   * money, history, photos and vouchers are all keyed by it. Absent (no
   * port bound) reads as no record.
   */
  private readonly customers = inject(CUSTOMER_PORTS, { optional: true });
  private readonly statsReader = inject(CLIENT_STATS_READ_PORTS, {
    optional: true,
  });
  private readonly waitlistReader = inject(WAITLIST_READ_PORTS, {
    optional: true,
  });
  private readonly historyReader = inject(APPOINTMENT_READ_PORTS, {
    optional: true,
  });
  private readonly photosReader = inject(APPOINTMENT_PHOTO_PORTS, {
    optional: true,
  });
  /** The record's loyalty account and its badge and season progress. */
  private readonly loyaltyPorts = inject(LOYALTY_ACCOUNT_READ_PORTS, {
    optional: true,
  });
  /** The published catalogue, the rhythm's heads included. */
  private readonly catalogPorts = inject(LOYALTY_CATALOG_READ_PORTS, {
    optional: true,
  });
  /** The gift vouchers a person holds (revision 3 §4.5): the wallet's holdings, the glance's voucher fact. */
  private readonly vouchersReader = inject(COUPON_VOUCHER_PORTS, {
    optional: true,
  });
  /** The journal as a feed (§4.7): the wallet's «Движение» and the ledger page. */
  private readonly journalPorts = inject(CLIENT_JOURNAL_PORTS, {
    optional: true,
  });
  /** The browser's clock (`CLOCK_PORTS`): «now» is read once per `open`. */
  private readonly clock = inject(CLOCK_PORTS);
  /**
   * A support read-as (OR-24): the owner's walls hold inside it (ruling
   * 2026-11-24) — the client's own words stay off the card and the spend is
   * never asked for, whatever roles the target holds. Unbound reads as none.
   */
  private readonly readingAs = toSignal(
    inject(READ_AS_SESSION_PORTS, { optional: true })?.observeReadAs() ??
      of(null),
    { initialValue: null },
  );
  /**
   * The shop's zone (Law 7.2, Phase 4a 4A-11): no location is in the card's
   * scope, so it is the deployment's default location's — read once per
   * session and cached. `null` until it resolves: the head is the seat's
   * snapshot and everything under it its skeleton until then (the D-9
   * gate waits for it, as for the profile). A zone that cannot be read is
   * the whole card's S7, as a failed profile read is (4A-2 (e)), and its
   * retry reads the zone again.
   */
  private readonly shopZones = inject(ShopZoneService);
  private readonly zone: Signal<TimeZone | null> = this.shopZones.defaultZone();
  private readonly zoneFailed: Signal<boolean> =
    this.shopZones.defaultZoneFailed();
  private readonly transloco = inject(TranslocoService);
  private readonly window = inject(DOCUMENT).defaultView;

  /** The loyalty flags, read once (`config/feature-flags.json`, `FLAGS_PORTS`). */
  private readonly flags: LoyaltyFlags = (() => {
    const flags = inject(FLAGS_PORTS);
    return {
      points: flags.flagOn(FlagName.LoyaltyPoints),
      streaks: flags.flagOn(FlagName.LoyaltyStreaks),
      achievements: flags.flagOn(FlagName.LoyaltyAchievements),
      tiers: flags.flagOn(FlagName.LoyaltyTiers),
    };
  })();
  /** `client.privacy`, read once beside the loyalty flags: off, the privacy block is absent. */
  private readonly privacyOn = inject(FLAGS_PORTS).flagOn(
    FlagName.ClientPrivacy,
  );
  /**
   * An admin's data-subject callables (audit-hardening Phase 3, WS-C /
   * WS-D) — optional: unbound, the privacy block is absent.
   */
  private readonly privacyPorts = inject(CLIENT_PRIVACY_PORTS, {
    optional: true,
  });
  /** Mints each privacy and roles act's `operationId` (WS-4.1); unbound, the privacy and «Роли» blocks are absent. */
  private readonly ids = inject(ID_PORTS, { optional: true });
  /**
   * The admin's roles change (`setRoles`, security hardening S-WS-E) —
   * optional: unbound, the «Роли» block is absent.
   */
  private readonly rolesPorts = inject(ROLES_ADMIN_PORTS, { optional: true });
  /**
   * The failed revokes, per account (S-RU-10): each one's Save stays
   * offered until a revoke succeeds — root-provided, so the memory outlives
   * this sheet's store (review round 1, finding 6).
   */
  private readonly revokes = inject(PendingRevokesStore);

  /** Bumped by every `open`: an answer for an older one is dropped. */
  private generation = 0;
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();
  private waitlistSubscription: Subscription | null = null;

  private readonly _subject = signal<ClientCardSubject | null>(null);
  /**
   * The subject's client record, once read: the id, `null` for an account
   * with no record yet (today's "no stats yet"), `undefined` before the
   * read has answered — or when it failed, so a retry reads it again.
   */
  private readonly _customerId = signal<CustomerId | null | undefined>(
    undefined,
  );
  /** The record's id as the rows key their story; `null` until it is known, or for none. */
  readonly customerId = computed<CustomerId | null>(
    () => this._customerId() ?? null,
  );
  private readonly _context = signal<ClientCardContext | null>(null);
  /** The open's one clock reading (`CLOCK_PORTS`); the epoch before the first `open`. */
  private readonly _nowUtcMs = signal<UtcEpochMs>(UtcEpochMs.EPOCH);
  private readonly _profile = signal<LoadSlice<User | null> | null>(null);
  private readonly _stats = signal<LoadSlice<ClientStatsRecord | null> | null>(
    null,
  );
  private readonly _avatar = signal<string | null>(null);
  private readonly _money = signal<ClientMoneyRecord | null>(null);
  private readonly _waitlist = signal<LoadSlice<
    readonly WaitlistRequest[]
  > | null>(null);
  private readonly _photos = signal<LoadSlice<
    readonly AppointmentPhoto[]
  > | null>(null);
  private readonly _online = signal(this.window?.navigator.onLine ?? true);

  /** The person the card is about; `null` before the first `open`. */
  readonly subject = this._subject.asReadonly();

  /** Follows `navigator.onLine` and its events. No "data from" time: the ports return no cache metadata. */
  readonly online = this._online.asReadonly();

  /**
   * The language the catalogue has loaded, once it has: `translate()` is
   * only ever asked of a loaded language, so no lookup here can start a
   * load (a write) from inside a `computed`.
   */
  private readonly loadedLang = toSignal(loadedLanguage(this.transloco), {
    initialValue: null,
  });

  /**
   * The catalogue's own reading in the loaded language, for the shared
   * sentence builders (`rhythmRuleWords` reads the `rhythmRule.*` keys
   * through it); `null` until the catalogue has loaded.
   */
  private readonly translate: Signal<ClientCardTranslate | null> = computed(
    () => {
      const lang = this.loadedLang();
      return lang === null
        ? null
        : (key, params) => this.transloco.translate(key, params, lang);
    },
  );

  /** The card's words in the active language; `null` until its catalogue has loaded. */
  readonly words: Signal<ClientCardWords | null> = computed(() => {
    const lang = this.loadedLang();
    const translate = this.translate();
    return lang === null || translate === null
      ? null
      : clientCardWordsOf(translate, lang);
  });

  /**
   * `errors.<code>` in the loaded language — the code itself when the
   * catalogue has no copy (`translateCodedError`'s contract) — for the
   * privacy block's refusal words; `null` until the catalogue has loaded.
   */
  private readonly translateCode: Signal<TranslateCode | null> = computed(
    () => {
      const lang = this.loadedLang();
      if (lang === null) return null;
      return (code, params) => {
        const key = `errors.${code}`;
        const worded = this.transloco.translate(key, params, lang);
        return worded === key ? code : worded;
      };
    },
  );

  private readonly user = computed(() => LoadSlice.dataOf(this._profile()));
  private readonly stats = computed(() => LoadSlice.dataOf(this._stats()));
  /**
   * "Now" on the shop's wall clock (Law 7.3), derived ONCE from the open's
   * clock reading in the shop's zone — what the presenters read «днес» and
   * what is still to come by; `null` until the zone resolves (the rows wait
   * for it, the page stays loading).
   */
  private readonly shopNow = computed((): ShopNow | null => {
    const zone = this.zone();
    return zone === null
      ? null
      : ZonedTimeSystem.shopNow(this._nowUtcMs(), zone);
  });

  /** The shop calendar's today on the shop's zone; `null` until the zone resolves. */
  private readonly today = computed(
    (): LocalDate | null => this.shopNow()?.localDate ?? null,
  );
  private readonly paused = computed(() => {
    const zone = this.zone();
    return (
      zone !== null && pauseOf(this.user(), this._nowUtcMs(), zone) !== null
    );
  });

  /** `users/{uid}`, `clientStats/{uid}` or the shop's zone failed: the whole card's S7. */
  private readonly profileFailed = computed(
    () =>
      loadStateOf(this._profile()) === LoadState.Failed ||
      loadStateOf(this._stats()) === LoadState.Failed ||
      this.zoneFailed(),
  );

  /**
   * The D-9 gate: the profile and the stats have answered (a port that is
   * not bound counts as answered with nothing), and the shop's zone is
   * known. Every module under the head waits for it.
   */
  private readonly gateOpen = computed(() => {
    const profile = loadStateOf(this._profile());
    const stats = loadStateOf(this._stats());
    return (
      hasRecordKey(this._subject()) &&
      this.zone() !== null &&
      (profile === null || profile === LoadState.Ready) &&
      (stats === null || stats === LoadState.Ready)
    );
  });

  /** The User name once read, else the seat's label (the bar title, the photo page). */
  readonly displayName = computed(() => {
    const subject = this._subject();
    return subject === null ? null : displayNameOf(subject, this.user());
  });

  /**
   * The visits the rhythm reads: the instants the stats' worked visits of the
   * last year stored (Law 7.3).
   */
  private readonly visitsMs = computed(
    (): readonly UtcEpochMs[] =>
      this.stats()?.last365VisitsCompleted.map((fact) => fact.startUtcMs) ?? [],
  );

  private readonly inChairToday = computed(() => {
    const context = this._context();
    const now = this.shopNow();
    return context !== null && now !== null && isInChairToday(context, now);
  });

  /**
   * The start of the client's last worked visit before the one on screen —
   * what «Ново» is measured from (`ClientStatsSystem.previousVisit`), each
   * visit read as its instant on the shop's zone here, at the boundary. The
   * visit on screen arrives as its id (Law 7.4).
   */
  private readonly previousVisitUtcMs = computed((): UtcEpochMs | null => {
    const stats = this.stats();
    const current = this._context()?.appointmentId ?? null;
    if (stats === null) return null;
    return ClientStatsSystem.previousVisit(stats, current);
  });

  /**
   * A held reward can be spent on THIS visit now: the subject owns it, the
   * device is online, the visit is not gone and the client is not paused
   * (the built «Лоялност» page's gate, named once).
   */
  private readonly rewardsUsable = computed(() => {
    const context = this._context();
    // The wallet's own write gate (`WalletSystem.writable`), named once.
    return (
      context !== null &&
      WalletSystem.writable({
        isOwner: context.isOwner,
        visitGone: context.gone,
        online: this._online(),
        paused: this.paused(),
      })
    );
  });

  private readonly historyCtrl = createClientCardHistory({
    historyReader: this.historyReader,
    photosReader: this.photosReader,
    subject: this._subject.asReadonly(),
    customerId: this._customerId.asReadonly(),
    context: this._context.asReadonly(),
    words: this.words,
    shopNow: this.shopNow,
    zone: this.zone,
    stats: this.stats,
    money: this._money.asReadonly(),
    readingAs: this.readingAs,
    online: this._online.asReadonly(),
    profileFailed: this.profileFailed,
    gateOpen: this.gateOpen,
    getGeneration: () => this.generation,
    timed: (read) => this.timed(read),
    withRecord: (generation, uid, run, none, failed) =>
      this.withRecord(generation, uid, run, none, failed),
  });

  private readonly loyaltyCtrl = createClientCardLoyalty({
    loyaltyPorts: this.loyaltyPorts,
    catalogPorts: this.catalogPorts,
    vouchersReader: this.vouchersReader,
    flags: this.flags,
    context: this._context.asReadonly(),
    words: this.words,
    displayName: this.displayName,
    zone: this.zone,
    today: this.today,
    user: this.user,
    stats: this.stats,
    paused: this.paused,
    profileFailed: this.profileFailed,
    gateOpen: this.gateOpen,
    online: this._online.asReadonly(),
    visitsMs: this.visitsMs,
    inChairToday: this.inChairToday,
    previousVisitUtcMs: this.previousVisitUtcMs,
    rewardsUsable: this.rewardsUsable,
    translate: this.translate,
    visitNames: this.historyCtrl.visitNames,
    visitBarbers: this.historyCtrl.visitBarbers,
    loadedVisits: this.historyCtrl.loadedVisits,
    historyComplete: this.historyCtrl.historyComplete,
    activity: () => this.ledgerCtrl.activity(),
    timed: (read) => this.timed(read),
    read: (generation, target, read) => this.read(generation, target, read),
    withRecord: (generation, uid, run, none, failed) =>
      this.withRecord(generation, uid, run, none, failed),
  });

  private readonly ledgerCtrl = createClientCardLedger({
    journalPorts: this.journalPorts,
    subject: this._subject.asReadonly(),
    customerId: this._customerId.asReadonly(),
    words: this.words,
    displayName: this.displayName,
    today: this.today,
    online: this._online.asReadonly(),
    profileFailed: this.profileFailed,
    gateOpen: this.gateOpen,
    account: this.loyaltyCtrl.account,
    catalog: this.loyaltyCtrl.catalog,
    visitNames: this.historyCtrl.visitNames,
    visitBarbers: this.historyCtrl.visitBarbers,
    getGeneration: () => this.generation,
    timed: (read) => this.timed(read),
    read: (generation, target, read) => this.read(generation, target, read),
    withRecord: (generation, uid, run, none, failed) =>
      this.withRecord(generation, uid, run, none, failed),
  });

  private readonly privacyCtrl = createClientCardPrivacy({
    privacyPorts: this.privacyPorts,
    ids: this.ids,
    privacyOn: this.privacyOn,
    words: this.words,
    translateCode: this.translateCode,
    customerId: this.customerId,
    online: this._online.asReadonly(),
    context: this._context.asReadonly(),
  });

  private readonly consentCtrl = createClientCardConsent({
    consentPorts: inject(PHOTO_CONSENT_PORTS, { optional: true }),
    ids: this.ids,
    words: this.words,
    translateCode: this.translateCode,
    customerId: this.customerId,
    online: this._online.asReadonly(),
    context: this._context.asReadonly(),
    now: () => this.readNow(),
  });
  /** «Снимки от посещенията» (the client's photo consent) and its one act; `null` is no group. */
  readonly photoConsent = this.consentCtrl.photoConsent;
  readonly setPhotoConsent = this.consentCtrl.setPhotoConsent;

  private readonly rolesCtrl = createClientCardRoles({
    rolesPorts: this.rolesPorts,
    ids: this.ids,
    revokes: this.revokes,
    words: this.words,
    translateCode: this.translateCode,
    context: this._context.asReadonly(),
    subject: this._subject.asReadonly(),
    user: this.user,
    online: this._online.asReadonly(),
  });

  /**
   * What the staff rows are worded with — the built `historyRows` (by
   * year) and revision 3's `visitsRows` (by month) take the same input,
   * and the medal detail words its counted visits with it. `null` until
   * the card is open on an account, worded, and its history is read (in
   * any state: a loading history is an empty page of rows).
   */
  readonly visitRowsInput: Signal<HistoryRowsInput | null> =
    this.historyCtrl.visitRowsInput;

  /**
   * What the «Постижения» pages compute from: the catalogue, the account,
   * the family and season progress. `null` with `loyalty.achievements` off,
   * for a guest, without the readers, and for a client with no account.
   */
  readonly achievementsData: Signal<LoadSlice<AchievementsData> | null> =
    this.loyaltyCtrl.achievementsData;

  /** The presenters' context for the achievements pages; `null` until a card is open and worded. */
  readonly achievementsContext: Signal<AchievementsContext | null> =
    this.loyaltyCtrl.achievementsContext;

  // ── Revision 3: the re-drawn pages (§4.9) ──────────────────────────────
  //
  // Each page's model is composed from the presenter files over the slices
  // above. The built `glance`, `loyalty` and `history` went with their
  // bodies in W4.

  /**
   * A — the centred hero: the face and the name from the seat at once; the
   * line, the plate and the ring once the gate opens. The plate needs the
   * account and the catalogue (`loyalty.tiers`): until they have answered
   * the face stands without it, and a paused client's warning ring is
   * never kept waiting on them.
   */
  readonly hero: Signal<ClientHeroVm> = computed(() => {
    const subject = this._subject();
    if (subject === null) return EMPTY_HERO;
    const tier = this.loyaltyCtrl.tierInputs();
    return clientHeroVm({
      subject,
      user: this.user(),
      settled: this.gateOpen(),
      stats: this.stats(),
      statsKnown: this._stats() !== null,
      avatarSrc: this._avatar(),
      nowUtcMs: this._nowUtcMs(),
      zone: this.zone(),
      words: this.words(),
      tier: LoadSlice.dataOf(tier),
    });
  });

  /**
   * The face the hero shows (the seat's own picture, else the account's),
   * `null` with neither — what the visit editor's photo page gives a past
   * cut's person (`staff-visit-editor.ts`, `pastCut`), so the push keeps
   * the face the card just showed.
   */
  readonly avatarSrc: Signal<string | null> = computed(
    () => this.hero().avatarSrc,
  );

  /**
   * BD — the birthday card, once the profile has answered (a birthday is
   * never promised by a skeleton); `null` on any other day, for a guest and
   * without a date of birth. The gift rides it only where a reward can be
   * spent: a companion's, an offline, a gone or a paused card keeps the
   * band alone.
   */
  private readonly birthday = computed((): BirthdayVm | null => {
    const context = this._context();
    const words = this.words();
    const today = this.today();
    if (
      context === null ||
      words === null ||
      today === null ||
      this._subject()?.userId == null ||
      !this.gateOpen()
    ) {
      return null;
    }
    const usable = this.rewardsUsable();
    return birthdayVm({
      user: this.user(),
      today,
      grants: usable ? context.grants : [],
      grantsOnBill: usable ? context.grantsOnBill : [],
      words,
    });
  });

  /** E beside BD: the ready reward, less the gift the birthday card carries today (§2.1.2). */
  private readonly rewardBesideBirthday = computed(() => {
    const context = this._context();
    const words = this.words();
    const today = this.today();
    if (context === null || words === null || today === null) return null;
    const birthday = this.birthday();
    return glanceReward(
      grantsBesideBirthday(context.grants, birthday),
      today,
      words,
      grantsBesideBirthday(context.grantsOnBill, birthday),
    );
  });

  /**
   * The glance under the hero (§2.1): each module's `LoadSlice`, an absent key
   * an absent module, the birthday card as a fact of the day, and the
   * regions whose read failed. The built `glance`'s gates, module for
   * module; what changed is what each module is made of.
   */
  readonly overview: Signal<ClientOverviewVm> = computed(() => {
    const subject = this._subject();
    const context = this._context();
    const words = this.words();
    const zone = this.zone();
    // The shop's zone is part of the card's wording: until it is known the
    // glance is the bare head, as while the words load — and a zone that
    // cannot be read is the whole card's S7, its retry the profile's
    // (4A-2 (e)).
    if (subject === null || context === null || words === null) {
      return EMPTY_OVERVIEW;
    }
    if (zone === null) {
      return hasRecordKey(subject) && this.zoneFailed()
        ? {
            actions: [],
            canRemove: this._online() && !context.gone && !context.pinned,
            failed: [ClientCardRegion.Profile],
          }
        : EMPTY_OVERVIEW;
    }
    const online = this._online();
    const nowUtcMs = this._nowUtcMs();
    const user = this.user();
    const stats = this.stats();
    const name = this.displayName() ?? subject.label;
    const actions = quickActionsVm({
      subject,
      user,
      name,
      stats,
      context,
      online,
      nowUtcMs,
      zone,
      words,
    });
    const canRemove = online && !context.gone && !context.pinned;
    if (!hasRecordKey(subject)) return { actions, canRemove, failed: [] };
    if (this.profileFailed()) {
      return { actions, canRemove, failed: [ClientCardRegion.Profile] };
    }
    const gate = this.gateOpen();
    const failed: ClientCardRegion[] = [];
    const overview: {
      -readonly [K in keyof ClientOverviewVm]: ClientOverviewVm[K];
    } = { actions, canRemove, failed };

    // B — warnings and tags only: no tier (the plate says it), no birthday
    // (the card does), so the row waits for the gate alone.
    if (!gate) {
      overview.capsules = LOADING;
    } else {
      const capsules = overviewCapsulesVm({
        user,
        stats,
        nowUtcMs,
        zone,
        words,
      });
      if (capsules.shown.length > 0) {
        overview.capsules = LoadSlice.ready(capsules);
      }
    }

    // BD
    const birthday = this.birthday();
    if (birthday !== null) overview.birthday = birthday;

    // E — as built, less the gift the birthday card carries today.
    if (
      context.isOwner &&
      context.grants.length + context.grantsOnBill.length > 0 &&
      online &&
      !context.gone
    ) {
      if (!gate) {
        overview.reward = LOADING;
      } else if (this.rewardsUsable()) {
        const reward = this.rewardBesideBirthday();
        if (reward !== null) {
          overview.reward = LoadSlice.ready(reward);
        }
      }
    }

    // H — the three cards
    const visits = this.visitCardsSlice(gate);
    if (visits !== undefined) {
      overview.visits = visits;
      if (visits.loadState === LoadState.Failed) {
        failed.push(ClientCardRegion.Visits);
      }
    }

    // F — one card: the points, what they buy, what else is held.
    const loyalty = this.loyaltyCtrl.loyaltyGlanceSlice(
      gate,
      [...context.grants, ...context.grantsOnBill].map(
        (grant) => grant.couponId,
      ),
    );
    if (loyalty !== undefined) {
      overview.loyalty = loyalty;
      if (loyalty.loadState === LoadState.Failed) {
        failed.push(ClientCardRegion.Loyalty);
      }
    }

    // G — the medals and the records' line
    const medals = this.loyaltyCtrl.medalsGlanceSlice(gate);
    if (medals !== undefined) {
      overview.medals = medals;
      if (medals.loadState === LoadState.Failed) {
        failed.push(ClientCardRegion.Achievements);
      }
    }

    // I — as built: waits for the featured visit, whose photos it leaves out.
    const photos = this._photos();
    if (photos !== null) {
      const history = this.historyCtrl.state();
      if (
        !gate ||
        photos.loadState === LoadState.Loading ||
        history?.loadState === LoadState.Loading
      ) {
        overview.photos = LOADING;
      } else if (photos.loadState === LoadState.Failed) {
        overview.photos = FAILED;
        failed.push(ClientCardRegion.Photos);
      } else {
        const rail = photoRailVm(
          photos.data,
          [this.historyCtrl.featuredVisitId(), context.appointmentId],
          nowUtcMs,
          zone,
          words,
        );
        if (rail.length > 0) overview.photos = LoadSlice.ready(rail);
      }
    }
    return overview;
  });

  /** H — the built module's gates over the three cards: the list, then the waitlist and the photos the cards carry. */
  private visitCardsSlice(gate: boolean): LoadSlice<VisitCardsVm> | undefined {
    const subject = this._subject();
    const context = this._context();
    const words = this.words();
    const history = this.historyCtrl.state();
    const zone = this.zone();
    if (
      !hasRecordKey(subject) ||
      context === null ||
      words === null ||
      history === null
    ) {
      return undefined;
    }
    const now = this.shopNow();
    if (zone === null || now === null) return LOADING;
    if (!gate || history.loadState === LoadState.Loading) return LOADING;
    if (history.loadState === LoadState.Failed) return FAILED;
    const waitlist = this._waitlist();
    const photos = this._photos();
    const settled = (slice: LoadSlice<unknown> | null) =>
      slice === null || slice.loadState !== LoadState.Loading;
    if (!settled(waitlist) || !settled(photos)) return LOADING;
    return LoadSlice.ready(
      visitCardsVm({
        appointments: history.appointments,
        subjectUserId: subject.userId,
        subjectCustomerId: this._customerId() ?? null,
        context,
        photos: LoadSlice.dataOf(photos) ?? [],
        waitlist: LoadSlice.dataOf(waitlist),
        paused: this.paused(),
        count: this.stats()?.lifetimeVisitsCompleted ?? 0,
        clientWords:
          this.readingAs() === null &&
          Roles.readsClientWords(context.viewer?.roles ?? []),
        now,
        zone,
        words,
      }),
    );
  }

  /** The rule in force, summarised, for the medal detail's rhythm family (`rhythmRuleWords`); `null` as `ruleInForce` is. */
  readonly rhythmRule: Signal<StreakRuleSummary | null> =
    this.loyaltyCtrl.rhythmRule;

  /**
   * «Лоялност» as a wallet (§2.2) — `null` when every loyalty flag is off,
   * for a guest, without a loyalty reader, and for a client with no
   * account (the page is unreachable then: the glance draws no F). The
   * built page's gates; the vouchers' and the feed's reads ride inside
   * (each section follows its own, §2.2.4).
   */
  readonly wallet: Signal<LoadSlice<WalletVm> | null> = this.loyaltyCtrl.wallet;

  /**
   * «Движение», the ledger page (§2.2.6): the pill, its pages, the foot.
   * Its line needs the balance, so the page waits for the account as the
   * wallet does; a page that is not read (`loyalty.points` off, no reader,
   * a guest, no account) is unreachable and reads as failed, the built
   * history's rule for a list without its reader.
   */
  readonly ledger: Signal<LedgerPageVm> = this.ledgerCtrl.ledger;

  /** The chip «Постижения» is open on; `all` at open and for every new person. */
  readonly medalsChip: Signal<string> = this.loyaltyCtrl.medalsChip;

  /**
   * «Рекорди» (§2.3.4) — follows `achievementsData` (`null` with
   * `loyalty.achievements` off, for a guest, without the readers, and for
   * a client with no account), computed over the history's loaded pages.
   */
  readonly records: Signal<LoadSlice<RecordsPageVm> | null> =
    this.loyaltyCtrl.records;

  /**
   * «Посещения» (§2.5) — the two quiet lines and the shared browser's
   * input, by month. The built `history`'s gates: the first page's read,
   * behind the profile's; before the words or the subject the page is
   * blank, without a reader it has failed.
   */
  readonly visits: Signal<VisitsPageVm> = this.historyCtrl.visits;

  /** The history's loaded pages, newest first: `countsToward` and «По години» read them. */
  readonly loadedVisits: Signal<readonly Appointment[]> =
    this.historyCtrl.loadedVisits;

  /** The loaded pages are the client's WHOLE history: read, and no cursor left. */
  readonly historyComplete: Signal<boolean> = this.historyCtrl.historyComplete;

  constructor() {
    const destroyRef = inject(DestroyRef);
    const window = this.window;
    if (window !== null) {
      const online = () => this._online.set(true);
      const offline = () => this._online.set(false);
      window.addEventListener('online', online);
      window.addEventListener('offline', offline);
      destroyRef.onDestroy(() => {
        window.removeEventListener('online', online);
        window.removeEventListener('offline', offline);
      });
    }
    destroyRef.onDestroy(() => {
      this.generation += 1;
      this.waitlistSubscription?.unsubscribe();
      for (const timer of this.timers) clearTimeout(timer);
      this.timers.clear();
    });
  }

  /**
   * Opens the card on a person. Idempotent per subject id: a re-open of the
   * same person refreshes every read without skeletons; another person
   * starts over. A record the subject names (`subject.customerId` — S-WS-F,
   * S-RU-15) is known at once: it is read by its id for its erasure tag, and
   * what the record keys (the stats, the visits, the photos) waits on nothing.
   * What only an account has (the profile, the picture, the waitlist, the
   * loyalty) stays absent for a walk-in. A typed guest reads nothing.
   */
  open(subject: ClientCardSubject, context: ClientCardContext): void {
    untracked(() => {
      const same = this._subject()?.id === subject.id;
      this._subject.set(subject);
      this._context.set(context);
      this._nowUtcMs.set(this.readNow());
      this.generation += 1;
      if (!same) this.reset(subject);
      else {
        this.privacyCtrl.onReopenSame();
        this.rolesCtrl.onReopenSame(subject);
      }
      if (subject.customerId !== null) {
        // The record is the key: the privacy block becomes decidable now.
        // Its tag is read once per person (a re-open after a failed read
        // asks again); the preview and erasure answers keep it current.
        this._customerId.set(subject.customerId);
        if (this.privacyCtrl.needsErasureStatus()) {
          void this.loadRecordById(this.generation, subject.customerId);
        }
      }
      if (subject.userId !== null) {
        void this.loadAll(this.generation, subject.userId);
      } else if (subject.customerId !== null) {
        this.loadKeyedByRecord(this.generation, null);
      }
    });
  }

  /**
   * L «Лични данни» (audit-hardening Phase 3, WS-C) — the admin's privacy
   * block, a separate block after the exits (never part of `overview`).
   */
  readonly privacy: Signal<ClientPrivacyVm | null> = this.privacyCtrl.privacy;

  /**
   * «Изтегли данните»: `exportClientData` for the person's record, under
   * ONE operation id per act.
   */
  exportData(): Promise<ClientPrivacyCall.Exported | null> {
    return this.privacyCtrl.exportData();
  }

  /** L — the erasure's rows (audit-hardening Phase 3, WS-D, P3-DEP-22) in the privacy block. */
  readonly erasure: Signal<ClientErasureVm | null> = this.privacyCtrl.erasure;

  /** «Изтрий личните данни» (the record) or a sibling's row. */
  previewErasure(customerId: CustomerId): Promise<void> {
    return this.privacyCtrl.previewErasure(customerId);
  }

  /** The alert's «Изтрий»: EXACTLY the call captured at the preview. */
  confirmErasure(): Promise<void> {
    return this.privacyCtrl.confirmErasure();
  }

  /** The alert's «Отказ», Escape or the scrim: the previewed act is dropped — nothing is called. */
  dismissErasure(): void {
    this.privacyCtrl.dismissErasure();
  }

  /** «Роли» (security hardening S-WS-E, S-RU-13, S-L-18) — the admin's roles block. */
  readonly roles: Signal<ClientRolesVm | null> = this.rolesCtrl.roles;

  /** One role's row: on ⇄ off in the set Save would send. */
  toggleRole(role: Role): void {
    this.rolesCtrl.toggleRole(role);
  }

  /** One barber record's tile: tick it (the account is that barber), or untick the ticked one. */
  toggleBarber(barberId: BarberId): void {
    this.rolesCtrl.toggleBarber(barberId);
  }

  /** «Запази ролите»: `setRoles` for the person's account with the set the toggles show. */
  saveRoles(): Promise<void> {
    return this.rolesCtrl.saveRoles();
  }

  /** «Покажи още»: the next page of the history (a no-op offline, at the end, or while one is loading). */
  loadMoreHistory(): void {
    this.historyCtrl.loadMore();
  }

  /**
   * Narrows the history in memory; when the filter leaves fewer than ten
   * rows and older pages remain, up to three more are fetched on the same
   * tap (§3.6).
   */
  setHistoryFilter(filter: VisitFilter): void {
    this.historyCtrl.setFilter(filter);
  }

  /**
   * «Движение»'s pill: the first page under the kind is read from the top
   * (older pages of the pill before are not kept). Choosing the pill in
   * force again does nothing — unless its first page failed, when it reads
   * again. A no-op before the page is read at all.
   */
  setLedgerFilter(kind: JournalFeed): void {
    this.ledgerCtrl.setFilter(kind);
  }

  /** «Покажи още» on the ledger page: the next page under the pill (a no-op offline, at the end, or while one is loading). */
  loadMoreLedger(): void {
    this.ledgerCtrl.loadMore();
  }

  /** The chip «Постижения» opens on (`all`, `seasons`, a category's id): the glance's and a detail's «Всички ›» choose it before the push (§5.2). */
  setMedalsChip(id: string): void {
    untracked(() => this.loyaltyCtrl.setMedalsChip(id));
  }

  /**
   * The dock's verb on a medal's page (§5.2, DV-C): «Добави фейд» while the
   * family is about a service the shop offers, the visit on screen can be
   * edited (open, online, not gone, the client not paused), this person's
   * services lack it and the family can still move. `null` otherwise: the
   * dock draws ✓ alone. Read inside the editor's `computed`.
   */
  detailAction(seriesId: BadgeSeriesId): DetailActionVm | null {
    return this.loyaltyCtrl.detailAction(seriesId);
  }

  /** Reads a failed region again — its failed parts only; `profile` reads the whole card again. */
  retry(region: ClientCardRegion): void {
    untracked(() => {
      const subject = this._subject();
      if (!hasRecordKey(subject)) return;
      // `null` for a walk-in: its record is known, so no read asks for it.
      const userId = subject.userId;
      const generation = this.generation;
      const failed = (slice: LoadSlice<unknown> | null) =>
        slice?.loadState === LoadState.Failed;
      // Behind a failed gate nothing else was read: any retry is the
      // profile's (the pages' own notices land here too).
      const scope = this.profileFailed() ? ClientCardRegion.Profile : region;
      switch (scope) {
        case ClientCardRegion.Profile:
          this.shopZones.retryDefaultZone();
          this.generation += 1;
          if (failed(this._profile())) this._profile.set(LOADING);
          if (failed(this._stats())) this._stats.set(LOADING);
          if (userId === null) this.loadKeyedByRecord(this.generation, null);
          else void this.loadAll(this.generation, userId);
          return;
        case ClientCardRegion.Visits:
        case ClientCardRegion.History:
          this.historyCtrl.retry(generation, userId, region);
          if (userId !== null && failed(this._waitlist())) {
            this.watchWaitlist(generation, userId);
          }
          return;
        case ClientCardRegion.Photos:
          if (failed(this._photos())) {
            void this.withRecord(generation, userId, (record) =>
              this.loadPhotos(generation, record),
            );
          }
          return;
        case ClientCardRegion.Loyalty:
        case ClientCardRegion.Achievements:
          if (userId !== null) {
            this.loyaltyCtrl.retryLoyalty(generation, userId);
          }
          return;
        case ClientCardRegion.Vouchers:
          if (userId !== null) {
            this.loyaltyCtrl.retryVouchers(generation, userId);
          }
          return;
        case ClientCardRegion.Activity:
          if (userId !== null) {
            this.ledgerCtrl.retry(generation, userId);
          }
          return;
      }
    });
  }

  /** One past cut, worded, for the card's own `photo` page title. */
  photoById(photoId: string): ClientPhotoVm | null {
    const photos = LoadSlice.dataOf(this._photos());
    const words = this.words();
    const zone = this.zone();
    // The page key the editor minted from a photo's id (pass D, D-8.9).
    const id = AppointmentPhotoId.of(photoId);
    const photo = photos?.find((p) => p.id === id);
    return photo === undefined || words === null || zone === null
      ? null
      : clientPhotoVm(photo, this._nowUtcMs(), zone, words);
  }

  /**
   * One past cut AS STORED, for the editor's read-only `photo` page (§3.7),
   * which draws it as its own photo. Ready exactly when {@link photoById}
   * is — `null` until the photos, the words and the shop's zone are in —
   * so the page opens under the same conditions.
   */
  storedPhotoById(photoId: string): AppointmentPhoto | null {
    const photos = LoadSlice.dataOf(this._photos());
    if (this.words() === null || this.zone() === null) return null;
    // The page key the editor minted from a photo's id (pass D, D-8.9).
    const id = AppointmentPhotoId.of(photoId);
    return photos?.find((p) => p.id === id) ?? null;
  }

  /**
   * The compact title of a page in the client stack: the person on
   * `client`, the page's name on the three module pages, the scope's or
   * the family's title on `achievementCategory` / `achievementDetail`, the
   * date on a `photo`. `null` for data not loaded yet.
   */
  barTitle(page: ClientCardPage, subjectId: string | null): string | null {
    const words = this.words();
    return words === null
      ? null
      : barTitleOf(page, subjectId, {
          words,
          displayName: this.displayName(),
          achievements: LoadSlice.dataOf(this.achievementsData()),
          today: this.today(),
          photoDate:
            page === ClientCardPage.Photo && subjectId !== null
              ? (this.photoById(subjectId)?.dateLabel ?? null)
              : null,
        });
  }

  // ── Loading ─────────────────────────────────────────────────────────

  private readNow(): UtcEpochMs {
    return this.clock.nowUtcMs();
  }

  /**
   * The subject's client record (D29): the one the store already read, else
   * `customers where userId == uid` (`CUSTOMER_PORTS.loadCustomerForUser`) —
   * `EMPTY` for an account with no record yet, and with no port bound;
   * `FAILED` when the read failed or timed out (the record stays unknown,
   * so a retry reads it again). An answer for an older open is dropped.
   * A record `open` was handed is never looked up: it is known.
   */
  private recordOf(
    generation: number,
    uid: UserId | null,
  ): Promise<LoadSlice.WithEmpty<CustomerId>> {
    const known = untracked(this._customerId);
    if (known !== undefined) return Promise.resolve(recordSliceOf(known));
    // A walk-in's record is set by `open`, so it is always known above.
    if (uid === null) return Promise.resolve(LoadSlice.empty);
    // ONE read per open: every keyed read waits on the same answer.
    const pending = this.recordRead;
    if (
      pending !== null &&
      pending.uid === uid &&
      pending.generation === generation
    ) {
      return pending.answer;
    }
    const answer = this.readRecord(generation, uid);
    this.recordRead = { uid, generation, answer };
    void answer.then(() => {
      if (this.recordRead?.answer === answer) this.recordRead = null;
    });
    return answer;
  }

  /** The in-flight record read, shared by every read of one open. */
  private recordRead: {
    readonly uid: UserId;
    readonly generation: number;
    readonly answer: Promise<LoadSlice.WithEmpty<CustomerId>>;
  } | null = null;

  private async readRecord(
    generation: number,
    uid: UserId,
  ): Promise<LoadSlice.WithEmpty<CustomerId>> {
    const customers = this.customers;
    if (customers === null) {
      this._customerId.set(null);
      return LoadSlice.empty;
    }
    const result = await this.timed(() => customers.loadCustomerForUser(uid));
    if (generation !== this.generation) return FAILED;
    if (!result.ok) return FAILED;
    const record = result.value === null ? null : result.value.id;
    this._customerId.set(record);
    this.privacyCtrl.setErasureStatus(
      result.value === null ? null : result.value.erasureStatus,
    );
    this.consentCtrl.setRecord(result.value);
    return recordSliceOf(record);
  }

  /**
   * The subject's record by its id (`CUSTOMER_PORTS.loadCustomer`, S-WS-F) —
   * its erasure tag and photo consent: the id itself is already known from
   * the subject. No record, a failed read, an answer for an older open or no
   * port bound — the tag stays unknown (`null`): the privacy block keeps the
   * id (the export), the erasure rows wait on the tag.
   */
  private async loadRecordById(
    generation: number,
    customerId: CustomerId,
  ): Promise<void> {
    const customers = this.customers;
    if (customers === null) return;
    const result = await this.timed(() => customers.loadCustomer(customerId));
    if (generation !== this.generation || !result.ok || result.value === null) {
      return;
    }
    this.privacyCtrl.setErasureStatus(result.value.erasureStatus);
    this.consentCtrl.setRecord(result.value);
  }

  /**
   * A read keyed by the record, once it is known: `run` for a record, the
   * reader's empty answer for none (an account with no record has no
   * stats, visits, photos or vouchers yet), and the slice `failed` when the
   * record itself could not be read.
   */
  private async withRecord(
    generation: number,
    uid: UserId | null,
    run: (record: CustomerId) => Promise<void>,
    none?: () => void,
    failed?: () => void,
  ): Promise<void> {
    const record = await this.recordOf(generation, uid);
    if (generation !== this.generation) return;
    if (record.loadState === LoadState.Failed) failed?.();
    else if (record.loadState === LoadState.Ready) await run(record.data);
    else none?.();
  }

  /** A new person: every slice back to its first state (loading where it will be read, absent where it will not). */
  private reset(subject: ClientCardSubject): void {
    this.waitlistSubscription?.unsubscribe();
    this.waitlistSubscription = null;
    this._customerId.set(undefined);
    this.privacyCtrl.reset();
    this.consentCtrl.reset();
    // A change of person drops any roles act still on its way (its answer
    // is dropped too) — a failed revoke of the new person's comes back.
    this.rolesCtrl.restore(subject);
    this._avatar.set(null);
    this._money.set(null);
    const account = subject.userId !== null;
    const record = hasRecordKey(subject);
    const when = <T>(read: boolean): LoadSlice<T> | null =>
      read ? LOADING : null;
    this._profile.set(when(account && this.profiles !== null));
    this._stats.set(when(record && this.statsReader !== null));
    this.historyCtrl.reset(record && this.historyReader !== null);
    this._waitlist.set(when(account && this.waitlistReader !== null));
    this._photos.set(when(record && this.photosReader !== null));
    const loyalty = this.loyaltyCtrl.reset(account);
    const feed = loyalty && this.flags.points && this.journalPorts !== null;
    this.ledgerCtrl.reset(feed);
  }

  /**
   * `users/{uid}` first — the gate — then everything else at once. The
   * client record is asked for beside the profile (it keys the stats, the
   * history, the photos and the vouchers, D29), so it costs no round trip
   * of its own.
   */
  private async loadAll(generation: number, uid: UserId): Promise<void> {
    // Asked for at once, beside the gate: every keyed read below waits on it.
    void this.recordOf(generation, uid);
    const profiles = this.profiles;
    if (profiles !== null) {
      const ok = await this.read(generation, this._profile, async () =>
        Result.map(await profiles.loadProfile(uid), registeredOnly),
      );
      if (!ok) return;
    }
    this.loadKeyedByRecord(generation, uid);
    if (this.avatars !== null) {
      void this.loadAvatar(generation, uid);
    }
    this.watchWaitlist(generation, uid);
    this.loyaltyCtrl.loadInitial(generation, uid);
    this.ledgerCtrl.loadInitial(generation, uid);
  }

  /**
   * What the client RECORD alone keys (D29), all at once: the stats, the
   * spend for an admin, the visits and the photos. `uid` finds an account's
   * record; `null` for a walk-in, whose record `open` was handed.
   */
  private loadKeyedByRecord(generation: number, uid: UserId | null): void {
    const stats = this.statsReader;
    if (stats !== null) {
      void this.withRecord(
        generation,
        uid,
        async (customerId) => {
          await this.read(generation, this._stats, () =>
            stats.loadClientStats(customerId),
          );
        },
        // No record yet: no projection either — the head's "first visit".
        () => this._stats.set(LoadSlice.ready(null)),
        () => this._stats.set(FAILED),
      );
      // No viewer reads as no roles: the money read is never asked for —
      // nor under a read-as, which the rules refuse it anyway.
      if (
        untracked(this.readingAs) === null &&
        Roles.seesClientSpend(this._context()?.viewer?.roles ?? [])
      ) {
        void this.withRecord(generation, uid, (customerId) =>
          this.loadMoney(generation, customerId),
        );
      }
    }
    this.historyCtrl.loadInitial(generation, uid);
    void this.withRecord(
      generation,
      uid,
      (customerId) => this.loadPhotos(generation, customerId),
      () => {
        if (this._photos() !== null) {
          this._photos.set(LoadSlice.ready([]));
        }
      },
      () => {
        if (
          this._photos()?.loadState !== LoadState.Ready &&
          this._photos() !== null
        ) {
          this._photos.set(FAILED);
        }
      },
    );
  }

  /**
   * One read into one slice: loading unless it already holds an answer,
   * then the answer — or, on a failure, `failed` unless an earlier answer
   * is there to keep (a refresh never blanks what is on screen). `true`
   * when the slice holds an answer afterwards.
   */
  private async read<T>(
    generation: number,
    target: WritableSignal<LoadSlice<T> | null>,
    read: () => Promise<ReadAnswer<T>>,
  ): Promise<boolean> {
    if (target()?.loadState !== LoadState.Ready) target.set(LOADING);
    const result = await this.timed(read);
    if (generation !== this.generation) return false;
    if (result.ok) {
      target.set(LoadSlice.ready(result.value));
      return true;
    }
    if (target()?.loadState !== LoadState.Ready) {
      target.set(FAILED);
      return false;
    }
    return true;
  }

  /** The read, or a failure after `CLIENT_CARD_READ_TIMEOUT_MS`; a thrown error is a failure too (`timedRead`). */
  private timed<T>(
    read: () => Promise<ReadAnswer<T>>,
  ): Promise<Result<T, unknown>> {
    return timedRead(
      read,
      CLIENT_CARD_READ_TIMEOUT_MS,
      this.timers,
      READ_FAILURES,
    );
  }

  private async loadAvatar(generation: number, userId: UserId): Promise<void> {
    const avatars = this.avatars;
    if (avatars === null) return;
    const result = await this.timed(() => avatars.findAvatar(userId));
    if (generation !== this.generation) return;
    // A missing or unreadable picture is the monogram, never an error.
    this._avatar.set(result.ok ? (result.value?.url ?? null) : null);
  }

  /** ‹admin› — `restricted/money`; never asked for anyone else, and a refusal is simply no figure. */
  private async loadMoney(
    generation: number,
    customerId: CustomerId,
  ): Promise<void> {
    const stats = this.statsReader;
    if (stats === null) return;
    const result = await this.timed(() => stats.loadClientMoney(customerId));
    if (generation !== this.generation) return;
    this._money.set(result.ok ? result.value : null);
  }

  /**
   * The waitlist is a live read of the ACCOUNT's own requests (they stay
   * keyed by the account, D29): its first answer settles the slice (or the
   * timeout fails it), later ones update it.
   */
  private watchWaitlist(generation: number, uid: UserId): void {
    const reader = this.waitlistReader;
    if (reader === null) return;
    this.waitlistSubscription?.unsubscribe();
    if (this._waitlist()?.loadState !== LoadState.Ready) {
      this._waitlist.set(LOADING);
    }
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      if (
        generation === this.generation &&
        this._waitlist()?.loadState === LoadState.Loading
      ) {
        this._waitlist.set(FAILED);
      }
    }, CLIENT_CARD_READ_TIMEOUT_MS);
    this.timers.add(timer);
    const settle = () => {
      clearTimeout(timer);
      this.timers.delete(timer);
    };
    this.waitlistSubscription = reader
      .observeMyWaitlistRequests(uid)
      .subscribe({
        next: (result) => {
          settle();
          if (generation !== this.generation) return;
          if (result.ok) {
            this._waitlist.set(LoadSlice.ready(result.value));
          } else if (this._waitlist()?.loadState !== LoadState.Ready) {
            this._waitlist.set(FAILED);
          }
        },
        error: () => {
          settle();
          if (
            generation === this.generation &&
            this._waitlist()?.loadState !== LoadState.Ready
          ) {
            this._waitlist.set(FAILED);
          }
        },
      });
  }

  /** The record's newest photos across visits (`listClientPhotos`, index #22). */
  private async loadPhotos(
    generation: number,
    customerId: CustomerId,
  ): Promise<void> {
    const reader = this.photosReader;
    if (reader === null) return;
    await this.read(generation, this._photos, () =>
      reader.listClientPhotos(customerId, PHOTOS_LIMIT),
    );
  }
}
