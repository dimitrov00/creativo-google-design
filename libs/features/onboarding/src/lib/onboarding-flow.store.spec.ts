import { TestBed } from '@angular/core/testing';
import { BehaviorSubject } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';
import { Email } from '@creativo/domains/foundation/components';
import {
  OnboardingFlowStep,
  ParsedIdentifier,
  type Principal,
  RegistrationField,
  type RegistrationFields,
} from '@creativo/domains/identity/components';
import { Callables } from '@creativo/domains/contracts/ports';
import type { OtpChallengePorts } from '@creativo/domains/identity/ports';
import { Result, UserId } from '@creativo/domains/foundation/primitives';
import {
  AccountsError,
  IdentityError,
} from '@creativo/domains/identity/errors';
import {
  PipelineError,
  PipelineErrorCode,
} from '@creativo/domains/contracts/errors';
import {
  type GatewayCall,
  scriptedGatewayPorts,
} from '@creativo/domains/scheduling/testing';
import {
  type OtpChallengeCall,
  memoryAuthSessionPorts,
  memoryOtpChallengePorts,
  principalFixture,
} from '@creativo/domains/identity/testing';
import {
  immediateTimerPorts,
  memoryAvatarPorts,
  memoryClockPorts,
  utcMs,
} from '@creativo/domains/contracts/testing';
import {
  AUTH_SESSION_PORTS,
  AVATAR_PORTS,
  CLOCK_PORTS,
  GATEWAY_PORTS,
  OTP_CHALLENGE_PORTS,
  TIMER_PORTS,
} from '@creativo/infrastructure/port-tokens';
import { OnboardingFlowStore } from './onboarding-flow.store';

function emailIdentifier(): ParsedIdentifier {
  const email = Email.parse('client@example.com');
  if (email === null) throw new Error('unexpected failure in fixture');
  return ParsedIdentifier.email(email);
}

const UID = UserId.of('uid_1');

/** The about step's fields — every key present, `null` where not collected. */
const ABOUT_FIELDS: RegistrationFields = {
  [RegistrationField.Phone]: '+359881234567',
  [RegistrationField.Email]: null,
  [RegistrationField.FirstName]: 'Ada',
  [RegistrationField.LastName]: 'Lovelace',
  [RegistrationField.BirthDate]: null,
};

describe('OnboardingFlowStore — birthday step', () => {
  /** Every OTP callable the store dialled, in order. */
  let otpCalls: OtpChallengeCall[];
  /** Every gateway callable the store dialled (the profile save), in order. */
  let gatewayCalls: GatewayCall[];
  /** A spec sets it to make the `updateProfile` call fail as a store failure. */
  let writeFails: boolean;
  /** A spec sets it to make `completeRegistration` fail with no server code. */
  let registerFails: boolean;
  /** The live session — a spec `next`s it to sign the visitor out mid-flow. */
  let principals$: BehaviorSubject<Principal>;
  let store: OnboardingFlowStore;

  beforeEach(() => {
    otpCalls = [];
    gatewayCalls = [];
    writeFails = false;
    registerFails = false;
    principals$ = new BehaviorSubject<Principal>(
      principalFixture.onboarding(UID),
    );
    const otp = memoryOtpChallengePorts({ calls: otpCalls });

    TestBed.configureTestingModule({
      providers: [
        OnboardingFlowStore,
        // Frozen clock — the birthday age window must never read real time.
        {
          provide: CLOCK_PORTS,
          useValue: memoryClockPorts(utcMs('2026-07-25T12:00:00.000Z')),
        },
        {
          provide: AUTH_SESSION_PORTS,
          useValue: memoryAuthSessionPorts({
            principals$,
            identifier: emailIdentifier(),
          }),
        },
        { provide: TIMER_PORTS, useValue: immediateTimerPorts() },
        {
          provide: OTP_CHALLENGE_PORTS,
          useValue: {
            ...otp,
            // Recorded as ever; a transport failure (no server code) when
            // the spec says so.
            completeRegistration: async (identifier, fields) => {
              const answer = await otp.completeRegistration(identifier, fields);
              return registerFails
                ? Result.err(PipelineError.bare(PipelineErrorCode.Unavailable))
                : answer;
            },
          } satisfies OtpChallengePorts,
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
        { provide: AVATAR_PORTS, useValue: memoryAvatarPorts() },
      ],
    });
    store = TestBed.inject(OnboardingFlowStore);
  });

  /** Registers and personalizes past services onto the birthday step. */
  async function walkToBirthday(): Promise<void> {
    await store.submitAbout(ABOUT_FIELDS);
    store.personalize();
    store.skipServices();
    expect(store.state().onboardingFlowStep).toBe(OnboardingFlowStep.Birthday);
  }

  it('beginPersonalization enters the services step directly — the returning-active-account path (no About form, no network)', () => {
    store.beginPersonalization();

    expect(store.state().onboardingFlowStep).toBe(OnboardingFlowStep.Services);
    expect(otpCalls).toEqual([]);
  });

  it('a plan opens on its first step, with the earlier plan step still reachable via back', () => {
    store.beginPersonalization([
      OnboardingFlowStep.Services,
      OnboardingFlowStep.Birthday,
    ]);

    expect(store.state().onboardingFlowStep).toBe(OnboardingFlowStep.Services);
    store.skipServices();
    expect(store.state().onboardingFlowStep).toBe(OnboardingFlowStep.Birthday);

    store.back();
    expect(store.state().onboardingFlowStep).toBe(OnboardingFlowStep.Services);
  });

  it('steps OVER anything the profile already satisfies, forwards and backwards', () => {
    // Birthday already set elsewhere — this resume is services → avatar.
    store.beginPersonalization([
      OnboardingFlowStep.Services,
      OnboardingFlowStep.Avatar,
    ]);
    expect(store.state().onboardingFlowStep).toBe(OnboardingFlowStep.Services);

    store.skipServices();
    // The machine's next state is `birthday`; the plan skips it.
    expect(store.state().onboardingFlowStep).toBe(OnboardingFlowStep.Avatar);

    store.back();
    // …and back doesn't land on it either, which would freeze the screen.
    expect(store.state().onboardingFlowStep).toBe(OnboardingFlowStep.Services);
  });

  it('a single remaining step opens directly on it and reports itself as one screen', () => {
    store.beginPersonalization([OnboardingFlowStep.Avatar]);

    expect(store.state().onboardingFlowStep).toBe(OnboardingFlowStep.Avatar);
    expect(store.isSingleStep()).toBe(true);
    expect(store.plan()).toEqual([OnboardingFlowStep.Avatar]);
    expect(store.planPosition()).toBe(1);
  });

  it('finishing the last planned step goes straight to entering, not to a redundant one', () => {
    store.beginPersonalization([OnboardingFlowStep.Birthday]);
    expect(store.state().onboardingFlowStep).toBe(OnboardingFlowStep.Birthday);

    store.skipBirthday();

    // Avatar is NOT in the plan (the photo is already there), so the flow
    // is done rather than asking for it again.
    expect(store.state().onboardingFlowStep).toBe(OnboardingFlowStep.Entering);
  });

  it('submitBirthday sends the ISO date through the updateProfile callable, then advances to avatar', async () => {
    await walkToBirthday();

    await store.submitBirthday({ day: 3, month: 7, year: 1990 });

    // A birthday-only save keeps the names the registration wrote: they
    // travel as `null` (keep), never as a value.
    expect(gatewayCalls).toEqual([
      {
        callable: Callables.UpdateProfile,
        input: { firstName: null, lastName: null, birthDate: '1990-07-03' },
      },
    ]);
    expect(store.state().onboardingFlowStep).toBe(OnboardingFlowStep.Avatar);
  });

  it('skipBirthday advances to avatar without calling updateProfile', async () => {
    await walkToBirthday();

    store.skipBirthday();

    expect(gatewayCalls).toEqual([]);
    expect(store.state().onboardingFlowStep).toBe(OnboardingFlowStep.Avatar);
  });

  it('rejects VO-invalid segments before the port is ever consulted', async () => {
    await walkToBirthday();

    await store.submitBirthday({ day: 30, month: 2, year: 1990 });

    expect(gatewayCalls).toEqual([]);
    const state = store.state();
    expect(state.onboardingFlowStep).toBe(OnboardingFlowStep.Birthday);
    if (state.onboardingFlowStep === OnboardingFlowStep.Birthday) {
      expect(state.error).toEqual(IdentityError.birthDateInvalid('1990-02-30'));
    }
  });

  it('a failed save stays on the birthday step, carrying the stable error code', async () => {
    writeFails = true;
    await walkToBirthday();

    await store.submitBirthday({ day: 3, month: 7, year: 1990 });

    const state = store.state();
    expect(state.onboardingFlowStep).toBe(OnboardingFlowStep.Birthday);
    if (state.onboardingFlowStep === OnboardingFlowStep.Birthday) {
      expect(state.error).toEqual(
        AccountsError.updateProfileRepositoryFailure(),
      );
    }
  });

  /*
   * DEP-17 (pass D): a save the store re-judges outside the age window keeps
   * the refusal's WHOLE struct on the flow state — its `maxAge` / `minAge`
   * reach the words (`client-onboarding.spec.ts` pins the bg and en lines);
   * before, the state held the bare code and the line printed an empty
   * `{{maxAge}}` / `{{minAge}}`. The clock is pinned (2026-07-25).
   */
  it('DEP-17: a save re-judged too old stays on the birthday step carrying maxAge 120, without calling', async () => {
    await walkToBirthday();

    await store.submitBirthday({ day: 25, month: 7, year: 1905 });

    expect(gatewayCalls).toEqual([]);
    const state = store.state();
    expect(state.onboardingFlowStep).toBe(OnboardingFlowStep.Birthday);
    if (state.onboardingFlowStep === OnboardingFlowStep.Birthday) {
      expect(state.error).toEqual(IdentityError.birthDateTooOld(121, 120));
    }
  });

  it('DEP-17: a save re-judged too young stays on the birthday step carrying minAge 16, without calling', async () => {
    await walkToBirthday();

    await store.submitBirthday({ day: 26, month: 7, year: 2010 });

    expect(gatewayCalls).toEqual([]);
    const state = store.state();
    expect(state.onboardingFlowStep).toBe(OnboardingFlowStep.Birthday);
    if (state.onboardingFlowStep === OnboardingFlowStep.Birthday) {
      expect(state.error).toEqual(IdentityError.birthDateTooYoung(15, 16));
    }
  });

  it('a session gone before the birthday save words it as the missing identifier, without calling', async () => {
    await walkToBirthday();
    principals$.next(principalFixture.anonymous());

    await store.submitBirthday({ day: 3, month: 7, year: 1990 });

    expect(gatewayCalls).toEqual([]);
    const state = store.state();
    expect(state.onboardingFlowStep).toBe(OnboardingFlowStep.Birthday);
    if (state.onboardingFlowStep === OnboardingFlowStep.Birthday) {
      expect(state.error).toEqual(IdentityError.identifierMissing());
    }
    // The avatar step answers the same code for the same missing owner.
    expect(await store.uploadAvatar(new Blob(['x']))).toEqual(
      Result.err(IdentityError.identifierMissing()),
    );
  });

  it('a registration that fails with no server code stays on about with the generic code', async () => {
    registerFails = true;

    await store.submitAbout(ABOUT_FIELDS);

    expect(otpCalls).toHaveLength(1);
    // The failed call as its struct — no server code, so the screen words it
    // as the generic `IDENTITY_CALL_FAILED` (`wordFlowFailure`'s spec).
    expect(store.state()).toEqual({
      onboardingFlowStep: OnboardingFlowStep.About,
      error: PipelineError.bare(PipelineErrorCode.Unavailable),
    });
  });

  it('registers through completeRegistration with the session identifier and every about field', async () => {
    await store.submitAbout(ABOUT_FIELDS);

    expect(otpCalls).toEqual([
      {
        otpCall: 'COMPLETE',
        identifier: emailIdentifier(),
        fields: {
          ...ABOUT_FIELDS,
          [RegistrationField.Email]: 'client@example.com',
        },
      },
    ]);
    expect(store.state().onboardingFlowStep).toBe(OnboardingFlowStep.Reward);
  });
});
