import {
  ChangeDetectionStrategy,
  Component,
  type OnInit,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink, type UrlTree } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { firstValueFrom } from 'rxjs';
import { Principal } from '@creativo/domains/identity/components';
import { ReferralStep } from '@creativo/domains/loyalty/components';
import { HomeLandingService } from '@creativo/features/session';
import {
  SiteFooterComponent,
  SiteHeaderComponent,
} from '@creativo/features/shared/shell';
import {
  loadedLanguage,
  translateCodedError,
} from '@creativo/infrastructure/i18n';
import { AUTH_SESSION_PORTS } from '@creativo/infrastructure/port-tokens';
import { UiButton } from '@creativo/ui/button';
import { UiAvatar, UiProgressRing } from '@creativo/ui/controls';
import { UiHeaderProminenceDirective } from '@creativo/ui/environment';
import { UiIcon } from '@creativo/ui/icons';
import { UiStack } from '@creativo/ui/layout';
import {
  UiForegroundStyleDirective,
  UiFrameDirective,
  UiTextDirective,
  UiVisuallyHiddenDirective,
} from '@creativo/ui/modifiers';
import { UiListGroup, UiListRow } from '@creativo/ui/patterns';
import { acceptedInviteVm, inviteOfferVm } from './client-invite.presenter';
import { ClientInviteStore, InviteStage } from './client-invite.store';
import { inviteWords } from './client-invite.words';

/**
 * `/invite/:invitationId` — the page a friend's link opens
 * (`referral-rewards-design.md` §5). Public: whoever follows the link reads
 * what it offers before they have a profile. It says who invited them, and
 * how many points, only once they have accepted: a link is a code, and the
 * inviter's name is not the bearer's to read.
 */
@Component({
  selector: 'lib-client-invite',
  imports: [
    RouterLink,
    SiteFooterComponent,
    SiteHeaderComponent,
    TranslocoDirective,
    UiAvatar,
    UiButton,
    UiForegroundStyleDirective,
    UiFrameDirective,
    UiHeaderProminenceDirective,
    UiIcon,
    UiListGroup,
    UiListRow,
    UiProgressRing,
    UiStack,
    UiTextDirective,
    UiVisuallyHiddenDirective,
  ],
  providers: [ClientInviteStore],
  templateUrl: './client-invite.html',
  styleUrl: './client-invite.css',
  host: {
    'data-testid': 'invite-page',
    '[attr.data-state]': 'store.state().inviteStage',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClientInvite implements OnInit {
  private readonly transloco = inject(TranslocoService);
  private readonly session = inject(AUTH_SESSION_PORTS);
  private readonly landing = inject(HomeLandingService);
  protected readonly store = inject(ClientInviteStore);

  /** The code in the address (`withComponentInputBinding`). */
  readonly invitationId = input.required<string>();

  private readonly lang = toSignal(loadedLanguage(this.transloco), {
    initialValue: null,
  });
  private readonly words = computed(() => {
    const lang = this.lang();
    return lang === null
      ? null
      : inviteWords(
          (key, params) => this.transloco.translate(key, params, lang),
          lang,
        );
  });

  /** The offer, or what it became; `null` until the words have loaded. */
  protected readonly invite = computed(() => {
    const words = this.words();
    if (words === null) return null;
    const state = this.store.state();
    return state.inviteStage === InviteStage.Accepted
      ? acceptedInviteVm(state.accepted, words)
      : inviteOfferVm(words);
  });

  protected readonly accepting = computed(
    () => this.store.state().inviteStage === InviteStage.Accepting,
  );

  /** Whether the friend has a visit booked already; `null` until they have accepted. */
  protected readonly booked = computed(() => {
    const state = this.store.state();
    return state.inviteStage === InviteStage.Accepted
      ? state.accepted.referralStep === ReferralStep.Booked
      : null;
  });

  /** Why it cannot be accepted, and whether trying again may help: only a call nobody answered. */
  protected readonly refused = computed(() => {
    const state = this.store.state();
    const lang = this.lang();
    if (state.inviteStage !== InviteStage.Refused || lang === null) return null;
    return state.refusedCode === null
      ? {
          line: this.transloco.translate('invite.refused.failed', {}, lang),
          retry: true,
        }
      : {
          line: translateCodedError(this.transloco, {
            errorCode: state.refusedCode,
          }),
          retry: false,
        };
  });

  protected readonly home = signal<UrlTree | string>('/');

  constructor() {
    void this.findHome();
  }

  ngOnInit(): void {
    this.store.open(this.invitationId());
  }

  protected accept(): void {
    void this.store.accept();
  }

  private async findHome(): Promise<void> {
    const principal = await firstValueFrom(this.session.observePrincipal());
    if (!Principal.isActive(principal)) return;
    this.home.set(await this.landing.homeUrl(principal));
  }
}
