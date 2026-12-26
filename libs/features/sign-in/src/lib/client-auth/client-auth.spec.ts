import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { EnvironmentProviders, Injectable } from '@angular/core';
import {
  Translation,
  TranslocoLoader,
  provideTransloco,
} from '@jsverse/transloco';
import { BehaviorSubject, Observable, of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AuthDeployment,
  AuthStrategy,
  AuthStrategyKind,
  type Principal,
  RegistrationField,
  SessionKind,
} from '@creativo/domains/identity/components';
import { OtpId, Result } from '@creativo/domains/foundation/primitives';
import { PipelineError } from '@creativo/domains/contracts/errors';
import { OtpLimits } from '@creativo/domains/identity/systems';
import {
  memoryAuthSessionPorts,
  memoryOtpChallengePorts,
  principalFixture,
} from '@creativo/domains/identity/testing';
import { HomeLandingService } from '@creativo/features/session';
import {
  AUTH_DEPLOYMENT_PORTS,
  AUTH_SESSION_PORTS,
  OTP_CHALLENGE_PORTS,
} from '@creativo/infrastructure/port-tokens';
import { UiOtpField } from '@creativo/ui/selection-and-input';
import { ClientAuth } from './client-auth';

@Injectable()
class TestTranslationLoader implements TranslocoLoader {
  getTranslation(): Observable<Translation> {
    return of({});
  }
}

function provideTestI18n(): EnvironmentProviders[] {
  return provideTransloco({
    config: {
      availableLangs: ['bg', 'en'],
      defaultLang: 'bg',
      fallbackLang: 'bg',
      missingHandler: { logMissingKey: false },
    },
    loader: TestTranslationLoader,
  });
}

/** The phone_otp flavor of the deployment — exercises the phone branch of the strategy-driven identify screen (email_otp is the workspace default). */
function phoneDeployment(): AuthDeployment {
  const strategy = AuthStrategy.parse({
    authStrategyKind: AuthStrategyKind.PhoneOtp,
    required: [
      RegistrationField.Phone,
      RegistrationField.FirstName,
      RegistrationField.LastName,
    ],
    policy: { ttlMinutes: 5, maxAttempts: 5, sessionDays: 30 },
  });
  if (!strategy.ok) throw new Error('fixture strategy invalid');
  return { ...AuthDeployment.DEFAULT, strategy: strategy.value };
}

/** A failed verify as the wire answers it — the server's `errorCode` on its status. */
function verifyRefused(status: string, errorCode: string) {
  return Result.err(PipelineError.fromWire(status, { errorCode }));
}

describe('ClientAuth', () => {
  const requestChallenge = vi.fn();
  const verifyChallenge = vi.fn();
  /** Where a signed-in person goes — the landing's own spec covers where that is. */
  const enter = vi.fn(async () => true);
  let fixture: ComponentFixture<ClientAuth>;

  async function setup(
    deployment?: AuthDeployment,
    principal?: Principal,
  ): Promise<void> {
    enter.mockClear();
    requestChallenge
      .mockReset()
      .mockResolvedValue(Result.ok(OtpId.of('challenge_1')));
    verifyChallenge
      .mockReset()
      .mockResolvedValue(Result.ok(SessionKind.Returning));

    await TestBed.configureTestingModule({
      imports: [ClientAuth],
      providers: [
        provideRouter([]),
        ...provideTestI18n(),
        ...(deployment
          ? [
              {
                provide: AUTH_DEPLOYMENT_PORTS,
                useValue: { authDeployment: deployment },
              },
            ]
          : []),
        // Nobody signed in unless a principal is given: the session
        // double's anonymous principal.
        {
          provide: AUTH_SESSION_PORTS,
          useValue: principal
            ? memoryAuthSessionPorts({
                principals$: new BehaviorSubject<Principal>(principal),
              })
            : memoryAuthSessionPorts(),
        },
        { provide: HomeLandingService, useValue: { enter } },
        {
          provide: OTP_CHALLENGE_PORTS,
          useValue: {
            ...memoryOtpChallengePorts(),
            requestOtpChallenge: requestChallenge,
            verifyOtpChallenge: verifyChallenge,
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ClientAuth);
    await fixture.whenStable();
  }

  afterEach(() => {
    vi.useRealTimers();
  });

  function host(): HTMLElement {
    return fixture.nativeElement;
  }

  function query<T extends HTMLElement>(testId: string): T | null {
    return host().querySelector<T>(`[data-testid="${testId}"]`);
  }

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    // Store/component continuations (`afterSubmitCode`, `requestChallenge`)
    // are plain floating promises `whenStable` doesn't track — one macrotask
    // turn lets the immediately-resolving mocks settle through them.
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
  }

  async function fillEmailAndSubmit(email = 'client@example.com') {
    const input = query<HTMLInputElement>('auth-identifier-input');
    if (!input) throw new Error('email input not rendered');
    input.value = email;
    input.dispatchEvent(new Event('input'));
    await settle();
    query<HTMLButtonElement>('auth-submit-identifier')?.click();
    await settle();
  }

  function emitCode(value: string): void {
    fixture.debugElement
      .query(By.directive(UiOtpField))
      .triggerEventHandler('valueChange', value);
    fixture.detectChanges();
  }

  /**
   * The accessible EXPLICIT verify path — there is no Verify button
   * (verification is automatic on the 6th digit); pressing Enter inside
   * the OTP field submits the current code immediately.
   */
  function pressEnterInOtpField(): void {
    fixture.debugElement
      .query(By.directive(UiOtpField))
      .nativeElement.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
      );
    fixture.detectChanges();
  }

  function slotValues(): string {
    return Array.from(
      host().querySelectorAll<HTMLInputElement>('.ui-otp-field__slot'),
    )
      .map((slot) => slot.value)
      .join('');
  }

  describe('email_otp deployment (the default)', () => {
    beforeEach(async () => {
      await setup();
    });

    it('opens directly on the identify step — the welcome interstitial is retired', () => {
      expect(query('auth-identify')).not.toBeNull();
      expect(query('auth-welcome')).toBeNull();
    });

    it('renders an email input with email autofill semantics', () => {
      const input = query<HTMLInputElement>('auth-identifier-input');
      expect(input).not.toBeNull();
      expect(input?.getAttribute('type')).toBe('email');
      expect(input?.getAttribute('autocomplete')).toBe('email');
      expect(input?.getAttribute('inputmode')).toBe('email');
    });

    it('shows the identifier error on blur, not per keystroke', async () => {
      const input = query<HTMLInputElement>('auth-identifier-input');
      if (!input) throw new Error('email input not rendered');
      input.value = 'not-an-email';
      input.dispatchEvent(new Event('input'));
      await settle();
      expect(query('auth-identifier-error')).toBeNull();

      input.dispatchEvent(new Event('blur'));
      await settle();
      expect(query('auth-identifier-error')).not.toBeNull();
      expect(query<HTMLButtonElement>('auth-submit-identifier')?.disabled).toBe(
        true,
      );
    });

    it('advances to the otp step, showing the destination — with no Verify button', async () => {
      await fillEmailAndSubmit();

      expect(query('auth-otp')).not.toBeNull();
      expect(query('auth-otp')?.dataset['phase']).toBe('WAITING');
      expect(query('auth-otp-title')?.textContent?.trim()).toBe(
        'auth.code.title.email',
      );
      expect(query('auth-otp-destination')?.textContent).toContain(
        'client@example.com',
      );
      // The code landed: the mail disc wears its badge.
      expect(query('auth-otp-disc')?.dataset['phase']).toBe('acknowledged');
      // The field is named in the reader's language, and so is each slot:
      // the group by `auth.code.field`, a slot by `auth.code.digit` and its
      // place (no catalogue is loaded here, so a key reads as itself).
      const field = host().querySelector('.ui-otp-field');
      expect(field?.getAttribute('role')).toBe('group');
      expect(field?.getAttribute('aria-label')).toBe('auth.code.field');
      expect(
        Array.from(field?.querySelectorAll('.ui-otp-field__slot') ?? []).map(
          (slot) => slot.getAttribute('aria-label'),
        ),
      ).toEqual([1, 2, 3, 4, 5, 6].map((n) => `auth.code.digit ${n}`));
      expect(requestChallenge).toHaveBeenCalledTimes(1);
      // Verification is automatic (owner ruling 2026-07-25) — no Verify
      // button; and an address no webmail names gets no bottom bar at all.
      expect(query('auth-submit-code')).toBeNull();
      expect(host().querySelector('.ui-page-action-bar')).toBeNull();
    });

    it('words the wait while the first code is still on its way — sending, never «sent» or «checking», and nothing to resend', async () => {
      let answer: (value: unknown) => void = () => undefined;
      requestChallenge.mockReturnValue(
        new Promise((resolve) => {
          answer = resolve;
        }),
      );
      await fillEmailAndSubmit();

      expect(query('auth-otp')?.dataset['phase']).toBe('SENDING');
      expect(query('auth-otp-title')?.textContent?.trim()).toBe(
        'auth.code.sendingTitle',
      );
      expect(query('auth-otp-disc')?.dataset['phase']).toBe('busy');
      expect(host().textContent).not.toContain('auth.code.sentTo');
      expect(query('auth-resend')).toBeNull();
      expect(query('auth-resend-cooldown')).toBeNull();
      expect(
        host().querySelector<HTMLInputElement>('.ui-otp-field__slot')?.disabled,
      ).toBe(true);

      answer(Result.ok(OtpId.of('challenge_1')));
      await settle();
      expect(query('auth-otp')?.dataset['phase']).toBe('WAITING');
      expect(query('auth-resend-cooldown')).not.toBeNull();
    });

    it('offers the person’s own webmail, in a new tab, when the address names one', async () => {
      await fillEmailAndSubmit('ivan.petrov@abv.bg');

      const link = query<HTMLAnchorElement>('auth-open-webmail');
      expect(link?.getAttribute('href')).toBe('https://www.abv.bg/');
      expect(link?.getAttribute('target')).toBe('_blank');
      expect(link?.getAttribute('rel')).toBe('noopener noreferrer');
      expect(link?.closest('.ui-page-action-bar')).not.toBeNull();
      // A shortcut, not the step's action: the bar's glass, no primary, on
      // the thumb side behind a spacer (R13).
      expect(link?.getAttribute('data-button-style')).toBe('glass');
      expect(link?.getAttribute('data-control-size')).toBe('large');
      expect(link?.hasAttribute('data-primary-action')).toBe(false);
      expect(link?.previousElementSibling?.tagName).toBe('UI-SPACER');
    });

    it('holds the accepted code on screen — the disc filled, the slots lit, no way back — until the hand-off', async () => {
      await fillEmailAndSubmit();

      emitCode('123456');
      pressEnterInOtpField();
      await settle();

      expect(query('auth-otp')?.dataset['phase']).toBe('ACCEPTED');
      expect(query('auth-otp-disc')?.dataset['phase']).toBe('complete');
      expect(query('auth-otp-title')?.textContent?.trim()).toBe(
        'auth.code.doneTitle',
      );
      expect(
        host().querySelector('.ui-otp-field')?.hasAttribute('data-accepted'),
      ).toBe(true);
      expect(query<HTMLButtonElement>('auth-back')?.disabled).toBe(true);
      expect(query('auth-resend-cooldown')).toBeNull();
      expect(query('auth-settling')).toBeNull();
    });

    it('hands a person already signed in to the landing at once — no link to follow, so their own home (owner rulings 2026-11-25)', async () => {
      TestBed.resetTestingModule();
      await setup(undefined, principalFixture.client());
      await settle();
      expect(enter).toHaveBeenCalledWith('/');
    });

    it('clears the digits when the code is wrong and hides the error once typing resumes', async () => {
      verifyChallenge.mockResolvedValue(
        verifyRefused('invalid-argument', 'IDENTITY_OTP_WRONG_CODE'),
      );
      await fillEmailAndSubmit();

      emitCode('123456');
      // Explicit Enter path — independent of the auto-verify timer.
      pressEnterInOtpField();
      await settle();

      // Owner ruling 2026-07-25: with auto-verify and no button, every
      // failed verify clears the field — retyping beats in-place editing.
      expect(query('auth-verify-error')).not.toBeNull();
      expect(slotValues()).toBe('');

      // Typing again dismisses the error.
      emitCode('1');
      await settle();
      expect(query('auth-verify-error')).toBeNull();
    });

    it('clears the digits when the code is expired — a genuinely new code is coming', async () => {
      verifyChallenge.mockResolvedValue(
        verifyRefused('deadline-exceeded', 'IDENTITY_OTP_EXPIRED'),
      );
      await fillEmailAndSubmit();

      emitCode('123456');
      pressEnterInOtpField();
      await settle();

      expect(query('auth-verify-error')).not.toBeNull();
      expect(slotValues()).toBe('');
    });

    it('auto-verifies ~250ms after the 6th digit with a visible checking state', async () => {
      // A failing verify keeps the flow on-page (no navigation continuation
      // to race the test) — the assertion is WHEN the call happens.
      verifyChallenge.mockResolvedValue(
        verifyRefused('invalid-argument', 'IDENTITY_OTP_WRONG_CODE'),
      );
      await fillEmailAndSubmit();

      vi.useFakeTimers();
      emitCode('123456');

      // Micro-delay pending: nothing sent yet, but the checking phase is
      // already visible — the disc's ring turns and the field is locked
      // (the loading Verify button and the spinner row are both gone).
      expect(verifyChallenge).not.toHaveBeenCalled();
      expect(query('auth-otp')?.dataset['phase']).toBe('CHECKING');
      expect(query('auth-otp-disc')?.dataset['phase']).toBe('busy');
      expect(query('auth-otp-checking')).toBeNull();
      expect(
        host().querySelector<HTMLInputElement>('.ui-otp-field__slot')?.disabled,
      ).toBe(true);

      await vi.advanceTimersByTimeAsync(250);
      expect(verifyChallenge).toHaveBeenCalledTimes(1);
    });

    it('suppresses auto-verify while a previous error is displayed, until the user edits', async () => {
      verifyChallenge.mockResolvedValue(
        verifyRefused('invalid-argument', 'IDENTITY_OTP_WRONG_CODE'),
      );
      await fillEmailAndSubmit();

      emitCode('123456');
      pressEnterInOtpField();
      await settle();
      expect(verifyChallenge).toHaveBeenCalledTimes(1);
      expect(query('auth-verify-error')).not.toBeNull();

      // Digits are kept and no edit happens — time alone must never
      // re-submit the same wrong code.
      vi.useFakeTimers();
      await vi.advanceTimersByTimeAsync(2000);
      expect(verifyChallenge).toHaveBeenCalledTimes(1);

      // Correcting the code re-arms the delayed auto-verify.
      emitCode('123457');
      await vi.advanceTimersByTimeAsync(250);
      expect(verifyChallenge).toHaveBeenCalledTimes(2);
    });

    it('returns to identify with the field pre-filled on change identifier', async () => {
      await fillEmailAndSubmit();
      expect(query('auth-otp')).not.toBeNull();

      query<HTMLButtonElement>('auth-back')?.click();
      await settle();

      expect(query('auth-identify')).not.toBeNull();
      expect(query<HTMLInputElement>('auth-identifier-input')?.value).toBe(
        'client@example.com',
      );
    });

    it('shows the resend cooldown after the first send — as quiet text, not a dead control', async () => {
      await fillEmailAndSubmit();

      expect(query('auth-resend')).toBeNull();
      const cooldown = query('auth-resend-cooldown');
      expect(cooldown).not.toBeNull();
      // The ticking countdown is informational caption text (owner ruling
      // 2026-07-25), no longer a disabled button — with a ring draining
      // beside it.
      expect(cooldown?.tagName).toBe('P');
      expect(query('auth-resend-ring')).not.toBeNull();
    });

    it('adds the escalation footnote from the third send on, once each countdown has run out (OR-9, OR-10)', async () => {
      // Fake time that still flows, so `settle`'s macrotask turn fires;
      // each countdown is the server's window, run out in one jump.
      vi.useFakeTimers({ shouldAdvanceTime: true });
      await fillEmailAndSubmit();
      expect(query('auth-resend-escalation')).toBeNull();

      async function resendAfterTheWindow(): Promise<void> {
        await vi.advanceTimersByTimeAsync(OtpLimits.ResendWindowSeconds * 1000);
        await settle();
        const resend = query<HTMLButtonElement>('auth-resend');
        if (!resend) throw new Error('resend not offered after the window');
        resend.click();
        await settle();
      }

      await resendAfterTheWindow();
      expect(requestChallenge).toHaveBeenCalledTimes(2);
      expect(query('auth-resend-escalation')).toBeNull();

      await resendAfterTheWindow();
      expect(requestChallenge).toHaveBeenCalledTimes(3);
      expect(query('auth-resend-escalation')).not.toBeNull();
    });
  });

  describe('phone_otp deployment', () => {
    beforeEach(async () => {
      await setup(phoneDeployment());
    });

    it('renders the composite phone field on identify', () => {
      expect(query('auth-identifier-field')).not.toBeNull();
      expect(query('auth-identifier-input')).toBeNull();
      const input = query<HTMLInputElement>('phone-field-input');
      expect(input).not.toBeNull();
      expect(input?.getAttribute('type')).toBe('tel');
    });
  });
});
