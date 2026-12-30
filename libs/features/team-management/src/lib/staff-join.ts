import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { firstValueFrom } from 'rxjs';
import { Principal } from '@creativo/domains/identity/components';
import {
  StaffInviteAction,
  StaffInviteAnswer,
  type StaffInviteCall,
} from '@creativo/domains/team/components';
import { HomeLandingService } from '@creativo/features/session';
import { SiteHeaderComponent } from '@creativo/features/shell';
import {
  AUTH_SESSION_PORTS,
  STAFF_INVITE_PORTS,
} from '@creativo/infrastructure/ports';
import {
  UiForegroundStyleDirective,
  UiFrameDirective,
  UiPaddingDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import { UiAvatar } from '@creativo/ui/content';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiStack } from '@creativo/ui/layout-and-organization';
import { TeamWording } from './team-wording.service';
import { invitationExpiry } from './team.format';

/** The link itself contains neither a capability nor a person's email. */
@Component({
  selector: 'lib-staff-join',
  imports: [
    UiAvatar,
    TranslocoDirective,
    SiteHeaderComponent,
    UiFrameDirective,
    UiPaddingDirective,
    UiForegroundStyleDirective,
    UiTextDirective,
    RouterLink,
    UiButton,
    UiStack,
  ],
  templateUrl: './staff-join.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StaffJoin {
  private readonly call = inject(STAFF_INVITE_PORTS).staffInvite;
  private readonly session = inject(AUTH_SESSION_PORTS);
  private readonly landing = inject(HomeLandingService);
  private readonly router = inject(Router);
  private readonly wording = inject(TeamWording);
  protected readonly busy = signal(false);
  protected readonly active = signal(false);
  protected readonly failed = signal(false);
  protected readonly offer = signal<StaffInviteCall.Offer | null>(null);
  protected readonly expiry = computed(() => {
    const offer = this.offer();
    return offer
      ? invitationExpiry(offer.expiresAtUtcMs, this.wording.locale())
      : '';
  });

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.failed.set(false);
    this.offer.set(null);
    try {
      const principal = await firstValueFrom(this.session.observePrincipal());
      this.active.set(Principal.isActive(principal));
      if (!this.active()) return;
      const answer = await this.call({
        staffInviteAction: StaffInviteAction.Discover,
      });
      if (!answer.ok) this.failed.set(true);
      else if (answer.value.staffInviteAnswer === StaffInviteAnswer.Offer) {
        this.offer.set(answer.value);
      }
    } finally {
      this.busy.set(false);
    }
  }

  protected async accept(offer: StaffInviteCall.Offer): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.failed.set(false);
    try {
      const result = await this.call({
        staffInviteAction: StaffInviteAction.Accept,
        revision: offer.revision,
      });
      if (
        !result.ok ||
        result.value.staffInviteAnswer !== StaffInviteAnswer.Accepted
      ) {
        this.failed.set(true);
        return;
      }
      await this.router.navigateByUrl(await this.landing.homeUrl(), {
        replaceUrl: true,
      });
    } finally {
      this.busy.set(false);
    }
  }

  protected async switchAccount(): Promise<void> {
    const result = await this.session.signOut();
    if (result.ok) {
      await this.router.navigate(['/auth'], {
        queryParams: { redirect: '/join' },
      });
    } else {
      this.failed.set(true);
    }
  }
}
