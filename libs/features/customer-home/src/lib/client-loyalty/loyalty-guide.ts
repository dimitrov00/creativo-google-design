import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { FlagName } from '@creativo/domains/contracts/components';
import {
  type Points,
  ReferralReward,
} from '@creativo/domains/loyalty/components';
import type { LoyaltyAccount } from '@creativo/domains/loyalty/entities';
import { ReferralOfferSystem } from '@creativo/domains/loyalty/systems';
import { loadedLanguage } from '@creativo/infrastructure/i18n/angular';
import { FLAGS_PORTS } from '@creativo/infrastructure/ports';
import {
  UiForegroundStyleDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import { formatCount } from '@creativo/ui/foundations/formatting';
import {
  UiListGroup,
  UiListRow,
  UiStack,
} from '@creativo/ui/layout-and-organization';
import {
  UiModalSheet,
  UiSheetGrabber,
  UiSheetHeadline,
} from '@creativo/ui/presentation';
import { pointsSummary } from './loyalty-guide.presenter';
import { LoyaltyHeading } from './loyalty-heading';

/** An info action in a section header. The guide reads only the current page’s verified snapshot. */
@Component({
  selector: 'lib-loyalty-guide',
  imports: [
    LoyaltyHeading,
    TranslocoDirective,
    UiForegroundStyleDirective,
    UiListGroup,
    UiListRow,
    UiModalSheet,
    UiSheetGrabber,
    UiSheetHeadline,
    UiStack,
    UiTextDirective,
  ],
  templateUrl: './loyalty-guide.html',
  styleUrl: './loyalty-guide.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoyaltyGuide {
  readonly heading = input<string>();
  readonly topic = input.required<'points' | 'coupons'>();
  readonly account = input<LoyaltyAccount | null>(null);
  readonly exchangeEnabled = input(false);
  /** undefined means the wallet is unavailable. A verified null means no active rate. */
  readonly pointsPerVisit = input<Points | null | undefined>(undefined);

  private readonly flags = inject(FLAGS_PORTS);
  private readonly lang = toSignal(loadedLanguage(inject(TranslocoService)));
  protected readonly pointsEnabled = this.flags.flagOn(FlagName.LoyaltyPoints);
  protected readonly referrals = ReferralOfferSystem.isOffered(
    this.flags.flagOn,
  );
  protected readonly reward = {
    ...ReferralReward.IN_FORCE,
    count: ReferralReward.LIMIT_FRIENDS,
    days: ReferralReward.LIMIT_DAYS,
  };
  protected readonly summary = computed(() => {
    const account = this.account();
    const lang = this.lang();
    return account && lang ? pointsSummary(account, lang) : null;
  });
  protected readonly rate = computed(() => {
    const points = this.pointsPerVisit();
    const lang = this.lang();
    return points !== null && points !== undefined && lang
      ? formatCount(points, lang)
      : null;
  });

  protected readonly open = signal(false);
  protected readonly closing = signal(false);

  present(): void {
    this.closing.set(false);
    this.open.set(true);
  }

  protected dismiss(): void {
    if (!this.open()) return;
    this.open.set(false);
    this.closing.set(true);
  }
}
