import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslocoService, TranslocoDirective } from '@jsverse/transloco';
import { firstValueFrom } from 'rxjs';
import { filter } from 'rxjs/operators';
import {
  AuthFlowStep,
  AuthStrategy,
  OtpCode,
  ParsedIdentifier,
  PrincipalKind,
  SessionKind,
  SettledVerdict,
} from '@creativo/domains/identity/components';
import {
  IdentifierChannel,
  RedirectPath,
} from '@creativo/domains/identity/primitives';
import type { Result } from '@creativo/domains/foundation/primitives';
import {
  type AuthFailure,
  IdentityError,
} from '@creativo/domains/identity/errors';
import {
  GuestGuardSystem,
  type LatchedVerdict,
  OtpLimits,
  WebmailSystem,
} from '@creativo/domains/identity/systems';
import { PhoneSystem } from '@creativo/domains/foundation/systems';
import { UiButton, UiToolbar } from '@creativo/ui/menus-and-actions';
import {
  UiOtpField,
  UiPhoneField,
  UiTextField,
} from '@creativo/ui/selection-and-input';
import { UiProgressRing, UiProgressDisc } from '@creativo/ui/status';
import {
  UiIcon,
  UiFrameDirective,
  UiPaddingDirective,
  UiRevealDirective,
  UiTextDirective,
  UiVisuallyHiddenDirective,
} from '@creativo/ui/foundations';
import {
  UiLabel,
  UiSpacer,
  UiStack,
  UiSectionHeader,
} from '@creativo/ui/layout-and-organization';

import { UiStepper } from '@creativo/ui/navigation-and-search';
import { UiLinkDirective } from '@creativo/ui/inputs';
import {
  AUTH_DEPLOYMENT_PORTS,
  AUTH_SESSION_PORTS,
} from '@creativo/infrastructure/ports';
import {
  loadedLanguage,
  translateCodedError,
  wordFlowFailure,
} from '@creativo/infrastructure/i18n/angular';
import { HomeLandingService } from '@creativo/features/session';
import { AuthFlowStore } from '../auth-flow.store';
import { codeStepVm } from '../code-step.presenter';
import { CodeStepPhase, type CodeStepVm } from '../code-step.vm';
import { codeStepWordsOf } from '../code-step.words';

/**
 * Auto-verify micro-delay (uxResearch: 100–300 ms) — long enough for the
 * user to see the visible "checking" state and catch a mistyped final
 * digit, short enough to feel instant. Verification is EXCLUSIVELY
 * automatic (owner ruling 2026-07-25: no Verify button); the accessible
 * explicit path is Enter inside the OTP field, bound in the template.
 */
const AUTO_VERIFY_DELAY_MS = 250;

/**
 * The success beat: how long the accepted code step (the disc filled, its
 * check drawn — 200 ms delay + 480 ms stroke) stays on screen before the
 * hand-off, at the least. The wait for the session to reflect the sign-in
 * runs alongside it, so a slow session never adds to it.
 */
const ACCEPTED_BEAT_MS = 750;

/**
 * The `data-state` word per flow step — the lowercase spelling the e2e
 * suite and the stylesheet read (Phase 4a 4A-10: one table, the step's
 * SCREAMING dictionary mapped once).
 */
const AUTH_FLOW_STEP_WORDS = {
  [AuthFlowStep.Identify]: 'identify',
  [AuthFlowStep.Otp]: 'otp',
  [AuthFlowStep.Blocked]: 'blocked',
  [AuthFlowStep.Done]: 'done',
  [AuthFlowStep.Authenticated]: 'authenticated',
} as const satisfies Record<AuthFlowStep, string>;

/** Which piece of the legal sentence a part is — the field `consentPart`,
 *  the ONLY source of these strings (Law 6). */
const ConsentPart = {
  /** Plain sentence text, printed as it is. */
  Text: 'TEXT',
  /** The `{terms}` slot — the inline link to `/terms`. */
  Terms: 'TERMS',
  /** The `{privacy}` slot — the inline link to `/privacy`. */
  Privacy: 'PRIVACY',
} as const;
type ConsentPart = (typeof ConsentPart)[keyof typeof ConsentPart];

/** One piece of the legal sentence — plain text or an inline link slot. */
interface LegalPart {
  readonly consentPart: ConsentPart;
  readonly text: string;
}

/**
 * `/auth` — identify → otp, `AuthFlowStore`-driven (blueprint §5.3, design
 * doc §2.1–2.4). One route, one in-page state machine; the welcome
 * interstitial is retired (design §1.5). No route guard (v2 deliberately
 * lets a user become authed mid-flow); this component's own
 * `GuestGuardSystem.classify`/`latch` latch decides whether to render the
 * flow or bounce an already-settled visitor — freezing the FIRST verdict
 * so a token refresh mid-flow never yanks them out from under themselves
 * (see `guest-guard.ts`'s own docs).
 *
 * No popstate listener anywhere here — back-navigation between steps is
 * the flow's own explicit `change_identifier` event, dispatched from an
 * in-page control, never the browser's history API.
 *
 * Strategy-driven: the identify input is a `ui-phone-field` or an email
 * `uiTextField` depending on `AuthStrategy.identifierKind(deployment
 * .strategy)` — flipping phone↔email OTP is composition-root config, not
 * an edit here. Anti-enumeration: nothing in this flow ever reveals
 * whether an identifier has an account — a valid identifier always
 * advances to the code step.
 */
@Component({
  selector: 'lib-client-auth',
  imports: [
    TranslocoDirective,
    UiButton,
    UiFrameDirective,
    UiIcon,
    UiLabel,
    UiLinkDirective,
    UiOtpField,
    UiPhoneField,
    UiProgressDisc,
    UiProgressRing,
    UiRevealDirective,
    UiSectionHeader,
    UiStepper,
    UiTextField,
    UiToolbar,
    UiPaddingDirective,
    UiSpacer,
    UiStack,
    UiTextDirective,
    UiVisuallyHiddenDirective,
  ],
  providers: [AuthFlowStore],
  templateUrl: './client-auth.html',
  styleUrl: './client-auth.css',
  host: {
    'data-testid': 'auth-page',
    '[attr.data-state]': 'stepWord()',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClientAuth {
  private readonly session = inject(AUTH_SESSION_PORTS);
  private readonly deployment = inject(AUTH_DEPLOYMENT_PORTS).authDeployment;
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  /** Where a signed-in person goes: the link they came for, else their home. */
  private readonly landing = inject(HomeLandingService);
  private readonly transloco = inject(TranslocoService);

  protected readonly store = inject(AuthFlowStore);
  protected readonly AuthFlowStep = AuthFlowStep;
  protected readonly CodeStepPhase = CodeStepPhase;
  /** The server's resend window, the countdown ring's whole (OR-9). */
  protected readonly resendWindowSeconds = OtpLimits.ResendWindowSeconds;
  /** The legal sentence's piece kinds, for the template. */
  protected readonly ConsentPart = ConsentPart;

  /** The flow step as its `data-state` word. */
  protected readonly stepWord = computed(
    () => AUTH_FLOW_STEP_WORDS[this.store.state().authFlowStep],
  );

  /** Country names in the picker follow the active UI language, not LOCALE_ID. */
  protected readonly activeLang = toSignal(this.transloco.langChanges$, {
    initialValue: this.transloco.getActiveLang(),
  });

  private readonly principal = toSignal(this.session.observePrincipal(), {
    initialValue: null,
  });
  private readonly liveSettled = computed<SettledVerdict>(() =>
    GuestGuardSystem.classify(this.principal()),
  );
  private readonly latched = signal<LatchedVerdict | null>(null);

  private readonly redirect = computed(() =>
    RedirectPath.parseOrRoot(this.route.snapshot.queryParamMap.get('redirect')),
  );
  /** A booking (or any deep-link) hand-off — swaps the identify lede for the contextual "hold your slot" benefit line. */
  protected readonly joiningTeam = computed(() => this.redirect() === '/join');
  protected readonly hasRedirect = computed(
    () => this.route.snapshot.queryParamMap.get('redirect') !== null,
  );

  /** Phone-vs-email is the deployment's call — `AuthStrategy.identifierKind` is total over every `AuthStrategy` variant. */
  protected readonly identifierChannel = AuthStrategy.identifierKind(
    this.deployment.strategy,
  );
  protected readonly isPhone =
    this.identifierChannel === IdentifierChannel.Phone;
  protected readonly defaultCountry = this.deployment.defaultCountry;

  /* ── Identify step ────────────────────────────────────────────────
     Both input signals survive the otp step (the component lives across
     the whole flow), so returning via change_identifier finds the field
     PRE-FILLED — no re-typing to fix a typo (design §2.2). */

  /** Raw email text (email deployments). */
  protected readonly rawIdentifier = signal('');
  /** Canonical E.164 from `ui-phone-field` — null while the draft is invalid (phone deployments). */
  protected readonly phoneValue = signal<string | null>(null);
  /** The identifier's refusal shown under the field, as its struct — set on blur/submit, cleared live once the input turns valid (reward early, punish late). */
  protected readonly identifierError = signal<IdentityError | null>(null);

  protected readonly identifierResult = computed(
    (): Result<ParsedIdentifier, IdentityError> | null => {
      if (this.isPhone) {
        const value = this.phoneValue();
        if (!value) return null;
        return this.parseIdentifier(value);
      }
      const raw = this.rawIdentifier().trim();
      if (!raw) return null;
      return this.parseIdentifier(raw);
    },
  );

  /* ── OTP step ───────────────────────────────────────────────────── */

  protected readonly rawCode = signal('');
  /** True during the auto-verify micro-delay — already the visible "checking" phase (field locked, the disc's ring turning; there is no Verify button). */
  protected readonly checking = signal(false);
  /** Whether the last verify failure is still displayed — auto-verify stays suppressed until the user edits. */
  protected readonly otpErrorVisible = signal(false);
  private autoVerifyTimer: ReturnType<typeof setTimeout> | null = null;

  /**
   * Where the code step stands. The flow machine is on the otp step while
   * the first code is still being sent, so the store's flags tell sending
   * from checking; a finished flow (`DONE`, `AUTHENTICATED`) is the
   * accepted code, shown until the hand-off.
   */
  protected readonly codeStepPhase = computed<CodeStepPhase>(() => {
    const step = this.store.state().authFlowStep;
    if (step === AuthFlowStep.Done || step === AuthFlowStep.Authenticated) {
      return CodeStepPhase.Accepted;
    }
    if (this.store.sending()) return CodeStepPhase.Sending;
    if (this.checking() || this.store.verifying()) {
      return CodeStepPhase.Checking;
    }
    return CodeStepPhase.Waiting;
  });

  /** The destination the code went to — kept by the otp and done states, forgotten once authenticated. */
  private readonly destination = computed(() => {
    const state = this.store.state();
    return state.authFlowStep === AuthFlowStep.Otp ||
      state.authFlowStep === AuthFlowStep.Done
      ? state.identifier
      : null;
  });

  private readonly loadedLang = toSignal(loadedLanguage(this.transloco), {
    initialValue: null,
  });

  /** The code step's words in the loaded language; `null` until the catalogue loads. */
  private readonly codeStepWords = computed(() => {
    const lang = this.loadedLang();
    return lang === null
      ? null
      : codeStepWordsOf((key, params) =>
          this.transloco.translate(key, { ...params }, lang),
        );
  });

  /** What the code step prints — `WebmailSystem` reads the address, the presenter words the phase. */
  protected readonly codeStep = computed<CodeStepVm | null>(() => {
    const words = this.codeStepWords();
    if (words === null) return null;
    const identifier = this.destination();
    return codeStepVm({
      codeStepPhase: this.codeStepPhase(),
      identifierChannel: this.identifierChannel,
      destination: identifier === null ? null : identifier.identifier,
      webmail: identifier === null ? null : WebmailSystem.inboxOf(identifier),
      words,
    });
  });
  /**
   * Sparse `aria-live` countdown announcements (design §2.2: at 30/10/0,
   * never every tick) — the ticking button label itself is not live.
   */
  protected readonly resendAnnouncement = computed(() => {
    const seconds = this.store.resendSecondsLeft();
    if (seconds === 30 || seconds === 10) {
      return this.transloco.translate('auth.code.resendIn', { seconds });
    }
    if (seconds === 0 && this.store.sendCount() > 0) {
      return this.transloco.translate('auth.code.resendReady');
    }
    return '';
  });

  constructor() {
    effect(() => {
      this.latched.set(
        GuestGuardSystem.latch(this.latched(), this.liveSettled()),
      );
    });

    effect(() => {
      const settled = this.latched();
      if (settled === SettledVerdict.Active) {
        void this.landing.enter(this.redirect());
      } else if (settled === SettledVerdict.Onboarding) {
        void this.router.navigate(['/onboarding'], {
          queryParams: { redirect: this.redirect() },
        });
      }
    });

    // Reward early: the moment the identifier turns valid, the punishing
    // copy goes away (errors themselves only ever appear on blur/submit).
    effect(() => {
      if (this.identifierResult()?.ok) {
        this.identifierError.set(null);
      }
    });
  }

  /** A refusal's words — the identity flows' ONE rule (`wordFlowFailure`: a failed call by the server's code, else `IDENTITY_CALL_FAILED`; a refusal as itself). */
  protected translateError(error: AuthFailure | null): string | null {
    return error === null ? null : wordFlowFailure(this.transloco, error);
  }

  /**
   * Splits the translated legal sentence on its `{terms}`/`{privacy}` slots
   * so the template can render REAL inline links inside the sentence (the
   * word order stays the locale's own — no concatenation). Single-brace
   * slots pass through Transloco untouched (its interpolation is `{{ }}`).
   */
  protected legalParts(sentence: string): readonly LegalPart[] {
    return sentence
      .split(/(\{terms\}|\{privacy\})/)
      .filter((piece) => piece !== '')
      .map((piece): LegalPart => {
        if (piece === '{terms}')
          return { consentPart: ConsentPart.Terms, text: '' };
        if (piece === '{privacy}')
          return { consentPart: ConsentPart.Privacy, text: '' };
        return { consentPart: ConsentPart.Text, text: piece };
      });
  }

  protected currentError(): AuthFailure | null {
    const state = this.store.state();
    return state.authFlowStep === AuthFlowStep.Identify ? state.error : null;
  }

  /** The otp step's error line — verify failures render only until the user edits (`otpErrorVisible`). */
  protected otpError(): AuthFailure | null {
    const state = this.store.state();
    return state.authFlowStep === AuthFlowStep.Otp && this.otpErrorVisible()
      ? state.error
      : null;
  }

  /* ── Identify step ──────────────────────────────────────────────── */

  protected onEmailInput(value: string): void {
    this.rawIdentifier.set(value);
  }

  protected onEmailBlur(): void {
    const raw = this.rawIdentifier().trim();
    if (!raw) return;
    const result = this.parseIdentifier(raw);
    if (!result.ok) {
      this.identifierError.set(result.error);
    }
  }

  /** `ui-phone-field` validate-on-blur — its `value` model is already null whenever the draft is invalid. */
  protected onPhoneBlur(fieldText: string): void {
    if (fieldText.trim() !== '' && this.phoneValue() === null) {
      this.identifierError.set(
        IdentityError.identifierInvalid(this.identifierChannel, fieldText),
      );
    }
  }

  protected submitIdentifier(): void {
    const result = this.identifierResult();
    if (!result || !result.ok) {
      // Validate on submit (not per keystroke — design §2.1 trust note).
      this.identifierError.set(
        result
          ? result.error
          : IdentityError.identifierInvalid(this.identifierChannel, ''),
      );
      return;
    }
    this.identifierError.set(null);
    void this.store.submitIdentifier(result.value);
  }

  /* ── OTP step ───────────────────────────────────────────────────── */

  protected onCodeChange(value: string): void {
    this.rawCode.set(value);
    // Any edit dismisses a displayed failure — the user is correcting.
    this.otpErrorVisible.set(false);
    this.cancelAutoVerify();
    // Delayed auto-verify on the 6th digit with a VISIBLE checking state
    // (uxResearch: instant submit prevents catching a mistyped digit).
    // A failed verify clears the field, so a stale code can never sit at
    // 6 digits and auto-resubmit itself.
    if (value.length === this.otpLength && !this.store.verifying()) {
      this.checking.set(true);
      this.autoVerifyTimer = setTimeout(() => {
        this.autoVerifyTimer = null;
        this.submitCode();
      }, AUTO_VERIFY_DELAY_MS);
    }
  }

  /** The code's length — the one rule `OtpCode.parse` checks (`OtpCode.DIGITS`). */
  protected readonly otpLength = OtpCode.DIGITS;

  protected codeErrorMessage(): string | null {
    const raw = this.rawCode();
    if (raw.length < this.otpLength) return null;
    const result = OtpCode.parse(raw);
    return result.ok ? null : translateCodedError(this.transloco, result.error);
  }

  protected submitCode(): void {
    this.cancelAutoVerify();
    const result = OtpCode.parse(this.rawCode());
    if (!result.ok) return;
    void this.afterSubmitCode(result.value);
  }

  protected changeIdentifier(): void {
    this.cancelAutoVerify();
    this.rawCode.set('');
    this.otpErrorVisible.set(false);
    this.store.changeIdentifier();
  }

  protected resend(): void {
    this.cancelAutoVerify();
    // A resend is a genuinely NEW code — the old digits are dead weight
    // (the only case besides expiry where the field is cleared).
    this.rawCode.set('');
    this.otpErrorVisible.set(false);
    void this.store.resend();
  }

  protected goHome(): void {
    void this.router.navigateByUrl('/');
  }

  /**
   * Raw identify-step text → the parsed identifier on the deployment's
   * channel; a phone is read against the deployment's default country
   * (`PhoneSystem.parse`), as the identify step always validated it.
   */
  private parseIdentifier(
    raw: string,
  ): Result<ParsedIdentifier, IdentityError> {
    return ParsedIdentifier.parse(this.identifierChannel, raw, (text) => {
      const phone = PhoneSystem.parse(text, this.defaultCountry);
      return phone.ok ? phone.value.e164 : null;
    });
  }

  private cancelAutoVerify(): void {
    if (this.autoVerifyTimer !== null) {
      clearTimeout(this.autoVerifyTimer);
      this.autoVerifyTimer = null;
    }
    this.checking.set(false);
  }

  /**
   * Awaits the verify round-trip directly (rather than reacting to
   * `AuthFlowStore.state()` via `effect()`) and only then navigates —
   * driving the terminal redirect from an explicit async continuation
   * sidesteps a real interaction between zoneless effect scheduling and
   * Angular Router's `withViewTransitions()`: an effect-triggered
   * `navigate()` here was observed to resolve `true` and update
   * `Router.url`, yet never actually commit the browser's address bar.
   *
   * Also waits for `AUTH_SESSION_PORTS.observePrincipal()` to actually reflect
   * the sign-in before navigating to `/onboarding` — `signInWithCustomToken()`
   * resolving does not guarantee Firebase's `onIdTokenChanged` listener has
   * fired yet, and navigating too early races `anonGuard` (it would read a
   * still-`anonymous` principal and bounce straight back to `/auth`).
   */
  private async afterSubmitCode(rawCode: string): Promise<void> {
    const session = await this.store.submitCode(rawCode);
    if (!session) {
      this.checking.set(false);
      const state = this.store.state();
      if (state.authFlowStep === AuthFlowStep.Otp && state.error !== null) {
        this.otpErrorVisible.set(true);
        // Every failed verify CLEARS the field (owner ruling 2026-07-25):
        // with auto-verify and no button, retyping a fresh code beats
        // editing a wrong one in place — the native iOS loop. The error
        // line stays until the user starts typing again.
        this.rawCode.set('');
      }
      return;
    }

    // The success beat (the disc fills, its check draws) runs while the
    // session catches up; whichever is slower sets the hand-off.
    await Promise.all([
      firstValueFrom(
        this.session
          .observePrincipal()
          .pipe(
            filter(
              (principal) =>
                principal.principalKind !== PrincipalKind.Anonymous,
            ),
          ),
      ),
      new Promise((resolve) => setTimeout(resolve, ACCEPTED_BEAT_MS)),
    ]);

    if (session === SessionKind.Returning) {
      await this.landing.enter(this.redirect());
    } else {
      await this.router.navigate(['/onboarding'], {
        queryParams: { redirect: this.redirect() },
      });
    }
  }
}
