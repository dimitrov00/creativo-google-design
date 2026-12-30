import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FlagName } from '@creativo/domains/contracts/components';
import { memoryFlagsPorts } from '@creativo/domains/contracts/testing';
import { Result } from '@creativo/domains/foundation/primitives';
import {
  CompanionAction,
  CompanionStyle,
} from '@creativo/domains/loyalty/components';
import { loyaltyAccountFixtures } from '@creativo/domains/loyalty/testing';
import { FLAGS_PORTS, GATEWAY_PORTS } from '@creativo/infrastructure/ports';
import { UiPassCompanion } from '@creativo/ui/loyalty';
import { CompanionMotionStore } from '../client-loyalty/companion-motion.store';
import { HomePeek, HomePeekSession } from './home-peek';

const { georgi, martin } = loyaltyAccountFixtures;
const paused = signal(false);

function install(style: CompanionStyle | null = CompanionStyle.Awake) {
  const read = vi.fn(async () =>
    Result.ok({
      companionAction: CompanionAction.Current,
      companionStyle: style,
    }),
  );
  TestBed.configureTestingModule({
    providers: [
      { provide: CompanionMotionStore, useValue: { paused } },
      {
        provide: FLAGS_PORTS,
        useValue: memoryFlagsPorts([
          FlagName.LoyaltySelfView,
          FlagName.LoyaltyPoints,
        ]),
      },
      { provide: GATEWAY_PORTS, useValue: { callableClient: () => read } },
    ],
  });
  const shell = document.createElement('cr-tab-bar');
  const tab = document.createElement('a');
  tab.setAttribute('uiTab', '');
  tab.setAttribute('aria-current', 'page');
  vi.spyOn(tab, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(30, 600, 100, 54),
  );
  shell.append(tab);
  document.body.append(shell);
  const ready = vi
    .spyOn(UiPassCompanion.prototype, 'ready')
    .mockResolvedValue(true);
  return { read, shell, ready, session: TestBed.inject(HomePeekSession) };
}

async function mount(client = georgi) {
  const fixture = TestBed.createComponent(HomePeek);
  fixture.componentRef.setInput('account', client.account);
  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  await settle();
  const host: HTMLElement = fixture.nativeElement;
  return { fixture, host, settle };
}

describe('Home greeting', () => {
  beforeEach(() => {
    paused.set(false);
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    document.querySelectorAll('cr-tab-bar').forEach((shell) => shell.remove());
    sessionStorage.clear();
  });

  it.each([
    [CompanionStyle.Sleeping, 'sleeping'],
    [CompanionStyle.Awake, 'awake'],
    [CompanionStyle.Styled, 'styled'],
    [CompanionStyle.Dapper, 'dapper'],
    [CompanionStyle.Golden, 'golden'],
  ] as const)(
    'shows %s once for the current client and clears on completion',
    async (style, look) => {
      const { read, session } = install(style);
      const { fixture, host, settle } = await mount();
      expect(read).toHaveBeenCalledWith({
        companionAction: CompanionAction.Current,
        customerId: georgi.customerId,
      });
      expect(host.dataset['testid']).toBe('pip-home-peek');
      expect(host.getAttribute('aria-hidden')).toBe('true');
      expect(host.style.left).toBe('80px');
      expect(
        host.querySelector('ui-pass-companion')?.getAttribute('data-look'),
      ).toBe(look);
      const gesture = host.querySelector('[data-gesture]');
      expect(gesture?.getAttribute('data-gesture')).toBe(look);
      gesture?.dispatchEvent(new Event('animationend'));
      await settle();
      expect(host.querySelector('ui-pass-companion')).toBeNull();
      fixture.destroy();
      expect(session.hasSeen(georgi.customerId)).toBe(true);
      expect(session.hasSeen(martin.customerId)).toBe(false);
      const again = await mount();
      expect(again.host.hasAttribute('data-testid')).toBe(false);
      expect(read).toHaveBeenCalledTimes(1);
      await mount(martin);
      expect(read).toHaveBeenCalledTimes(2);
    },
  );

  it('waits for visibility and avoids the read while movement is disabled', async () => {
    const { read } = install();
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    paused.set(true);
    const { host, settle } = await mount();
    expect(read).not.toHaveBeenCalled();
    paused.set(false);
    await settle();
    expect(read).not.toHaveBeenCalled();
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();
    expect(read).toHaveBeenCalledTimes(1);
    expect(host.dataset['testid']).toBe('pip-home-peek');
    paused.set(true);
    await settle();
    expect(host.querySelector('ui-pass-companion')).toBeNull();
  });

  it('does not count a missing or disabled appearance', async () => {
    const { session, ready } = install(null);
    const { host } = await mount();
    expect(host.querySelector('ui-pass-companion')).toBeNull();
    expect(ready).not.toHaveBeenCalled();
    expect(session.hasSeen(georgi.customerId)).toBe(false);
  });

  it('leaves the greeting unseen if the appearance request rejects', async () => {
    const { read, ready, session } = install();
    read.mockRejectedValueOnce(new Error('Offline'));
    const { host } = await mount();
    expect(read).toHaveBeenCalledTimes(1);
    expect(host.querySelector('ui-pass-companion')).toBeNull();
    expect(ready).not.toHaveBeenCalled();
    expect(session.hasSeen(georgi.customerId)).toBe(false);
  });

  it('cancels on interaction while the sprite is loading', async () => {
    const { session, ready } = install();
    let decoded!: (ready: boolean) => void;
    ready.mockReturnValue(
      new Promise((resolve) => {
        decoded = resolve;
      }),
    );
    const { host, settle } = await mount();
    expect(ready).toHaveBeenCalled();
    expect(host.hasAttribute('data-testid')).toBe(false);
    document.dispatchEvent(new Event('pointerdown'));
    decoded(true);
    await settle();
    expect(host.hasAttribute('data-testid')).toBe(false);
    expect(session.hasSeen(georgi.customerId)).toBe(false);
  });

  it('remembers the greeting in memory when the browser blocks storage', () => {
    const { session } = install();
    const denied = () => {
      throw new DOMException('Denied', 'SecurityError');
    };
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(denied);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(denied);
    expect(session.hasSeen(georgi.customerId)).toBe(false);
    session.remember(georgi.customerId);
    expect(session.hasSeen(georgi.customerId)).toBe(true);
    expect(session.hasSeen(martin.customerId)).toBe(false);
  });
});
