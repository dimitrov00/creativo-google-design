import {
  ChangeDetectionStrategy,
  Component,
  Injector,
  computed,
  inject,
  resource,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Location } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import {
  COUPON_VOUCHER_PORTS,
  CLOCK_PORTS,
  GATEWAY_PORTS,
  ID_PORTS,
  CUSTOMER_PORTS,
  FLAGS_PORTS,
  LOYALTY_ACCOUNT_READ_PORTS,
  LOYALTY_CATALOG_READ_PORTS,
} from '@creativo/infrastructure/ports';
import { FlagName } from '@creativo/domains/contracts/components';
import { Principal } from '@creativo/domains/identity/components';
import type {
  BadgeProgress,
  Coupon,
  CouponGrant,
  LoyaltyAccount,
  LoyaltyCatalogParts,
} from '@creativo/domains/loyalty/entities';
import { ShopZoneService } from '@creativo/features/shop-time';
import { LocalizedText } from '@creativo/domains/catalog/components';
import { Callables } from '@creativo/domains/contracts/ports';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import {
  CouponExpiry,
  TierAction,
  type TierRulesCall,
  RewardGrant,
  type RedeemRewardCall,
  RedemptionOp,
  type RewardWalletCall,
} from '@creativo/domains/loyalty/components';
import { CouponGrantSystem } from '@creativo/domains/loyalty/redemption';
import {
  CompanionCueSystem,
  LoyaltyCatalogSystem,
  RewardSettlementSystem,
} from '@creativo/domains/loyalty/systems';
import { GrantStatus } from '@creativo/domains/loyalty/primitives';
import {
  formatInstant,
  formatWallClock,
} from '@creativo/ui/foundations/formatting';
import {
  ClientOperationId,
  type CouponId,
  type UserId,
} from '@creativo/domains/foundation/primitives';
import { LoadSlice, LoadState } from '@creativo/shared/view-state';
import { AccountStateService } from '@creativo/features/session';
import { LanguageService } from '@creativo/features/shell';
import { loadedLanguage } from '@creativo/infrastructure/i18n/angular';
import { UiGauge, UiSkeleton } from '@creativo/ui/status';
import { UiButton } from '@creativo/ui/menus-and-actions';

import {
  UiIcon,
  UiForegroundStyleDirective,
  UiFrameDirective,
  UiPaddingDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import {
  SHEET_STAGED,
  climbStages,
  UiLabel,
  UiListGroup,
  UiListRow,
  UiStack,
  UiCard,
  UiSectionHeader,
} from '@creativo/ui/layout-and-organization';

import { UiCouponCard } from '@creativo/ui/loyalty';
import {
  UiAlert,
  UiNotice,
  UiSheetHeader,
  UiSheetHeadline,
} from '@creativo/ui/presentation';

import { ClientRhythm } from '../client-account/client-rhythm';
import { clientRhythmWords } from '../client-account/client-rhythm.words';
import { companionLook } from './companion-look';
import { companionLine } from './companion-cue.presenter';
import { LoyaltyGuide } from './loyalty-guide';
import { LoyaltyHero } from './loyalty-hero';
import { LoyaltyMedals } from './loyalty-medals';
import { clientLoyaltyVm, formatCouponValue } from './client-loyalty.presenter';
import type { ClientLoyaltyVm } from './client-loyalty.vm';

/** The medals that fit one row of a phone. */
const MEDALS_SHOWN = 3;

interface LoyaltySnapshot {
  readonly account: LoyaltyAccount;
  readonly catalog: LoyaltyCatalogParts | null;
  /** The held grants — `null` when they could not be read: unknown, never "none". */
  readonly grants: readonly CouponGrant[] | null;
  /** Null on a failed definition read. An empty list can be a valid catalogue. */
  readonly coupons: readonly Coupon[] | null;
  readonly tiers: TierRulesCall.Answer | null;
  /** `null` when the medals' progress could not be read. */
  readonly badges: readonly BadgeProgress[] | null;
  readonly wallet: RewardWalletCall.Answer | null;
}

/**
 * `/account/loyalty` — pushed client sub-page: the balance and what it means
 * next, the coupons held, what the points buy, the rhythm and the nearest
 * medals. How it all works waits at the end. The client's own account is
 * read only where `loyalty.selfView` is on; without it the page stands
 * empty. A balance that did not load says so, never that there is none.
 */
@Component({
  selector: 'lib-client-loyalty',
  imports: [
    RouterLink,
    TranslocoDirective,
    UiAlert,
    UiButton,
    UiCard,
    UiCouponCard,
    UiForegroundStyleDirective,
    UiFrameDirective,
    UiIcon,
    UiLabel,
    UiNotice,
    UiPaddingDirective,
    UiSectionHeader,
    UiSheetHeader,
    UiSheetHeadline,
    UiSkeleton,
    UiStack,
    ClientRhythm,
    LoyaltyGuide,
    LoyaltyHero,
    LoyaltyMedals,
    UiListGroup,
    UiListRow,
    UiGauge,
    UiTextDirective,
  ],
  templateUrl: './client-loyalty.html',
  styleUrl: './client-loyalty.css',
  host: {
    'data-testid': 'client-loyalty-page',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClientLoyalty {
  protected readonly viaHome =
    (
      (inject(Router).currentNavigation()?.extras.state ??
        inject(Location).getState()) as { from?: string } | null
    )?.from === '/account';
  private readonly accountState = inject(AccountStateService);
  private readonly transloco = inject(TranslocoService);
  private readonly language = inject(LanguageService);
  private readonly customerReads = inject(CUSTOMER_PORTS, { optional: true });
  private readonly loyaltyReads = inject(LOYALTY_ACCOUNT_READ_PORTS, {
    optional: true,
  });
  private readonly catalogReads = inject(LOYALTY_CATALOG_READ_PORTS, {
    optional: true,
  });
  private readonly couponReads = inject(COUPON_VOUCHER_PORTS, {
    optional: true,
  });

  private readonly loadedLang = toSignal(loadedLanguage(this.transloco), {
    initialValue: null,
  });

  protected readonly loyaltyShown = inject(FLAGS_PORTS).flagOn(
    FlagName.LoyaltySelfView,
  );

  private readonly flags = inject(FLAGS_PORTS);
  protected readonly pointsEnabled =
    this.loyaltyShown && this.flags.flagOn(FlagName.LoyaltyPoints);
  private readonly exchangesOffered =
    this.pointsEnabled && this.flags.flagOn(FlagName.DiscountsGrants);
  // The global exchange guard says nothing about an individual account's standing.
  protected readonly exchangesPaused =
    this.exchangesOffered && this.flags.flagOn(FlagName.ClientPause);
  private readonly shopping = this.exchangesOffered && !this.exchangesPaused;
  private readonly zone = this.loyaltyShown
    ? inject(ShopZoneService).defaultZone()
    : null;
  private readonly clock = inject(CLOCK_PORTS, { optional: true });
  protected readonly tiersEnabled =
    this.loyaltyShown && this.flags.flagOn(FlagName.LoyaltyTiers);
  private readonly gateway =
    this.shopping || this.tiersEnabled ? inject(GATEWAY_PORTS) : null;
  private readonly ids = this.shopping ? inject(ID_PORTS) : null;
  protected readonly selecting = signal<Omit<
    RedeemRewardCall,
    'operationId'
  > | null>(null);
  protected readonly submitting = signal(false);
  protected readonly feedback = signal<string | null>(null);

  protected readonly walletEnabled = this.shopping;

  private readonly snapshot = resource<
    LoadSlice.WithEmpty<LoyaltySnapshot>,
    UserId | undefined
  >({
    params: () => {
      if (!this.loyaltyShown) return undefined;
      const principal = this.accountState.principal();
      return Principal.isActive(principal) ? principal.userId : undefined;
    },
    loader: async ({ params }) => {
      if (this.customerReads === null || this.loyaltyReads === null) {
        return LoadSlice.empty;
      }
      const customer = await this.customerReads.loadCustomerForUser(params);
      if (!customer.ok) return LoadSlice.failed;
      if (customer.value === null) return LoadSlice.empty;
      const customerId = customer.value.id;
      const [
        accountRes,
        catalogRes,
        grantsRes,
        walletRes,
        tiersRes,
        badgesRes,
      ] = await Promise.all([
        this.loyaltyReads.loadLoyaltyAccount(customerId),
        this.catalogReads?.loadLoyaltyCatalog() ?? Promise.resolve(null),
        this.couponReads?.listUsableCouponGrants(customerId, params) ??
          Promise.resolve(null),
        this.shopping
          ? this.gateway?.callableClient(Callables.LoadRewardWallet)({
              customerId,
            })
          : null,
        this.tiersEnabled
          ? this.gateway?.callableClient(Callables.ManageTiers)({
              tierAction: TierAction.Progress,
              customerId,
            })
          : null,
        this.loyaltyReads.listBadgeProgress(customerId),
      ]);
      if (!accountRes.ok) return LoadSlice.failed;
      if (accountRes.value === null) return LoadSlice.empty;
      const catalog =
        catalogRes !== null && catalogRes.ok ? catalogRes.value : null;
      const now = this.clock?.nowUtcMs();
      const grants =
        grantsRes !== null && grantsRes.ok
          ? grantsRes.value.filter(
              (grant) =>
                now === undefined || CouponGrantSystem.isUsable(grant, now),
            )
          : null;
      const couponIds: CouponId[] = [
        ...new Set([
          ...(grants ?? []).map((grant) => grant.couponId),
          ...(this.shopping
            ? (catalog?.rewards ?? []).flatMap((item) =>
                item.enabled && item.rewardGrant === RewardGrant.Coupon
                  ? [item.grantCouponId]
                  : [],
              )
            : []),
        ]),
      ];
      const couponsRes =
        couponIds.length > 0 && this.couponReads !== null
          ? await this.couponReads.loadCoupons(couponIds)
          : null;
      const coupons =
        couponIds.length === 0 ? [] : couponsRes?.ok ? couponsRes.value : null;
      return LoadSlice.ready({
        account: accountRes.value,
        tiers: tiersRes?.ok ? tiersRes.value : null,
        wallet:
          walletRes?.ok && walletRes.value.seq === accountRes.value.seq
            ? walletRes.value
            : null,
        badges: badgesRes.ok ? badgesRes.value : null,
        catalog,
        grants,
        coupons,
      });
    },
  });

  // Start the reads immediately. Even a cached snapshot should let the
  // page title, Back link and skeleton paint before laying out the pass.
  private readonly stage = signal(inject(SHEET_STAGED) ? 0 : 1);

  constructor() {
    if (this.stage() === 0) climbStages(this.stage, 1, inject(Injector));
  }

  protected readonly loading = computed(
    () =>
      this.accountState.accountLoading() ||
      this.snapshot.isLoading() ||
      (this.stage() === 0 && this.current() !== null),
  );

  /** The account did not load — the page says so, with a way to try again. */
  protected readonly failed = computed(
    () =>
      this.snapshot.hasValue() &&
      this.snapshot.value().loadState === LoadState.Failed,
  );

  /** The guide on screen. Its sheet loads apart, so the page opens without it. */
  protected readonly guide = signal<'points' | 'coupons' | null>(null);
  protected readonly guideClosing = signal(false);

  protected present(topic: 'points' | 'coupons'): void {
    this.guideClosing.set(false);
    this.guide.set(topic);
  }

  protected finishGuide(): void {
    if (this.guideClosing()) this.guide.set(null);
  }

  protected retry(): void {
    this.snapshot.reload();
  }

  protected readonly current = computed(() =>
    this.snapshot.hasValue() ? LoadSlice.dataOf(this.snapshot.value()) : null,
  );

  protected readonly pip = companionLook(() => this.current()?.account);

  /** One retry when the same catalogue read also hid the tier. Keep verified activity visible. */
  protected readonly rewardsIssue = computed(() => {
    const snap = this.current();
    if (!snap?.wallet || (snap.catalog && snap.coupons)) return null;
    return this.tiersEnabled && !this.vm()?.tier
      ? 'account.loyalty.tierRewardsFailed'
      : 'account.loyalty.rewardsFailed';
  });

  protected readonly activity = computed(() => {
    const snap = this.current();
    const lang = this.language.activeLang();
    if (!snap?.wallet || !this.loadedLang()) return null;
    return snap.wallet.activity.map((row) => {
      const reward = snap.catalog?.rewards.find(
        (item) => item.id === row.rewardId,
      );
      const title = reward
        ? LocalizedText.pick(reward.name, lang)
        : this.transloco.translate('account.loyalty.coupon');
      const date = formatWallClock(row.localDate, null, lang, {
        dateStyle: 'medium',
      });
      const key =
        row.redemptionOp === RedemptionOp.Reversed
          ? 'account.loyalty.returned'
          : row.redemptionOp === RedemptionOp.Expired
            ? 'account.loyalty.expired'
            : 'account.loyalty.exchanged';
      return {
        title,
        date,
        detail: this.transloco.translate(key, {
          cost: row.cost,
          balance: row.balanceAfter,
        }),
      };
    });
  });

  /** The shop's own moment, once its zone is known. */
  private readonly moment = computed(() => {
    const zone = this.zone?.();
    if (!this.clock || !zone) return null;
    const nowUtcMs = this.clock.nowUtcMs();
    const { localDate } = ZonedTimeSystem.shopNow(nowUtcMs, zone);
    return { zone, nowUtcMs, localDate };
  });

  private readonly rewards = computed(() => {
    const snap = this.current();
    const moment = this.moment();
    return moment && snap?.catalog && snap.coupons && snap.grants && snap.wallet
      ? RewardSettlementSystem.preview(
          snap.account,
          snap.catalog.rewards,
          snap.coupons,
          moment,
          snap.wallet.purchases,
        )
      : null;
  });

  protected readonly offers = computed(() => {
    const snap = this.current();
    const zone = this.moment()?.zone;
    const lang = this.language.activeLang();
    if (!snap || !zone || !this.loadedLang()) return [];
    return (this.rewards()?.offers ?? []).map(({ reward, coupon, terms }) => ({
      title: LocalizedText.pick(reward.name, lang),
      value:
        formatCouponValue(coupon, lang) ??
        this.transloco.translate<string>('account.loyalty.freeService'),
      expiry:
        coupon.couponExpiry === CouponExpiry.Days
          ? this.transloco.translate<string>('account.loyalty.days', {
              days: coupon.expiryDays,
            })
          : coupon.couponExpiry === CouponExpiry.FixedDate
            ? this.transloco.translate<string>('account.loyalty.until', {
                date: formatInstant(coupon.expiresAtUtcMs, zone, lang, {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                }),
              })
            : this.transloco.translate<string>('account.loyalty.noExpiry'),
      order: {
        customerId: snap.account.customerId,
        beforeSeq: snap.account.seq,
        rewardId: reward.id,
        cost: reward.cost,
        couponId: coupon.id,
        terms,
      },
    }));
  });

  /** The nearest medals, empty while their progress is unknown. */
  protected readonly medals = computed(() => {
    const snap = this.current();
    const today = this.moment()?.localDate;
    return snap?.catalog && snap.badges && today
      ? LoyaltyCatalogSystem.nearestAchievements(
          LoyaltyCatalogSystem.clientAchievements(
            snap.catalog,
            snap.badges,
            today,
          ),
          MEDALS_SHOWN,
        )
      : [];
  });
  protected readonly lang = this.language.activeLang;

  /** What there is to say now, most pressing first. */
  protected readonly lines = computed(() => {
    const snap = this.current();
    const moment = this.moment();
    const lang = this.language.activeLang();
    if (!snap || !moment || !this.loadedLang()) return [];
    const say = (key: string, params?: Readonly<Record<string, string>>) =>
      this.transloco.translate<string>(`account.loyalty.${key}`, params, lang);
    return CompanionCueSystem.cues({
      account: snap.account,
      today: moment.localDate,
      nowUtcMs: moment.nowUtcMs,
      pointsOn: this.pointsEnabled,
      rhythms: snap.catalog?.streaks ?? [],
      grants: snap.grants,
      rewards: this.rewards(),
      nearest: this.medals(),
      pointsPerVisit: snap.wallet?.pointsPerVisit ?? null,
    }).map((cue) =>
      companionLine(cue, {
        lang,
        zone: moment.zone,
        say: (key, params) => say(`cue.${key}`, params),
        couponName: (id) =>
          snap.coupons?.find((coupon) => coupon.id === id)?.name ??
          say('coupon'),
      }),
    );
  });
  protected readonly selected = computed(() => {
    const order = this.selecting();
    return (
      order &&
      this.offers().find(
        (offer) =>
          offer.order.customerId === order.customerId &&
          offer.order.beforeSeq === order.beforeSeq &&
          offer.order.rewardId === order.rewardId &&
          offer.order.terms === order.terms,
      )
    );
  });

  protected async redeem(answer: string): Promise<void> {
    const offer = this.selected();
    this.selecting.set(null);
    if (
      !offer ||
      answer !== 'buy' ||
      this.submitting() ||
      !this.ids ||
      !this.gateway
    )
      return;
    this.submitting.set(true);
    this.feedback.set(null);
    const operationId = ClientOperationId.parse(this.ids.nextId());
    try {
      if (!operationId.ok) return;
      const order: RedeemRewardCall = {
        ...offer.order,
        operationId: operationId.value,
      };
      const result = await this.gateway.callableClient(Callables.RedeemReward)(
        order,
      );
      if (result.ok && result.value.grantStatus === GrantStatus.Active)
        this.feedback.set('account.loyalty.bought');
    } finally {
      if (!this.feedback()) this.feedback.set('account.loyalty.recheck');
      this.submitting.set(false);
      this.snapshot.reload();
    }
  }

  protected readonly rhythmSource = computed(() => {
    const lang = this.loadedLang();
    const snap = this.current();
    const streak = snap?.account.streaks[0];
    if (!snap || !streak || !lang) return null;
    return {
      streak,
      lang,
      head: snap.catalog?.streaks.find((head) => head.id === streak.streakId),
      today: snap.tiers?.today ?? this.moment()?.localDate ?? null,
      words: clientRhythmWords((key, params) =>
        this.transloco.translate(key, params, lang),
      ),
    };
  });

  protected readonly vm = computed<ClientLoyaltyVm | null>(() => {
    const snap = this.current();
    if (!snap || !this.loadedLang()) return null;
    return clientLoyaltyVm({
      account: snap.account,
      tiers: snap.tiers,
      catalog: snap.catalog,
      grants: snap.grants,
      coupons: snap.coupons ?? [],
      lang: this.language.activeLang(),
      zone: this.zone?.() ?? null,
    });
  });
}
