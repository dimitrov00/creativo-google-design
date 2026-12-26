import { Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import type { InvitationCall } from '@creativo/domains/team/components';
import {
  Principal,
  PrincipalKind,
} from '@creativo/domains/identity/components';
import { EngagementErrorCode } from '@creativo/domains/loyalty/errors';
import { Callables } from '@creativo/domains/contracts/ports';
import { InvitationId } from '@creativo/domains/foundation/primitives';
import { RedirectPath } from '@creativo/domains/identity/primitives';
import { ReferralOfferSystem } from '@creativo/domains/loyalty/systems';
import { HomeLandingService } from '@creativo/features/session';
import {
  AUTH_SESSION_PORTS,
  FLAGS_PORTS,
  GATEWAY_PORTS,
} from '@creativo/infrastructure/port-tokens';

/** Where the page stands with its invitation — the discriminator `inviteStage`. */
export const InviteStage = {
  /** The offer, waiting for a yes. */
  Offered: 'OFFERED',
  /** The yes is on its way. */
  Accepting: 'ACCEPTING',
  Accepted: 'ACCEPTED',
  Refused: 'REFUSED',
} as const;

export type InviteState =
  | { readonly inviteStage: typeof InviteStage.Offered }
  | { readonly inviteStage: typeof InviteStage.Accepting }
  | {
      readonly inviteStage: typeof InviteStage.Accepted;
      readonly accepted: InvitationCall.Redeemed;
    }
  | {
      readonly inviteStage: typeof InviteStage.Refused;
      /** The refusal's own code; `null` for a call that never got an answer. */
      readonly refusedCode: string | null;
    };

/**
 * An invitation, opened by the friend it was sent to.
 *
 * Accepting shows the inviter the friend's first name, so it takes a yes:
 * opening the link accepts nothing. A visitor's yes sends them to sign in
 * and back here, and THAT arrival accepts (`HomeLandingService.isLanding`,
 * which a link cannot forge): they have already said it once.
 */
@Injectable()
export class ClientInviteStore {
  private readonly router = inject(Router);
  private readonly session = inject(AUTH_SESSION_PORTS);
  private readonly redeem = inject(GATEWAY_PORTS).callableClient(
    Callables.RedeemInvitation,
  );
  private readonly offered = ReferralOfferSystem.isOffered(
    inject(FLAGS_PORTS).flagOn,
  );
  /** Read while the navigation that opened the page is under way: it is gone a moment later. */
  private readonly backFromSignIn = inject(HomeLandingService).isLanding();

  private readonly _state = signal<InviteState>({
    inviteStage: InviteStage.Offered,
  });
  readonly state = this._state.asReadonly();

  private invitationId: InvitationId | null = null;

  /** The code in the page's address. */
  open(code: string): void {
    if (!this.offered) {
      this.refuse(EngagementErrorCode.InvitationSwitchedOff);
      return;
    }
    const parsed = InvitationId.parse(code);
    if (!parsed.ok) {
      this.refuse(EngagementErrorCode.InvitationNotFound);
      return;
    }
    this.invitationId = parsed.value;
    if (this.backFromSignIn) void this.accept();
  }

  /** The friend's yes — by way of signing in, for somebody who has not. */
  async accept(): Promise<void> {
    const invitationId = this.invitationId;
    if (
      invitationId === null ||
      this._state().inviteStage === InviteStage.Accepting
    ) {
      return;
    }
    this._state.set({ inviteStage: InviteStage.Accepting });
    const principal = await firstValueFrom(this.session.observePrincipal());
    if (!Principal.isActive(principal)) {
      this._state.set({ inviteStage: InviteStage.Offered });
      await this.router.navigate(
        [
          principal.principalKind === PrincipalKind.Onboarding
            ? '/onboarding'
            : '/auth',
        ],
        {
          queryParams: {
            redirect: RedirectPath.parseOrRoot(`/invite/${invitationId}`),
          },
        },
      );
      return;
    }
    const answer = await this.redeem({ invitationId });
    if (answer.ok) {
      this._state.set({
        inviteStage: InviteStage.Accepted,
        accepted: answer.value,
      });
      return;
    }
    this.refuse(answer.error.serverErrorCode);
  }

  private refuse(refusedCode: string | null): void {
    this._state.set({ inviteStage: InviteStage.Refused, refusedCode });
  }
}
