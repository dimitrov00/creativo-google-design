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
  CUSTOMER_PORTS,
  FLAGS_PORTS,
  LOYALTY_ACCOUNT_READ_PORTS,
  LOYALTY_CATALOG_READ_PORTS,
} from '@creativo/infrastructure/ports';
import { FlagName } from '@creativo/domains/contracts/components';
import { Principal } from '@creativo/domains/identity/components';
import type {
  BadgeProgress,
  BadgeSeries,
} from '@creativo/domains/loyalty/entities';
import type { UserId } from '@creativo/domains/foundation/primitives';
import { AccountStateService } from '@creativo/features/session';
import { LanguageService } from '@creativo/features/shell';
import { loadedLanguage } from '@creativo/infrastructure/i18n/angular';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiSkeleton } from '@creativo/ui/status';
import {
  UiLabel,
  UiGrid,
  UiStack,
  UiCard,
  UiSectionHeader,
} from '@creativo/ui/layout-and-organization';

import { UiEmptyState } from '@creativo/ui/patterns';
import { UiMedal } from '@creativo/ui/loyalty';
import { UiSheetHeader, UiSheetHeadline } from '@creativo/ui/presentation';
import {
  UiForegroundStyleDirective,
  UiFrameDirective,
  UiPaddingDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import { clientAchievementsVm } from './client-achievements.presenter';
import type { ClientAchievementsVm } from './client-achievements.vm';

interface AchievementsSnapshot {
  readonly series: readonly BadgeSeries[];
  readonly progress: readonly BadgeProgress[];
}

/**
 * `/account/achievements` — pushed client sub-page showing earned and
 * in-progress achievement medals. The client's own progress is read only
 * where `loyalty.selfView` is on; without it the families stand unstarted.
 */
@Component({
  selector: 'lib-client-achievements',
  imports: [
    RouterLink,
    TranslocoDirective,
    UiButton,
    UiCard,
    UiEmptyState,
    UiForegroundStyleDirective,
    UiFrameDirective,
    UiGrid,
    UiLabel,
    UiMedal,
    UiPaddingDirective,
    UiSectionHeader,
    UiSheetHeader,
    UiSheetHeadline,
    UiSkeleton,
    UiStack,
    UiTextDirective,
  ],
  templateUrl: './client-achievements.html',
  styleUrl: './client-achievements.css',
  host: {
    'data-testid': 'client-achievements-page',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClientAchievements {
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

  private readonly loyaltyShown = inject(FLAGS_PORTS).flagOn(
    FlagName.LoyaltySelfView,
  );

  private readonly loadedLang = toSignal(loadedLanguage(this.transloco), {
    initialValue: null,
  });

  private readonly snapshot = resource<
    AchievementsSnapshot | null,
    UserId | undefined
  >({
    params: () => {
      const principal = this.accountState.principal();
      return Principal.isActive(principal) ? principal.userId : undefined;
    },
    loader: async ({ params }): Promise<AchievementsSnapshot> => {
      const catalogRes =
        (await this.catalogReads?.loadLoyaltyCatalog()) ?? null;
      const series =
        catalogRes !== null && catalogRes.ok ? catalogRes.value.series : [];
      if (
        !this.loyaltyShown ||
        this.customerReads === null ||
        this.loyaltyReads === null
      ) {
        return { series, progress: [] };
      }
      const customer = await this.customerReads.loadCustomerForUser(params);
      if (!customer.ok || customer.value === null) {
        return { series, progress: [] };
      }
      const progressRes = await this.loyaltyReads.listBadgeProgress(
        customer.value.id,
      );
      const progress = progressRes.ok ? progressRes.value : [];
      return { series, progress };
    },
  });

  protected readonly loading = computed(
    () => this.accountState.accountLoading() || this.snapshot.isLoading(),
  );

  protected readonly vm = computed<ClientAchievementsVm | null>(() => {
    const lang = this.loadedLang();
    if (lang === null || !this.snapshot.hasValue()) return null;
    const snap = this.snapshot.value();
    if (snap === null || snap.series.length === 0) return null;
    return clientAchievementsVm({
      series: snap.series,
      progress: snap.progress,
      lang: this.language.activeLang(),
    });
  });
}
