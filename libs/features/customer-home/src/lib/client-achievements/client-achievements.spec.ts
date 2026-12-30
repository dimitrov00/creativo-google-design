import { Location } from '@angular/common';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { type TranslocoLoader, provideTransloco } from '@jsverse/transloco';
import { of } from 'rxjs';
import { FlagName } from '@creativo/domains/contracts/components';
import { RepositoryError } from '@creativo/domains/contracts/errors';
import { Result, UserId } from '@creativo/domains/foundation/primitives';
import {
  customerFixture,
  memoryCustomerPorts,
  principalFixture,
} from '@creativo/domains/identity/testing';
import {
  loyaltyAccountFixtures,
  memoryLoyaltyAccountReadPorts,
  memoryLoyaltyCatalogReadPorts,
  memoryLoyaltyWorld,
} from '@creativo/domains/loyalty/testing';
import {
  FIXTURE_NOW_UTC_MS,
  FIXTURE_TIME_ZONE,
  memoryFlagsPorts,
} from '@creativo/domains/contracts/testing';
import { ShopZoneService } from '@creativo/features/shop-time';
import { AccountStateService } from '@creativo/features/session';
import {
  CLOCK_PORTS,
  CUSTOMER_PORTS,
  FLAGS_PORTS,
  LOYALTY_ACCOUNT_READ_PORTS,
  LOYALTY_CATALOG_READ_PORTS,
} from '@creativo/infrastructure/ports';
import { SHEET_STAGED } from '@creativo/ui/layout-and-organization';
import { UiModalSheet } from '@creativo/ui/presentation';
import { BG_CATALOGUE } from '../bg-catalogue.spec-support';
import { ClientAchievements } from './client-achievements';

const PRINCIPAL = principalFixture.client(UserId.of('user_1'));
const GEORGI = loyaltyAccountFixtures.georgi;

class KeysLoader implements TranslocoLoader {
  getTranslation() {
    return of(BG_CATALOGUE);
  }
}

/** The page for the client whose record is Georgi's: what it read, and what it drew. */
async function page(
  flags: readonly FlagName[],
  refuseOnce = false,
  origin: object = {},
  staged = false,
) {
  const world = memoryLoyaltyWorld([GEORGI]);
  const principal = signal(PRINCIPAL);
  const reads = memoryLoyaltyAccountReadPorts(world);
  if (refuseOnce) {
    vi.spyOn(reads, 'listBadgeProgress').mockResolvedValueOnce(
      Result.err(RepositoryError.unavailable()),
    );
  }
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: SHEET_STAGED, useValue: staged },
      {
        provide: CLOCK_PORTS,
        useValue: { nowUtcMs: () => FIXTURE_NOW_UTC_MS },
      },
      {
        provide: ShopZoneService,
        useValue: { zoneOf: async () => Result.ok(FIXTURE_TIME_ZONE) },
      },
      provideTransloco({
        config: {
          availableLangs: ['bg', 'en'],
          defaultLang: 'bg',
          missingHandler: { logMissingKey: false },
        },
        loader: KeysLoader,
      }),
      {
        provide: AccountStateService,
        useValue: {
          principal,
          accountLoading: signal(false),
        },
      },
      { provide: FLAGS_PORTS, useValue: memoryFlagsPorts(flags) },
      {
        provide: CUSTOMER_PORTS,
        useValue: memoryCustomerPorts([
          customerFixture({ id: GEORGI.customerId, userId: PRINCIPAL.userId }),
        ]),
      },
      {
        provide: LOYALTY_ACCOUNT_READ_PORTS,
        useValue: reads,
      },
      {
        provide: LOYALTY_CATALOG_READ_PORTS,
        useValue: memoryLoyaltyCatalogReadPorts(),
      },
    ],
  });
  vi.spyOn(TestBed.inject(Location), 'getState').mockReturnValue(origin);
  const fixture = TestBed.createComponent(ClientAchievements);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  const host = fixture.nativeElement as HTMLElement;
  return {
    fixture,
    principal,
    host,
    calls: world.calls,
    earned: host.querySelector('[data-testid="client-achievements-earned"]'),
    inProgress: host.querySelector(
      '[data-testid="client-achievements-in-progress"]',
    ),
  };
}

describe('ClientAchievements', () => {
  it('shows the client the medals they earned where `loyalty.selfView` is on', async () => {
    const { calls, earned } = await page([FlagName.LoyaltySelfView]);

    expect(calls).toEqual([
      { port: 'listBadgeProgress', customerId: GEORGI.customerId },
    ]);
    expect(earned).not.toBeNull();
  });

  it('reads and offers no medals where loyalty is off', async () => {
    const { calls, earned, inProgress } = await page([]);

    expect(calls).toEqual([]);
    expect(earned).toBeNull();
    expect(inProgress).toBeNull();
  });

  it('keeps the first medal usable while drawing the rest of the same snapshot', async () => {
    const { fixture, host, calls } = await page(
      [FlagName.LoyaltySelfView],
      false,
      {},
      true,
    );
    const buttons = () =>
      host.querySelectorAll<HTMLButtonElement>('button[data-achievement]');
    const frame = () =>
      new Promise<void>((done) => requestAnimationFrame(() => done()));
    const next = async () => {
      await frame();
      await frame();
      fixture.detectChanges();
    };
    expect(buttons()).toHaveLength(0);
    expect(
      host.querySelector('[data-testid="client-achievements-skeleton"]'),
    ).not.toBeNull();
    await next();
    expect(buttons()).toHaveLength(4);
    const first = buttons().item(0);
    first.click();
    fixture.detectChanges();
    const sheet = fixture.debugElement
      .query(By.directive(UiModalSheet))
      .injector.get(UiModalSheet);
    expect(sheet.open()).toBe(true);
    for (
      let batch = 0;
      batch < 12 && host.querySelector('[aria-busy="true"]');
      batch++
    ) {
      await next();
    }
    expect(buttons().length).toBeGreaterThan(10);
    expect(buttons().item(0)).toBe(first);
    expect(
      host
        .querySelector('[data-testid="client-achievements-shelves"]')
        ?.hasAttribute('aria-busy'),
    ).toBe(false);
    expect(sheet.open()).toBe(true);
    expect(calls).toHaveLength(1);
  });

  it('lets every medal open a named sheet, with the right goal and no fresh account read', async () => {
    const { fixture, host, calls } = await page([FlagName.LoyaltySelfView]);
    const medals = host.querySelectorAll<HTMLButtonElement>(
      'button[data-achievement]',
    );
    expect(medals.length).toBeGreaterThan(10);
    for (const medal of medals) {
      expect(medal.getAttribute('aria-haspopup')).toBe('dialog');
      expect(medal.getAttribute('aria-label')).toBeNull();
    }
    const button = host.querySelector<HTMLButtonElement>(
      '[data-achievement="series-visits"]',
    );
    expect(button?.textContent).toContain('24/25');
    button?.click();
    fixture.detectChanges();
    const sheet = fixture.debugElement
      .query(By.directive(UiModalSheet))
      .injector.get(UiModalSheet);
    expect(sheet.open()).toBe(true);
    const one = (selector: string) => document.querySelector(selector);
    expect(one('#achievement-title')?.textContent?.trim()).toBe('Посещения');
    expect(
      one('[data-testid="achievement-requirement"]')?.textContent,
    ).toContain('Още 1 до ниво IV');
    expect(one('[aria-current="step"]')?.textContent).toContain('25 посещения');
    expect(one('[aria-current="step"]')?.textContent).toContain('100 точки');
    sheet.dismissed.emit();
    fixture.detectChanges();
    expect(sheet.closing()).toBe(true);
    expect(one('#achievement-title')).not.toBeNull();
    sheet.closeFinished.emit();
    fixture.detectChanges();
    expect(one('#achievement-title')).toBeNull();

    host
      .querySelector<HTMLButtonElement>('[data-achievement="series-profile"]')
      ?.click();
    fixture.detectChanges();
    expect(sheet.open()).toBe(true);
    expect(one('[data-testid="achievement-progress"]')).toBeNull();
    expect(one('[data-testid="achievement-levels"]')).toBeNull();
    expect(
      one('[data-testid="achievement-requirement"]')?.textContent,
    ).toContain('снимка');
    expect(calls).toHaveLength(1);
  });

  it('dismisses the selected subject when the authenticated account changes', async () => {
    const { fixture, host, principal } = await page([FlagName.LoyaltySelfView]);
    host
      .querySelector<HTMLButtonElement>('[data-achievement="series-visits"]')
      ?.click();
    fixture.detectChanges();
    expect(document.getElementById('achievement-title')).not.toBeNull();
    principal.set(principalFixture.client(UserId.of('user_2')));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(document.getElementById('achievement-title')).toBeNull();
  });

  it.each([
    ['/account/loyalty', '/account/loyalty'],
    ['/account', '/account'],
    ['/other', '/account/profile'],
  ])(
    'returns to an allowed origin when arriving from %s',
    async (from, path) => {
      const { host } = await page([FlagName.LoyaltySelfView], false, {
        from,
        viaHome: true,
      });
      expect(
        host
          .querySelector('[data-testid="client-achievements-back"]')
          ?.getAttribute('href'),
      ).toBe(path);
    },
  );

  it('offers retry on a failed read without implying no progress', async () => {
    const { host, fixture, inProgress } = await page(
      [FlagName.LoyaltySelfView],
      true,
    );
    expect(inProgress).toBeNull();
    expect(
      host.querySelector('[data-testid="client-achievements-empty"]'),
    ).toBeNull();
    const retry = host.querySelector<HTMLButtonElement>(
      '[data-testid="client-achievements-retry"]',
    );
    expect(retry).not.toBeNull();
    retry?.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(
      host.querySelector('[data-testid="client-achievements-earned"]'),
    ).not.toBeNull();
    expect(
      host.querySelector('[data-testid="client-achievements-failed"]'),
    ).toBeNull();
  });
});
