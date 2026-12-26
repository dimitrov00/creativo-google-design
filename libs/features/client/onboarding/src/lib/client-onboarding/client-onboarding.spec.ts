import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { EnvironmentProviders, Injectable } from '@angular/core';
import {
  Translation,
  TranslocoLoader,
  TranslocoService,
  provideTransloco,
} from '@jsverse/transloco';
import { BehaviorSubject, Observable, of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AuthDeployment,
  AuthStrategy,
  AuthStrategyKind,
  ParsedIdentifier,
  type Principal,
  RegistrationField,
} from '@creativo/domains/identity/components';
import {
  CountryIso2,
  Email,
  E164,
} from '@creativo/domains/foundation/components';
import type { MediaRef } from '@creativo/domains/contracts/components';
import type { Service } from '@creativo/domains/catalog/entities';
import type { User } from '@creativo/domains/identity/entities';
import {
  Callables,
  type ClockPorts,
  type MediaResolvePorts,
  type MediaVariant,
} from '@creativo/domains/contracts/ports';
import type { LoadProfile } from '@creativo/domains/identity/ports';
import {
  BarberId,
  MediaRefId,
  Result,
  ServiceId,
  type UserId,
  type UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import {
  AccountsErrorCode,
  IdentityErrorCode,
} from '@creativo/domains/identity/errors';
import { MediaError, PipelineError } from '@creativo/domains/contracts/errors';
import { PhoneSystem } from '@creativo/domains/foundation/systems';
import {
  type GatewayCall,
  scriptedGatewayPorts,
} from '@creativo/domains/scheduling/testing';
import {
  type OtpChallengeCall,
  memoryAuthSessionPorts,
  memoryOtpChallengePorts,
  memoryProfilePorts,
  principalFixture,
  registeredUserFixture,
} from '@creativo/domains/identity/testing';
import {
  immediateTimerPorts,
  memoryAvatarPorts,
  utcMs,
} from '@creativo/domains/contracts/testing';
import { memoryCatalogReadPorts } from '@creativo/domains/catalog/testing';
import {
  serviceFixture,
  termsFixture,
  performersOf,
} from '@creativo/domains/booking/testing';
import {
  AUTH_DEPLOYMENT_PORTS,
  AUTH_SESSION_PORTS,
  AVATAR_PORTS,
  CATALOG_PORTS,
  CLOCK_PORTS,
  GATEWAY_PORTS,
  MEDIA_RESOLVE_PORTS,
  OTP_CHALLENGE_PORTS,
  PROFILE_PORTS,
  TIMER_PORTS,
} from '@creativo/infrastructure/port-tokens';
import { SessionIdentityService } from '@creativo/features/shared/shell';
import { CatalogContentService } from '@creativo/features/shared/catalog';
import { translateCodedError } from '@creativo/infrastructure/i18n';
import { ClientOnboarding } from './client-onboarding';

/** The `errors` lines the birthday pins read, as the app's catalogue ships them. */
type BirthdayCopy = {
  readonly IDENTITY_BIRTH_DATE_INVALID: string;
  readonly IDENTITY_BIRTH_DATE_TOO_YOUNG: string;
  readonly IDENTITY_BIRTH_DATE_TOO_OLD: string;
};

/** The app's own `errors` table for `lang` — read, never re-typed, so a case pins today's words. */
function errorsCatalogue(lang: 'bg' | 'en'): BirthdayCopy {
  const file = resolve(
    __dirname,
    `../../../../../../infrastructure/i18n/src/assets/i18n/${lang}.json`,
  );
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- a fixed path to the app's own catalogue.
  const catalogue = JSON.parse(readFileSync(file, 'utf8')) as {
    readonly errors: BirthdayCopy;
  };
  return catalogue.errors;
}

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

/** The phone_otp flavor — the identifier channel then supplies the phone, so the about step must NOT collect one (email_otp is the workspace default). */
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

const EMAIL_IDENTIFIER: ParsedIdentifier = ((): ParsedIdentifier => {
  const email = Email.parse('client@example.com');
  if (email === null) throw new Error('fixture email invalid');
  return ParsedIdentifier.email(email);
})();
const PHONE_IDENTIFIER: ParsedIdentifier = ParsedIdentifier.phone(
  E164.of('+359888123456'),
);

const UID = principalFixture.onboarding().userId;

/** The just-registered profile the birthday step's owner write reads and edits. */
function seededProfile(): User {
  return registeredUserFixture({
    id: UID,
    firstName: 'Ada',
    lastName: 'Lovelace',
  });
}

type MediaAnswer = Result<readonly MediaVariant[], MediaError>;

/** Answers every resolve with nothing — the default: no covers, no requests of interest. */
const NO_MEDIA: MediaResolvePorts = {
  resolveMedia: () => Promise.resolve(Result.ok([])),
};

/**
 * Holds every resolve until the test answers it, so a failure can land
 * AFTER the test takes over the clock (the walk to the services grid runs
 * on real timers; the retry backoff is only steppable on fake ones).
 */
type HeldMedia = MediaResolvePorts & {
  readonly calls: readonly string[];
  /** Answers the oldest resolve still waiting. */
  answer(answer: MediaAnswer): void;
};

function heldMedia(): HeldMedia {
  const calls: string[] = [];
  const held: ((answer: MediaAnswer) => void)[] = [];
  return {
    calls,
    resolveMedia: (ref: MediaRef) => {
      calls.push(ref.mediaPath);
      return new Promise<MediaAnswer>((resolve) => held.push(resolve));
    },
    answer: (answer) => {
      const next = held.shift();
      if (!next) throw new Error('no resolve is waiting for an answer');
      next(answer);
    },
  };
}

/** The Storage object the fixture service's cover points at. */
const COVER = { path: 'services/fade.jpg', width: 1200 } as const;
const COVER_URL = `https://cdn.test/${COVER.path}`;

const FADE: Service = serviceFixture({
  id: ServiceId.of('svc-fade'),
  name: { en: 'Skin fade', bg: 'Фейд' },
  description: { en: 'x', bg: 'x' },
  ...termsFixture(1750, 50),
  offerings: [],
  locationIds: [],
  sortOrder: 1,
  coverMediaId: MediaRefId.of('media-fade'),
  coverMediaPath: COVER.path,
  coverMediaWidth: COVER.width,
  coverMediaHeight: 1500,
});

/** A real, valid national number for `country` — the phone metadata's own example, so validity is never a guess. */
function exampleDigitsOf(country: CountryIso2): string {
  return (PhoneSystem.example(country) ?? '').replace(/\D/g, '');
}

/** The longest wait the default retry policy can pick after the first failure. */
const FIRST_BACKOFF_CEILING_MS = 2_000;

describe('ClientOnboarding', () => {
  /** Every OTP callable the store dialled, in order. */
  let otpCalls: OtpChallengeCall[];
  /** Every gateway callable the store dialled (the profile save), in order. */
  let gatewayCalls: GatewayCall[];
  const signOut = vi.fn();
  /** `users/{uid}` as the memory port holds it — what the session model reads. */
  let users: Map<UserId, User>;
  /** One-shot profile reads; the session model listens instead. */
  const loadProfile = vi.fn<LoadProfile>();
  /** A spec sets it to make the `updateProfile` call fail as a store failure. */
  let writeFails: boolean;
  /**
   * The clock's one reading — pinned (2026-07-25 12:00 UTC) unless a case
   * turns the UTC day between the screen's check and the save (DEP-17).
   */
  let clockNowUtcMs: UtcEpochMs;
  const uploadAvatarFile = vi.fn();
  let fixture: ComponentFixture<ClientOnboarding>;

  async function setup(
    identifier: ParsedIdentifier,
    deployment?: AuthDeployment,
    catalog: {
      readonly services: readonly Service[];
      readonly media: MediaResolvePorts;
    } = { services: [], media: NO_MEDIA },
  ): Promise<void> {
    otpCalls = [];
    gatewayCalls = [];
    signOut.mockReset().mockReturnValue(Result.ok(undefined));
    users = new Map([[UID, seededProfile()]]);
    const memory = memoryProfilePorts(users);
    loadProfile.mockReset().mockImplementation(memory.loadProfile);
    writeFails = false;
    clockNowUtcMs = utcMs('2026-07-25T12:00:00.000Z');
    const avatars = memoryAvatarPorts();
    uploadAvatarFile.mockReset().mockImplementation(avatars.uploadAvatar);

    await TestBed.configureTestingModule({
      imports: [ClientOnboarding],
      providers: [
        provideRouter([]),
        ...provideTestI18n(),
        // Frozen clock — the birthday age window must never read real time.
        {
          provide: CLOCK_PORTS,
          useValue: {
            nowUtcMs: () => clockNowUtcMs,
          } satisfies ClockPorts,
        },
        ...(deployment
          ? [
              {
                provide: AUTH_DEPLOYMENT_PORTS,
                useValue: { authDeployment: deployment },
              },
            ]
          : []),
        {
          provide: AUTH_SESSION_PORTS,
          useValue: memoryAuthSessionPorts({
            principals$: new BehaviorSubject<Principal>(
              principalFixture.onboarding(UID),
            ),
            identifier,
            signOut,
          }),
        },
        { provide: TIMER_PORTS, useValue: immediateTimerPorts() },
        {
          provide: OTP_CHALLENGE_PORTS,
          useValue: memoryOtpChallengePorts({ calls: otpCalls }),
        },
        {
          provide: GATEWAY_PORTS,
          useValue: scriptedGatewayPorts(
            {
              [Callables.UpdateProfile]: () =>
                writeFails
                  ? Result.err(PipelineError.fromWire('internal', null))
                  : Result.ok({ changed: true }),
            },
            gatewayCalls,
          ),
        },
        { provide: PROFILE_PORTS, useValue: { ...memory, loadProfile } },
        {
          provide: AVATAR_PORTS,
          useValue: {
            ...avatars,
            uploadAvatar: (...args: Parameters<typeof avatars.uploadAvatar>) =>
              uploadAvatarFile(...args),
          },
        },
        {
          provide: CATALOG_PORTS,
          useValue: memoryCatalogReadPorts({
            services: catalog.services,
            barbers: performersOf(catalog.services),
          }),
        },
        { provide: MEDIA_RESOLVE_PORTS, useValue: catalog.media },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ClientOnboarding);
    fixture.detectChanges();
    // `ui-phone-field` loads the phone chunk behind PendingTasks —
    // whenStable resolves once it (and the initial render) has settled.
    await fixture.whenStable();
    fixture.detectChanges();
  }

  function host(): HTMLElement {
    return fixture.nativeElement;
  }

  function query<T extends HTMLElement>(testId: string): T | null {
    return host().querySelector<T>(`[data-testid="${testId}"]`);
  }

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    // Store continuations (`submitAbout`, `signOutNow`) are plain floating
    // promises `whenStable` doesn't track — one macrotask turn lets the
    // immediately-resolving mocks settle through them.
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
  }

  function fillInput(testId: string, value: string): void {
    const input = query<HTMLInputElement>(testId);
    if (!input) throw new Error(`${testId} not rendered`);
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  function typePhone(text: string): void {
    const input = query<HTMLInputElement>('phone-field-input');
    if (!input) throw new Error('phone input not rendered');
    input.value = text;
    input.setSelectionRange(text.length, text.length);
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  describe('email_otp deployment (the default — email identifier, phone must be collected)', () => {
    /** A real, valid national number for the deployment's default country — sourced from the phone metadata's own example data so validity is never a guess. */
    const exampleDigits = exampleDigitsOf(
      AuthDeployment.DEFAULT.defaultCountry,
    );

    beforeEach(async () => {
      await setup(EMAIL_IDENTIFIER);
    });

    it('renders the name fields AND the composite phone field from strategy.required', () => {
      expect(query('onboarding-first-name')).not.toBeNull();
      expect(query('onboarding-last-name')).not.toBeNull();
      expect(query('onboarding-phone')).not.toBeNull();
      expect(query('phone-field-input')).not.toBeNull();
    });

    it('sizes the about form large once, on its stack — every field takes it, none names it', () => {
      const firstName = query('onboarding-first-name');
      const lastName = query('onboarding-last-name');
      const phone = query('onboarding-phone');
      for (const field of [firstName, lastName, phone]) {
        expect(field?.getAttribute('data-control-size')).toBe('large');
        expect(field?.hasAttribute('uicontrolsize')).toBe(false);
      }
      expect(
        firstName?.closest('[uicontrolsize]')?.getAttribute('uicontrolsize'),
      ).toBe('large');
    });

    it('keeps Continue disabled until the names are filled and the phone draft is valid', async () => {
      const submit = () => query<HTMLButtonElement>('onboarding-submit-about');
      expect(submit()?.disabled).toBe(true);

      fillInput('onboarding-first-name', 'Ada');
      fillInput('onboarding-last-name', 'Lovelace');
      expect(submit()?.disabled).toBe(true);

      typePhone(exampleDigits.slice(0, 3));
      expect(submit()?.disabled).toBe(true);

      typePhone(exampleDigits);
      await settle();
      expect(submit()?.disabled).toBe(false);
    });

    it('passes the collected phone through registerUser — the missing-field error is unreachable when filled', async () => {
      fillInput('onboarding-first-name', 'Ada');
      fillInput('onboarding-last-name', 'Lovelace');
      typePhone(exampleDigits);
      await settle();

      query<HTMLButtonElement>('onboarding-submit-about')?.click();
      await settle();

      // The strategy's `phone` requirement was satisfied by the FORM field
      // (the email identifier can't supply it) — registration reached the
      // client and the flow advanced past about.
      expect(otpCalls).toHaveLength(1);
      const call = otpCalls[0];
      if (call?.otpCall !== 'COMPLETE') throw new Error('no registration');
      expect(call.identifier).toEqual(EMAIL_IDENTIFIER);
      expect(call.fields.firstName).toBe('Ada');
      expect(call.fields.lastName).toBe('Lovelace');
      expect(call.fields.phone).toMatch(/^\+\d+$/);
      expect(query('onboarding-about-error')).toBeNull();
      expect(query('onboarding-reward')).not.toBeNull();
    });

    it('shows reason-mapped phone copy on blur, never per keystroke', async () => {
      typePhone(exampleDigits.slice(0, 3));
      expect(host().querySelector('.ui-phone-field__error')).toBeNull();

      query<HTMLInputElement>('phone-field-input')?.dispatchEvent(
        new Event('blur'),
      );
      await settle();

      const error = host().querySelector('.ui-phone-field__error');
      expect(error).not.toBeNull();
      // Empty test catalog → translateCodedError falls back to the raw
      // `<errorCode>.<reason>` key — proving the reason reached the copy
      // lookup, unmapped.
      expect(error?.textContent).toContain('PHONE_INVALID.too-short');

      // Reward early: completing the number clears the error live.
      typePhone(exampleDigits);
      await settle();
      expect(host().querySelector('.ui-phone-field__error')).toBeNull();
    });
  });

  describe('a default country the phone metadata lacks', () => {
    beforeEach(async () => {
      await setup(EMAIL_IDENTIFIER, {
        ...AuthDeployment.DEFAULT,
        defaultCountry: CountryIso2.of('ZZ'),
      });
    });

    it('words the held refusal by its own reason on blur — the invalid-country line', async () => {
      typePhone('0888');
      query<HTMLInputElement>('phone-field-input')?.dispatchEvent(
        new Event('blur'),
      );
      await settle();

      // `PhoneSystem.parse` refuses the country as `PHONE_INVALID` with the
      // `invalid-country` reason; the field words that struct, unmapped
      // (empty test catalog → the raw `<errorCode>.<reason>` key).
      expect(
        host().querySelector('.ui-phone-field__error')?.textContent,
      ).toContain('PHONE_INVALID.invalid-country');
    });
  });

  describe('optional birthday step (personalization phase, email_otp deployment)', () => {
    /** A real, valid national number so the required fields never block. */
    const exampleDigits = exampleDigitsOf(
      AuthDeployment.DEFAULT.defaultCountry,
    );

    beforeEach(async () => {
      await setup(EMAIL_IDENTIFIER);
    });

    function fillRequired(): void {
      fillInput('onboarding-first-name', 'Ada');
      fillInput('onboarding-last-name', 'Lovelace');
      typePhone(exampleDigits);
    }

    /** Registers, then personalizes past services onto the birthday step. */
    async function walkToBirthday(): Promise<void> {
      fillRequired();
      await settle();
      query<HTMLButtonElement>('onboarding-submit-about')?.click();
      await settle();
      query<HTMLButtonElement>('onboarding-personalize')?.click();
      await settle();
      query<HTMLButtonElement>('onboarding-skip-services')?.click();
      await settle();
    }

    function birthSlot(segment: string): HTMLInputElement {
      const el = host().querySelector<HTMLInputElement>(
        `[data-testid="onboarding-birthday"] [data-segment="${segment}"]`,
      );
      if (!el) throw new Error(`birthday ${segment} segment not rendered`);
      return el;
    }

    function typeBirth(segment: string, text: string): void {
      const el = birthSlot(segment);
      el.value = text;
      el.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    }

    function blurBirthGroup(): void {
      host()
        .querySelector('[data-testid="onboarding-birthday"]')
        ?.dispatchEvent(new FocusEvent('focusout', { relatedTarget: null }));
      fixture.detectChanges();
    }

    it('renders NO birthday group on the required about form', () => {
      expect(query('onboarding-about')).not.toBeNull();
      expect(query('onboarding-birthday')).toBeNull();
    });

    it('registers WITHOUT a birthDate — the about form submits names + phone only', async () => {
      fillRequired();
      await settle();

      query<HTMLButtonElement>('onboarding-submit-about')?.click();
      await settle();

      expect(otpCalls).toHaveLength(1);
      const call = otpCalls[0];
      if (call?.otpCall !== 'COMPLETE') throw new Error('no registration');
      expect(call.fields.birthDate).toBeNull();
      expect(query('onboarding-reward')).not.toBeNull();
    });

    it('reaches the birthday step between services and avatar, clearly optional', async () => {
      await walkToBirthday();

      expect(query('onboarding-birthday-step')).not.toBeNull();
      const birthday = query('onboarding-birthday');
      expect(birthday).not.toBeNull();
      expect(birthSlot('day').getAttribute('autocomplete')).toBe('bday-day');
      expect(birthday?.querySelector('legend')).not.toBeNull();
      expect(query('onboarding-skip-birthday')).not.toBeNull();
    });

    it('keeps Save disabled until the segments form a valid date, then sends ISO through updateProfile and advances to avatar', async () => {
      await walkToBirthday();
      const save = () => query<HTMLButtonElement>('onboarding-submit-birthday');
      expect(save()?.disabled).toBe(true);

      typeBirth('day', '03');
      typeBirth('month', '07');
      expect(save()?.disabled).toBe(true);
      typeBirth('year', '1990');
      await settle();
      expect(save()?.disabled).toBe(false);

      save()?.click();
      await settle();

      // Names ride along untouched: `null` keeps the stored ones.
      expect(gatewayCalls).toEqual([
        {
          callable: Callables.UpdateProfile,
          input: { firstName: null, lastName: null, birthDate: '1990-07-03' },
        },
      ]);
      expect(query('onboarding-avatar')).not.toBeNull();
    });

    it('offers Save (gated on a staged photo) and an always-live Skip on the avatar step', async () => {
      await walkToBirthday();
      query<HTMLButtonElement>('onboarding-skip-birthday')?.click();
      await settle();

      // Nothing picked yet — "save this photo" would be a lie, so the
      // primary is dim and Skip is the honest way out.
      expect(
        query<HTMLButtonElement>('onboarding-avatar-enter-app')?.disabled,
      ).toBe(true);
      expect(query('onboarding-skip-avatar')).not.toBeNull();
    });

    it('tells the shared avatar lookup about a photo that landed, and never about one that failed', async () => {
      const refresh = vi.spyOn(
        TestBed.inject(SessionIdentityService),
        'refreshAvatar',
      );
      const createObjectURL = URL.createObjectURL;
      const revokeObjectURL = URL.revokeObjectURL;
      URL.createObjectURL = () => 'blob:preview';
      URL.revokeObjectURL = () => undefined;
      try {
        await walkToBirthday();
        query<HTMLButtonElement>('onboarding-skip-birthday')?.click();
        await settle();
        const pick = async (): Promise<void> => {
          const input = query<HTMLInputElement>('onboarding-avatar-input');
          if (!input) throw new Error('avatar input not rendered');
          Object.defineProperty(input, 'files', {
            value: [new File(['x'], 'me.png', { type: 'image/png' })],
            configurable: true,
          });
          input.dispatchEvent(new Event('change'));
          await settle();
        };

        uploadAvatarFile.mockResolvedValueOnce(
          Result.err(MediaError.transient('avatars/uid_1/original')),
        );
        await pick();
        query<HTMLButtonElement>('onboarding-avatar-enter-app')?.click();
        await settle();
        expect(uploadAvatarFile).toHaveBeenCalledTimes(1);
        expect(refresh).not.toHaveBeenCalled();

        await pick();
        query<HTMLButtonElement>('onboarding-avatar-enter-app')?.click();
        await settle();
        expect(uploadAvatarFile).toHaveBeenCalledTimes(2);
        expect(refresh).toHaveBeenCalledTimes(1);
      } finally {
        URL.createObjectURL = createObjectURL;
        URL.revokeObjectURL = revokeObjectURL;
      }
    });

    it('skips straight to avatar without reading or writing the profile', async () => {
      await walkToBirthday();
      // The shared session model reads the profile on its own (it backs
      // the app-wide chrome), so the invariant is that SKIPPING adds no
      // reads and no writes of its own — not that nothing ever read.
      const readsBefore = loadProfile.mock.calls.length;

      query<HTMLButtonElement>('onboarding-skip-birthday')?.click();
      await settle();

      expect(loadProfile.mock.calls.length).toBe(readsBefore);
      expect(gatewayCalls).toEqual([]);
      expect(query('onboarding-avatar')).not.toBeNull();
    });

    it('shows the reason-mapped quiet error on blur for an impossible date, and clears it once fixed', async () => {
      await walkToBirthday();

      typeBirth('day', '30');
      typeBirth('month', '02');
      typeBirth('year', '1990');
      expect(host().querySelector('.ui-date-field__error')).toBeNull();

      blurBirthGroup();
      await settle();
      // Empty test catalog → the raw stable code proves the reason-mapping.
      expect(
        host().querySelector('.ui-date-field__error')?.textContent,
      ).toContain(IdentityErrorCode.BirthDateInvalid);

      // Reward early: a valid date clears the error live.
      typeBirth('month', '07');
      await settle();
      expect(host().querySelector('.ui-date-field__error')).toBeNull();
    });

    it('a failed save stays on the step with quiet, code-mapped inline copy', async () => {
      writeFails = true;
      await walkToBirthday();

      typeBirth('day', '03');
      typeBirth('month', '07');
      typeBirth('year', '1990');
      await settle();
      query<HTMLButtonElement>('onboarding-submit-birthday')?.click();
      await settle();

      expect(query('onboarding-avatar')).toBeNull();
      expect(query('onboarding-birthday-step')).not.toBeNull();
      expect(query('onboarding-birthday-error')?.textContent).toContain(
        AccountsErrorCode.UpdateProfileRepositoryFailure,
      );
    });

    /** Loads the app's own `errors` lines for `lang` and makes it the active language. */
    function speak(lang: 'bg' | 'en'): BirthdayCopy {
      const copy = errorsCatalogue(lang);
      const transloco = TestBed.inject(TranslocoService);
      transloco.setTranslation({ errors: copy }, lang);
      transloco.setActiveLang(lang);
      fixture.detectChanges();
      return copy;
    }

    it.each(['bg', 'en'] as const)(
      'words an unfinished birthday group as the generic invalid-date line — today’s words, byte-identical — in %s',
      async (lang) => {
        await walkToBirthday();
        const copy = speak(lang);

        typeBirth('day', '03');
        blurBirthGroup();
        await settle();

        const line = host()
          .querySelector('.ui-date-field__error')
          ?.textContent?.trim();
        // Before pass D the step worded the param-less struct.
        expect(line).toBe(
          translateCodedError(TestBed.inject(TranslocoService), {
            errorCode: IdentityErrorCode.BirthDateInvalid,
          }),
        );
        expect(line).toBe(copy.IDENTITY_BIRTH_DATE_INVALID);
      },
    );

    /*
     * DEP-17 (pass D): the screen checks the age window on its own day; the
     * store re-judges the save on the clock's reading at the tap. When the
     * UTC day turns in between and the re-judged age leaves the window, the
     * refusal's WHOLE struct rides the flow event, so the line names the
     * limit — before, the state held the bare code and printed an empty
     * `{{maxAge}}` / `{{minAge}}`.
     */
    it.each(['bg', 'en'] as const)(
      'DEP-17: a save re-judged too old across midnight names the maximum age (120), in %s',
      async (lang) => {
        await walkToBirthday();
        const copy = speak(lang);
        // 120 on the screen's day (2026-07-25): Save is live.
        typeBirth('day', '26');
        typeBirth('month', '07');
        typeBirth('year', '1905');
        await settle();

        // The UTC day turns before the tap: judged on 2026-07-26, 121.
        clockNowUtcMs = utcMs('2026-07-26T00:00:01.000Z');
        query<HTMLButtonElement>('onboarding-submit-birthday')?.click();
        await settle();

        expect(gatewayCalls).toEqual([]);
        const line = query('onboarding-birthday-error')?.textContent?.trim();
        expect(line).toBe(
          copy.IDENTITY_BIRTH_DATE_TOO_OLD.replace('{{maxAge}}', '120'),
        );
        expect(line).toContain('120');
        expect(line).not.toContain('{{');
      },
    );

    it.each(['bg', 'en'] as const)(
      'DEP-17: a save re-judged too young across midnight names the minimum age (16), in %s',
      async (lang) => {
        await walkToBirthday();
        const copy = speak(lang);
        // 16 on the screen's day (2026-07-25): Save is live.
        typeBirth('day', '25');
        typeBirth('month', '07');
        typeBirth('year', '2010');
        await settle();

        // The clock reads the day before at the tap (a device clock set
        // back over UTC midnight): judged on 2026-07-24, 15.
        clockNowUtcMs = utcMs('2026-07-24T23:59:59.000Z');
        query<HTMLButtonElement>('onboarding-submit-birthday')?.click();
        await settle();

        expect(gatewayCalls).toEqual([]);
        const line = query('onboarding-birthday-error')?.textContent?.trim();
        expect(line).toBe(
          copy.IDENTITY_BIRTH_DATE_TOO_YOUNG.replace('{{minAge}}', '16'),
        );
        expect(line).toContain('16');
        expect(line).not.toContain('{{');
      },
    );
  });

  describe('service covers (the shared catalogue media cache)', () => {
    const exampleDigits = exampleDigitsOf(
      AuthDeployment.DEFAULT.defaultCountry,
    );

    afterEach(() => {
      vi.useRealTimers();
    });

    /** Registers, then personalizes onto the services grid. */
    async function walkToServices(): Promise<void> {
      fillInput('onboarding-first-name', 'Ada');
      fillInput('onboarding-last-name', 'Lovelace');
      typePhone(exampleDigits);
      await settle();
      query<HTMLButtonElement>('onboarding-submit-about')?.click();
      await settle();
      query<HTMLButtonElement>('onboarding-personalize')?.click();
      await settle();
      expect(query('onboarding-services-list')).not.toBeNull();
    }

    function coverSrc(): string | null {
      fixture.detectChanges();
      const card = query(`service-card-${FADE.id}`);
      if (!card) throw new Error('service card not rendered');
      return (
        card.querySelector('img.ui-async-image__image')?.getAttribute('src') ??
        null
      );
    }

    /** Steps the fake clock, then hands it back so the fixture can settle. */
    async function elapseThenRealTime(ms: number): Promise<void> {
      await vi.advanceTimersByTimeAsync(ms);
      vi.useRealTimers();
      await settle();
    }

    it('shows the resolved cover on the card', async () => {
      const media = heldMedia();
      await setup(EMAIL_IDENTIFIER, undefined, { services: [FADE], media });
      await walkToServices();
      expect(coverSrc()).toBeNull();

      media.answer(Result.ok([{ width: COVER.width, url: COVER_URL }]));
      await settle();

      expect(coverSrc()).toBe(COVER_URL);
      expect(media.calls).toEqual([COVER.path]);
    });

    it('reads each card’s cover off its own service, never by searching the catalogue', async () => {
      const media = heldMedia();
      await setup(EMAIL_IDENTIFIER, undefined, { services: [FADE], media });
      await walkToServices();
      // Every card asks on every pass: a search per card was O(n²). The
      // spy is in place before the cover lands, so the pass that paints it
      // is one that asked.
      const search = vi.spyOn(
        TestBed.inject(CatalogContentService),
        'findService',
      );
      media.answer(Result.ok([{ width: COVER.width, url: COVER_URL }]));
      await settle();

      expect(coverSrc()).toBe(COVER_URL);
      expect(search).not.toHaveBeenCalled();
    });

    it('retries a cover whose first resolve failed transiently, then shows it', async () => {
      const media = heldMedia();
      await setup(EMAIL_IDENTIFIER, undefined, { services: [FADE], media });
      await walkToServices();

      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      media.answer(Result.err(MediaError.transient(COVER.path)));
      await vi.advanceTimersByTimeAsync(0);
      expect(coverSrc()).toBeNull();

      await vi.advanceTimersByTimeAsync(FIRST_BACKOFF_CEILING_MS);
      expect(media.calls).toEqual([COVER.path, COVER.path]);

      media.answer(Result.ok([{ width: COVER.width, url: COVER_URL }]));
      await elapseThenRealTime(100);
      expect(coverSrc()).toBe(COVER_URL);
    });

    it.each([
      ['not_found', MediaError.notFound(COVER.path)],
      ['forbidden', MediaError.forbidden(COVER.path)],
    ] as const)(
      'asks once about a permanently unavailable cover (%s) and keeps the card on its fallback',
      async (_reason, refusal) => {
        const media = heldMedia();
        await setup(EMAIL_IDENTIFIER, undefined, { services: [FADE], media });
        await walkToServices();

        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        media.answer(Result.err(refusal));
        await elapseThenRealTime(10 * 60_000);

        expect(media.calls).toEqual([COVER.path]);
        expect(coverSrc()).toBeNull();
      },
    );
  });

  describe('service card meta (pass C DEP-8 — the bookable terms, CatalogPricingSystem)', () => {
    const exampleDigits = exampleDigitsOf(
      AuthDeployment.DEFAULT.defaultCountry,
    );

    /**
     * The service's own terms (17,50 € · 50 min) lie OUTSIDE what a client
     * can book: its one performer charges 20,00 € for 45 min. The card
     * quotes the bookable terms only — the booking grid card's, the landing
     * tile's and the detail sheet's rule — never the service's own.
     */
    const PERFORMED: Service = {
      ...FADE,
      offerings: [
        {
          barberId: BarberId.of('barber-ana'),
          overrides: [],
          ...termsFixture(2000, 45),
        },
      ],
    };

    it('quotes the performer’s terms, not the service’s own', async () => {
      await setup(EMAIL_IDENTIFIER, undefined, {
        services: [PERFORMED],
        media: NO_MEDIA,
      });
      const translate = vi.spyOn(TestBed.inject(TranslocoService), 'translate');
      fillInput('onboarding-first-name', 'Ada');
      fillInput('onboarding-last-name', 'Lovelace');
      typePhone(exampleDigits);
      await settle();
      query<HTMLButtonElement>('onboarding-submit-about')?.click();
      await settle();
      query<HTMLButtonElement>('onboarding-personalize')?.click();
      await settle();

      const card = query(`service-card-${PERFORMED.id}`);
      if (!card) throw new Error('service card not rendered');
      const meta = card.textContent ?? '';
      expect(meta).toContain('20,00');
      expect(meta).not.toContain('17,50');
      // One bookable price — no «от» ("from") hedge.
      expect(meta).not.toContain('onboarding.services.from');
      expect(translate).toHaveBeenCalledWith('onboarding.services.minutes', {
        minutes: 45,
      });
      expect(translate).not.toHaveBeenCalledWith(
        'onboarding.services.minutes',
        { minutes: '45–50' },
      );
    });
  });

  describe('the service sheet’s toggle (the docked bar, `floatingBar`)', () => {
    const exampleDigits = exampleDigitsOf(
      AuthDeployment.DEFAULT.defaultCountry,
    );

    function toggle(): HTMLButtonElement {
      fixture.detectChanges();
      const button = query<HTMLButtonElement>(
        'onboarding-service-sheet-toggle',
      );
      if (!button) throw new Error('sheet toggle not rendered');
      return button;
    }

    async function openSheet(): Promise<void> {
      query<HTMLButtonElement>(`service-card-info-${FADE.id}`)?.click();
      await settle();
    }

    it('stays the primary in both states: filled to select, glass once selected', async () => {
      await setup(EMAIL_IDENTIFIER, undefined, {
        services: [FADE],
        media: NO_MEDIA,
      });
      fillInput('onboarding-first-name', 'Ada');
      fillInput('onboarding-last-name', 'Lovelace');
      typePhone(exampleDigits);
      await settle();
      query<HTMLButtonElement>('onboarding-submit-about')?.click();
      await settle();
      query<HTMLButtonElement>('onboarding-personalize')?.click();
      await settle();

      await openSheet();
      // The bar gives the size and the primary's look: nothing is written
      // for either.
      expect(toggle().dataset).toMatchObject({
        uiContext: 'floatingBar',
        buttonStyle: 'borderedProminent',
        controlSize: 'large',
      });
      expect(toggle().hasAttribute('uiprimaryaction')).toBe(true);

      // Selecting closes the sheet; open again, the same action removes.
      toggle().click();
      await settle();
      await openSheet();
      expect(toggle().dataset).toMatchObject({
        uiContext: 'floatingBar',
        buttonStyle: 'glass',
        controlSize: 'large',
      });
      // Still the primary, so it keeps the bar's trailing dock.
      expect(toggle().hasAttribute('uiprimaryaction')).toBe(true);
    });
  });

  describe('phone_otp deployment (the identifier channel supplies the phone)', () => {
    beforeEach(async () => {
      await setup(PHONE_IDENTIFIER, phoneDeployment());
    });

    it('renders NO phone input — only the name fields', () => {
      expect(query('onboarding-phone')).toBeNull();
      expect(query('phone-field-input')).toBeNull();
      expect(query('onboarding-first-name')).not.toBeNull();
      expect(query('onboarding-last-name')).not.toBeNull();
    });

    it('registers with names only — the identifier fallback satisfies the phone requirement', async () => {
      fillInput('onboarding-first-name', 'Grace');
      fillInput('onboarding-last-name', 'Hopper');
      await settle();

      query<HTMLButtonElement>('onboarding-submit-about')?.click();
      await settle();

      expect(otpCalls).toHaveLength(1);
      const call = otpCalls[0];
      if (call?.otpCall !== 'COMPLETE') throw new Error('no registration');
      // The PIPELINE (not the form) fills the channel fallback.
      expect(call.fields.phone).toBe('+359888123456');
      expect(query('onboarding-about-error')).toBeNull();
      expect(query('onboarding-reward')).not.toBeNull();
    });

    it('signs out from the footer and lands on the home page', async () => {
      const router = TestBed.inject(Router);
      const navigate = vi
        .spyOn(router, 'navigateByUrl')
        .mockResolvedValue(true);

      query<HTMLButtonElement>('onboarding-sign-out')?.click();
      await settle();

      expect(signOut).toHaveBeenCalledTimes(1);
      expect(navigate).toHaveBeenCalledWith('/');
    });
  });
});
