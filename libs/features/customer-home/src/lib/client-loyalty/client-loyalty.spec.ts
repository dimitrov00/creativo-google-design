import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TRANSLOCO_LOADER, type Translation } from '@jsverse/transloco';
import { of } from 'rxjs';
import { Callables } from '@creativo/domains/contracts/ports';
import { FlagName } from '@creativo/domains/contracts/components';
import type {
  Coupon,
  CouponGrant,
  LoyaltyAccount,
} from '@creativo/domains/loyalty/entities';
import { RepositoryError } from '@creativo/domains/contracts/errors';
import type {
  CouponVoucherPorts,
  LoyaltyAccountReadPorts,
  LoyaltyCatalogReadPorts,
} from '@creativo/domains/loyalty/ports';
import type { CustomerReadPorts } from '@creativo/domains/identity/ports';
import {
  CouponGrantId,
  CouponId,
  Result,
  RewardId,
  UserId,
} from '@creativo/domains/foundation/primitives';
import {
  Combinability,
  CouponExpiryRule,
  CouponStatus,
  DiscountMethod,
  GrantCapacityTerms,
  GrantExpiryTerms,
  GrantLifecycle,
  CompanionAction,
  CompanionStyle,
  Points,
  RedemptionOp,
  type RewardWalletCall,
} from '@creativo/domains/loyalty/components';
import { ShopZoneService } from '@creativo/features/shop-time';
import { PointsAwardSystem } from '@creativo/domains/loyalty/systems';
import {
  FIXTURE_NOW_UTC_MS,
  FIXTURE_TIME_ZONE,
  FIXTURE_TODAY,
  memoryFlagsPorts,
} from '@creativo/domains/contracts/testing';
import {
  type LoyaltyWorld,
  couponRewardFixture,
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
import { provideI18n } from '@creativo/infrastructure/i18n/angular';
import {
  COUPON_VOUCHER_PORTS,
  CLOCK_PORTS,
  GATEWAY_PORTS,
  ID_PORTS,
  CUSTOMER_PORTS,
  FLAGS_PORTS,
  LOYALTY_ACCOUNT_READ_PORTS,
  LOYALTY_CATALOG_READ_PORTS,
} from '@creativo/infrastructure/ports';
import { SHEET_STAGED } from '@creativo/ui/layout-and-organization';
import { ClientLoyalty } from './client-loyalty';

const PRINCIPAL = principalFixture.client(UserId.of('user_1'));
const GEORGI = loyaltyAccountFixtures.georgi;

/** The app's own bg catalogue — the page is read in the words it ships. */
const BG = JSON.parse(
  readFileSync(
    resolve(
      __dirname,
      '../../../../../infrastructure/i18n/src/assets/i18n/bg.json',
    ),
    'utf8',
  ),
) as Translation;

interface Rig {
  readonly pip?: CompanionStyle | null | 'ERROR';
  readonly requests?: unknown[];
  readonly staged?: boolean;
  readonly visits?: number | null;
  readonly wallet?: RewardWalletCall.Answer;
  readonly flags?: readonly FlagName[];
  readonly world?: LoyaltyWorld;
  readonly customers?: Partial<CustomerReadPorts>;
  readonly loyalty?: Partial<LoyaltyAccountReadPorts>;
  readonly catalog?: LoyaltyCatalogReadPorts;
  readonly coupons?: Partial<CouponVoucherPorts>;
}

/** The page for the client whose record is Georgi's, settled. */
async function page(rig: Rig = {}): Promise<ComponentFixture<ClientLoyalty>> {
  const world = rig.world ?? memoryLoyaltyWorld([GEORGI]);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: SHEET_STAGED, useValue: rig.staged ?? false },
      {
        provide: ShopZoneService,
        useValue: { defaultZone: () => signal(FIXTURE_TIME_ZONE) },
      },
      {
        provide: CLOCK_PORTS,
        useValue: { nowUtcMs: () => FIXTURE_NOW_UTC_MS },
      },
      { provide: ID_PORTS, useValue: { nextId: () => 'reward-001122334455' } },
      {
        provide: GATEWAY_PORTS,
        useValue: {
          callableClient: (call: string) => async (request: unknown) => {
            if (call === Callables.ManageCompanion) {
              rig.requests?.push(request);
              return rig.pip === 'ERROR'
                ? Result.err(RepositoryError.unavailable())
                : Result.ok({
                    companionAction: CompanionAction.Current,
                    companionStyle:
                      rig.pip === undefined ? CompanionStyle.Dapper : rig.pip,
                  });
            }
            return call === Callables.ManageTiers
              ? Result.ok({
                  today: FIXTURE_TODAY,
                  visits: rig.visits === undefined ? 14 : rig.visits,
                  rules: [
                    {
                      version: 1,
                      silver: 6,
                      gold: 12,
                      platinum: 20,
                      effectiveFromLocalDate: FIXTURE_TODAY,
                    },
                  ],
                })
              : Result.ok(rig.wallet);
          },
        },
      },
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
        useValue: memoryFlagsPorts(
          rig.flags ?? [FlagName.LoyaltySelfView, FlagName.LoyaltyTiers],
        ),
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
        useValue: rig.catalog ?? memoryLoyaltyCatalogReadPorts(),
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
  const exchanges = [
    FlagName.LoyaltySelfView,
    FlagName.LoyaltyPoints,
    FlagName.DiscountsGrants,
  ];
  const coupon: Coupon = {
    id: CouponId.of('cut'),
    name: 'Подстригване',
    code: null,
    couponOccasion: null,
    usageLimit: 1,
    couponStatus: CouponStatus.Enabled,
    combinability: Combinability.Stackable,
    discountMethod: DiscountMethod.PercentOff,
    discountPercent: 10,
    ...CouponExpiryRule.never(),
  };
  const catalog = {
    ...loyaltyCatalogFixture(),
    rewards: [couponRewardFixture(coupon.id)],
  };
  const wallet = {
    seq: GEORGI.account.seq,
    pointsPerVisit: null,
    purchases: [],
    activity: [
      {
        rewardId: RewardId.of('cut'),
        localDate: FIXTURE_TODAY,
        cost: Points.of(30),
        redemptionOp: RedemptionOp.Reversed,
        balanceAfter: GEORGI.account.balance,
      },
    ],
  };

  it('paints navigation before a cached pass without fetching the account twice', async () => {
    const world = memoryLoyaltyWorld([GEORGI]);
    const loadLoyaltyAccount = vi.fn(
      memoryLoyaltyAccountReadPorts(world).loadLoyaltyAccount,
    );
    const fixture = await page({
      staged: true,
      loyalty: { loadLoyaltyAccount },
    });
    expect(part(fixture, 'back')).not.toBeNull();
    expect(part(fixture, 'skeleton')).not.toBeNull();
    expect(part(fixture, 'summary')).toBeNull();
    expect(loadLoyaltyAccount).toHaveBeenCalledOnce();
    const frame = () =>
      new Promise<void>((done) => requestAnimationFrame(() => done()));
    await frame();
    await frame();
    await settle(fixture);
    expect(part(fixture, 'skeleton')).toBeNull();
    expect(words(part(fixture, 'summary'))).toContain('358');
    expect(loadLoyaltyAccount).toHaveBeenCalledOnce();
  });

  it('pauses exchanges without freezing the pass or implying a personal restriction', async () => {
    const fixture = await page({ flags: [...exchanges, FlagName.ClientPause] });
    const summary = part(fixture, 'summary');
    expect(words(summary)).toContain('Обменът е спрян');
    expect(summary?.hasAttribute('data-frozen')).toBe(false);
    expect(words(summary)).toContain('358');
    expect(part(fixture, 'rewards-failed')).toBeNull();
  });

  it.each(['catalog', 'definitions'])(
    'recovers the %s with one retry and keeps verified exchanges',
    async (failure) => {
      let failed = true;
      const fixture = await page({
        flags: [...exchanges, FlagName.LoyaltyTiers],
        wallet,
        catalog: {
          loadLoyaltyCatalog: async () =>
            failed && failure === 'catalog'
              ? Result.err(RepositoryError.unavailable())
              : Result.ok(catalog),
        },
        coupons: {
          loadCoupons: async () =>
            failed && failure === 'definitions'
              ? Result.err(RepositoryError.unavailable())
              : Result.ok([coupon]),
        },
      });
      const offer = () =>
        fixture.nativeElement.querySelector(
          '[data-testid="reward-buy-reward-cut"]',
        );
      expect(offer()).toBeNull();
      expect(words(part(fixture, 'summary'))).toContain('358');
      expect(words(part(fixture, 'rewards-failed'))).toContain(
        'наличните награди',
      );
      expect(
        fixture.nativeElement.querySelectorAll('ui-notice button'),
      ).toHaveLength(1);
      expect(
        words(
          fixture.nativeElement.querySelector(
            '[data-testid="reward-activity"]',
          ),
        ),
      ).toContain('Върнати са 30 точки');
      failed = false;
      part(fixture, 'rewards-failed')?.querySelector('button')?.click();
      await settle(fixture);
      expect(part(fixture, 'rewards-failed')).toBeNull();
      expect(words(part(fixture, 'tier'))).toBe('Злато');
      expect(words(offer())).toContain('Подстригване');
    },
  );

  it('retains the grant value while its name is unavailable outside the exchange flow', async () => {
    const grant: CouponGrant = {
      id: CouponGrantId.of('issued'),
      couponId: coupon.id,
      customerId: GEORGI.customerId,
      holderUserId: PRINCIPAL.userId,
      grantedAtUtcMs: FIXTURE_NOW_UTC_MS,
      discountMethod: DiscountMethod.PercentOff,
      discountPercent: 15,
      ...GrantLifecycle.active(
        GrantCapacityTerms.singleUse(),
        GrantExpiryTerms.none(),
      ),
    };
    let failed = true;
    const fixture = await page({
      coupons: {
        listUsableCouponGrants: async () => Result.ok([grant]),
        loadCoupons: async () =>
          failed
            ? Result.err(RepositoryError.unavailable())
            : Result.ok([coupon]),
      },
    });
    expect(words(part(fixture, 'coupons'))).toContain('15%');
    expect(part(fixture, 'details-failed')).not.toBeNull();
    failed = false;
    part(fixture, 'details-failed')?.querySelector('button')?.click();
    await settle(fixture);
    expect(part(fixture, 'details-failed')).toBeNull();
    expect(words(part(fixture, 'coupons'))).toContain('Подстригване');
  });

  it('explains a refund and an expiry without disclosing journal identifiers', async () => {
    const receipt = {
      rewardId: RewardId.of('delisted-reward'),
      localDate: FIXTURE_TODAY,
      cost: Points.of(30),
      balanceAfter: GEORGI.account.balance,
    };
    const fixture = await page({
      flags: [
        FlagName.LoyaltySelfView,
        FlagName.LoyaltyPoints,
        FlagName.DiscountsGrants,
      ],
      wallet: {
        seq: GEORGI.account.seq,
        pointsPerVisit: null,
        purchases: [],
        activity: [
          { ...receipt, redemptionOp: RedemptionOp.Reversed },
          { ...receipt, redemptionOp: RedemptionOp.Expired },
        ],
      },
    });
    const activity = words(
      (fixture.nativeElement as HTMLElement).querySelector(
        '[data-testid="reward-activity"]',
      ),
    );
    expect(activity).toContain('Върнати са 30 точки');
    expect(activity).toContain('Срокът на купона изтече');
    expect(activity).not.toContain('delisted-reward');
  });

  const pointsFlags = [FlagName.LoyaltySelfView, FlagName.LoyaltyPoints];
  const testid = (fixture: ComponentFixture<ClientLoyalty>, id: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(
      `[data-testid="${id}"]`,
    );
  const said = (fixture: ComponentFixture<ClientLoyalty>) =>
    words(
      testid(fixture, 'companion-panel')?.querySelector<HTMLElement>(
        '[data-cue]',
      ) ?? null,
    );

  it('asks for no companion while points are off', async () => {
    const requests: unknown[] = [];
    const fixture = await page({ requests });
    expect(requests).toEqual([]);
    expect(testid(fixture, 'client-pass-companion')).toBeNull();
  });

  it.each([
    [CompanionStyle.Sleeping, 'sleeping', 'Сънлив'],
    [CompanionStyle.Awake, 'awake', 'Рошав'],
    [CompanionStyle.Styled, 'styled', 'Прясна прическа'],
    [CompanionStyle.Dapper, 'dapper', 'С мустак'],
    [CompanionStyle.Golden, 'golden', 'С корона'],
  ] as const)(
    'draws the current %s look once and names it on the button',
    async (pip, look, name) => {
      const requests: unknown[] = [];
      const fixture = await page({ flags: pointsFlags, pip, requests });
      expect(requests).toEqual([
        {
          companionAction: CompanionAction.Current,
          customerId: GEORGI.customerId,
        },
      ]);
      const button = testid(fixture, 'client-pass-companion');
      expect(button?.localName).toBe('button');
      expect(button?.dataset['look']).toBe(look);
      expect(button?.getAttribute('aria-label')).toContain(name);
      expect(
        fixture.nativeElement.querySelectorAll('.ui-companion'),
      ).toHaveLength(1);
      expect(words(part(fixture, 'summary'))).toContain('358');
    },
  );

  it('says what the points lead to first, and the next line on each tap', async () => {
    const reward = couponRewardFixture(coupon.id);
    const fixture = await page({
      flags: exchanges,
      wallet: { ...wallet, pointsPerVisit: Points.of(25) },
      catalog: {
        loadLoyaltyCatalog: async () =>
          Result.ok({
            ...loyaltyCatalogFixture(),
            rewards: [{ ...reward, cost: Points.of(400) }],
          }),
      },
      coupons: { loadCoupons: async () => Result.ok([coupon]) },
    });
    const pip = testid(fixture, 'client-pass-companion');
    const spoken = () => words(testid(fixture, 'companion-spoken'));
    expect(said(fixture)).toBe('Още 42 т. до „Подстригване“');
    expect(
      testid(fixture, 'companion-panel')?.querySelectorAll('ui-gauge'),
    ).toHaveLength(1);
    expect(spoken()).toBe('');

    pip?.click();
    await settle(fixture);
    const second = said(fixture);
    expect(second).toContain('до медала');
    expect(spoken()).toBe(second);

    pip?.click();
    await settle(fixture);
    expect(said(fixture)).toBe('Следващото посещение ти носи 25 т.');

    pip?.click();
    await settle(fixture);
    expect(said(fixture)).toBe('Още 42 т. до „Подстригване“');
  });

  it.each([null, 'ERROR'] as const)(
    'keeps the most pressing line, the guide and the balance when Pip is %s',
    async (pip) => {
      const fixture = await page({ flags: pointsFlags, pip });
      expect(testid(fixture, 'client-pass-companion')).toBeNull();
      expect(said(fixture)).toContain('до медала');
      expect(testid(fixture, 'loyalty-guide-points')).not.toBeNull();
      expect(words(part(fixture, 'summary'))).toContain('358');
    },
  );

  it('shows the three nearest medals and leaves only their link when progress is unknown', async () => {
    const known = await page();
    expect(known.nativeElement.querySelectorAll('ui-medal')).toHaveLength(3);
    TestBed.resetTestingModule();

    const unknown = await page({
      loyalty: {
        listBadgeProgress: async () =>
          Result.err(RepositoryError.unavailable()),
      },
    });
    expect(unknown.nativeElement.querySelector('ui-medal')).toBeNull();
    expect(testid(unknown, 'loyalty-achievements')?.getAttribute('href')).toBe(
      '/account/achievements',
    );
    expect(part(unknown, 'failed')).toBeNull();
  });

  it('shows the client their own balance and tier', async () => {
    const fixture = await page();

    expect(words(part(fixture, 'summary'))).toContain('358');
    expect(words(part(fixture, 'tier'))).toBe('Злато');
    expect(words(part(fixture, 'progress'))).toContain('14');
    expect(words(part(fixture, 'progress'))).toContain('Платина');
    // The rule behind the tier waits in the guide.
    expect(words(part(fixture, 'progress'))).not.toContain('се брои веднъж');
    expect(fixture.nativeElement.querySelector('ui-modal-sheet')).toBeNull();
    testid(fixture, 'loyalty-guide-points')?.click();
    await vi.waitFor(async () => {
      await settle(fixture);
      expect(words(testid(fixture, 'tier-rules'))).toContain('се брои веднъж');
    });
    expect(part(fixture, 'rhythm')).not.toBeNull();
    expect(part(fixture, 'empty')).toBeNull();
  });

  it('hides the stored tier when tier reads are disabled or progress cannot be verified', async () => {
    for (const rig of [
      { flags: [FlagName.LoyaltySelfView] },
      { visits: null },
    ]) {
      const fixture = await page(rig);
      expect(part(fixture, 'tier')).toBeNull();
      expect(part(fixture, 'progress')).toBeNull();
      expect(words(part(fixture, 'summary'))).toContain('358');
      TestBed.resetTestingModule();
    }
  });

  it('uses the singular unit for one point', async () => {
    const fixture = await page({
      loyalty: {
        loadLoyaltyAccount: async () =>
          Result.ok({ ...GEORGI.account, balance: 1 }),
      },
    });
    expect(words(part(fixture, 'summary'))).toMatch(/1\s*точка/);
  });

  it('shows a balance of nothing as a fact, and an owed one as it is', async () => {
    const balanceOf = async (balance: number) => {
      const account: LoyaltyAccount = { ...GEORGI.account, balance };
      const fixture = await page({
        world: memoryLoyaltyWorld([{ ...GEORGI, account }]),
      });
      const shown = words(
        part(fixture, 'summary')?.querySelector<HTMLElement>(
          '[data-testid="client-pass-figure"]',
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
      visits: 0,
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

  it('keeps the balance and offers a retry for an unavailable coupon list', async () => {
    const fixture = await page({
      coupons: {
        listUsableCouponGrants: async () =>
          Result.err(RepositoryError.unavailable()),
      },
    });

    expect(words(part(fixture, 'summary'))).toContain('358');
    expect(part(fixture, 'coupons')).toBeNull();
    expect(
      fixture.nativeElement.querySelector(
        '[data-testid="coupons-failed"] button',
      ),
    ).not.toBeNull();
  });

  it('says there are no coupons in one quiet row when the read found none', async () => {
    const fixture = await page();

    expect(part(fixture, 'coupons')).toBeNull();
    expect(words(testid(fixture, 'loyalty-guide-coupons'))).toContain(
      'В момента нямаш активни купони.',
    );
  });
});
