import { Injectable, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { Email } from '@creativo/domains/foundation/components';
import type { UserId } from '@creativo/domains/foundation/primitives';
import {
  AuthStrategyKind,
  type IdentityCall,
  OtpCode,
  Principal,
  Roles,
} from '@creativo/domains/identity/components';
import { AccountStateService } from '@creativo/features/session';
import {
  AUTH_DEPLOYMENT_PORTS,
  AUTH_SESSION_PORTS,
  CONTACT_CHANGE_PORTS,
  READ_AS_SESSION_PORTS,
} from '@creativo/infrastructure/ports';

/** In memory only. Closing the profile editor drops both proofs. No draft
 * goes through updateProfile, device storage or the sign-in OTP adapter. */
@Injectable()
export class EmailChangeStore {
  private readonly ports = inject(CONTACT_CHANGE_PORTS, { optional: true });
  private readonly session = inject(AUTH_SESSION_PORTS);
  private readonly state = inject(AccountStateService);
  private readonly router = inject(Router);
  private readonly deployment = inject(AUTH_DEPLOYMENT_PORTS).authDeployment;
  private readonly readAs = this.ports
    ? toSignal(inject(READ_AS_SESSION_PORTS).observeReadAs())
    : null;
  private readonly owner = signal<UserId | null>(null);
  readonly current = signal<Email | null>(null);
  readonly address = signal('');
  readonly currentCode = signal('');
  readonly replacementCode = signal('');
  readonly challenges = signal<IdentityCall.ContactChallenges | null>(null);
  readonly pending = signal(false);
  readonly changed = signal(false);
  readonly failed = signal(false);
  readonly touched = signal(false);
  readonly digits = OtpCode.DIGITS;

  readonly eligible = computed(() => {
    const principal = this.state.principal();
    const account = this.state.account();
    return (
      !!this.ports &&
      this.readAs?.() === null &&
      this.deployment.strategy.authStrategyKind === AuthStrategyKind.EmailOtp &&
      Principal.isActive(principal) &&
      !Principal.hasAnyRole(principal, Roles.SUPPORT) &&
      account?.id === principal.userId &&
      account.email !== null
    );
  });
  readonly ownsDraft = computed(
    () => this.eligible() && this.owner() === this.state.userId(),
  );
  readonly replacement = computed(() => Email.parse(this.address()));
  readonly validAddress = computed(() => {
    const address = this.replacement();
    return address !== null && address !== this.current();
  });
  readonly canSubmit = computed(() => {
    if (this.pending() || !this.ownsDraft()) return false;
    if (this.changed()) return true;
    if (!this.validAddress() || this.current() !== this.state.account()?.email)
      return false;
    return (
      !this.challenges() ||
      (OtpCode.parse(this.currentCode()).ok &&
        OtpCode.parse(this.replacementCode()).ok)
    );
  });

  begin(): boolean {
    const account = this.state.account();
    if (!account?.email || !this.eligible() || this.pending()) return false;
    this.clear();
    this.owner.set(account.id);
    this.current.set(account.email);
    return true;
  }

  clear(): void {
    this.resetCodes();
    this.address.set('');
    this.current.set(null);
    this.owner.set(null);
    this.changed.set(false);
  }

  resetCodes(): void {
    this.currentCode.set('');
    this.replacementCode.set('');
    this.challenges.set(null);
    this.failed.set(false);
    this.touched.set(false);
  }

  async submit(): Promise<void> {
    const owner = this.owner();
    if (!owner || !this.ports || !this.canSubmit()) return;
    this.pending.set(true);
    this.failed.set(false);
    try {
      if (this.changed()) {
        await this.finish();
        return;
      }
      const pair = this.challenges();
      if (!pair) {
        const replacementEmail = this.replacement();
        if (!replacementEmail) return;
        const answer = await this.ports.requestContactChange(owner, {
          replacementEmail,
        });
        if (!this.ownsDraft()) return;
        if (answer.ok) this.challenges.set(answer.value);
        else this.failed.set(true);
        return;
      }
      const currentCode = OtpCode.parse(this.currentCode());
      const replacementCode = OtpCode.parse(this.replacementCode());
      if (!currentCode.ok || !replacementCode.ok) return;
      const answer = await this.ports.confirmContactChange(owner, {
        currentId: pair.currentId,
        replacementId: pair.replacementId,
        currentCode: currentCode.value,
        replacementCode: replacementCode.value,
      });
      if (!this.ownsDraft()) return;
      if (!answer.ok || !answer.value.changed) {
        this.failed.set(true);
        return;
      }
      this.resetCodes();
      this.address.set('');
      this.changed.set(true);
      await this.finish();
    } finally {
      this.pending.set(false);
    }
  }

  /** A failed local sign-out can retry only that step, never a spent pair. */
  private async finish(): Promise<void> {
    const signedOut = await this.session.signOut();
    if (signedOut.ok) await this.router.navigateByUrl('/auth');
    else this.failed.set(true);
  }
}
