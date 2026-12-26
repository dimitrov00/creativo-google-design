import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideTransloco } from '@jsverse/transloco';
import { BehaviorSubject, type Observable, of } from 'rxjs';
import {
  ReferralProgress,
  ReferralReward,
  ReferralStep,
} from '@creativo/domains/loyalty/components';
import type { InvitedFriend } from '@creativo/domains/loyalty/entities';
import {
  PipelineError,
  PipelineErrorCode,
  RepositoryError,
} from '@creativo/domains/contracts/errors';
import { Callables } from '@creativo/domains/contracts/ports';
import {
  InvitationId,
  InvitedFriendId,
  Result,
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { FIXTURE_NOW_UTC_MS } from '@creativo/domains/contracts/testing';
import {
  type GatewayCall,
  type GatewayScript,
  scriptedGatewayPorts,
} from '@creativo/domains/scheduling/testing';
import { AccountStateService } from '@creativo/features/session';
import {
  GATEWAY_PORTS,
  INVITED_FRIENDS_PORTS,
} from '@creativo/infrastructure/port-tokens';
import {
  LinkHandoff,
  type SharedLink,
  shareOrCopyLink,
} from '@creativo/infrastructure/web-storage';
import { BG_CATALOGUE } from '../bg-catalogue.spec-support';
import { ClientReferral } from './client-referral';

/** The browser's own share sheet and clipboard: the helper's spec has them. */
vi.mock('@creativo/infrastructure/web-storage', async (original) => ({
  ...(await original<object>()),
  shareOrCopyLink: vi.fn(),
}));
const shared = vi.mocked(shareOrCopyLink);

const ME = UserId.of('u-me');
const CODE = InvitationId.of('inv-abc');
const CREATED = Result.ok({
  invitationId: CODE,
  ...ReferralReward.IN_FORCE,
});

const friend = (
  id: string,
  friendFirstName: string,
  progress: ReferralProgress,
  minutesAgo = 0,
): InvitedFriend => ({
  id: InvitedFriendId.of(id),
  friendFirstName,
  friendJoinedAtUtcMs: UtcEpochMs.plusMs(
    FIXTURE_NOW_UTC_MS,
    -minutesAgo * 60_000,
  ),
  ...ReferralReward.IN_FORCE,
  ...progress,
});
const JOINED = ReferralProgress.open(ReferralStep.Joined);
const BOOKED = ReferralProgress.open(ReferralStep.Booked);
const PAID = ReferralProgress.completed('PAID');

type Read = Result<readonly InvitedFriend[], RepositoryError>;
type Bed = {
  readonly fixture: ComponentFixture<ClientReferral>;
  readonly calls: GatewayCall[];
  readonly one: (testId: string) => HTMLElement | null;
  readonly all: (testId: string) => HTMLElement[];
  readonly settle: () => Promise<void>;
};

async function render(
  friends: readonly InvitedFriend[] | (() => Observable<Read>),
  script: GatewayScript = { [Callables.CreateInvitation]: () => CREATED },
): Promise<Bed> {
  const calls: GatewayCall[] = [];
  TestBed.configureTestingModule({
    imports: [ClientReferral],
    providers: [
      ...provideTransloco({
        config: { availableLangs: ['bg'], defaultLang: 'bg' },
        loader: class {
          getTranslation = () => of(BG_CATALOGUE);
        },
      }),
      { provide: AccountStateService, useValue: { userId: signal(ME) } },
      { provide: GATEWAY_PORTS, useValue: scriptedGatewayPorts(script, calls) },
      {
        provide: INVITED_FRIENDS_PORTS,
        useValue: {
          observeInvitedFriends:
            typeof friends === 'function'
              ? friends
              : () => of(Result.ok(friends)),
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(ClientReferral);
  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
    await fixture.whenStable();
  };
  fixture.detectChanges();
  await settle();
  // The sheet is drawn in the page's top layer, not inside the card.
  const all = (testId: string) => [
    ...document.querySelectorAll<HTMLElement>(`[data-testid="${testId}"]`),
  ];
  return {
    fixture,
    calls,
    settle,
    all,
    one: (testId) => all(testId)[0] ?? null,
  };
}

const words = (element: HTMLElement | null | undefined) =>
  (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

beforeEach(() => {
  shared.mockReset();
  shared.mockResolvedValue(LinkHandoff.Shared);
});

describe('ClientReferral — the card', () => {
  it('is the invitation alone before anyone has accepted one', async () => {
    const { one } = await render([]);
    expect(words(one('referral-invite'))).toContain('Покани приятел');
    expect(one('referral-friends')).toBeNull();
  });

  it('stands the friends under it in reading order, three until asked for all', async () => {
    const { all, one, settle } = await render([
      friend('f-1', 'Ана', PAID, 1),
      friend('f-2', 'Борис', JOINED, 2),
      friend('f-3', 'Вяра', BOOKED, 3),
      friend('f-4', 'Галя', JOINED, 4),
    ]);
    // The face's own initial stands before the name, hidden from a reader.
    const names = () =>
      all('referral-friend').map((row) => words(row).split(' ')[1]);
    expect(names()).toEqual(['Вяра', 'Борис', 'Галя']);
    const more = one('referral-all');
    expect(words(more)).toBe('Виж всички');
    expect(more?.getAttribute('aria-expanded')).toBe('false');
    more?.click();
    await settle();
    expect(names()).toEqual(['Вяра', 'Борис', 'Галя', 'Ана']);
    expect(words(all('referral-friend')[3])).toContain('+30 точки');
    expect(words(one('referral-all'))).toBe('Покажи по-малко');
  });

  it('says so when the friends did not load, keeps the invitation, and reads again on asking', async () => {
    const reads: Read[] = [
      Result.err(RepositoryError.readFailed('users', 'unavailable')),
      Result.ok([friend('f-1', 'Ана', JOINED)]),
    ];
    const { one, all, settle } = await render(() => of(reads.shift() as Read));
    expect(words(one('referral-friends-failed'))).toContain(
      'Поканените приятели не се заредиха.',
    );
    expect(one('referral-invite')).not.toBeNull();
    one('referral-friends-retry')?.click();
    await settle();
    expect(one('referral-friends-failed')).toBeNull();
    expect(all('referral-friend')).toHaveLength(1);
  });
});

describe('ClientReferral — sharing', () => {
  it('makes no invitation until somebody shares one, and one is enough', async () => {
    const { calls, one, settle } = await render([]);
    expect(calls).toEqual([]);
    for (let tap = 0; tap < 2; tap++) {
      one('referral-share')?.click();
      await settle();
    }
    expect(calls.map((call) => call.callable)).toEqual(['createInvitation']);
    expect(shared).toHaveBeenCalledTimes(2);
    expect(shared).toHaveBeenLastCalledWith({
      text: 'Запази първия си час в Creativo. Щом дойдеш, получаваш 20 точки.',
      url: `${window.location.origin}/invite/${CODE}`,
    } satisfies SharedLink);
    expect(words(one('referral-toast'))).toBe('');
  });

  it('says the link was copied where there is no share sheet', async () => {
    shared.mockResolvedValue(LinkHandoff.Copied);
    const { one, settle } = await render([]);
    one('referral-share')?.click();
    await settle();
    expect(words(one('referral-toast'))).toContain('Линкът е копиран.');
  });

  it('keeps the link for a fresh tap when the browser refused the first', async () => {
    shared.mockResolvedValueOnce(LinkHandoff.Blocked);
    const { calls, one, settle } = await render([]);
    one('referral-share')?.click();
    await settle();
    const toast = one('referral-toast');
    expect(words(toast)).toContain('Поканата е готова.');
    [...(toast?.querySelectorAll('button') ?? [])]
      .find((button) => words(button) === 'Сподели')
      ?.click();
    await settle();
    expect(shared).toHaveBeenCalledTimes(2);
    expect(shared.mock.calls[1]).toEqual(shared.mock.calls[0]);
    expect(calls).toHaveLength(1);
  });

  it('says why no invitation was made, shares nothing, and tries again on asking', async () => {
    const answers = [
      Result.err(PipelineError.bare(PipelineErrorCode.Unavailable)),
      CREATED,
    ];
    const { one, settle } = await render([], {
      [Callables.CreateInvitation]: () => answers.shift() ?? CREATED,
    });
    one('referral-share')?.click();
    await settle();
    expect(shared).not.toHaveBeenCalled();
    const toast = one('referral-toast');
    expect(words(toast)).toContain('Нещо се обърка. Опитай пак.');
    [...(toast?.querySelectorAll('button') ?? [])]
      .find((button) => words(button) === 'Опитай пак')
      ?.click();
    await settle();
    expect(shared).toHaveBeenCalledTimes(1);
  });
});

describe('ClientReferral — the sheet', () => {
  it('explains the three steps, and shares from there', async () => {
    const { all, one, settle } = await render([]);
    one('referral-how')?.click();
    await settle();
    expect(all('referral-step').map(words)).toEqual([
      '1 Приема поканата и си прави профил',
      '2 Запазва първия си час',
      '3 Идва на посещението',
    ]);
    one('referral-act')?.click();
    await settle();
    expect(shared).toHaveBeenCalledTimes(1);
  });

  it('reminds a friend who has not booked, with the way to a booking and no call', async () => {
    const { calls, one, settle } = await render([friend('f-1', 'Ана', JOINED)]);
    one('referral-friend')?.click();
    await settle();
    expect(words(one('referral-act'))).toBe('Напомни');
    one('referral-act')?.click();
    await settle();
    expect(shared).toHaveBeenCalledWith({
      text: 'Следва първият ти час в Creativo. Избери кога.',
      url: `${window.location.origin}/book`,
    });
    expect(calls).toEqual([]);
  });

  it('follows a friend’s next step while it is open', async () => {
    const reads = new BehaviorSubject<Read>(
      Result.ok([friend('f-1', 'Ана', JOINED)]),
    );
    const { all, one, settle } = await render(() => reads);
    one('referral-friend')?.click();
    await settle();
    const next = () =>
      words(
        all('referral-step').find(
          (row) => row.getAttribute('aria-current') === 'step',
        ),
      );
    expect(next()).toContain('Запазва първия си час');
    reads.next(Result.ok([friend('f-1', 'Ана', BOOKED)]));
    await settle();
    expect(next()).toContain('Идва на посещението');
    expect(one('referral-act')).toBeNull();
  });
});
