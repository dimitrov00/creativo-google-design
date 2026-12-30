import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { TestBed } from '@angular/core/testing';
import { provideTransloco, type Translation } from '@jsverse/transloco';
import { of } from 'rxjs';
import { FlagName } from '@creativo/domains/contracts/components';
import { memoryFlagsPorts } from '@creativo/domains/contracts/testing';
import { Points, ReferralReward } from '@creativo/domains/loyalty/components';
import { loyaltyAccountFixtures } from '@creativo/domains/loyalty/testing';
import { FLAGS_PORTS } from '@creativo/infrastructure/ports';
import { BG_CATALOGUE } from '../bg-catalogue.spec-support';
import { LoyaltyGuide } from './loyalty-guide';

const EN = JSON.parse(
  readFileSync(
    resolve(
      __dirname,
      '../../../../../infrastructure/i18n/src/assets/i18n/en.json',
    ),
    'utf8',
  ),
) as Translation;

async function guide(
  topic: 'points' | 'coupons',
  lang: 'bg' | 'en',
  flags: readonly FlagName[],
) {
  TestBed.configureTestingModule({
    providers: [
      ...provideTransloco({
        config: { defaultLang: lang, availableLangs: [lang] },
        loader: class {
          getTranslation = () => of(lang === 'bg' ? BG_CATALOGUE : EN);
        },
      }),
      { provide: FLAGS_PORTS, useValue: memoryFlagsPorts(flags) },
    ],
  });
  const fixture = TestBed.createComponent(LoyaltyGuide);
  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  fixture.componentRef.setInput('heading', 'Section heading');
  fixture.componentRef.setInput('topic', topic);
  await settle();
  const id = 'loyalty-guide-' + topic;
  const find = (name: string) =>
    document.querySelector<HTMLElement>(`[data-testid="${name}"]`);
  const body = () =>
    find(id + '-body')
      ?.textContent?.replace(/\s+/g, ' ')
      .trim();
  const trigger = find(id);
  expect(
    trigger?.closest('lib-loyalty-heading')?.querySelector('h2')?.textContent,
  ).toBe('Section heading');
  expect(trigger?.getAttribute('aria-haspopup')).toBe('dialog');
  const root: HTMLElement = fixture.nativeElement;
  const sheets = () => root.querySelectorAll('ui-modal-sheet');
  expect(sheets()).toHaveLength(0);
  expect(body()).toBeUndefined();
  trigger?.click();
  await settle();
  expect(sheets()).toHaveLength(1);
  return {
    body,
    title: trigger?.getAttribute('aria-description'),
    async change(key: string, value: unknown) {
      fixture.componentRef.setInput(key, value);
      await settle();
    },
  };
}

describe('LoyaltyGuide', () => {
  it('distinguishes an unknown rate from an inactive policy and shows current verified points', async () => {
    const { body, title, change } = await guide('points', 'en', [
      FlagName.LoyaltyPoints,
    ]);
    expect(title).toBe('How points work');
    expect(body()).toContain('When the shop offers visit points');
    expect(body()).not.toContain('Invite a friend');
    await change('pointsPerVisit', null);
    expect(body()).toContain('no active rate');
    await change('pointsPerVisit', Points.of(11));
    expect(body()).toContain('11 pts per visit');
    expect(body()).toContain('counts once');
    expect(body()).not.toContain('exchange points');
    await change('exchangeEnabled', true);
    expect(body()).toContain('exchange points');
  });

  it('uses the invitation terms and the signed ledger without exposing personal identifiers', async () => {
    const { body, title, change } = await guide('points', 'bg', [
      FlagName.LoyaltyPoints,
      FlagName.ReferralsInvitations,
    ]);
    expect(title).toBe('Как работят точките');
    expect(body()).toContain(
      `${ReferralReward.IN_FORCE.inviterRewardPoints} точки`,
    );
    expect(body()).toContain(
      `${ReferralReward.LIMIT_FRIENDS} приятели за ${ReferralReward.LIMIT_DAYS} дни`,
    );
    expect(body()).not.toContain('Точките ти досега');
    const account = {
      ...loyaltyAccountFixtures.georgi.account,
      lifetimeEarned: 200,
      lifetimeAdjusted: -20,
      lifetimeSpent: 190,
      balance: -10,
    };
    await change('account', account);
    expect(body()).toContain('Корекции -20');
    expect(body()).toContain('Налични точки -10');
    expect(body()).not.toContain(account.customerId);
    await change('account', null);
    expect(body()).not.toContain('Налични точки');
  });

  it('keeps dormant features out of the guidance', async () => {
    const { body, change } = await guide('points', 'en', [
      FlagName.ReferralsInvitations,
    ]);
    await change('pointsPerVisit', Points.of(10));
    expect(body()).toContain('no active rate');
    expect(body()).not.toContain('10 pts');
    expect(body()).not.toContain('Invite a friend');
  });

  it('explains using coupons at the counter without promising disabled exchanges', async () => {
    const { body, title, change } = await guide('coupons', 'en', []);
    expect(title).toBe('How coupons work');
    expect(body()).toContain('before you pay');
    expect(body()).toContain('stay spent');
    expect(body()).not.toContain('choose an available reward');
    await change('exchangeEnabled', true);
    expect(body()).toContain('single-use coupon');
    expect(body()).toContain('purchase limits');
  });
});
