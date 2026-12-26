import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { type TranslocoLoader, provideTransloco } from '@jsverse/transloco';
import { of } from 'rxjs';
import { FlagName } from '@creativo/domains/contracts/components';
import { UserId } from '@creativo/domains/foundation/primitives';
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
import { memoryFlagsPorts } from '@creativo/domains/contracts/testing';
import { AccountStateService } from '@creativo/features/session';
import {
  CUSTOMER_PORTS,
  FLAGS_PORTS,
  LOYALTY_ACCOUNT_READ_PORTS,
  LOYALTY_CATALOG_READ_PORTS,
} from '@creativo/infrastructure/port-tokens';
import { ClientAchievements } from './client-achievements';

const PRINCIPAL = principalFixture.client(UserId.of('user_1'));
const GEORGI = loyaltyAccountFixtures.georgi;

class KeysLoader implements TranslocoLoader {
  getTranslation() {
    return of({});
  }
}

/** The page for the client whose record is Georgi's: what it read, and what it drew. */
async function page(flags: readonly FlagName[]) {
  const world = memoryLoyaltyWorld([GEORGI]);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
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
          principal: signal(PRINCIPAL),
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
        useValue: memoryLoyaltyAccountReadPorts(world),
      },
      {
        provide: LOYALTY_CATALOG_READ_PORTS,
        useValue: memoryLoyaltyCatalogReadPorts(),
      },
    ],
  });
  const fixture = TestBed.createComponent(ClientAchievements);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  const host = fixture.nativeElement as HTMLElement;
  return {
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

  it('reads no progress where it is off — every family stands unstarted', async () => {
    const { calls, earned, inProgress } = await page([]);

    expect(calls).toEqual([]);
    expect(earned).toBeNull();
    expect(inProgress).not.toBeNull();
  });
});
