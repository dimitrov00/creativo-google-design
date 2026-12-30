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
import { HomePeek, HomePeekSession } from './home-peek';

const { georgi, martin } = loyaltyAccountFixtures;

function install(style: CompanionStyle | null = CompanionStyle.Awake) {
  const read = vi.fn(async () =>
    Result.ok({
      companionAction: CompanionAction.Current,
      companionStyle: style,
    }),
  );
  TestBed.configureTestingModule({
    providers: [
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
  return { read, shell, session: TestBed.inject(HomePeekSession) };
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
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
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
        host.querySelector('ui-companion')?.getAttribute('data-look'),
      ).toBe(look);
      const gesture = host.querySelector('[data-gesture]');
      expect(gesture?.getAttribute('data-gesture')).toBe(look);
      gesture?.dispatchEvent(new Event('animationend'));
      await settle();
      expect(host.querySelector('ui-companion')).toBeNull();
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

  it('waits until the page is visible', async () => {
    const { read } = install();
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    const { host, settle } = await mount();
    expect(read).not.toHaveBeenCalled();
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();
    expect(read).toHaveBeenCalledTimes(1);
    expect(host.dataset['testid']).toBe('pip-home-peek');
  });

  it('neither reads nor greets with reduced motion', async () => {
    const { read, session } = install();
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const { host } = await mount();
    expect(read).not.toHaveBeenCalled();
    expect(host.querySelector('ui-companion')).toBeNull();
    expect(session.hasSeen(georgi.customerId)).toBe(false);
  });

  it('does not count a missing or disabled appearance', async () => {
    const { session } = install(null);
    const { host } = await mount();
    expect(host.querySelector('ui-companion')).toBeNull();
    expect(session.hasSeen(georgi.customerId)).toBe(false);
  });

  it('leaves the greeting unseen if the appearance request rejects', async () => {
    const { read, session } = install();
    read.mockRejectedValueOnce(new Error('Offline'));
    const { host } = await mount();
    expect(read).toHaveBeenCalledTimes(1);
    expect(host.querySelector('ui-companion')).toBeNull();
    expect(session.hasSeen(georgi.customerId)).toBe(false);
  });

  it('cancels on interaction while the page is still arriving', async () => {
    const { session, read } = install();
    let arrived!: () => void;
    Object.defineProperty(document, 'activeViewTransition', {
      configurable: true,
      value: {
        finished: new Promise<void>((resolve) => {
          arrived = resolve;
        }),
      },
    });
    const { host, settle } = await mount();
    expect(read).toHaveBeenCalled();
    expect(host.hasAttribute('data-testid')).toBe(false);
    document.dispatchEvent(new Event('pointerdown'));
    arrived();
    await settle();
    expect(host.hasAttribute('data-testid')).toBe(false);
    expect(session.hasSeen(georgi.customerId)).toBe(false);
    Reflect.deleteProperty(document, 'activeViewTransition');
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
