import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { Component, input, signal } from '@angular/core';
import {
  Router,
  provideRouter,
  withComponentInputBinding,
} from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideTransloco } from '@jsverse/transloco';
import { BehaviorSubject, of } from 'rxjs';
import { FlagName } from '@creativo/domains/contracts/components';
import { Principal } from '@creativo/domains/identity/components';
import {
  ReferralReward,
  ReferralStep,
} from '@creativo/domains/loyalty/components';
import { EngagementErrorCode } from '@creativo/domains/loyalty/errors';
import { PipelineError } from '@creativo/domains/contracts/errors';
import { Callables } from '@creativo/domains/contracts/ports';
import { InvitationId, Result } from '@creativo/domains/foundation/primitives';
import {
  type GatewayCall,
  type GatewayScript,
  scriptedGatewayPorts,
} from '@creativo/domains/scheduling/testing';
import {
  memoryAuthSessionPorts,
  principalFixture,
} from '@creativo/domains/identity/testing';
import { memoryFlagsPorts } from '@creativo/domains/contracts/testing';
import {
  AccountStateService,
  LANDING_NAVIGATION,
} from '@creativo/features/session';
import {
  AUTH_SESSION_PORTS,
  FLAGS_PORTS,
  GATEWAY_PORTS,
} from '@creativo/infrastructure/ports';
import {
  SiteFooterComponent,
  SiteHeaderComponent,
} from '@creativo/features/shell';
import { BG_CATALOGUE } from '../bg-catalogue.spec-support';
import { ClientInvite } from './client-invite';

// The site's chrome has specs of its own; here it only holds its place, so
// the stand-ins answer to its names.
// eslint-disable-next-line @angular-eslint/component-selector
@Component({ selector: 'cr-site-header', template: '' })
class HeaderStub {
  readonly uiOverHero = input(true);
}
// eslint-disable-next-line @angular-eslint/component-selector
@Component({ selector: 'cr-site-footer', template: '' })
class FooterStub {}
@Component({ template: 'elsewhere' })
class Elsewhere {}

const CODE = InvitationId.of('inv-abc');
const URL = `/invite/${CODE}`;
const accepted = (
  referralStep: typeof ReferralStep.Joined | typeof ReferralStep.Booked,
  inviterName: string | null = 'Иван',
) =>
  Result.ok({
    invitationId: CODE,
    inviterName,
    friendRewardPoints: ReferralReward.IN_FORCE.friendRewardPoints,
    referralStep,
  });
const refusal = (errorCode: string) =>
  Result.err(PipelineError.fromWire('failed-precondition', { errorCode }));

async function visit(options: {
  readonly principal?: Principal;
  readonly script?: GatewayScript;
  readonly flags?: readonly FlagName[];
  /** The navigation a sign-in ends with, back to the link that asked for it. */
  readonly backFromSignIn?: boolean;
  readonly url?: string;
}) {
  const calls: GatewayCall[] = [];
  const principal = options.principal ?? principalFixture.client();
  TestBed.configureTestingModule({
    providers: [
      provideRouter(
        [
          { path: 'invite/:invitationId', component: ClientInvite },
          { path: '**', component: Elsewhere },
        ],
        withComponentInputBinding(),
      ),
      ...provideTransloco({
        config: { availableLangs: ['bg'], defaultLang: 'bg' },
        loader: class {
          getTranslation = () => of(BG_CATALOGUE);
        },
      }),
      {
        provide: AUTH_SESSION_PORTS,
        useValue: memoryAuthSessionPorts({
          principals$: new BehaviorSubject<Principal>(principal),
        }),
      },
      {
        // What the landing asks of the account (`StaffAccessService`).
        provide: AccountStateService,
        useValue: {
          principal: signal(principal),
          userId: signal(
            Principal.isActive(principal) ? principal.userId : null,
          ),
          roles: signal(Principal.isActive(principal) ? principal.roles : null),
          account: signal(null),
          accountSettled: signal(true),
        },
      },
      {
        provide: FLAGS_PORTS,
        useValue: memoryFlagsPorts(
          options.flags ?? [
            FlagName.ReferralsInvitations,
            FlagName.LoyaltyPoints,
          ],
        ),
      },
      {
        provide: GATEWAY_PORTS,
        useValue: scriptedGatewayPorts(options.script ?? {}, calls),
      },
    ],
  });
  TestBed.overrideComponent(ClientInvite, {
    remove: { imports: [SiteHeaderComponent, SiteFooterComponent] },
    add: { imports: [HeaderStub, FooterStub] },
  });
  const harness = await RouterTestingHarness.create();
  const router = TestBed.inject(Router);
  await router.navigateByUrl(options.url ?? URL, {
    state: options.backFromSignIn ? { [LANDING_NAVIGATION]: true } : {},
  });
  const fixture = harness.fixture as ComponentFixture<unknown>;
  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
    await fixture.whenStable();
  };
  await settle();
  const host = fixture.nativeElement as HTMLElement;
  const all = (testId: string) => [
    ...host.querySelectorAll<HTMLElement>(`[data-testid="${testId}"]`),
  ];
  return {
    router,
    calls,
    settle,
    all,
    one: (id: string) => all(id)[0] ?? null,
  };
}

const words = (element: HTMLElement | null) =>
  (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

describe('ClientInvite', () => {
  it('opening the link accepts nothing, and names neither the inviter nor the figure', async () => {
    const { calls, one, all } = await visit({
      script: { [Callables.RedeemInvitation]: () => accepted('JOINED') },
    });
    expect(calls).toEqual([]);
    expect(words(one('invite-offer'))).toContain('Приятел те кани в Creativo');
    expect(words(one('invite-offer'))).toContain(
      'Ще вижда първото ти име и коя стъпка следва.',
    );
    expect(all('invite-step')).toHaveLength(3);
  });

  it('a yes accepts it, and says who invited them, what it brings and what comes next', async () => {
    const { calls, one, all, settle } = await visit({
      script: { [Callables.RedeemInvitation]: () => accepted('JOINED') },
    });
    one('invite-accept')?.click();
    await settle();
    expect(calls).toEqual([
      { callable: 'redeemInvitation', input: { invitationId: CODE } },
    ]);
    expect(words(one('invite-accepted'))).toContain(
      'Поканата е от Иван. Щом дойдеш за първи път, получаваш 20 точки.',
    );
    expect(
      words(
        all('invite-step').find((row) => row.hasAttribute('aria-current')) ??
          null,
      ),
    ).toContain('Запазваш първия си час');
    expect(one('invite-book')?.getAttribute('href')).toBe('/book');
  });

  it('leads a friend who has booked already to their visit', async () => {
    const { one, settle } = await visit({
      script: { [Callables.RedeemInvitation]: () => accepted('BOOKED', null) },
    });
    one('invite-accept')?.click();
    await settle();
    expect(words(one('invite-accepted'))).not.toContain('Поканата е от');
    expect(one('invite-visits')?.getAttribute('href')).toBe(
      '/account/appointments',
    );
  });

  it.each([
    ['a visitor', principalFixture.anonymous(), '/auth'],
    [
      'an unfinished registration',
      principalFixture.onboarding(),
      '/onboarding',
    ],
  ])(
    '%s says yes by way of signing in, and comes back here',
    async (_who, principal, path) => {
      const { calls, one, router, settle } = await visit({ principal });
      one('invite-accept')?.click();
      await settle();
      expect(router.url).toBe(`${path}?redirect=${encodeURIComponent(URL)}`);
      expect(calls).toEqual([]);
    },
  );

  it('accepts on the way back from signing in: they have said yes already', async () => {
    const { calls, one } = await visit({
      backFromSignIn: true,
      script: { [Callables.RedeemInvitation]: () => accepted('JOINED') },
    });
    expect(calls).toHaveLength(1);
    expect(one('invite-accepted')).not.toBeNull();
  });

  it.each([
    [EngagementErrorCode.InvitationSelfRedemption, 'Това е твоята покана.'],
    [EngagementErrorCode.InvitationNotFound, 'не съществува'],
    [EngagementErrorCode.InvitationAlreadyRedeemed, 'Вече имаш приета покана.'],
    [EngagementErrorCode.InvitationNotNewClient, 'за първо посещение'],
  ])('says why it cannot be accepted: %s', async (errorCode, line) => {
    const { one, settle } = await visit({
      script: { [Callables.RedeemInvitation]: () => refusal(errorCode) },
    });
    one('invite-accept')?.click();
    await settle();
    expect(words(one('invite-refused-reason'))).toContain(line);
    expect(one('invite-retry')).toBeNull();
    expect(one('invite-home')?.getAttribute('href')).toBe('/account');
  });

  it('offers another try only when nobody answered', async () => {
    const answers = [
      Result.err(PipelineError.fromWire('unavailable', undefined)),
      accepted('JOINED'),
    ];
    const { calls, one, settle } = await visit({
      script: {
        [Callables.RedeemInvitation]: () =>
          answers.shift() ?? accepted('JOINED'),
      },
    });
    one('invite-accept')?.click();
    await settle();
    expect(words(one('invite-refused-reason'))).toBe(
      'Нещо се обърка. Опитай пак.',
    );
    one('invite-retry')?.click();
    await settle();
    expect(one('invite-accepted')).not.toBeNull();
    expect(calls).toHaveLength(2);
  });

  it('asks the server nothing while the shop offers no referrals', async () => {
    const { calls, one } = await visit({
      flags: [FlagName.ReferralsInvitations],
      backFromSignIn: true,
    });
    expect(words(one('invite-refused-reason'))).toBe(
      'Поканите не са активни в момента.',
    );
    expect(calls).toEqual([]);
  });

  it('offers only a way home on an old invitation with release flags', async () => {
    const { calls, one } = await visit({ flags: [FlagName.ClientProfile] });
    expect(one('invite-home')).not.toBeNull();
    expect(one('invite-offer')).toBeNull();
    expect(one('invite-accept')).toBeNull();
    expect(calls).toEqual([]);
  });
});
