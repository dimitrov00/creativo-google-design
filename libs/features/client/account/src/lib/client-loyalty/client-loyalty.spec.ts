import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TRANSLOCO_LOADER, type Translation } from '@jsverse/transloco';
import { of } from 'rxjs';
import { FlagName } from '@creativo/domains/contracts/components';
import type { LoyaltyAccount } from '@creativo/domains/loyalty/entities';
import { RepositoryError } from '@creativo/domains/contracts/errors';
import type {
  CouponVoucherPorts,
  LoyaltyAccountReadPorts,
} from '@creativo/domains/loyalty/ports';
import type { CustomerReadPorts } from '@creativo/domains/identity/ports';
import { Result, UserId } from '@creativo/domains/foundation/primitives';
import { PointsAwardSystem } from '@creativo/domains/loyalty/systems';
import {
  FIXTURE_NOW_UTC_MS,
  memoryFlagsPorts,
} from '@creativo/domains/contracts/testing';
import {
  type LoyaltyWorld,
  loyaltyAccountFixtures,
  loyaltyCatalogFixture,
  memoryCouponVoucherPorts,
  memoryLoyaltyAccountReadPorts,
  memoryLoyaltyCatalogReadPorts,
  memoryLoyaltyWorld,
} from '@creativo/domains/loyalty/testing';
import {
  customerFixture,
  memoryCustomerPorts,
  principalFixture,
} from '@creativo/domains/identity/testing';
import { AccountStateService } from '@creativo/features/session';
import { provideI18n } from '@creativo/infrastructure/i18n';
import {
  COUPON_VOUCHER_PORTS,
  CUSTOMER_PORTS,
  FLAGS_PORTS,
  LOYALTY_ACCOUNT_READ_PORTS,
  LOYALTY_CATALOG_READ_PORTS,
} from '@creativo/infrastructure/port-tokens';
import { ClientLoyalty } from './client-loyalty';

const PRINCIPAL = principalFixture.client(UserId.of('user_1'));
const GEORGI = loyaltyAccountFixtures.georgi;

/** The app's own bg catalogue — the page is read in the words it ships. */
const BG = JSON.parse(
  readFileSync(
    resolve(
      __dirname,
      '../../../../../../infrastructure/i18n/src/assets/i18n/bg.json',
    ),
    'utf8',
  ),
) as Translation;

interface Rig {
  readonly flags?: readonly FlagName[];
  readonly world?: LoyaltyWorld;
  readonly customers?: Partial<CustomerReadPorts>;
  readonly loyalty?: Partial<LoyaltyAccountReadPorts>;
  readonly coupons?: Partial<CouponVoucherPorts>;
}

/** The page for the client whose record is Georgi's, settled. */
async function page(rig: Rig = {}): Promise<ComponentFixture<ClientLoyalty>> {
  const world = rig.world ?? memoryLoyaltyWorld([GEORGI]);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      // The app's own i18n: its transpiler hands a `{{best}}` template back
      // as it is, where Transloco's default would never end.
      ...provideI18n(),
      {
        provide: TRANSLOCO_LOADER,
        useValue: { getTranslation: () => of(BG) },
      },
      {
        provide: AccountStateService,
        useValue: {
          principal: signal(PRINCIPAL),
          accountLoading: signal(false),
        },
      },
      {
        provide: FLAGS_PORTS,
        useValue: memoryFlagsPorts(rig.flags ?? [FlagName.LoyaltySelfView]),
      },
      {
        provide: CUSTOMER_PORTS,
        useValue: {
          ...memoryCustomerPorts([
            customerFixture({
              id: GEORGI.customerId,
              userId: PRINCIPAL.userId,
            }),
          ]),
          ...rig.customers,
        },
      },
      {
        provide: LOYALTY_ACCOUNT_READ_PORTS,
        useValue: { ...memoryLoyaltyAccountReadPorts(world), ...rig.loyalty },
      },
      {
        provide: LOYALTY_CATALOG_READ_PORTS,
        useValue: memoryLoyaltyCatalogReadPorts(),
      },
      {
        provide: COUPON_VOUCHER_PORTS,
        useValue: { ...memoryCouponVoucherPorts(), ...rig.coupons },
      },
    ],
  });
  const fixture = TestBed.createComponent(ClientLoyalty);
  await settle(fixture);
  return fixture;
}

async function settle(fixture: ComponentFixture<ClientLoyalty>) {
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
}

const part = (fixture: ComponentFixture<ClientLoyalty>, id: string) =>
  (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(
    `[data-testid="client-loyalty-${id}"]`,
  );

const words = (element: HTMLElement | null) =>
  element?.textContent?.replace(/\s+/g, ' ').trim();

describe('ClientLoyalty', () => {
  it('shows the client their own balance and tier', async () => {
    const fixture = await page();

    expect(words(part(fixture, 'summary'))).toContain('358');
    expect(words(part(fixture, 'tier'))).toBe('Злато');
    expect(part(fixture, 'rhythm')).not.toBeNull();
    expect(part(fixture, 'empty')).toBeNull();
  });

  it('shows a balance of nothing as a fact, and an owed one as it is', async () => {
    const balanceOf = async (balance: number) => {
      const account: LoyaltyAccount = { ...GEORGI.account, balance };
      const fixture = await page({
        world: memoryLoyaltyWorld([{ ...GEORGI, account }]),
      });
      const shown = words(
        part(fixture, 'summary')?.querySelector<HTMLElement>(
          '.client-loyalty__count',
        ) ?? null,
      );
      TestBed.resetTestingModule();
      return shown;
    };

    expect(await balanceOf(0)).toBe('0');
    expect(await balanceOf(-40)).toBe('-40');
  });

  // Points come before a visit when a friend one invited has theirs
  // (`trackReferrals`): the account it opens counts no visit and no rhythm.
  it('shows points a referral paid to a client who has never been: the balance and the first tier, no rhythm', async () => {
    const account: LoyaltyAccount = {
      ...PointsAwardSystem.open(
        GEORGI.customerId,
        loyaltyCatalogFixture().tiers,
        FIXTURE_NOW_UTC_MS,
      ),
      balance: 30,
      lifetimeEarned: 30,
    };
    const fixture = await page({
      world: memoryLoyaltyWorld([
        { ...GEORGI, account, badgeProgress: [], seasonProgress: [] },
      ]),
    });

    expect(words(part(fixture, 'summary'))).toContain('30');
    expect(words(part(fixture, 'tier'))).toBe('Бронз');
    expect(part(fixture, 'rhythm')).toBeNull();
    expect(part(fixture, 'empty')).toBeNull();
    expect(part(fixture, 'failed')).toBeNull();
  });

  it('reads nothing and stands empty where `loyalty.selfView` is off', async () => {
    const world = memoryLoyaltyWorld([GEORGI]);
    const fixture = await page({ flags: [], world });

    expect(world.calls).toEqual([]);
    expect(part(fixture, 'summary')).toBeNull();
    expect(part(fixture, 'empty')).not.toBeNull();
  });

  it('stands empty for a client with no loyalty account yet', async () => {
    const fixture = await page({ world: memoryLoyaltyWorld() });

    expect(part(fixture, 'empty')).not.toBeNull();
    expect(part(fixture, 'failed')).toBeNull();
  });

  it('says the points did not load when the account is refused — never that there are none — and tries again', async () => {
    const world = memoryLoyaltyWorld([GEORGI]);
    let refused = true;
    const fixture = await page({
      world,
      loyalty: {
        loadLoyaltyAccount: async (customerId) =>
          refused
            ? Result.err(RepositoryError.unavailable())
            : memoryLoyaltyAccountReadPorts(world).loadLoyaltyAccount(
                customerId,
              ),
      },
    });

    expect(part(fixture, 'empty')).toBeNull();
    expect(words(part(fixture, 'failed'))).toContain('Точките не се заредиха.');

    refused = false;
    part(fixture, 'retry')?.click();
    await settle(fixture);

    expect(part(fixture, 'failed')).toBeNull();
    expect(words(part(fixture, 'summary'))).toContain('358');
  });

  it('says the same when the client’s record did not load', async () => {
    const fixture = await page({
      customers: {
        loadCustomerForUser: async () =>
          Result.err(RepositoryError.unavailable()),
      },
    });

    expect(part(fixture, 'failed')).not.toBeNull();
    expect(part(fixture, 'empty')).toBeNull();
  });

  it('keeps the balance and says nothing of coupons it could not read', async () => {
    const fixture = await page({
      coupons: {
        listUsableCouponGrants: async () =>
          Result.err(RepositoryError.unavailable()),
      },
    });

    expect(words(part(fixture, 'summary'))).toContain('358');
    expect(part(fixture, 'coupons')).toBeNull();
  });

  it('says there are no coupons when the read found none', async () => {
    const fixture = await page();

    expect(words(part(fixture, 'coupons'))).toContain(
      'В момента нямаш активни купони.',
    );
  });
});
