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
import { Location, NgTemplateOutlet } from '@angular/common';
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
import { RewardSettlementSystem } from '@creativo/domains/loyalty/systems';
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
import {
  LanguageService,
  SessionIdentityService,
} from '@creativo/features/shell';
import { loadedLanguage } from '@creativo/infrastructure/i18n/angular';
import { UiBadge, UiGauge, UiSkeleton } from '@creativo/ui/status';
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
  UiGrid,
  UiListGroup,
  UiListRow,
  UiStack,
  UiCard,
  UiSectionHeader,
} from '@creativo/ui/layout-and-organization';

import {
  UiCouponCard,
  UiPassBadge,
  UiPassCard,
  UiPassCompanion,
} from '@creativo/ui/loyalty';
import {
  UiAlert,
  UiNotice,
  UiSheetHeader,
  UiSheetHeadline,
} from '@creativo/ui/presentation';

import { ClientRhythm } from '../client-account/client-rhythm';
import { clientRhythmWords } from '../client-account/client-rhythm.words';
import { companionLook } from './companion-look';
import { CompanionGuide } from './companion-guide';
import { CompanionMotionStore } from './companion-motion.store';
import { LoyaltyHeading } from './loyalty-heading';
import { LoyaltyGuide } from './loyalty-guide';
import { clientLoyaltyVm, formatCouponValue } from './client-loyalty.presenter';
import type { ClientLoyaltyVm } from './client-loyalty.vm';

interface LoyaltySnapshot {
  readonly account: LoyaltyAccount;
  readonly catalog: LoyaltyCatalogParts | null;
  /** The held grants — `null` when they could not be read: unknown, never "none". */
  readonly grants: readonly CouponGrant[] | null;
  /** Null on a failed definition read. An empty list can be a valid catalogue. */
  readonly coupons: readonly Coupon[] | null;
  readonly tiers: TierRulesCall.Answer | null;
  readonly wallet: RewardWalletCall.Answer | null;
}

/**
 * `/account/loyalty` — pushed client sub-page showing points balance, tier,
 * active visit rhythm track, and usable coupons. The client's own account is
 * read only where `loyalty.selfView` is on; without it the page stands
 * empty. A balance that did not load says so, never that there is none.
 */
@Component({
  selector: 'lib-client-loyalty',
  imports: [
    RouterLink,
    TranslocoDirective,
    UiAlert,
    UiBadge,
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
    CompanionGuide,
    NgTemplateOutlet,
    UiPassCompanion,
    LoyaltyGuide,
    LoyaltyHeading,
    UiGrid,
    UiListGroup,
    UiListRow,
    UiPassBadge,
    UiPassCard,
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
  protected readonly identity = inject(SessionIdentityService);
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
  protected readonly showCompanion = signal(false);
  protected readonly companionMotion = inject(CompanionMotionStore);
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
      const [accountRes, catalogRes, grantsRes, walletRes, tiersRes] =
        await Promise.all([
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

  protected readonly rewards = computed(() => {
    const zone = this.zone?.();
    const snap = this.current();
    const lang = this.language.activeLang();
    if (
      !this.clock ||
      !zone ||
      !snap?.catalog ||
      !snap.coupons ||
      !snap.grants ||
      !snap.wallet ||
      !this.loadedLang()
    )
      return null;
    const nowUtcMs = this.clock.nowUtcMs();
    const { localDate } = ZonedTimeSystem.shopNow(nowUtcMs, zone);
    const { offers, goal } = RewardSettlementSystem.preview(
      snap.account,
      snap.catalog.rewards,
      snap.coupons,
      {
        nowUtcMs,
        localDate,
      },
      snap.wallet.purchases,
    );
    return {
      goal: goal && {
        title: LocalizedText.pick(goal.reward.name, lang),
        cost: goal.reward.cost,
        short: goal.short,
        progress: goal.progress,
      },
      offers: offers.map(({ reward, coupon, terms }) => ({
        title: LocalizedText.pick(reward.name, lang),
        value:
          formatCouponValue(coupon, lang) ??
          this.transloco.translate('account.loyalty.freeService'),
        expiry:
          coupon.couponExpiry === CouponExpiry.Days
            ? this.transloco.translate('account.loyalty.days', {
                days: coupon.expiryDays,
              })
            : coupon.couponExpiry === CouponExpiry.FixedDate
              ? this.transloco.translate('account.loyalty.until', {
                  date: formatInstant(coupon.expiresAtUtcMs, zone, lang, {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  }),
                })
              : this.transloco.translate('account.loyalty.noExpiry'),
        order: {
          customerId: snap.account.customerId,
          beforeSeq: snap.account.seq,
          rewardId: reward.id,
          cost: reward.cost,
          couponId: coupon.id,
          terms,
        },
      })),
    };
  });
  protected readonly offers = computed(() => this.rewards()?.offers ?? []);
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
    const zone = this.zone?.();
    return {
      streak,
      lang,
      head: snap.catalog?.streaks.find((head) => head.id === streak.streakId),
      today:
        snap.tiers?.today ??
        (zone && this.clock
          ? ZonedTimeSystem.shopNow(this.clock.nowUtcMs(), zone).localDate
          : null),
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
