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
  LOYALTY_ACCOUNT_READ_PORTS,
  LOYALTY_CATALOG_READ_PORTS,
} from '@creativo/infrastructure/port-tokens';
import { Principal } from '@core/components';
import type {
  Coupon,
  CouponGrant,
  LoyaltyAccount,
  LoyaltyCatalogParts,
} from '@core/entities';
import type { CouponId, UserId } from '@core/primitives';
import { AccountStateService } from '@creativo/features/client/account-state';
import { LanguageService } from '@creativo/features/shared/shell';
import { loadedLanguage } from '@creativo/infrastructure/i18n';
import { UiBadge, UiButton } from '@creativo/ui/button';
import { UiSkeleton } from '@creativo/ui/controls';
import { UiIcon, UiLabel } from '@creativo/ui/icons';
import { UiStack } from '@creativo/ui/layout';
import {
  UiCard,
  UiCouponCard,
  UiEmptyState,
  UiSectionHeader,
  UiSheetHeader,
  UiSheetHeadline,
  UiStreakTrack,
} from '@creativo/ui/patterns';
import {
  UiForegroundStyleDirective,
  UiFrameDirective,
  UiPaddingDirective,
  UiTextDirective,
} from '@creativo/ui/modifiers';
import type { ClientRhythmWords } from '../client-account/client-rhythm.vm';
import { clientLoyaltyVm } from './client-loyalty.presenter';
import type { ClientLoyaltyVm } from './client-loyalty.vm';

interface LoyaltySnapshot {
  readonly account: LoyaltyAccount | null;
  readonly catalog: LoyaltyCatalogParts | null;
  readonly grants: readonly CouponGrant[];
  readonly coupons: readonly Coupon[];
}

/**
 * `/account/loyalty` — pushed client sub-page showing points balance, tier,
 * active visit rhythm track, and usable coupons.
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

  private readonly snapshot = resource<
    LoyaltySnapshot | null,
    UserId | undefined
  >({
    params: () => {
      const principal = this.accountState.principal();
      return Principal.isActive(principal) ? principal.userId : undefined;
    },
    loader: async ({ params }): Promise<LoyaltySnapshot> => {
      if (this.customerReads === null || this.loyaltyReads === null) {
        return { account: null, catalog: null, grants: [], coupons: [] };
      }
      const customer = await this.customerReads.loadCustomerForUser(params);
      if (!customer.ok || customer.value === null) {
        return { account: null, catalog: null, grants: [], coupons: [] };
      }
      const customerId = customer.value.id;
      const [accountRes, catalogRes, grantsRes] = await Promise.all([
        this.loyaltyReads.loadLoyaltyAccount(customerId),
        this.catalogReads?.loadLoyaltyCatalog() ?? Promise.resolve(null),
        this.couponReads?.listUsableCouponGrants(customerId) ??
          Promise.resolve(null),
      ]);
      const account = accountRes.ok ? accountRes.value : null;
      const catalog =
        catalogRes !== null && catalogRes.ok ? catalogRes.value : null;
      const grants = grantsRes !== null && grantsRes.ok ? grantsRes.value : [];
      const couponIds: CouponId[] = [...new Set(grants.map((g) => g.couponId))];
      const couponsRes =
        couponIds.length > 0 && this.couponReads !== null
          ? await this.couponReads.loadCoupons(couponIds)
          : null;
      const coupons =
        couponsRes !== null && couponsRes.ok ? couponsRes.value : [];
      return { account, catalog, grants, coupons };
    },
  });

  protected readonly loading = computed(
    () => this.accountState.accountLoading() || this.snapshot.isLoading(),
  );

  protected readonly vm = computed<ClientLoyaltyVm | null>(() => {
    const lang = this.loadedLang();
    if (lang === null || !this.snapshot.hasValue()) return null;
    const snap = this.snapshot.value();
    if (snap === null || snap.account === null) return null;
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
