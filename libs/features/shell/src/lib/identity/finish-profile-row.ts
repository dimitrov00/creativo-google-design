import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { UiProgressRing } from '@creativo/ui/status';
import { UiFrameDirective } from '@creativo/ui/foundations';
import { UiListGroup, UiListRow } from '@creativo/ui/layout-and-organization';
import { OnboardingPhase } from './onboarding-link';
import { SessionIdentityService } from './session-identity.service';

/**
 * FINISH YOUR PROFILE — the one row that asks for it, on Home and in the
 * Profile tab's menu (owner, 2026-12-22: the two pages drew it two ways;
 * ≙ Settings' «Finish Setting Up»). How far along the profile is, as a ring
 * and in words, and one link to the first step still open. The ring is
 * decorative: the words say it. It draws nothing while the answer loads and
 * once the profile is complete (owner ruling 2026-07-27), and its host takes
 * no box, so a stack holding it keeps no gap for it then.
 */
@Component({
  selector: 'cr-finish-profile-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    TranslocoDirective,
    UiFrameDirective,
    UiListGroup,
    UiListRow,
    UiProgressRing,
  ],
  templateUrl: './finish-profile-row.html',
  styleUrl: './finish-profile-row.css',
})
export class FinishProfileRow {
  protected readonly OnboardingPhase = OnboardingPhase;
  protected readonly identity = inject(SessionIdentityService);
}
