import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  resource,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import {
  COUPON_VOUCHER_PORTS,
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
import type { CouponId, UserId } from '@creativo/domains/foundation/primitives';
import { LoadSlice, LoadState } from '@creativo/shared/view-state';
import { AccountStateService } from '@creativo/features/session';
import { LanguageService } from '@creativo/features/shell';
import { loadedLanguage } from '@creativo/infrastructure/i18n/angular';
import { UiBadge, UiSkeleton } from '@creativo/ui/status';
import { UiButton } from '@creativo/ui/menus-and-actions';

import {
  UiIcon,
  UiForegroundStyleDirective,
  UiFrameDirective,
  UiPaddingDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import {
  UiLabel,
  UiStack,
  UiCard,
  UiSectionHeader,
} from '@creativo/ui/layout-and-organization';

import { UiCouponCard, UiStreakTrack } from '@creativo/ui/loyalty';
import { UiEmptyState } from '@creativo/ui/patterns';
import {
  UiNotice,
  UiSheetHeader,
  UiSheetHeadline,
} from '@creativo/ui/presentation';

import type { ClientRhythmWords } from '../client-account/client-rhythm.vm';
import { clientLoyaltyVm } from './client-loyalty.presenter';
import type { ClientLoyaltyVm } from './client-loyalty.vm';

interface LoyaltySnapshot {
  readonly account: LoyaltyAccount;
  readonly catalog: LoyaltyCatalogParts | null;
  /** The held grants — `null` when they could not be read: unknown, never "none". */
  readonly grants: readonly CouponGrant[] | null;
  readonly coupons: readonly Coupon[];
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
    UiBadge,
    UiButton,
    UiCard,
    UiCouponCard,
    UiEmptyState,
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
    UiStreakTrack,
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

  private readonly loyaltyShown = inject(FLAGS_PORTS).flagOn(
    FlagName.LoyaltySelfView,
  );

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
      const [accountRes, catalogRes, grantsRes] = await Promise.all([
        this.loyaltyReads.loadLoyaltyAccount(customerId),
        this.catalogReads?.loadLoyaltyCatalog() ?? Promise.resolve(null),
        this.couponReads?.listUsableCouponGrants(customerId) ??
          Promise.resolve(null),
      ]);
      if (!accountRes.ok) return LoadSlice.failed;
      if (accountRes.value === null) return LoadSlice.empty;
      const catalog =
        catalogRes !== null && catalogRes.ok ? catalogRes.value : null;
      const grants =
        grantsRes !== null && grantsRes.ok ? grantsRes.value : null;
      const couponIds: CouponId[] = [
        ...new Set((grants ?? []).map((grant) => grant.couponId)),
      ];
      const couponsRes =
        couponIds.length > 0 && this.couponReads !== null
          ? await this.couponReads.loadCoupons(couponIds)
          : null;
      const coupons =
        couponsRes !== null && couponsRes.ok ? couponsRes.value : [];
      return LoadSlice.ready({
        account: accountRes.value,
        catalog,
        grants,
        coupons,
      });
    },
  });

  protected readonly loading = computed(
    () => this.accountState.accountLoading() || this.snapshot.isLoading(),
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

  protected readonly vm = computed<ClientLoyaltyVm | null>(() => {
    const lang = this.loadedLang();
    if (lang === null || !this.snapshot.hasValue()) return null;
    const snap = LoadSlice.dataOf(this.snapshot.value());
    if (snap === null) return null;
    const translate = (
      key: string,
      params?: Readonly<Record<string, string | number>>,
    ) => this.transloco.translate(key, params, lang);
    const rhythmWords: ClientRhythmWords = {
      title: translate('account.rhythm.title'),
      unitOne: translate('account.rhythm.unitOne'),
      unitMany: translate('account.rhythm.unitMany'),
      best: translate('account.rhythm.best', { best: '{{best}}' }),
      dueBy: translate('account.rhythm.dueBy', { date: '{{date}}' }),
      active: translate('account.rhythm.active'),
      frozen: translate('account.rhythm.frozen'),
      broken: translate('account.rhythm.broken'),
      periodKept: translate('account.rhythm.periodKept'),
      periodProtected: translate('account.rhythm.periodProtected'),
      periodMissed: translate('account.rhythm.periodMissed'),
      periodOpen: translate('account.rhythm.periodOpen', { date: '{{date}}' }),
      openLabel: translate('account.rhythm.openLabel'),
    };
    return clientLoyaltyVm({
      account: snap.account,
      catalog: snap.catalog,
      grants: snap.grants,
      coupons: snap.coupons,
      lang: this.language.activeLang(),
      rhythmWords,
    });
  });
}
