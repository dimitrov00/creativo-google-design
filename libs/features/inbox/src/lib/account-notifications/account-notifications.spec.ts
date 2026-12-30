import {
  RebookAction,
  type RebookTrial,
} from '@creativo/domains/analytics/components';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Injectable, signal } from '@angular/core';
import {
  DeferBlockBehavior,
  DeferBlockState,
  TestBed,
} from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import {
  type Translation,
  type TranslocoLoader,
  provideTransloco,
} from '@jsverse/transloco';
import { BehaviorSubject, Observable, of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import {
  CLOCK_PORTS,
  REBOOK_TRIAL_CALL_PORTS,
  INBOX_PORTS,
  FLAGS_PORTS,
  PUSH_BROWSER_PORTS,
  PUSH_DEVICE_PORTS,
} from '@creativo/infrastructure/ports';
import { AccountStateService } from '@creativo/features/session';
import {
  NotificationPayload,
  PushSupport,
} from '@creativo/domains/notifications/components';
import type { Principal } from '@creativo/domains/identity/components';
import { RewardRefFields } from '@creativo/domains/loyalty/components';
import type {
  InboxNotification,
  PushDevice,
} from '@creativo/domains/notifications/entities';
import type { MarkNotificationsRead } from '@creativo/domains/notifications/ports';
import {
  AppointmentId,
  CouponGrantId,
  NotificationId,
  Result,
  UserId,
  type UtcEpochMs,
  WaitlistRequestId,
} from '@creativo/domains/foundation/primitives';
import { NoticeError } from '@creativo/domains/notifications/errors';
import { RepositoryError } from '@creativo/domains/contracts/errors';
import {
  type ScriptedPushBrowser,
  memoryPushDeviceWritePorts,
  pushChannelInputFixture,
  scriptedPushBrowserPorts,
} from '@creativo/domains/notifications/testing';
import {
  localDate,
  memoryClockPorts,
  minute,
  utcMs,
} from '@creativo/domains/contracts/testing';
import { principalFixture } from '@creativo/domains/identity/testing';
import { AccountNotifications } from './account-notifications';

/*
 * `/account/notifications` (OR-19): the inbox's rows, worded and linked;
 * the entry's ONE receipt for what was unread, whose dots stay for the
 * visit; no receipt when nothing is unread; the empty and failed states;
 * and this device's push switch above the list, in each of its states.
 */

const ANA = UserId.of('u-ana');
const NOW = utcMs('2026-09-28T12:00:00+03:00');

/** The app's own catalogue — the page is worded from the real keys. */
function catalogue(lang: 'bg' | 'en'): Translation {
  return JSON.parse(
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- a fixed path to the app's own catalogue.
    readFileSync(
      resolve(
        __dirname,
        '../../../../../infrastructure/i18n/src/assets/i18n',
        `${lang}.json`,
      ),
      'utf8',
    ),
  ) as Translation;
}

@Injectable()
class CatalogueLoader implements TranslocoLoader {
  getTranslation(lang: string): Observable<Translation> {
    return of(catalogue(lang === 'en' ? 'en' : 'bg'));
  }
}

function note(
  id: string,
  sentAt: string,
  payload: NotificationPayload,
  readAtUtcMs: UtcEpochMs | null = null,
): InboxNotification {
  return {
    id: NotificationId.of(id),
    sentAtUtcMs: utcMs(sentAt),
    readAtUtcMs,
    ...payload,
  };
}

const MATCH = note(
  'n-match',
  '2026-09-28T10:00:00+03:00',
  NotificationPayload.waitlistMatch(
    WaitlistRequestId.of('wl-1'),
    localDate('2026-10-02'),
    minute(600),
  ),
);
const REMINDER = note(
  'n-reminder',
  '2026-09-27T12:00:00+03:00',
  NotificationPayload.appointmentReminder(
    AppointmentId.of('appt-1'),
    localDate('2026-10-02'),
    minute(870),
  ),
);
const REWARD = note(
  'n-reward',
  '2026-09-26T12:00:00+03:00',
  NotificationPayload.rewardGranted(
    RewardRefFields.couponGrant(CouponGrantId.of('grant-1')),
  ),
  utcMs('2026-09-26T13:00:00+03:00'),
);
const NEWS = note(
  'n-news',
  '2026-09-20T12:00:00+03:00',
  NotificationPayload.announcement(
    { bg: 'Нов салон в Лозенец', en: 'A new shop in Lozenets' },
    null,
  ),
  utcMs('2026-09-21T12:00:00+03:00'),
);

type InboxAnswer = Result<readonly InboxNotification[], RepositoryError>;

async function render(options: {
  /** The live inbox — the spec `next`s it. */
  readonly inbox$: BehaviorSubject<InboxAnswer | null>;
  readonly principal?: Principal;
  readonly remind?: (
    input: RebookTrial.Request,
  ) => Promise<Result<RebookTrial.State, string>>;
  /** This browser's push; by default one that cannot show notices. */
  readonly push?: Partial<ScriptedPushBrowser>;
}) {
  const browser: ScriptedPushBrowser = {
    support: PushSupport.Unsupported,
    channel: null,
    subscribeAnswer: Result.ok(pushChannelInputFixture()),
    ...options.push,
  };
  const devices = new Map<UserId, PushDevice[]>();
  const receipts = vi.fn<MarkNotificationsRead>(async () =>
    Result.ok(undefined),
  );
  await TestBed.configureTestingModule({
    deferBlockBehavior: DeferBlockBehavior.Manual,
    imports: [AccountNotifications],
    providers: [
      provideRouter([]),
      { provide: FLAGS_PORTS, useValue: { flagOn: () => true } },
      provideTransloco({
        config: {
          availableLangs: ['bg', 'en'],
          defaultLang: 'bg',
          fallbackLang: 'bg',
          missingHandler: { logMissingKey: false },
        },
        loader: CatalogueLoader,
      }),
      {
        provide: REBOOK_TRIAL_CALL_PORTS,
        useValue: {
          rebookReminder:
            options.remind ??
            (async () =>
              Result.ok({
                reminderEnabled: false,
                revision: 0,
                offer: false,
                finished: false,
              })),
        },
      },
      {
        provide: INBOX_PORTS,
        useValue: {
          // A `null` stands for "no answer yet": the listener is open, silent.
          observeInbox: () =>
            new Observable<InboxAnswer>((subscriber) =>
              options.inbox$.subscribe((answer) => {
                if (answer !== null) subscriber.next(answer);
              }),
            ),
          markNotificationsRead: receipts,
        },
      },
      { provide: CLOCK_PORTS, useValue: memoryClockPorts(NOW) },
      {
        provide: PUSH_BROWSER_PORTS,
        useValue: scriptedPushBrowserPorts(browser),
      },
      {
        provide: PUSH_DEVICE_PORTS,
        useValue: memoryPushDeviceWritePorts(devices),
      },
      {
        provide: AccountStateService,
        useValue: {
          principal: signal(options.principal ?? principalFixture.client(ANA)),
        } as unknown as AccountStateService,
      },
    ],
  }).compileComponents();

  const fixture = TestBed.createComponent(AccountNotifications);
  const settle = async () => {
    for (let pass = 0; pass < 3; pass++) {
      fixture.detectChanges();
      await fixture.whenStable();
    }
  };
  await settle();
  if (options.remind) {
    for (const block of await fixture.getDeferBlocks()) {
      await block.render(DeferBlockState.Complete);
    }
    await settle();
  }
  const host: HTMLElement = fixture.nativeElement;
  const rows = () =>
    Array.from(
      host.querySelectorAll<HTMLElement>('[data-testid="notifications-row"]'),
    );
  return { fixture, host, rows, receipts, settle, browser, devices };
}

describe('AccountNotifications — the inbox page', () => {
  it('heads the page «Известия» and words every row, newest first', async () => {
    const inbox$ = new BehaviorSubject<InboxAnswer | null>(
      Result.ok([MATCH, REMINDER, REWARD, NEWS]),
    );
    const { host, rows } = await render({ inbox$ });

    expect(host.getAttribute('data-state')).toBe('ready');
    expect(
      host.querySelector('[data-testid="notifications-title"]')?.textContent,
    ).toContain('Известия');
    expect(host.querySelector('ui-sheet-headline')).not.toBeNull();
    expect(rows().map((row) => row.getAttribute('data-topic'))).toEqual([
      'WAITLIST_MATCH',
      'APPOINTMENT_REMINDER',
      'REWARD_GRANTED',
      'ANNOUNCEMENT',
    ]);
    const [match] = rows();
    expect(match?.textContent).toContain('Освободи се час');
    expect(match?.textContent).toContain('пт, 2 октомври · 10:00');
    expect(match?.textContent).toContain('преди 2 ч');
    expect(match?.getAttribute('aria-label')).toBe(
      'Освободи се час: пт, 2 октомври, 10:00. Запиши се',
    );
  });

  it('deep-links a waitlist match to /book on its day, a visit to its own sheet, a reward to the account', async () => {
    const inbox$ = new BehaviorSubject<InboxAnswer | null>(
      Result.ok([MATCH, REMINDER, REWARD, NEWS]),
    );
    const { rows } = await render({ inbox$ });
    const [match, reminder, reward, news] = rows();

    expect(match?.getAttribute('href')).toBe(
      '/book?waitlist=wl-1&day=2026-10-02',
    );
    expect(reminder?.getAttribute('href')).toBe(
      '/account/appointments?visit=appt-1',
    );
    expect(reward?.getAttribute('href')).toBe('/account');
    // An announcement only says something: a static row, named by its sentence.
    expect(news?.tagName.toLowerCase()).toBe('ui-list-row');
    expect(news?.hasAttribute('href')).toBe(false);
    expect(news?.getAttribute('aria-label')).toBe(
      'Съобщение от салона: Нов салон в Лозенец',
    );
    // A row that opens ends in the chevron the row draws (≙ a NavigationLink
    // in a List, R23); the announcement opens nothing and draws none.
    for (const row of [match, reminder, reward]) {
      expect(row?.querySelectorAll('.ui-list-row__disclosure').length).toBe(1);
    }
    expect(news?.querySelector('[uiname="nav.disclosure"]') ?? null).toBeNull();
  });

  it('wraps a long title or detail onto more lines on every row, a link or a static one, instead of cutting it off', async () => {
    const inbox$ = new BehaviorSubject<InboxAnswer | null>(
      Result.ok([MATCH, REMINDER, REWARD, NEWS]),
    );
    const { rows } = await render({ inbox$ });

    // `uiLabelWraps` (≙ `.lineLimit(nil)`): the list row's own wrap, the
    // stamp its sheet keys on — never a one-line clip on a phone.
    expect(rows().length).toBe(4);
    for (const row of rows()) {
      expect(row.hasAttribute('data-label-wraps')).toBe(true);
    }
  });

  it('stamps ONE receipt on entry for what was unread, and keeps their dots after it lands', async () => {
    const inbox$ = new BehaviorSubject<InboxAnswer | null>(
      Result.ok([MATCH, REMINDER, REWARD, NEWS]),
    );
    const { rows, receipts, settle } = await render({ inbox$ });

    expect(receipts).toHaveBeenCalledTimes(1);
    expect(receipts).toHaveBeenCalledWith(ANA, ['n-match', 'n-reminder'], NOW);
    const dotted = () =>
      rows()
        .filter((row) => row.hasAttribute('data-unread'))
        .map((row) => row.getAttribute('data-topic'));
    expect(dotted()).toEqual(['WAITLIST_MATCH', 'APPOINTMENT_REMINDER']);

    // The receipt comes back through the live listener…
    inbox$.next(
      Result.ok([
        { ...MATCH, readAtUtcMs: NOW },
        { ...REMINDER, readAtUtcMs: NOW },
        REWARD,
        NEWS,
      ]),
    );
    await settle();

    // …and changes nothing on the page: no second receipt, the dots stay.
    expect(receipts).toHaveBeenCalledTimes(1);
    expect(dotted()).toEqual(['WAITLIST_MATCH', 'APPOINTMENT_REMINDER']);
    // Each dot is the accent disc, its box kept on a read row too.
    expect(
      rows()[0]
        ?.querySelector('.notifications__dot')
        ?.hasAttribute('data-unread'),
    ).toBe(true);
    expect(
      rows()[2]
        ?.querySelector('.notifications__dot')
        ?.hasAttribute('data-unread'),
    ).toBe(false);
  });

  it('describes every row for a screen reader — the unread word on an unread row, then its age — since the dot is a shape', async () => {
    const inbox$ = new BehaviorSubject<InboxAnswer | null>(
      Result.ok([MATCH, REMINDER, REWARD, NEWS]),
    );
    const { host, rows } = await render({ inbox$ });
    const description = (row: Element | undefined) => {
      const id = row?.getAttribute('aria-describedby');
      expect(id).toBeTruthy();
      const line = host.querySelector(`[id="${id}"]`);
      // The line lives in the row's own trailing run, hidden from sight.
      expect(row?.contains(line ?? null)).toBe(true);
      expect(line?.hasAttribute('data-visually-hidden')).toBe(true);
      return line?.textContent?.trim();
    };
    const [match, , reward, news] = rows();
    // The name stays the whole sentence (OR-19); the description adds
    // what the dot draws and the age the name leaves out.
    expect(match?.getAttribute('aria-label')).toBe(
      'Освободи се час: пт, 2 октомври, 10:00. Запиши се',
    );
    expect(description(match)).toBe('Ново, преди 2 ч');
    // A read row is described by its age alone — the static row too.
    const rewardAge = description(reward);
    expect(rewardAge).not.toContain('Ново');
    expect(
      reward?.querySelector('.notifications__trail')?.textContent,
    ).toContain(rewardAge ?? '');
    expect(description(news)).not.toContain('Ново');
    // The visible age is not read twice.
    expect(
      match
        ?.querySelector('.notifications__trail > [aria-hidden="true"]')
        ?.textContent?.trim(),
    ).toBe('преди 2 ч');
  });

  it('dots a notification that arrives while the page is open, without a second receipt', async () => {
    const inbox$ = new BehaviorSubject<InboxAnswer | null>(Result.ok([REWARD]));
    const { rows, receipts, settle } = await render({ inbox$ });

    inbox$.next(Result.ok([MATCH, REWARD]));
    await settle();

    expect(receipts).not.toHaveBeenCalled();
    expect(rows()[0]?.hasAttribute('data-unread')).toBe(true);
    expect(rows()[1]?.hasAttribute('data-unread')).toBe(false);
  });

  it('writes no receipt when nothing is unread', async () => {
    const inbox$ = new BehaviorSubject<InboxAnswer | null>(
      Result.ok([REWARD, NEWS]),
    );
    const { rows, receipts } = await render({ inbox$ });

    expect(receipts).not.toHaveBeenCalled();
    expect(rows().some((row) => row.hasAttribute('data-unread'))).toBe(false);
  });

  it('waits for the inbox on a cold entry, then stamps its one receipt', async () => {
    const inbox$ = new BehaviorSubject<InboxAnswer | null>(null);
    const { host, receipts, settle } = await render({ inbox$ });

    expect(host.getAttribute('data-state')).toBe('loading');
    expect(
      host.querySelector('[data-testid="notifications-skeleton"]'),
    ).not.toBeNull();
    expect(receipts).not.toHaveBeenCalled();

    inbox$.next(Result.ok([MATCH]));
    await settle();

    expect(host.getAttribute('data-state')).toBe('ready');
    expect(receipts).toHaveBeenCalledTimes(1);
    expect(receipts).toHaveBeenCalledWith(ANA, ['n-match'], NOW);
  });

  it('says «Няма известия» for an empty inbox, and writes nothing', async () => {
    const inbox$ = new BehaviorSubject<InboxAnswer | null>(Result.ok([]));
    const { host, receipts } = await render({ inbox$ });

    expect(host.getAttribute('data-state')).toBe('empty');
    expect(
      host.querySelector('[data-testid="notifications-empty"]')?.textContent,
    ).toContain('Няма известия');
    expect(receipts).not.toHaveBeenCalled();
  });

  it('says why a failed read failed, offers «Опитай пак», and stamps nothing', async () => {
    const inbox$ = new BehaviorSubject<InboxAnswer | null>(
      Result.err(
        RepositoryError.readFailed(
          'users/u-ana/notifications',
          'permission-denied',
        ),
      ),
    );
    const { host, receipts } = await render({ inbox$ });

    expect(host.getAttribute('data-state')).toBe('failed');
    const notice = host.querySelector('[data-testid="notifications-failed"]');
    expect(notice).not.toBeNull();
    expect(notice?.textContent?.trim().length).toBeGreaterThan(0);
    expect(notice?.textContent).not.toContain('errors.');
    const retry = host.querySelector<HTMLElement>(
      '[data-testid="notifications-retry"]',
    );
    expect(retry?.textContent).toContain('Опитай пак');
    // The accent's bordered button: the notice writes it inside itself
    // (R11), so the retry says nothing of its look.
    expect(retry?.dataset).toMatchObject({
      buttonStyle: 'bordered',
      controlSize: 'regular',
    });
    expect(retry?.hasAttribute('data-tint')).toBe(false);
    expect(receipts).not.toHaveBeenCalled();
  });

  it('leads back to the Profile tab, where it is opened from, with an icon-only back', async () => {
    const inbox$ = new BehaviorSubject<InboxAnswer | null>(Result.ok([]));
    const { host } = await render({ inbox$ });

    const back = host.querySelector('[data-testid="notifications-back"]');
    expect(back?.getAttribute('href')).toBe('/account/profile');
    // Named by its label's title, kept for a reader but never drawn.
    const title = back?.querySelector('.ui-label__title');
    expect(title?.textContent?.trim()).toBe('Назад');
    expect(title?.hasAttribute('data-visually-hidden')).toBe(true);
    expect(back?.hasAttribute('data-icon-only')).toBe(true);
    const drawn = back?.cloneNode(true) as HTMLElement | undefined;
    drawn
      ?.querySelectorAll('[data-visually-hidden]')
      .forEach((hidden) => hidden.remove());
    expect(drawn?.textContent?.trim()).toBe('');
  });
});

describe('AccountNotifications — this device', () => {
  const device = (host: HTMLElement) =>
    host.querySelector<HTMLElement>('[data-testid="notifications-device"]');
  const switchOf = (host: HTMLElement) =>
    host.querySelector<HTMLButtonElement>(
      '[data-testid="notifications-device-switch"]',
    );
  const footerOf = (host: HTMLElement) =>
    host
      .querySelector('[data-testid="notifications-device-footer"]')
      ?.textContent?.trim();
  const empty = () => new BehaviorSubject<InboxAnswer | null>(Result.ok([]));

  it('is not drawn where the browser cannot show notices', async () => {
    const { host } = await render({ inbox$: empty() });
    expect(device(host)).toBeNull();
  });

  it('offers the switch, off, and says what it does', async () => {
    const { host } = await render({
      inbox$: empty(),
      push: { support: PushSupport.Available },
    });
    expect(device(host)?.querySelector('h2')?.textContent).toContain(
      'Това устройство',
    );
    const toggle = switchOf(host);
    expect(toggle?.getAttribute('aria-checked')).toBe('false');
    expect(toggle?.getAttribute('aria-label')).toBe('Известия');
    expect(toggle?.disabled).toBe(false);
    expect(footerOf(host)).toBe(
      'Нови часове, промени и напомняния — дори когато приложението е затворено.',
    );
  });

  it('turns the device on — the browser subscribed, its record stored under the account', async () => {
    const { host, settle, devices, browser } = await render({
      inbox$: empty(),
      push: { support: PushSupport.Available },
    });
    switchOf(host)?.click();
    await settle();
    expect(switchOf(host)?.getAttribute('aria-checked')).toBe('true');
    expect(browser.channel).not.toBeNull();
    expect(devices.get(ANA)).toHaveLength(1);
    switchOf(host)?.click();
    await settle();
    expect(switchOf(host)?.getAttribute('aria-checked')).toBe('false');
    expect(devices.get(ANA)).toEqual([]);
    expect(browser.channel).toBeNull();
  });

  it('shows a subscribed device on, and stores its record afresh on entry', async () => {
    const { host, devices } = await render({
      inbox$: empty(),
      push: {
        support: PushSupport.Available,
        channel: pushChannelInputFixture(),
      },
    });
    expect(switchOf(host)?.getAttribute('aria-checked')).toBe('true');
    expect(devices.get(ANA)).toHaveLength(1);
  });

  it('says where to allow notifications once the person said no', async () => {
    const { host, settle } = await render({
      inbox$: empty(),
      push: {
        support: PushSupport.Available,
        subscribeAnswer: Result.err(NoticeError.pushBlocked()),
      },
    });
    switchOf(host)?.click();
    await settle();
    expect(switchOf(host)?.getAttribute('aria-checked')).toBe('false');
    expect(switchOf(host)?.disabled).toBe(true);
    expect(footerOf(host)).toBe(
      'Известията са спрени в настройките на браузъра. Разреши ги за този сайт, за да ги включиш.',
    );
  });

  it('says why turning it on failed, once, to a screen reader', async () => {
    const { host, settle } = await render({
      inbox$: empty(),
      push: {
        support: PushSupport.Available,
        subscribeAnswer: Result.err(NoticeError.pushFailed()),
      },
    });
    switchOf(host)?.click();
    await settle();
    expect(switchOf(host)?.getAttribute('aria-checked')).toBe('false');
    const footer = host.querySelector(
      '[data-testid="notifications-device-footer"]',
    );
    expect(footer?.getAttribute('role')).toBe('alert');
    expect(footer?.textContent?.trim()).toBe(
      'Не успяхме да включим известията. Опитай отново.',
    );
  });

  it('asks an iPhone in Safari to add the app to the Home Screen first', async () => {
    const { host } = await render({
      inbox$: empty(),
      push: { support: PushSupport.NeedsInstall },
    });
    expect(switchOf(host)?.disabled).toBe(true);
    expect(footerOf(host)).toContain('Добави към началния екран');
  });
});

describe('In-app reminder consent', () => {
  it('saves the actual revision, refreshes after a conflict and leaves device push alone', async () => {
    const submitted: RebookTrial.Request[] = [];
    let revision = 2;
    const { host, settle, devices } = await render({
      inbox$: new BehaviorSubject<InboxAnswer | null>(Result.ok([])),
      remind: async (request) => {
        submitted.push(request);
        if (request.rebookAction === RebookAction.Enable) revision++;
        if (request.rebookAction === RebookAction.Disable)
          return Result.err('conflict');
        return Result.ok({
          revision,
          reminderEnabled: revision === 3,
          offer: false,
          finished: false,
        });
      },
    });
    const toggle = () =>
      host.querySelector<HTMLButtonElement>('[data-testid="rebook-consent"]');
    expect(toggle()?.getAttribute('aria-checked')).toBe('false');
    toggle()?.click();
    await settle();
    expect(toggle()?.getAttribute('aria-checked')).toBe('true');
    toggle()?.click();
    await settle();
    expect(toggle()?.getAttribute('aria-checked')).toBe('true');
    expect(host.querySelector('[role="alert"]')?.textContent).toContain(
      'настройката',
    );
    expect(submitted).toEqual([
      { rebookAction: RebookAction.Read, revision: 0 },
      { rebookAction: RebookAction.Enable, revision: 2 },
      { rebookAction: RebookAction.Disable, revision: 3 },
      { rebookAction: RebookAction.Read, revision: 0 },
    ]);
    expect(devices.size).toBe(0);
  });
});
